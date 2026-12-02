'use strict';

/**
 * @jest-environment node
 *
 * One browser, one cookie, several portals.
 *
 * HR reported "Your HR session has expired" in ordinary Chrome while the same
 * sign-in worked perfectly in a private window. The difference was not the
 * browser: it was that the admin console had been used in the ordinary one.
 *
 * Admin sign-in regenerates the session id, which is correct — it is what stops
 * session fixation — but regenerate() destroys the whole session, and the HR,
 * student and coordinator portals share it. So opening the admin console signed
 * the same person out of every other portal, and the HR page, which renders
 * from sessionStorage, went on looking signed in while every request behind it
 * answered 401.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const adminRoutes = fs.readFileSync(path.join(root, 'routes/adminPortal.js'), 'utf8');
const hrPortal    = fs.readFileSync(path.join(root, 'public/hr-portal.html'), 'utf8');
const serverJs    = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const helperJs    = fs.readFileSync(path.join(root, 'middleware/sessionRevalidate.js'), 'utf8');

/*
 * The admin sign-in used to carry its own list of roles. The list left out the
 * student's single-session token, a partner's password tag, the learner and the
 * Growth OS session, so it now uses rotateSession, the helper every sign-in
 * uses. These are the same four properties, checked where the work now happens;
 * tests/routes/signInSession.test.js runs them against a real session store.
 */
describe('signing into one portal does not sign you out of the others', () => {
  const login = adminRoutes.slice(0, adminRoutes.indexOf("router.post('/logout'"));
  const rotate = helperJs.slice(helperJs.indexOf('function rotateSession('), helperJs.indexOf('function once('));

  it('the other roles are carried across the regeneration', () => {
    const at = login.indexOf('await rotateSession(req);');
    expect(at).toBeGreaterThan(-1);
    expect(login.indexOf('req.session.adminUser = {', at)).toBeGreaterThan(at);
    expect(rotate).toMatch(/Object\.assign\(req\.session, keep\)/);
  });

  it('they are captured BEFORE regenerate, or there would be nothing left to carry', () => {
    const captured = rotate.indexOf('const keep = { ...req.session };');
    const regen = rotate.indexOf('req.session.regenerate(');
    expect(captured).toBeGreaterThan(-1);
    expect(regen).toBeGreaterThan(captured);
  });

  it('the session id is still regenerated — fixation protection is not traded away', () => {
    expect(rotate).toMatch(/req\.session\.regenerate\(/);
    expect(login).not.toMatch(/req\.session\.regenerate\(/);   // one implementation, not two
  });

  it('carrying a role over does not grant one that was never authenticated', () => {
    // Only what the session already holds is copied; nothing is invented.
    expect(rotate).toMatch(/const keep = \{ \.\.\.req\.session \};/);
  });

  it('a real sign-out still ends everything', () => {
    // /logout is the deliberate "end my session" path and must stay total —
    // that is the one that matters on a shared or college machine.
    expect(serverJs).toMatch(/req\.session\.destroy\(/);
    expect(serverJs).toMatch(/res\.clearCookie\("ten\.sid"\)/);
  });
});

describe('a portal that renders from storage must confirm the server session', () => {
  it('the HR portal checks immediately, not seconds later', () => {
    // It used to poll after 2s, so HR could start working inside a dead session
    // and have everything they did fail quietly.
    expect(hrPortal).not.toMatch(/setTimeout\(loadPendingDocsBadge, 2000\)/);
    expect(hrPortal).toMatch(/^loadPendingDocsBadge\(\);$/m);
  });

  it('and says so once, rather than looping', () => {
    expect(hrPortal).toMatch(/_hrSessionExpiredNoticed/);
    expect(hrPortal).toMatch(/if \(_hrSessionExpiredNoticed\) return;/);
  });

  it('a 401 on that check is what triggers it', () => {
    expect(hrPortal).toMatch(/if \(r\.status === 401\) \{ handleHRSessionExpired\(\); return; \}/);
  });
});

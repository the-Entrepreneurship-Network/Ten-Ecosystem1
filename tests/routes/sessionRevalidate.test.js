'use strict';

/**
 * A staff or partner session ends when the account behind it does: deleted,
 * password reset, replaced, rejected, suspended or not yet approved. A
 * database error ends nothing.
 */
const { sessionRevalidate, passwordTag, _cache } = require('../../middleware/sessionRevalidate');

const q = (doc) => ({ select: () => ({ lean: async () => (doc instanceof Error ? Promise.reject(doc) : doc) }) });
const HASH = '$2a$10$abcdefghijklmnopqrstuv';
const ID = 'a'.repeat(24);

function deps(rows = {}) {
  return {
    HR: { findOne: jest.fn(() => q(rows.hr)) },
    Coordinator: { findOne: jest.fn(() => q(rows.co)) },
    EcosystemUser: { findById: jest.fn(() => q(rows.eco)) },
    profileModel: () => ({ findOne: jest.fn(() => q(rows.profile)) }),
    isLegacyHR: (u) => u === 'env_hr',
    isLegacyCoordinator: (u) => u === 'env_co',
    attachEcosystemUser: (req, _res, next) => {
      const s = req.session;
      if (s.ecosystemUserId) req.user = { _id: s.ecosystemUserId, role: s.ecosystemUserRole };
      else if (s.hr) req.user = { role: 'hr' };
      next();
    },
  };
}
async function run(d, session) {
  const req = { session, user: { role: 'stale' } };
  await new Promise((resolve) => sessionRevalidate(d)(req, {}, resolve));
  return req;
}
const hr = () => ({ username: 'h@x.test', email: 'h@x.test', level: 1, pv: passwordTag(HASH) });
const coord = () => ({ username: 'c1', email: 'c@x.test', domain: 'Web Development', pv: passwordTag(HASH) });
const partner = () => ({ ecosystemUserId: ID, ecosystemUserRole: 'founder', ecosystemPv: passwordTag(HASH) });

beforeEach(() => _cache.clear());

describe('HR', () => {
  test('a deleted HR account loses its session', async () => {
    expect((await run(deps({ hr: null }), { hr: hr() })).session.hr).toBeUndefined();
  });
  test('a reset password ends the session; the same password keeps it and follows a level change', async () => {
    expect((await run(deps({ hr: { password: 'other' } }), { hr: hr() })).session.hr).toBeUndefined();
    _cache.clear();
    const kept = await run(deps({ hr: { password: HASH, level: 5 } }), { hr: hr() });
    expect(kept.session.hr).toMatchObject({ email: 'h@x.test', level: 5 });
  });
  test('an account configured in .env is not looked up', async () => {
    const d = deps({ hr: null });
    expect((await run(d, { hr: { username: 'env_hr', email: '' } })).session.hr).toBeTruthy();
    expect(d.HR.findOne).not.toHaveBeenCalled();
  });
  test('a session from before this change (no fingerprint) stays while the account exists', async () => {
    const { pv, ...old } = hr();
    expect((await run(deps({ hr: { password: 'any' } }), { hr: old })).session.hr).toBeTruthy();
  });
});

describe('coordinators', () => {
  test.each([
    ['deleted', null],
    ['replaced by another coordinator', { password: HASH, verificationStatus: 'approved', supersededAt: new Date() }],
    ['rejected', { password: HASH, verificationStatus: 'rejected' }],
    ['password reset', { password: 'other', verificationStatus: 'approved' }],
  ])('%s: the session ends', async (_why, row) => {
    expect((await run(deps({ co: row }), { coordinator: coord() })).session.coordinator).toBeUndefined();
  });
  test('an approved coordinator keeps the session and follows a domain move', async () => {
    const r = await run(deps({ co: { password: HASH, verificationStatus: 'approved', domain: 'Python Development' } }), { coordinator: coord() });
    expect(r.session.coordinator).toMatchObject({ username: 'c1', domain: 'Python Development' });
  });
});

describe('partners', () => {
  const ok = { _id: ID, role: 'founder', isActive: true, password: HASH };
  test.each([
    ['deleted', null, { verificationStatus: 'approved' }],
    ['suspended', { ...ok, isActive: false }, { verificationStatus: 'approved' }],
    ['rejected', ok, { verificationStatus: 'rejected' }],
    ['not yet approved', ok, { verificationStatus: 'pending' }],
    ['password reset', { ...ok, password: 'other' }, { verificationStatus: 'approved' }],
    ['role changed', { ...ok, role: 'mentor' }, { verificationStatus: 'approved' }],
  ])('%s: the session ends and req.user is cleared', async (_why, eco, profile) => {
    const r = await run(deps({ eco, profile }), { ...partner(), ecosystemUserEmail: 'f@x.test' });
    expect(r.session.ecosystemUserId).toBeUndefined();
    expect(r.session.ecosystemUserEmail).toBeUndefined();
    expect(r.user).toBeUndefined();
  });
  test('an approved partner keeps the session', async () => {
    const r = await run(deps({ eco: ok, profile: { verificationStatus: 'approved' } }), partner());
    expect(r.session.ecosystemUserId).toBe(ID);
    expect(r.user).toEqual({ role: 'stale' });
  });
  test('an open session follows a name or email HR corrected', async () => {
    const eco = { ...ok, role: 'mentor', email: 'new@x.test', fullName: 'New Name' };
    const r = await run(deps({ eco, profile: { verificationStatus: 'approved' } }),
      { ...partner(), ecosystemUserRole: 'mentor', ecosystemUserEmail: 'old@x.test', ecosystemUserName: 'Old Name' });
    expect(r.session).toMatchObject({ ecosystemUserEmail: 'new@x.test', ecosystemUserName: 'New Name' });
  });
  test('a sign-in right after that correction is not given the old email again', async () => {
    const as = (email) => ({ ...partner(), ecosystemUserRole: 'mentor', ecosystemUserEmail: email });
    const account = (email) => deps({ eco: { ...ok, role: 'mentor', email }, profile: { verificationStatus: 'approved' } });
    await run(account('old@x.test'), as('old@x.test'));           // remembered for 10 seconds
    const r = await run(account('new@x.test'), as('new@x.test'));
    expect(r.session.ecosystemUserEmail).toBe('new@x.test');
  });
  test('a student-role session is left to the student check', async () => {
    const d = deps({ eco: null });
    const r = await run(d, { ecosystemUserId: ID, ecosystemUserRole: 'student' });
    expect(r.session.ecosystemUserId).toBe(ID);
    expect(d.EcosystemUser.findById).not.toHaveBeenCalled();
  });
});

describe('learners (LLM portal)', () => {
  const learner = () => ({ id: ID, name: 'L', email: 'l@x.test', pv: passwordTag(HASH) });
  test.each([
    ['deleted', null],
    ['suspended', { isActive: false, password: HASH }],
    ['password changed', { isActive: true, password: 'other' }],
  ])('%s: the learner session ends', async (_why, eco) => {
    expect((await run(deps({ eco }), { learner: learner() })).session.learner).toBeUndefined();
  });
  test('an active learner keeps the session', async () => {
    expect((await run(deps({ eco: { isActive: true, password: HASH } }), { learner: learner() })).session.learner).toMatchObject({ id: ID });
  });
  test('sign-up and sign-in get a new session id and the password fingerprint', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../routes/v2/learn.js'), 'utf8');
    expect((src.match(/await rotateSession\(req\);\s*\n\s*req\.session\.learner = \{[^}]*pv: passwordTag\(user\.password\) \}/g) || []).length).toBe(2);
  });
});

test('a database error signs nobody out', async () => {
  const r = await run(deps({ hr: new Error('db down'), co: new Error('db down') }), { hr: hr(), coordinator: coord() });
  expect(r.session.hr).toBeTruthy();
  expect(r.session.coordinator).toBeTruthy();
});

test('an account is read once per 10 seconds, not on every request', async () => {
  const d = deps({ hr: { password: HASH } });
  await run(d, { hr: hr() });
  await run(d, { hr: hr() });
  expect(d.HR.findOne).toHaveBeenCalledTimes(1);
});

describe('server wiring', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../server.js'), 'utf8');
  test('the check runs right after the session is loaded', () => {
    expect(src).toMatch(/app\.use\(sessionMiddleware\);\s*\n\s*\/\/ A staff or partner session ends[\s\S]{0,700}sessionRevalidate\(\{/);
  });
  test('every sign-in gets a new session id', () => {
    expect((src.match(/await rotateSession\(req\);/g) || []).length).toBe(9);
    expect(src).toMatch(/req\.session\.hr = \{ \.\.\.hrIdentity, pv: passwordTag\(dbHR\.password\) \}/);
    expect(src).toMatch(/req\.session\.coordinator = \{ \.\.\.coordIdentity, pv: passwordTag\(dbCoord\.password\) \}/);
    expect(src).toMatch(/req\.session\.ecosystemPv = passwordTag\(user\.password\);/);
  });
  test('non-/api student routes refuse a replaced or removed session too', () => {
    expect(src).toMatch(/async function requireStudentSession\(req, res, next\) \{[\s\S]{0,300}studentSessionRefusal\(req\)/);
  });
});

describe('sign-out ends the server session and releases the browser\'s notifications', () => {
  const read = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../public', f), 'utf8');
  const SIGNOUT = /\(w(?:indow)?\.TenPush \? (?:w\.)?TenPush\.signOut\(\) : fetch\(["']\/logout["']/g;
  test('push-client releases the subscription, then ends the session', () => {
    expect(read('push-client.js')).toMatch(/function signOut\(\) \{\s*return disable\(\)\.catch\(function \(\) \{\}\)\.then\(function \(\) \{\s*return fetch\('\/logout', \{ method: 'POST'/);
    expect(read('push-client.js')).toMatch(/signOut: signOut,/);
  });
  test('HR, coordinator and student sign-out buttons use it', () => {
    // The HR and student back-button "Yes, Logout" exits count too: they only
    // cleared the tab, leaving the session and the push binding behind.
    expect((read('hr-portal.html').match(SIGNOUT) || []).length).toBe(2);
    expect((read('coordinator-dashboard.html').match(SIGNOUT) || []).length).toBe(2);
    expect((read('student-dashboard.html').match(SIGNOUT) || []).length).toBe(3);
  });
  test('the idle timeout ends the server session on staff pages only', () => {
    expect(read('session-timeout.js')).toMatch(/if \(cfg && cfg\.endServerSession\) \{\s*\(w\.TenPush \? w\.TenPush\.signOut\(\) : fetch\("\/logout"/);
    expect(read('hr-portal.html')).toMatch(/logoutUrl: "\/hr-login", endServerSession: true/);
    expect(read('coordinator-dashboard.html')).toMatch(/endServerSession: true/);
    expect(read('student-dashboard.html')).not.toMatch(/endServerSession/);
  });
});

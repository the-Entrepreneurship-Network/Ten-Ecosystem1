'use strict';

/**
 * @jest-environment node
 *
 * Signing in gets a new session id and keeps everything else the session held.
 *
 * One browser holds one cookie for every portal. The admin console and the
 * Growth OS each carried their own list of roles across the new id, and the
 * lists left things out: the student's single-session token (a student signed
 * in beside them was then never checked for a sign-in elsewhere, a credential
 * reset or a suspension), a partner's password tag (a password change no
 * longer ended the partner's session), the learner, the Growth OS session, and
 * a student's 24-hour cookie. Both now use rotateSession, the helper every
 * other sign-in uses, and that helper refuses to let a sign-in write its role
 * onto the id it arrived with.
 *
 * Real express-session and its memory store, the real admin and Growth
 * routers; only the credential checks are stubbed.
 */
const express = require('express');
const session = require('express-session');
const request = require('supertest');

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {} }) }));
jest.mock('../../services/v2/loginEvents', () => ({
  record: () => {}, listByDay: async () => [], purgeOlderThan: async () => 0, clientIp: () => '', typeFromModel: () => ''
}));
jest.mock('../../middleware/adminAuth', () => ({
  ...jest.requireActual('../../middleware/adminAuth'),
  verifyAdminCredentials: async (u, p) => u === 'tenadmin' && p === 'right-pass'
}));
jest.mock('../../middleware/growthAuth', () => ({
  ...jest.requireActual('../../middleware/growthAuth'),
  verifyGrowthCredentials: async (u, p) => u === 'growth' && p === 'right-pass'
}));

const { rotateSession } = require('../../middleware/sessionRevalidate');

const DAY = 24 * 60 * 60 * 1000;

/** What the student, learner, partner, HR and coordinator sign-ins leave in one browser. */
const SIGNED_IN = {
  student: { _id: 'stu1', employeeId: 'TEN/WEB/1001', email: 's@x.test', name: 'S', domain: 'Web Development' },
  sessionToken: 'ten_sess_student',
  learner: { id: 'lrn1', name: 'L', email: 'l@x.test', pv: 'learnerTag' },
  ecosystemUserId: 'eco1', ecosystemUserRole: 'founder', ecosystemUserEmail: 'f@x.test', ecosystemUserName: 'F',
  ecosystemPv: 'partnerTag',
  hr: { username: 'hr1', email: 'h@x.test', level: 1, pv: 'hrTag' },
  coordinator: { username: 'co1', email: 'c@x.test', domain: 'Web Development', pv: 'coTag' }
};

/** A store that answers regenerate() without ever issuing a new id. */
class StuckStore extends session.MemoryStore {
  regenerate(_req, fn) { fn(); }
}

function portal(store, alsoSignedIn = {}) {
  const app = express();
  app.use(express.json());
  app.use(session({
    name: 'ten.sid', secret: 'test-only-secret', resave: false, saveUninitialized: false, rolling: true,
    store, cookie: { maxAge: 30 * 60 * 1000 }
  }));
  app.post('/seed', (req, res) => {
    Object.assign(req.session, SIGNED_IN, alsoSignedIn);
    req.session.cookie.maxAge = DAY;   // what a student sign-in sets
    res.json({ ok: true });
  });
  app.get('/whoami', (req, res) => res.json({ id: req.sessionID, maxAge: req.session.cookie.originalMaxAge, session: req.session }));
  // The shape of every inline sign-in in server.js (/hr-login and the rest).
  app.post('/hr-login-like', async (req, res) => {
    try {
      await rotateSession(req);
      req.session.hr = { username: 'hr2', email: 'h2@x.test', level: 1 };
      res.json({ success: true });
    } catch (_) {
      res.json({ success: false, message: 'Server Error' });
    }
  });
  app.use('/api/admin-internal', require('../../routes/adminPortal'));
  app.use('/api/growth', require('../../routes/growth').api);
  return app;
}

const cookieOf = (res) => (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith('ten.sid='));

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe.each([
  ['admin console', '/api/admin-internal', 'tenadmin', 'adminUser', { growthUser: { username: 'growth', lastActivity: Date.now() } }],
  ['Growth OS', '/api/growth', 'growth', 'growthUser', { adminUser: { username: 'tenadmin', lastActivity: Date.now() } }]
])('%s sign-in in a browser already signed into other portals', (_name, base, username, role, other) => {
  test('a new session id; the old one is gone, not upgraded; every other sign-in stays as it was', async () => {
    const app = portal(new session.MemoryStore(), other);
    const browser = request.agent(app);
    const held = cookieOf(await browser.post('/seed'));      // the id someone may have planted or copied
    const before = (await browser.get('/whoami')).body.id;

    const wrong = await browser.post(base + '/login').send({ username, password: 'wrong-pass' });
    expect(wrong.status).toBe(401);
    expect((await browser.get('/whoami')).body.id).toBe(before);

    const r = await browser.post(base + '/login').send({ username, password: 'right-pass' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ success: true });

    const now = (await browser.get('/whoami')).body;
    expect(now.id).not.toBe(before);
    expect(now.session[role]).toMatchObject({ username });
    // The student keeps their single-session token and their day, the partner
    // their password tag, the learner and the other console their sign-in.
    expect(now.session).toMatchObject({ ...SIGNED_IN, ...JSON.parse(JSON.stringify(other)) });
    // Still the student's day, not the 30-minute default. express-session works this
    // out from two clock reads (the expiry it sets, then the time left), so when a
    // millisecond ticks between them it comes out a millisecond short: never exact.
    expect(now.maxAge).toBeGreaterThan(DAY - 1000);
    expect(now.maxAge).toBeLessThanOrEqual(DAY);
    expect((await browser.get(base + '/session-check')).status).toBe(200);

    const old = (await request(app).get('/whoami').set('Cookie', held)).body;
    expect(old.session[role]).toBeUndefined();
    expect(old.session.student).toBeUndefined();
    expect((await request(app).get(base + '/session-check').set('Cookie', held)).status).toBe(401);
  });

  test('a store that cannot issue a new id: the sign-in fails rather than upgrade the id it arrived with', async () => {
    const app = portal(new StuckStore());
    const browser = request.agent(app);
    const held = cookieOf(await browser.post('/seed'));

    const r = await browser.post(base + '/login').send({ username, password: 'right-pass' });
    expect(r.status).toBe(500);
    expect((await request(app).get(base + '/session-check').set('Cookie', held)).status).toBe(401);
  });
});

test('every server.js sign-in shape (rotateSession, then the role) refuses the id it arrived with', async () => {
  const app = portal(new StuckStore());
  const browser = request.agent(app);
  const held = cookieOf(await browser.post('/seed'));

  const r = await browser.post('/hr-login-like');
  expect(r.body).toEqual({ success: false, message: 'Server Error' });
  const old = (await request(app).get('/whoami').set('Cookie', held)).body;
  expect(old.session.hr).toMatchObject({ username: 'hr1' });   // as before: nothing written
});

'use strict';

/**
 * A state-changing request another site sends is handled without the
 * visitor's session, and form bodies get the same `$`-key stripping as JSON.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const { crossSiteGuard, formBody } = require('../../middleware/requestSafety');

function cookieAfter(headers, method = 'POST') {
  const req = { method, originalUrl: '/api/x', headers: { cookie: 'ten.sid=abc', host: 'portal.example.org', ...headers } };
  crossSiteGuard({ allowedOrigins: ['https://app.example.org/'] })(req, { setHeader() {} }, () => {});
  return req.headers.cookie;
}

describe('cross-site requests', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  afterAll(() => warn.mockRestore());

  test.each([
    ['this site', { origin: 'https://portal.example.org' }],
    ['this site behind the proxy', { origin: 'https://portal.example.org', host: '127.0.0.1:5000', 'x-forwarded-host': 'portal.example.org' }],
    ['an allowed origin', { origin: 'https://app.example.org' }],
    ['a same-site Referer without Origin', { referer: 'https://portal.example.org/hr-portal.html' }],
    ['no browser evidence (script, server, webhook)', {}],
  ])('%s keeps the session', (_why, headers) => {
    expect(cookieAfter(headers)).toBe('ten.sid=abc');
  });

  test.each([
    ['another site', { origin: 'https://evil.example.net' }],
    ['a look-alike host', { origin: 'https://portal.example.org.evil.net' }],
    ['an opaque origin', { origin: 'null' }],
    ['a foreign Referer without Origin', { referer: 'https://evil.example.net/page' }],
    ['a cross-site fetch with neither', { 'sec-fetch-site': 'cross-site' }],
  ])('%s is handled without the session', (_why, headers) => {
    expect(cookieAfter(headers)).toBeUndefined();
  });

  test('a request from another site cannot be given a cookie (no sign-in from elsewhere)', async () => {
    const app = express();
    app.use(crossSiteGuard());
    app.post('/login', (req, res) => { res.cookie('ten.sid', 'attacker'); res.json({ success: true, hadCookie: !!req.headers.cookie }); });
    const cross = await request(app).post('/login').set('Cookie', 'ten.sid=victim').set('Origin', 'https://evil.example.net');
    expect(cross.body).toEqual({ success: true, hadCookie: false });
    expect(cross.headers['set-cookie']).toBeUndefined();
    const same = await request(app).post('/login').set('Cookie', 'ten.sid=victim').set('Origin', 'http://' + 'x.test').set('Host', 'x.test');
    expect(same.headers['set-cookie']).toBeDefined();
  });

  test.each(['GET', 'HEAD', 'OPTIONS'])('%s is left alone', (m) => {
    expect(cookieAfter({ origin: 'https://evil.example.net' }, m)).toBe('ten.sid=abc');
  });
  test.each(['PUT', 'PATCH', 'DELETE'])('%s from another site loses the session', (m) => {
    expect(cookieAfter({ origin: 'https://evil.example.net' }, m)).toBeUndefined();
  });
});

describe('form bodies', () => {
  test('`$` and dotted keys are stripped, at any depth', async () => {
    const app = express();
    app.post('/f', formBody(), (req, res) => res.json(req.body));
    const r = await request(app).post('/f').type('form').send('email[$ne]=x&a.b=1&nested[x][$gt]=0&ok=yes');
    expect(r.body).toEqual({ email: {}, nested: { x: {} }, ok: 'yes' });
  });

  test('the /api router parses forms on the public apply route only', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../routes/programApiRoutes.js'), 'utf8');
    expect(src).not.toMatch(/router\.use\(express\.urlencoded/);
    expect(src).toMatch(/router\.post\('\/programs\/:id\/apply', applyLimiter, formBody\(\),/);
  });

  test('no router parses forms without the stripping', () => {
    const dir = path.join(__dirname, '../../routes');
    const files = [...fs.readdirSync(dir).map((f) => path.join(dir, f)), ...fs.readdirSync(path.join(dir, 'v2')).map((f) => path.join(dir, 'v2', f))]
      .filter((f) => f.endsWith('.js'));
    for (const f of files) expect([f, /\.use\(express\.urlencoded/.test(fs.readFileSync(f, 'utf8'))]).toEqual([f, false]);
  });
});

test('the guard runs before the session is read', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
  const guard = src.indexOf('requestSafety").crossSiteGuard(');
  const session = src.indexOf('app.use(sessionMiddleware);');
  expect(guard).toBeGreaterThan(0);
  expect(guard).toBeLessThan(session);
});

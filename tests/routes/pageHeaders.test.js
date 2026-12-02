'use strict';

/**
 * Every response says it may not be framed by another site. An answer that
 * depends on who is asking is uncacheable: on the private paths whatever their
 * letter case, and on any path once the visitor is signed in. The static files
 * are the same for everyone and keep their own caching.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const request = require('supertest');

const PUBLIC = path.join(__dirname, '../../public');
const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

// The header rules and the public static files, cut from server.js and
// installed in the order server.js registers them.
const STATIC_AT = src.indexOf('app.use(express.static("public", {');
const UPLOADS_AT = src.indexOf("app.use('/uploads', express.static('uploads', {");
const privateAt = src.indexOf('const PRIVATE_PATHS = ');
const privateRule = { at: privateAt, code: src.slice(privateAt, src.indexOf('\n});\n', privateAt) + 4) };
const frameSet = src.indexOf('res.setHeader("X-Frame-Options"');
const frameAt = src.lastIndexOf('app.use((req, res, next) => {', frameSet);
const frameRule = { at: frameAt, code: src.slice(frameAt, src.indexOf('\n});\n', frameSet) + 4) };
const staticFiles = {
  at: STATIC_AT,
  code: src.slice(STATIC_AT, src.indexOf('\n}));\n', STATIC_AT) + 5).replace('"public"', JSON.stringify(PUBLIC))
};
const parts = [privateRule, staticFiles];
// One block used to set both rules; it is installed once.
if (frameAt < privateRule.at || frameAt > privateRule.at + privateRule.code.length) parts.push(frameRule);
parts.sort((x, y) => x.at - y.at);
// eslint-disable-next-line no-new-func
const install = new Function('app', 'express', parts.map((p) => p.code).join('\n'));

function app() {
  const a = express();
  // What runs ahead of these rules in server.js: cors, then the session.
  a.use(cors({ origin: (origin, cb) => cb(null, true), credentials: true }));
  a.use(session({ secret: 'page-headers-test', resave: false, saveUninitialized: false }));
  a.post('/test/sign-in', (req, res) => { req.session.hr = { username: 'hr-test' }; res.json({ ok: true }); });
  install(a, express);
  a.get(/.*/, (req, res) => res.json({ ok: true })); // stands for any route
  return a;
}

async function signedIn() {
  const agent = request.agent(app());
  await agent.post('/test/sign-in').expect(200);
  return agent;
}

const PRIVATE = 'no-store, no-cache, must-revalidate, private';

test('the frame rule runs before the static files, the private rule after them', () => {
  expect(STATIC_AT).toBeGreaterThan(0);
  expect(frameAt).toBeGreaterThan(0);
  expect(frameAt).toBeLessThan(STATIC_AT);
  expect(UPLOADS_AT).toBeGreaterThan(STATIC_AT);
  expect(privateRule.at).toBeGreaterThan(UPLOADS_AT);
});

test.each(['/hr-portal.html', '/hr-deferrals.html', '/hr-proctor.html', '/hr-contractors.html', '/ten-admin.html', '/api/anything', '/'])(
  '%s cannot be framed by another site', async (p) => {
    const r = await request(app()).get(p);
    expect(r.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(r.headers['content-security-policy']).toBe("frame-ancestors 'self'");
  });

test.each(['/api/v2/x', '/API/v2/x', '/HR/stats', '/Coordinator/x', '/student-submissions/E1', '/all-submissions/d', '/chat/messages/r', '/notifications/x', '/student/coding-submissions/E1'])(
  '%s is not cacheable', async (p) => {
    const r = await request(app()).get(p);
    expect(r.headers['cache-control']).toBe(PRIVATE);
    expect(r.headers.vary).toMatch(/Cookie/);
  });

test('whatever a route answers a signed-in visitor is not cacheable, on any path', async () => {
  const agent = await signedIn();
  for (const p of ['/badges/catalog', '/learn', '/a-route-added-later']) {
    const r = await agent.get(p);
    expect(r.headers['cache-control']).toBe(PRIVATE);
    expect(r.headers.vary).toMatch(/Cookie/);
  }
  // Signed out, the same route's answer is the public one and is left alone.
  const out = await request(app()).get('/a-route-added-later');
  expect(out.headers['cache-control']).toBeUndefined();
});

test('the private rule adds Cookie to Vary and keeps Origin', async () => {
  const r = await request(app()).get('/api/v2/x').set('Origin', 'https://portal.example');
  expect(r.headers.vary).toMatch(/Origin/);
  expect(r.headers.vary).toMatch(/Cookie/);
});

test('public static files keep their caching, for everyone', async () => {
  // "/student-portal" begins with "student", one of the private paths.
  const css = fs.readdirSync(path.join(PUBLIC, 'student-portal', 'assets')).find((f) => f.endsWith('.css'));
  const portalCss = await request(app()).get('/student-portal/assets/' + css);
  expect(portalCss.status).toBe(200);
  expect(portalCss.headers['cache-control']).toBe('public, max-age=604800');

  const agent = await signedIn();
  const style = await agent.get('/style.css');
  expect(style.headers['cache-control']).toBe('public, max-age=604800');
  const page = await agent.get('/index.html');
  expect(page.headers['cache-control']).toBe('no-cache');
  expect(page.headers.pragma).toBeUndefined();
});

test('public pages keep their normal caching', async () => {
  const r = await request(app()).get('/index.html');
  expect(r.headers['cache-control']).not.toMatch(/no-store/);
});

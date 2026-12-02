'use strict';

/**
 * Every response says it may not be framed by another site, and private
 * responses are uncacheable whatever the letter case of their path.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const start = src.indexOf('const PRIVATE_PATHS = ');
const block = src.slice(start, src.indexOf('\n});\n', start) + 4);

// The middleware exactly as server.js runs it.
// eslint-disable-next-line no-new-func
const install = new Function('app', block + '\nreturn PRIVATE_PATHS;');

function app() {
  const a = express();
  install(a);
  a.use(express.static(path.join(__dirname, '../../public')));
  a.get(/.*/, (req, res) => res.json({ ok: true }));
  return a;
}

test('the middleware runs before the static pages are served', () => {
  expect(start).toBeGreaterThan(0);
  expect(start).toBeLessThan(src.indexOf('app.use(express.static("public", {'));
});

test.each(['/hr-portal.html', '/ten-admin.html', '/api/anything', '/'])('%s cannot be framed by another site', async (p) => {
  const r = await request(app()).get(p);
  expect(r.headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(r.headers['content-security-policy']).toBe("frame-ancestors 'self'");
});

test.each(['/api/v2/x', '/API/v2/x', '/HR/stats', '/Coordinator/x', '/student-submissions/E1', '/all-submissions/d', '/chat/messages/r', '/notifications/x', '/student/coding-submissions/E1'])(
  '%s is not cacheable', async (p) => {
    const r = await request(app()).get(p);
    expect(r.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, private');
    expect(r.headers.vary).toMatch(/Cookie/);
  });

test('public pages keep their normal caching', async () => {
  const r = await request(app()).get('/index.html');
  expect(r.headers['cache-control']).not.toMatch(/no-store/);
});

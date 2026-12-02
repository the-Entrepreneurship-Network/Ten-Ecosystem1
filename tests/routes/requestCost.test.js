'use strict';

/**
 * Two routes anyone can call that cost more than they should, from the
 * security review. Both run as server.js has them, lifted out of the file.
 *
 * - The /ten-admin URL cleanup stripped trailing quotes and brackets with
 *   /[...]+$/, whose time grows with the square of a long run of them that
 *   is followed by anything else. One request could hold the one Node process.
 * - /sitemap.xml read every page in public/ on every request.
 * - The logo route, tested against every GET, began with ".*": the same
 *   square-of-the-length cost on any long address.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

/** The source from `from` up to (not including) `until`, which must follow it. */
function between(from, until) {
  const start = source.indexOf(from);
  const end = source.indexOf(until, start);
  if (start === -1 || end === -1) throw new Error(`${from} not found in server.js`);
  return source.slice(start, end);
}

describe('the /ten-admin URL cleanup', () => {
  let middleware;
  // eslint-disable-next-line no-new-func
  new Function('app', between('// URL Cleanup middleware', "app.use('/api/admin-internal'"))({ use: (fn) => { middleware = fn; } });
  const run = (p) => {
    const out = { next: false, redirect: null };
    middleware({ path: p }, { redirect: (to) => { out.redirect = to; } }, () => { out.next = true; });
    return out;
  };

  it('still tidies a pasted address', () => {
    expect(run('/ten-admin/login")')).toEqual({ next: false, redirect: '/ten-admin/login' });
    expect(run("/ten-admin/dashboard'% ")).toEqual({ next: false, redirect: '/ten-admin/dashboard' });
    expect(run('/ten-admin/login')).toEqual({ next: true, redirect: null });
    expect(run('/other"')).toEqual({ next: true, redirect: null });
  });

  it('takes time in step with the length, however the path is built', () => {
    const t0 = process.hrtime.bigint();
    const out = run('/ten-admin/x' + '"'.repeat(60000) + 'a');
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    expect(out.next).toBe(true);
    expect(ms).toBeLessThan(250);
  });
});

describe('the logo route every GET request is tested against', () => {
  const pattern = eval(/app\.get\((\/[^\n]*?\/), \(req, res\) => \{\n\s*res\.setHeader\("Content-Type", "image\/jpeg"\)/.exec(source)[1]);

  it('still answers for the logo wherever it is asked for', () => {
    for (const p of ['/ten-logo.png', '/images/ten-logo.png', '/a/b/ten-logo.png']) expect([p, pattern.test(p)]).toEqual([p, true]);
    for (const p of ['/ten-logo.png/x', '/ten-logo.pngx', '/logo.png']) expect([p, pattern.test(p)]).toEqual([p, false]);
  });

  it('takes time in step with the length of the path', () => {
    const t0 = process.hrtime.bigint();
    pattern.test('/x' + 'b'.repeat(60000));
    expect(Number(process.hrtime.bigint() - t0) / 1e6).toBeLessThan(50);
  });
});

describe('/sitemap.xml', () => {
  it('is built once, then served from memory', async () => {
    const seo = require('../../utils/seo');
    const pages = jest.spyOn(seo, 'publicPages');
    let handler;
    const app = { get: (route, fn) => { if (route === '/sitemap.xml') handler = fn; } };
    const local = (m) => require(path.join(root, m));
    // eslint-disable-next-line no-new-func
    new Function('app', 'mongoose', 'require', between('const SITEMAP_TTL_MS', '\n/*\n * The hackathon page with each dated'))(app, { connection: { readyState: 0 } }, local);
    const res = () => { const r = { type: () => r, send: (b) => { r.body = b; return r; } }; return r; };
    const first = res();
    const second = res();
    await handler({}, first);
    await handler({}, second);
    expect(pages).toHaveBeenCalledTimes(1);
    expect(second.body).toBe(first.body);
    expect(first.body).toContain('<urlset');
    pages.mockRestore();
  });
});

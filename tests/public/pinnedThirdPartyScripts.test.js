'use strict';

/**
 * Third-party code in the portal's pages is an exact, known file.
 *
 * The pages used to load `sweetalert2@11`, `lucide@latest` and the bare
 * Tailwind Play CDN. Those names are resolved by the CDN on every request, so
 * whatever it served that day ran inside signed-in HR, coordinator and student
 * pages with their session. A new upstream release, or a compromised one,
 * would have shipped to every staff browser without a commit here.
 *
 * The libraries whose npm package ships the exact file the pages used are now
 * served from public/vendor/<package>@<version>/, byte-for-byte the published
 * file. What is still on a CDN must name an exact version, so the file cannot
 * change under a page that did not change.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '../..');
const PUBLIC = path.join(root, 'public');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.html?$/i.test(e.name)) out.push(full);
  }
  return out;
}

/* Every page the site serves, plus the SPA templates a `vite build` copies. */
const PAGES = walk(PUBLIC).concat(
  ['hackathon-portal-app', 'job-portal-app', 'resume-portal-app', 'student-portal-app']
    .map((d) => path.join(root, d, 'index.html'))
    .filter((f) => fs.existsSync(f))
);
const rel = (f) => path.relative(root, f);

function scriptSrcs(html) {
  const out = [];
  const re = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out;
}

const CDN_URL = /https?:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.tailwindcss\.com)[^\s"'`<>)]*/gi;
const VERSION = String.raw`\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?`;
/* The only ways a CDN URL may name a file: an exact version, in each CDN's own syntax. */
const EXACT = [
  new RegExp(String.raw`^https://cdn\.jsdelivr\.net/npm/(?:@[^/@]+/)?[^/@]+@${VERSION}(?:/|$)`),
  new RegExp(String.raw`^https://unpkg\.com/(?:@[^/@]+/)?[^/@]+@${VERSION}(?:/|$)`),
  new RegExp(String.raw`^https://cdnjs\.cloudflare\.com/ajax/libs/[^/]+/${VERSION}/`),
  new RegExp(String.raw`^https://cdn\.tailwindcss\.com/${VERSION}$`),
];
const isExact = (url) => EXACT.some((re) => re.test(url));

/*
 * The self-hosted copies: the exact file from the npm tarball, recorded when it
 * was copied. Tarball integrity, as the registry publishes it:
 *   sweetalert2@11.26.26  sha512-ihhDJ/0wA+jpuakxnD5CTBzhos96NVSnt7iHoIS6IaqHFwkQNQ2Q4BJwXeHARfsCvhVH4o1GMm80LZRWN9ST6g==  (dist/sweetalert2.all.min.js)
 *   lucide@1.74.0         sha512-jFklpbqbUN+lZtOVHojkJ+AL5AHF9F6ShtedFIcmEsdDATVzdxlHYnTRZu4aexmJ8DrrneXaDJpaRTxlrclMJQ==  (dist/umd/lucide.min.js)
 *   gsap@3.12.2           sha512-EkYnpG8qHgYBFAwsgsGEqvT1WUidX0tt/ijepx7z8EUJHElykg91RvW1XbkT59T0gZzzszOpjQv7SE41XuIXyQ==  (dist/gsap.min.js)
 *   jspdf@2.5.1           sha512-hXObxz7ZqoyhxET78+XR34Xu2qFGrJJ2I2bE5w4SM8eFaFEkW2xcGRVUss360fYelwRSid/jT078kbNvmoW0QA==  (dist/jspdf.umd.min.js)
 * A new version goes in a new folder with its own hash here; a file that
 * changes in place is not the file that was reviewed.
 */
const VENDORED = {
  'sweetalert2@11.26.26/sweetalert2.all.min.js': '69b14d2b66bed32148742a10dad05301ea0b227798a85b596393dc7f66fc43c0',
  'lucide@1.74.0/lucide.min.js': '9bf4a35896b9386cc674c668bea0c895adf02dbb3d58415c2313bf490a526622',
  'gsap@3.12.2/gsap.min.js': 'efc85c7eb141819717cda0033484a84b1c890d13b02e355a2fec79d424b20e7a',
  'jspdf@2.5.1/jspdf.umd.min.js': '98ccf17aa10c20bb1301762618fcc9b6ab3a4e7f26b6071d64d0b41154df3875',
};
const SELF_HOSTED = ['sweetalert2', 'lucide', 'gsap', 'jspdf'];

describe('third-party scripts in the pages', () => {
  it('finds the pages it is meant to check', () => {
    expect(PAGES.length).toBeGreaterThan(50);
    expect(PAGES.map(rel)).toEqual(expect.arrayContaining(['public/hr-portal.html', 'public/student-dashboard.html']));
  });

  it('loads every external script by an exact version', () => {
    const floating = [];
    for (const f of PAGES) {
      for (const src of scriptSrcs(fs.readFileSync(f, 'utf8'))) {
        if (!/^(https?:)?\/\//i.test(src)) continue; // same-origin
        if (!isExact(src)) floating.push(`${rel(f)}: ${src}`);
      }
    }
    expect(floating).toEqual([]);
  });

  /* Also inside inline code, e.g. a module imported at runtime. */
  it('names an exact version in every CDN address a page uses', () => {
    const floating = [];
    for (const f of PAGES) {
      for (const url of fs.readFileSync(f, 'utf8').match(CDN_URL) || []) {
        if (!isExact(url)) floating.push(`${rel(f)}: ${url}`);
      }
    }
    expect(floating).toEqual([]);
  });

  it('no longer fetches the self-hosted libraries from any CDN', () => {
    const hits = [];
    for (const f of PAGES) {
      for (const url of fs.readFileSync(f, 'utf8').match(CDN_URL) || []) {
        if (SELF_HOSTED.some((lib) => new RegExp(String.raw`[/@]${lib}(?:[@/]|$)`, 'i').test(url))) hits.push(`${rel(f)}: ${url}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('points every /vendor/ script at a file that is there', () => {
    const missing = [];
    let count = 0;
    for (const f of PAGES) {
      for (const src of scriptSrcs(fs.readFileSync(f, 'utf8'))) {
        if (!src.startsWith('/vendor/')) continue;
        count += 1;
        if (!fs.existsSync(path.join(PUBLIC, src))) missing.push(`${rel(f)}: ${src}`);
      }
    }
    expect(missing).toEqual([]);
    expect(count).toBeGreaterThanOrEqual(32); // 25 sweetalert2 + 3 lucide + 3 gsap + 1 jspdf
  });

  it('pins the Tailwind Play CDN to one version on every page that still uses it', () => {
    const versions = new Set();
    for (const f of PAGES) {
      for (const src of scriptSrcs(fs.readFileSync(f, 'utf8'))) {
        const m = /^https:\/\/cdn\.tailwindcss\.com(\/[^?#]*)?/.exec(src);
        if (m) versions.add(m[1] || '(none)');
      }
    }
    expect([...versions]).toEqual(['/3.4.17']);
  });
});

describe('the self-hosted copies', () => {
  it.each(Object.entries(VENDORED))('%s is the published file, unchanged', (file, sha256) => {
    const full = path.join(PUBLIC, 'vendor', file);
    expect(fs.existsSync(full)).toBe(true);
    expect(crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')).toBe(sha256);
  });

  it('keeps each library\'s licence next to it', () => {
    for (const dir of ['sweetalert2@11.26.26', 'lucide@1.74.0', 'jspdf@2.5.1']) {
      expect(fs.existsSync(path.join(PUBLIC, 'vendor', dir, 'LICENSE'))).toBe(true);
    }
    /* GSAP ships no licence file; its terms are in the file's own banner. */
    expect(fs.readFileSync(path.join(PUBLIC, 'vendor/gsap@3.12.2/gsap.min.js'), 'utf8').slice(0, 400)).toMatch(/@license/);
  });
});

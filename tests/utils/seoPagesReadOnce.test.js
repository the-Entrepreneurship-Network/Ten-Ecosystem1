'use strict';

/**
 * The public page list is read from disk once, then served from memory.
 *
 * /sitemap.xml is public, and anyone can ask for it as often as they like.
 * Building it read and regex-scanned every page in public/ (73 files, about
 * 3 MB) synchronously, on the one Node process. server.js keeps the finished
 * XML for ten minutes (tests/routes/requestCost.test.js); the page list it is
 * built from now comes from memory as well, so a rebuild, or several requests
 * arriving together while the XML is being rebuilt, read no files. The pages
 * change only with a deploy, which restarts the app.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

/** Calls to read or stat a file under `dir`, while `fn` runs. */
function fileTouches(dir, fn) {
  const read = jest.spyOn(fs, 'readFileSync');
  const stat = jest.spyOn(fs, 'statSync');
  try {
    fn();
    return [...read.mock.calls, ...stat.mock.calls].filter(([p]) => String(p).startsWith(dir)).length;
  } finally {
    read.mockRestore();
    stat.mockRestore();
  }
}

describe('seo.publicPages()', () => {
  let seo;
  beforeEach(() => {
    jest.isolateModules(() => { seo = require('../../utils/seo'); });
  });

  it('reads the pages once, however often it is asked, and answers the same every time', () => {
    let first;
    const firstTouches = fileTouches(seo.PUBLIC_DIR, () => { first = seo.publicPages(); });
    expect(firstTouches).toBeGreaterThan(20); // one read per page file, one stat per public page

    let later;
    const laterTouches = fileTouches(seo.PUBLIC_DIR, () => {
      for (let i = 0; i < 5; i++) later = seo.publicPages();
    });
    expect(laterTouches).toBe(0);
    expect(later).toEqual(first);
    expect(seo.sitemapXml(later)).toBe(seo.sitemapXml(first));

    // A caller changing its copy changes nobody else's.
    later[0].url = 'changed';
    later[0].lastmod.setUTCFullYear(1999);
    expect(seo.publicPages()).toEqual(first);
  });

  it('keeps each directory apart, and reads each one once', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-pages-'));
    try {
      fs.writeFileSync(path.join(dir, 'a.html'), `<head><link rel="canonical" href="${seo.SITE}/a"></head>`);
      fs.writeFileSync(path.join(dir, 'b.html'), `<head><link rel="canonical" href="${seo.SITE}/b"><meta name="robots" content="noindex"></head>`);
      let pages;
      expect(fileTouches(dir, () => { pages = seo.publicPages(dir); })).toBe(3);
      expect(pages.map((p) => p.url)).toEqual([`${seo.SITE}/a`]);
      expect(fileTouches(dir, () => { pages = seo.publicPages(dir); })).toBe(0);
      expect(pages.map((p) => p.url)).toEqual([`${seo.SITE}/a`]);
      expect(seo.publicPages().map((p) => p.url)).not.toContain(`${seo.SITE}/a`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

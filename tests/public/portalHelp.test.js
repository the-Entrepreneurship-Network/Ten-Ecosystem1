'use strict';

/**
 * The ⓘ on every card, the first-sign-in tour and the Help list.
 *
 * Each portal's words live in public/js/help/<portal>.js and point at cards by
 * CSS selector. A selector that stops matching leaves that card without its ⓘ
 * and nobody notices, so every id, class and attribute value a selector names
 * must still be in the page (or the scripts that draw its cards).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const PORTALS = {
  student: { page: 'public/student-dashboard.html', also: ['public/ten-extras.js', 'public/ten-extras2.js', 'public/chat-widget.js', 'public/notify-orb.js'] },
  coordinator: { page: 'public/coordinator-dashboard.html', also: ['public/chat-widget.js', 'public/notify-orb.js'] },
  hr: { page: 'public/hr-portal.html', also: ['public/chat-widget.js', 'public/notify-orb.js', 'public/ten-extras.js'] },
  admin: { page: 'public/ten-admin.html', also: ['public/notify-orb.js', 'public/mobile-nav.js'] }
};
// The admin console's Internship Tracker arrives with its own pull request;
// until then its menu entry is simply not listed.
const LATER = new Set(['trackerHost', "showSection('tracker')"]);

function load(portal) {
  let cfg = null;
  vm.runInNewContext(read(`public/js/help/${portal}.js`), { TenHelp: { init: (c) => { cfg = c; } } });
  return cfg;
}

/** The ids, classes and attribute values a selector names. */
function tokens(sel) {
  const out = [];
  const rest = sel.replace(/\[[\w-]+[*^$|~]?=(["'])(.*?)\1\]/g, (_, q, v) => { out.push(v); return ' '; });
  rest.replace(/#([A-Za-z][\w-]*)/g, (_, id) => out.push(id));
  rest.replace(/\.([A-Za-z][\w-]*)/g, (_, c) => out.push(c));
  return out;
}

describe.each(Object.keys(PORTALS))('%s help', (portal) => {
  const cfg = load(portal);
  const { page, also } = PORTALS[portal];
  const html = read(page);
  const src = [page, ...also].map(read).join('\n');

  it('is loaded by the page, engine first', () => {
    const a = html.indexOf('<script src="/js/portal-help.js" defer></script>');
    const b = html.indexOf(`<script src="/js/help/${portal}.js" defer></script>`);
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
  });

  it('explains every card: a title, why it is there and what you do', () => {
    expect(cfg.items.length).toBeGreaterThan(15);
    for (const it of cfg.items) {
      expect(typeof it.title).toBe('string');
      expect(it.title.trim()).not.toBe('');
      expect(it.why.trim().length).toBeGreaterThan(15);
      expect(it.you.trim().length).toBeGreaterThan(10);
      expect(it.why.length + it.you.length).toBeLessThan(420); // short enough to read on a phone
      (it.how || []).forEach((step) => expect(step.length).toBeLessThan(160));
    }
    const sels = cfg.items.map((it) => it.sel);
    expect(new Set(sels).size).toBe(sels.length);
  });

  it('points only at things the page has', () => {
    const missing = [];
    for (const it of cfg.items) {
      for (const sel of [it.sel, it.box].filter(Boolean)) {
        for (const t of tokens(sel)) if (!LATER.has(t) && !src.includes(t)) missing.push(`${it.title}: ${t}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('has a short first-sign-in tour, and knows whose it is and when to start', () => {
    expect(cfg.tour.length).toBeGreaterThanOrEqual(5);
    expect(cfg.tour.length).toBeLessThanOrEqual(12);
    cfg.tour.forEach((s) => {
      expect(s.text.trim().length).toBeGreaterThan(10);
      tokens(s.sel).forEach((t) => expect(src.includes(t)).toBe(true));
    });
    expect(typeof cfg.user).toBe('function');
    expect(typeof cfg.ready).toBe('function');
    expect(cfg.portal).toBe(portal);
  });
});

'use strict';

/**
 * The home page links to every /internships/<slug> page in plain HTML
 * (routes/internships.js draws one page per selectable domain), so each is one
 * step from the home page. The list in public/index.html is written by hand,
 * so this keeps it equal to config/domains.js: no missing page, no dead link.
 */
const fs = require('fs');
const path = require('path');
const pages = require('../../routes/internships');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'index.html'), 'utf8');
const linked = [...new Set([...html.matchAll(/href="\/internships\/([a-z0-9-]+)"/g)].map((m) => m[1]))];
const offered = pages.offered().map((d) => pages.slugOf(d.name));

test('every domain page offered is linked from the home page', () => {
    expect(offered.filter((s) => !linked.includes(s))).toEqual([]);
});

test('every /internships/ link on the home page is a page that exists', () => {
    expect(linked.filter((s) => !offered.includes(s))).toEqual([]);
});

test('the home page links to the blog', () => {
    expect(html).toContain('href="/blog"');
});

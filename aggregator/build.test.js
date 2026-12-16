'use strict';

/**
 * The aggregator's build (aggregator/build.js), run as Cloudflare Pages runs it,
 * into a temporary folder. It checks what would otherwise break silently: a link
 * to a page that was not written, a sign-up the portal cannot credit to the
 * aggregator, a domain the registration form cannot tick, a draft company made
 * public, or a page that is noindex but still in the sitemap.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build } = require('./build');
const { SIGNUP_REF } = require('../utils/signupRef');
const { DOMAINS, SELECTABLE_DOMAIN_NAMES } = require('../config/domains');
const { VENTURES } = require('../config/ventures');
const COMPANIES = require('./companies.json');

const SITE = 'https://aggregator.example.test';
const PORTAL = 'https://virtualinternships.entrepreneurshipnetwork.net';
const unescape = (s) => s.replace(/&amp;/g, '&');

function files(dir, base = dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
        ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name))]));
}

let out;
let pages;
beforeAll(() => {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'aggregator-'));
    build(out, SITE);
    pages = Object.fromEntries(files(out).filter((f) => f.endsWith('.html')).map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
});
afterAll(() => fs.rmSync(out, { recursive: true, force: true }));

test('one internship per domain a new intern can choose, and one per venture, each with its page', () => {
    const listed = Object.keys(pages).filter((f) => f.startsWith(`internships${path.sep}`));
    expect(listed).toHaveLength(DOMAINS.filter((d) => d.selectable).length + VENTURES.length);
    expect(pages['internships.html'].match(/<li class="card"/g)).toHaveLength(listed.length);
});

test('every link inside the site leads to a page or file that was built', () => {
    const missing = [];
    for (const [file, html] of Object.entries(pages)) {
        for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
            const p = unescape(url).split(/[?#]/)[0].replace(/\/$/, '') || '/index';
            if (![p, `${p}.html`].some((f) => fs.existsSync(path.join(out, f)))) missing.push(`${file} → ${url}`);
        }
    }
    expect(missing).toEqual([]);
});

test('every way into the portal carries a ref it will record, and every Apply ticks a real domain', () => {
    const links = Object.values(pages).flatMap((html) => [...html.matchAll(/href="(https:\/\/virtualinternships[^"]*)"/g)].map((m) => new URL(unescape(m[1]))));
    const register = links.filter((u) => u.pathname === '/register.html');
    expect(register.length).toBeGreaterThan(0);
    for (const u of links) {
        expect(u.origin).toBe(PORTAL);
        if (u.pathname === '/register.html' || u.pathname === '/') expect(u.searchParams.has('ref')).toBe(true);
        if (u.searchParams.has('ref')) {
            expect(u.searchParams.get('ref')).toMatch(SIGNUP_REF);
            expect(u.searchParams.get('ref')).toMatch(/^agg(-|$)/);
        }
    }
    for (const u of register) {
        expect(u.searchParams.get('role')).toBe('student');
        expect(SELECTABLE_DOMAIN_NAMES).toContain(u.searchParams.get('domain'));
    }
});

test('an upcoming company stays a draft until it has an internship', () => {
    const page = (c) => `companies${path.sep}${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    const ventures = new Set(VENTURES.map((v) => v.name));
    for (const c of COMPANIES) {
        const shown = c.status !== 'upcoming' || ventures.has(c.name);
        expect([c.name, Boolean(pages[page(c)])]).toEqual([c.name, shown]);
    }
    expect(pages[page({ name: 'TEN Book Engine' })]).toContain('Project Intern');
});

test('the sitemap lists exactly the pages that may be indexed', () => {
    const inSitemap = [...fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const indexable = Object.entries(pages).filter(([, html]) => !/<meta name="robots" content="noindex">/.test(html))
        .map(([, html]) => html.match(/<link rel="canonical" href="([^"]+)">/)[1]);
    expect(inSitemap.sort()).toEqual(indexable.sort());
    expect(inSitemap).toContain(`${SITE}/`);
    expect(inSitemap.every((u) => u.startsWith(SITE))).toBe(true);
});

test('without SITE_URL, as on a preview, nothing can be indexed', () => {
    const preview = fs.mkdtempSync(path.join(os.tmpdir(), 'aggregator-preview-'));
    try {
        build(preview, '');
        const html = files(preview).filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(path.join(preview, f), 'utf8'));
        expect(html.every((h) => h.includes('<meta name="robots" content="noindex">'))).toBe(true);
        expect(fs.readFileSync(path.join(preview, 'robots.txt'), 'utf8')).toContain('Disallow: /');
    } finally {
        fs.rmSync(preview, { recursive: true, force: true });
    }
});

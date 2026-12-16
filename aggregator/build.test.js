'use strict';

/**
 * The aggregator's build (aggregator/build.js), run as Cloudflare Pages runs it,
 * into a temporary folder. It checks what would otherwise break silently: a link
 * to a page that was not written, a sign-up the portal cannot credit to the
 * aggregator, a domain the registration form cannot tick, a draft company made
 * public, or a page that is noindex but still in the sitemap. Then the same with
 * rows from the admin sheet, as docs/aggregator-admin.md describes them.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, parseCsv, records } = require('./build');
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

const htmlIn = (dir) => Object.fromEntries(files(dir).filter((f) => f.endsWith('.html')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

/** Links inside the site that lead to no page or file. */
function brokenLinks(dir, built) {
    const missing = [];
    for (const [file, html] of Object.entries(built)) {
        for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
            const p = unescape(url).split(/[?#]/)[0].replace(/\/$/, '') || '/index';
            if (![p, `${p}.html`].some((f) => fs.existsSync(path.join(dir, f)))) missing.push(`${file} → ${url}`);
        }
    }
    return missing;
}

/** Every link into the portal carries a ref it records, and every Apply ticks a real domain. */
function expectPortalLinksTracked(built) {
    const links = Object.values(built).flatMap((html) => [...html.matchAll(/href="(https:\/\/virtualinternships[^"]*)"/g)].map((m) => new URL(unescape(m[1]))));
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
}

let out;
let pages;
beforeAll(() => {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'aggregator-'));
    build(out, SITE);
    pages = htmlIn(out);
});
afterAll(() => fs.rmSync(out, { recursive: true, force: true }));

test('one internship per domain a new intern can choose, and one per venture, each with its page', () => {
    const listed = Object.keys(pages).filter((f) => f.startsWith(`internships${path.sep}`));
    expect(listed).toHaveLength(DOMAINS.filter((d) => d.selectable).length + VENTURES.length);
    expect(pages['internships.html'].match(/<li class="card"/g)).toHaveLength(listed.length);
});

test('every link inside the site leads to a page or file that was built', () => {
    expect(brokenLinks(out, pages)).toEqual([]);
});

test('every way into the portal carries a ref it will record, and every Apply ticks a real domain', () => {
    expectPortalLinksTracked(pages);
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

test('a CSV field can hold commas, quotes and line breaks, as Google Sheets writes them', () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\n1,,3\n')).toEqual([['a', 'b, c', 'say "hi"\nthere'], ['1', '', '3']]);
    expect(parseCsv('x')).toEqual([['x']]);
});

test('a tab without the sheet\'s columns fails the build, so a sign-in page never empties the site', () => {
    expect(() => records('<!DOCTYPE html><html>Sign in</html>', 'Internships')).toThrow(/no status, company, title, domain and description columns$/);
    expect(records('Name,LinkedIn\n\n Acme ,\n', 'Companies')).toEqual([{ name: 'Acme', linkedin: '', rowNumber: 3 }]);
});

describe('with the admin sheet', () => {
    const internships = `Status,Company,Title,Domain,Industry,Description,Responsibilities,Skills,Location,Duration,Stipend,Eligibility,Openings,Deadline,Featured
Published,TEN Marketing,Influencer Campaign Intern,Business Development,Marketing,"Plan influencer campaigns for TEN Marketing's clients.
Report what each campaign brought in.","Shortlist creators for a brief
Draft the outreach, with ""a clear ask""","Outreach, Research, Spreadsheets",Hybrid (Pune),3 months,"₹5,000 a month",Final-year students,4,2026-12-31,TRUE
Draft,TEN Marketing,Draft Intern,Business Development,,Not ready yet.,,,,,,,,,
Published,TEN Marketing,Closed Intern,Business Development,,It closed yesterday.,,,,,,,,2026-12-15,
Published,TEN Marketing,Last Day Intern,Business Development,,Today is its last day.,,,,,,,,2026-12-16,
Published,Nobody Co,Ghost Intern,HR,,No such company.,,,,,,,,,
Published,TEN Marketing,Painter Intern,Painting,,No such domain.,,,,,,,,,
Published,TEN Marketing,Indian Date Intern,HR,,A date the build cannot read.,,,,,,,,31/12/2026,
Published,TEN,Python Development Intern,Python Development,,The address of the portal's own.,,,,,,,,,
Published,Acme Labs,Research Intern On A Long Project With A Very Long Title,data science,,A company the sheet adds.,,,,,,,,,
Published,TEN Healthcare,Health Data Intern,Data Science,,Clean and chart health data.,,,,,,,,,
`;
    const companies = `Name,Status,Industry,Description,Website,LinkedIn
Acme Labs,Active,Research,A research lab the sheet adds.,https://acme.example.com,
TEN Marketing,,,,,https://www.linkedin.com/company/ten-marketing-example
TEN Investing,Hidden,,,,
TEN Art,,,,,http://not-https.example.com
`;
    const page = (slug) => sheetPages[`internships${path.sep}${slug}.html`];
    let sheetOut;
    let sheetPages;
    let result;
    beforeAll(() => {
        sheetOut = fs.mkdtempSync(path.join(os.tmpdir(), 'aggregator-sheet-'));
        const sheet = { internships: records(internships, 'Internships'), companies: records(companies, 'Companies') };
        result = build(sheetOut, SITE, { sheet, now: Date.parse('2026-12-16T12:00:00+05:30') });
        sheetPages = htmlIn(sheetOut);
    });
    afterAll(() => fs.rmSync(sheetOut, { recursive: true, force: true }));

    test('a Published row becomes an internship page with what its row says', () => {
        const html = page('influencer-campaign-intern-ten-marketing');
        for (const said of ['Hybrid (Pune)', '₹5,000 a month', '31 December 2026', '<dt>Openings</dt><dd>4</dd>', 'Final-year students',
            'Report what each campaign brought in.', 'Shortlist creators for a brief', '&quot;a clear ask&quot;', '<li>Spreadsheets</li>', 'badge-feat']) {
            expect(html).toContain(said);
        }
        expect(html).toContain('register.html?role=student&amp;domain=Business%20Development');
    });

    test('a featured internship comes first, on the home page and in the list', () => {
        for (const f of ['index.html', 'internships.html']) {
            expect(sheetPages[f].match(/<li class="card"[\s\S]*?<\/li>/)[0]).toContain('Influencer Campaign Intern');
        }
    });

    test('a draft, or a row past its deadline, is not on the site; the last day still is', () => {
        expect(page('draft-intern-ten-marketing')).toBeUndefined();
        expect(page('closed-intern-ten-marketing')).toBeUndefined();
        expect(page('last-day-intern-ten-marketing')).toContain('16 December 2026');
    });

    test('a row the site cannot show is left out, and the build says which row and why', () => {
        expect(result.problems).toEqual(expect.arrayContaining([
            'Internships row 6 is not on the site: no company is called "Nobody Co"',
            'Internships row 7 is not on the site: "Painting" is not a domain on the registration form',
            'Internships row 8 is not on the site: its deadline "31/12/2026" is not a date written like 2026-12-31',
            'Internships row 9 is not on the site: another internship already has its address, /internships/python-development-intern-ten',
            'Companies row 5: its linkedin "http://not-https.example.com" does not start with https://, so it is left out'
        ]));
        expect(result.problems).toHaveLength(5);
        expect(page('python-development-intern-ten')).not.toContain('The address of the portal');
    });

    test('the Companies tab adds a company, edits one, and hides one with its internships', () => {
        expect(sheetPages[`companies${path.sep}acme-labs.html`]).toContain('Research Intern On A Long Project');
        expect(sheetPages[`companies${path.sep}ten-marketing.html`]).toContain('https://www.linkedin.com/company/ten-marketing-example');
        expect(sheetPages[`companies${path.sep}ten-investing.html`]).toBeUndefined();
        expect(page('project-intern-ten-investing')).toBeUndefined();
        expect(sheetPages[`companies${path.sep}ten-art.html`]).not.toContain('not-https');
        // An upcoming company shows once it has an internship.
        expect(sheetPages[`companies${path.sep}ten-healthcare.html`]).toContain('Health Data Intern');
    });

    test('every link still works, and every Apply still carries a ref the portal records', () => {
        expect(brokenLinks(sheetOut, sheetPages)).toEqual([]);
        expectPortalLinksTracked(sheetPages);
    });
});

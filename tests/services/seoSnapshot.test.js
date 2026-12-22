'use strict';

/**
 * The SEO agent's weekly numbers (services/seoSnapshot.js): what is kept from
 * Google's answers, the dates asked for, the lock on the route, and the
 * one-time Search Console sign-in sharing the help desk's.
 */
const fs = require('fs');
const path = require('path');
const seo = require('../../services/seoSnapshot');

const read = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

test('asks for the last 7 days Search Console has data for', () => {
    expect(seo.rangeFor(new Date('2026-11-30T10:00:00Z'))).toEqual({ start: '2026-11-21', end: '2026-11-27' });
});

test('keeps totals, queries and pages from the searchAnalytics answers', () => {
    const sc = seo.searchConsoleOf(
        { rows: [{ clicks: 12, impressions: 340, ctr: 0.035294, position: 18.4321 }] },
        { rows: [{ keys: ['virtual internship with certificate'], clicks: 5, impressions: 90, ctr: 0.0555, position: 11.04 }] },
        { rows: [{ keys: ['https://virtualinternships.entrepreneurshipnetwork.net/'], clicks: 9, impressions: 200, ctr: 0.045, position: 9.5 }] });
    expect(sc.totals).toEqual({ clicks: 12, impressions: 340, ctr: 0.0353, position: 18.4 });
    expect(sc.queries[0]).toEqual({ query: 'virtual internship with certificate', clicks: 5, impressions: 90, ctr: 0.0555, position: 11 });
    expect(sc.pages[0].page).toBe('https://virtualinternships.entrepreneurshipnetwork.net/');
    // A new site: Google answers with no rows at all.
    expect(seo.searchConsoleOf({}, {}, {})).toEqual({ totals: { clicks: 0, impressions: 0, ctr: 0, position: null }, queries: [], pages: [] });
});

test('keeps the lab and real-visitor speeds from a PageSpeed answer', () => {
    const url = 'https://virtualinternships.entrepreneurshipnetwork.net/domains';
    const psi = {
        lighthouseResult: {
            categories: { performance: { score: 0.87 } },
            audits: {
                'largest-contentful-paint': { numericValue: 2456.7 },
                'cumulative-layout-shift': { numericValue: 0.01234 },
                'total-blocking-time': { numericValue: 180.2 }
            }
        },
        loadingExperience: {
            overall_category: 'AVERAGE',
            metrics: {
                LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2900 },
                INTERACTION_TO_NEXT_PAINT: { percentile: 210 },
                CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5 }
            }
        }
    };
    expect(seo.speedOf(url, psi)).toEqual({
        url, score: 87,
        lab: { lcpMs: 2457, cls: 0.012, tbtMs: 180 },
        field: { lcpMs: 2900, inpMs: 210, cls: 0.05, overall: 'AVERAGE' }
    });
    // Too few visitors for Google's field data: the lab run alone.
    expect(seo.speedOf(url, { lighthouseResult: psi.lighthouseResult }).field).toBeNull();
});

test('measures every page the sitemap lists', () => {
    const urls = seo.urls();
    expect(urls).toContain('https://virtualinternships.entrepreneurshipnetwork.net/');
    expect(urls).toContain('https://virtualinternships.entrepreneurshipnetwork.net/internships/data-science');
    // Closed to new sign-ups: its address moves to Software Engineering, so it is not a page to measure.
    expect(urls).not.toContain('https://virtualinternships.entrepreneurshipnetwork.net/internships/web-development');
});

test('the weekly numbers open only with the sign-up report\'s key or a Growth OS session', () => {
    expect(read('routes/growth.js')).toContain("api.get('/seo-weekly', sourcesKeyOr(requireGrowthAPI),");
});

test('the Search Console sign-in reuses the mailbox\'s steps with its own client, as growth@, asks only to read, and saves its own token', () => {
    const script = read('scripts/connect-search-console.js');
    const { SCOPE, ACCOUNT } = require('../../scripts/connect-search-console');
    expect(SCOPE).toBe('https://www.googleapis.com/auth/webmasters.readonly');
    // growth@ was added to the Search Console property; complaints@ stays the mailbox's.
    expect(ACCOUNT).toBe('growth@entrepreneurshipnetwork.net');
    expect(script).toContain("authorize(SCOPE, ACCOUNT, 'SEARCH_CONSOLE')");
    expect(read('scripts/connect-support-mailbox.js')).toContain('const tokens = await authorize(SCOPE);');
    expect(script).toContain("require('./connect-support-mailbox')");
    expect(script).toContain("saveToEnv('SEARCH_CONSOLE_REFRESH_TOKEN', tokens.refresh_token)");
    expect(script).not.toMatch(/console\.log\([^)]*refresh_token/);
    expect(typeof require('../../scripts/connect-support-mailbox').authorize).toBe('function');
});

test('the weekly job counts as connected only with Search Console\'s own client and token', () => {
    const keep = { ...process.env };
    try {
        Object.assign(process.env, { SUPPORT_GMAIL_CLIENT_ID: 'a', SUPPORT_GMAIL_CLIENT_SECRET: 'b', SEARCH_CONSOLE_REFRESH_TOKEN: 'c' });
        delete process.env.SEARCH_CONSOLE_CLIENT_ID;
        delete process.env.SEARCH_CONSOLE_CLIENT_SECRET;
        expect(seo.configured()).toBe(false);   // the help desk's client is not this one
        Object.assign(process.env, { SEARCH_CONSOLE_CLIENT_ID: 'd', SEARCH_CONSOLE_CLIENT_SECRET: 'e' });
        expect(seo.configured()).toBe(true);
    } finally {
        process.env = keep;
    }
});

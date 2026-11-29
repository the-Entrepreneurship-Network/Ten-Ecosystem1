'use strict';

/**
 * Google's numbers for the SEO agent, once a week (SEO Step 3).
 *
 *   Search Console: what people searched before they saw the site, with
 *     clicks, impressions, click rate and average position, for the last 7
 *     days Google has data for (it runs about two days behind).
 *   PageSpeed Insights: how fast each page in the sitemap loads on a phone.
 *
 * Plain https, as services/supportDesk/gmail.js does: a few REST calls do not
 * justify a Google SDK. Search Console access is a refresh token made once
 * with scripts/connect-search-console.js on its own OAuth client
 * (SEARCH_CONSOLE_CLIENT_ID / _SECRET, in growth@'s Cloud project). PageSpeed needs no sign-in;
 * PAGESPEED_API_KEY only raises Google's allowance.
 *
 * Each source fails on its own: a week without Search Console still has its
 * page speeds, and says why the rest is missing. Errors carry the status and
 * Google's message, never a URL that held the key.
 */
const https = require('https');
const querystring = require('querystring');

const SITE_URL = 'https://virtualinternships.entrepreneurshipnetwork.net/';
const env = (key) => String(process.env[key] || '').trim();

function configured() {
    return !!(env('SEARCH_CONSOLE_CLIENT_ID') && env('SEARCH_CONSOLE_CLIENT_SECRET') && env('SEARCH_CONSOLE_REFRESH_TOKEN'));
}

function request(host, path, { method = 'GET', headers = {}, body, timeout = 30000 } = {}) {
    return new Promise((resolve, reject) => {
        const req = https.request({ host, path, method, headers, timeout }, (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => { text += chunk; });
            res.on('end', () => {
                let json = null;
                try { json = text ? JSON.parse(text) : {}; } catch (_) { /* not JSON */ }
                if (res.statusCode >= 200 && res.statusCode < 300 && json) return resolve(json);
                const why = (json && (json.error_description || (json.error && (json.error.message || json.error)))) || text.slice(0, 160);
                reject(new Error(`${host} ${path.split('?')[0]}: ${res.statusCode} ${why}`));
            });
        });
        req.on('timeout', () => req.destroy(new Error(`${host} timed out`)));
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

let token = null;

async function accessToken() {
    if (token && token.expiresAt - 60000 > Date.now()) return token.value;
    const body = querystring.stringify({
        client_id: env('SEARCH_CONSOLE_CLIENT_ID'),
        client_secret: env('SEARCH_CONSOLE_CLIENT_SECRET'),
        refresh_token: env('SEARCH_CONSOLE_REFRESH_TOKEN'),
        grant_type: 'refresh_token'
    });
    const json = await request('oauth2.googleapis.com', '/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
        body
    });
    token = { value: json.access_token, expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000 };
    return token.value;
}

const day = (d) => d.toISOString().slice(0, 10);

/** The last 7 days Search Console has data for: ending 3 days ago. */
function rangeFor(now = new Date()) {
    const end = new Date(now.getTime() - 3 * 864e5);
    return { start: day(new Date(end.getTime() - 6 * 864e5)), end: day(end) };
}

const round = (n, places) => (typeof n === 'number' ? Number(n.toFixed(places)) : null);

/** One Search Console row: keys[0] is the query or page asked for. */
function rowOf(r, key) {
    const out = { clicks: r.clicks || 0, impressions: r.impressions || 0, ctr: round(r.ctr || 0, 4), position: round(r.position, 1) };
    return key ? { [key]: (r.keys || [])[0], ...out } : out;
}

/** Totals, top queries and top pages, from the three searchAnalytics answers. */
function searchConsoleOf(totals, queries, pages) {
    return {
        totals: rowOf(((totals && totals.rows) || [])[0] || {}),
        queries: ((queries && queries.rows) || []).map((r) => rowOf(r, 'query')),
        pages: ((pages && pages.rows) || []).map((r) => rowOf(r, 'page'))
    };
}

async function searchConsole(range) {
    const headers = { Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json' };
    const path = `/webmasters/v3/sites/${encodeURIComponent(SITE_URL)}/searchAnalytics/query`;
    const ask = (dimensions) => {
        const body = JSON.stringify({ startDate: range.start, endDate: range.end, rowLimit: 50, ...(dimensions ? { dimensions } : {}) });
        return request('searchconsole.googleapis.com', path, {
            method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, body
        });
    };
    return searchConsoleOf(await ask(), await ask(['query']), await ask(['page']));
}

/** A page's speed on a phone from a PageSpeed Insights v5 answer: Lighthouse's lab run, and real visitors (CrUX) when Google has them. */
function speedOf(url, json) {
    const lh = (json && json.lighthouseResult) || {};
    const audit = (id) => ((lh.audits || {})[id] || {}).numericValue;
    const perf = (lh.categories || {}).performance;
    const field = ((json && json.loadingExperience) || {}).metrics || {};
    const pct = (k) => (field[k] ? field[k].percentile : null);
    return {
        url,
        score: perf && typeof perf.score === 'number' ? Math.round(perf.score * 100) : null,
        lab: { lcpMs: round(audit('largest-contentful-paint'), 0), cls: round(audit('cumulative-layout-shift'), 3), tbtMs: round(audit('total-blocking-time'), 0) },
        field: field.LARGEST_CONTENTFUL_PAINT_MS ? {
            lcpMs: pct('LARGEST_CONTENTFUL_PAINT_MS'),
            inpMs: pct('INTERACTION_TO_NEXT_PAINT'),
            // CrUX gives CLS multiplied by 100.
            cls: pct('CUMULATIVE_LAYOUT_SHIFT_SCORE') == null ? null : pct('CUMULATIVE_LAYOUT_SHIFT_SCORE') / 100,
            overall: json.loadingExperience.overall_category || null
        } : null
    };
}

function pageSpeed(url) {
    const query = { url, strategy: 'mobile', category: 'performance' };
    if (env('PAGESPEED_API_KEY')) query.key = env('PAGESPEED_API_KEY');
    // A Lighthouse run takes 10–60 seconds.
    return request('www.googleapis.com', '/pagespeedonline/v5/runPagespeed?' + querystring.stringify(query), { timeout: 120000 });
}

/** Every page the sitemap lists. */
function urls() {
    return require('../utils/seo').publicPages().map((p) => p.url)
        .concat(require('../routes/internships').pages().map((p) => p.url));
}

let running = null;

/** Take this week's snapshot and store it. One at a time. */
function takeSnapshot(now = new Date()) {
    if (running) return running;
    running = (async () => {
        const range = rangeFor(now);
        const snap = { takenAt: new Date(), range, searchConsole: null, pageSpeed: [], problems: [] };
        if (!configured()) {
            snap.problems.push('Search Console is not connected yet: run node scripts/connect-search-console.js on the server.');
        } else {
            try { snap.searchConsole = await searchConsole(range); } catch (err) { snap.problems.push('Search Console: ' + err.message); }
        }
        for (const url of urls()) {
            try { snap.pageSpeed.push(speedOf(url, await pageSpeed(url))); } catch (err) { snap.pageSpeed.push({ url, error: err.message }); }
        }
        const failed = snap.pageSpeed.filter((p) => p.error);
        if (failed.length) snap.problems.push(`PageSpeed: ${failed.length} of ${snap.pageSpeed.length} pages failed, first: ${failed[0].error}`);
        const saved = await require('../models/SeoSnapshot').create(snap);
        console.log(`[seo-snapshot] ${range.start} to ${range.end}: ${snap.searchConsole ? snap.searchConsole.totals.clicks + ' clicks' : 'no Search Console'}, `
            + `${snap.pageSpeed.length - failed.length}/${snap.pageSpeed.length} page speeds`);
        return saved;
    })().finally(() => { running = null; });
    return running;
}

/** After a start: the first numbers right after connecting, without waiting for Monday. */
async function catchUp() {
    if (!configured()) return null;
    const newest = await require('../models/SeoSnapshot').findOne().sort({ takenAt: -1 }).select('takenAt').lean();
    if (newest && Date.now() - newest.takenAt < 7 * 864e5) return null;
    return takeSnapshot();
}

module.exports = { SITE_URL, configured, rangeFor, searchConsoleOf, speedOf, urls, takeSnapshot, catchUp };

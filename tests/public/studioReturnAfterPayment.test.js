'use strict';

/**
 * public/studio.html: the paywall (middleware/studioGate.js) sends a student
 * here as ?want=<section>&next=<the page it stopped>. Once that section is
 * paid for and approved, the Studio sends them on to next, and only to a page
 * on this site: next comes from the address bar.
 *
 * The page's own load() runs, against a stubbed /api/v2/studio/status.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../public/studio.html'), 'utf8');
const start = html.indexOf('const params');
const end = html.indexOf('function noticeHtml(', start);
const SRC = html.slice(start, end);
const ORIGIN = 'https://virtualinternships.entrepreneurshipnetwork.net';

async function open(next, granted) {
    const replace = jest.fn();
    const render = jest.fn();
    const status = { success: true, upiId: 'x@upi', portals: { resume: { granted } } };
    const page = {
        URL, URLSearchParams, render,
        location: { origin: ORIGIN, pathname: '/studio.html', replace,
            search: '?want=resume&next=' + encodeURIComponent(next) },
        fetch: async () => ({ status: 200, json: async () => status }),
        document: { getElementById: () => ({}) },
    };
    vm.runInNewContext(SRC, page);
    await page.load();
    return { replace, render };
}

describe('the Career Studio after a payment is approved', () => {
    it('opens the page the paywall stopped', async () => {
        const { replace, render } = await open('/resume-portal/?ref=agg-resume', true);
        expect(replace).toHaveBeenCalledWith('/resume-portal/?ref=agg-resume');
        expect(render).not.toHaveBeenCalled();
    });

    it('stays on the plans until the section is granted', async () => {
        const { replace, render } = await open('/resume-portal/', false);
        expect(replace).not.toHaveBeenCalled();
        expect(render).toHaveBeenCalled();
    });

    it.each(['//evil.example/', '/\\evil.example/', 'https://evil.example/', 'javascript:alert(1)'])(
        'never leaves the site for next=%s', async (next) => {
            const { replace, render } = await open(next, true);
            expect(replace).not.toHaveBeenCalled();
            expect(render).toHaveBeenCalled();
        });
});

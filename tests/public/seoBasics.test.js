'use strict';

/**
 * What Google sees (utils/seo.js, public/ref.js).
 *
 * A page is public when it names its canonical address and is not marked
 * noindex; the sitemap is built from that, so the one thing that must never
 * happen is a page that is neither. That is how a new dashboard would end up
 * in Google: nobody remembered the tag.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const seo = require('../../utils/seo');

const read = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');
const pub = (f) => fs.readFileSync(path.join(seo.PUBLIC_DIR, f), 'utf8');
const pages = seo.publicPages();

test('every page is either public or noindex, and no login, dashboard or admin page is public', () => {
    const neither = seo.pageFiles().filter((f) => !seo.CANONICAL.test(pub(f)) && !seo.NOINDEX.test(pub(f)));
    expect(neither).toEqual([]);
    expect(pages.map((p) => p.file).filter((f) => /login|dashboard|admin|hr-|founder-os/.test(f))).toEqual([]);
    expect(pages.length).toBeGreaterThanOrEqual(12);
});

test('each public page has a TEN title and description, a link preview, and the sign-up source script', () => {
    for (const { file, url } of pages) {
        const html = pub(file);
        const meta = (attr) => (html.match(new RegExp(`<meta ${attr} content="([^"]*)"`)) || [])[1];
        const title = html.match(/<title>([^<]*)<\/title>/)[1];
        expect([file, /TEN/.test(title) && title.length <= 60]).toEqual([file, true]);
        expect([file, /TEN/.test(meta('name="description"'))]).toEqual([file, true]);
        expect([file, meta('property="og:title"'), meta('property="og:url"')]).toEqual([file, title, url]);
        expect([file, meta('property="og:image"')]).toEqual([file, seo.SITE + '/og-image.jpg']);
        expect([file, meta('name="twitter:card"'), /src="\/ref\.js"/.test(html)]).toEqual([file, 'summary_large_image', true]);
    }
});

test('the sitemap lists the public pages and nothing private', () => {
    const xml = seo.sitemapXml(pages);
    expect(xml).toContain(`<loc>${seo.SITE}/</loc>`);
    expect(xml).toContain(`<loc>${seo.SITE}/hackathon-portal/</loc>`);
    expect(xml).not.toMatch(/login|dashboard|admin/);
    expect(xml.match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g)).toHaveLength(pages.length);
    expect(fs.existsSync(path.join(seo.PUBLIC_DIR, 'sitemap.xml'))).toBe(false); // a static file would answer instead
});

test('the home page keeps the Search Console verification tag in its head (removing it un-verifies the site)', () => {
    const html = pub('index.html');
    expect(html.slice(0, html.indexOf('</head>'))).toMatch(/<meta name="google-site-verification" content="[\w-]{20,}">/);
});

test('growth@ keeps its Search Console ownership file, which is not counted as a page', () => {
    expect(pub('googleaef351ada2895d50.html')).toBe('google-site-verification: googleaef351ada2895d50.html');
    expect(seo.pageFiles()).not.toContain('googleaef351ada2895d50.html');
});

test('the home page names the organisation, logo, LinkedIn and Instagram', () => {
    const ld = JSON.parse(pub('index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const org = ld['@graph'].find((n) => n['@type'] === 'Organization');
    expect(org.logo).toBe(seo.SITE + '/ten-logo.png');
    expect(org.sameAs.join(' ')).toMatch(/linkedin\.com.*instagram\.com/);
});

test('hackathons are labelled as events and domains as courses, safely embedded', () => {
    const [online, venue] = seo.eventsLd([
        { title: 'Build </script> night', startsAt: '2026-12-12T04:30:00Z', endsAt: '2026-12-14T04:30:00Z', venue: 'Online', entryFee: 200, status: 'registration_open' },
        { title: 'Campus round', startsAt: '2026-12-20T04:30:00Z', venue: 'IIT Delhi' }
    ]);
    expect(online).toMatchObject({ '@type': 'Event', location: { '@type': 'VirtualLocation' }, offers: { price: 200, priceCurrency: 'INR', availability: 'https://schema.org/InStock' } });
    expect(venue.location).toEqual({ '@type': 'Place', name: 'IIT Delhi', address: 'IIT Delhi' });
    const html = seo.withJsonLd('<head></head>', [online]);
    expect(html).not.toContain('</script> night');
    expect(JSON.parse(html.match(/json">(.*)<\/script>/)[1])[0].name).toBe('Build </script> night');
    expect(seo.coursesLd([{ name: 'Web Development' }]).itemListElement[0].item).toMatchObject({ '@type': 'Course', name: 'Web Development internship' });
});

test('API and uploads tell Google not to list them, ahead of every route', () => {
    const server = read('server.js');
    const header = server.indexOf("app.use(['/api', '/uploads'], (req, res, next) => { res.set('X-Robots-Tag', 'noindex'); next(); });");
    expect(header).toBeGreaterThan(0);
    expect(server.slice(0, header).search(/^\s*app\.(get|post|put|delete|use)\(\s*\[?['"]\/(api|uploads)/m)).toBe(-1);
});

test('the labelled hackathon page leaves /hackathon-portal (no slash) to the redirect its ./assets links need', () => {
    const server = read('server.js');
    const route = server.slice(server.indexOf("app.get(['/hackathon-portal/', '/hackathon-portal/index.html']"));
    expect(route.split('\n').slice(0, 4).join('\n')).toContain("if (!/\\/(index\\.html)?$/.test(req.path)) return next();");
});

describe('a visitor from Google is counted as google', () => {
    const run = (referrer, search = '') => {
        const store = {};
        const win = {
            location: { search },
            document: { referrer },
            localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
            URLSearchParams
        };
        win.window = win;
        vm.runInNewContext(read('public/ref.js'), win);
        return win.tenSignupRef();
    };
    it.each([
        ['https://www.google.com/', '', 'google'],
        ['https://www.google.co.in/', '', 'google'],
        ['android-app://com.google.android.googlequicksearchbox/', '', 'google'],
        ['https://mail.google.com/', '', ''],
        ['https://www.google.com.evil.example/', '', ''],
        ['https://www.google.com/', '?ref=ig-reel', 'ig-reel']
    ])('referrer %s %s -> "%s"', (referrer, search, want) => {
        expect(run(referrer, search)).toBe(want);
    });
});

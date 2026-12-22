'use strict';

/**
 * One public page per internship domain offered to new interns
 * (routes/internships.js). Each must be a page Google can list on its own:
 * its own title and description with TEN in them, a canonical address, a link
 * preview, the sign-up source script and a course label pointing back at it.
 */
const pages = require('../../routes/internships');
const seo = require('../../utils/seo');

const TENURES = pages.tenures();
const head = (html) => html.slice(0, html.indexOf('</head>'));
const meta = (html, attr) => (head(html).match(new RegExp(`<meta ${attr} content="([^"]*)"`)) || [])[1];

test('the tenures and fees come from the registration form, all six of them', () => {
    expect(TENURES.map((t) => t.name)).toEqual(['1 Week', '15 Days', '1 Month', '45 Days', '3 Months', '6 Months']);
    expect(TENURES.every((t) => t.cost)).toBe(true);
});

test.each(pages.offered().map((d) => [d.name, d]))('%s has a complete page of its own', (name, d) => {
    expect((pages.ABOUT[name] || '').length).toBeGreaterThan(40);
    const html = pages.renderPage(d, [{ title: 'Basics', about: 'First task' }], TENURES);
    const url = pages.urlOf(d);
    const title = head(html).match(/<title>([^<]*)<\/title>/)[1];
    expect(title).toContain(name);
    expect(title).toMatch(/TEN/);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(meta(html, 'name="description"')).toMatch(/^(?=.*TEN).{50,160}$/);
    expect(head(html)).toContain(`<link rel="canonical" href="${url}">`);
    expect(meta(html, 'property="og:url"')).toBe(url);
    expect(meta(html, 'property="og:image"')).toBe(seo.SITE + '/og-image.jpg');
    expect(meta(html, 'name="twitter:card"')).toBe('summary_large_image');
    expect(head(html)).toContain('<script src="/ref.js" defer></script>');
    expect(head(html)).not.toMatch(/noindex/);
    expect(html).toContain(`/register.html?role=student&amp;domain=${encodeURIComponent(name)}`);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    expect(ld).toMatchObject({ '@type': 'Course', url, name: `${name} internship` });
});

test('task text is escaped, and a page without the task list still says what happens', () => {
    const d = pages.offered()[0];
    const html = pages.renderPage(d, [{ title: '<img src=x onerror=alert(1)>', about: 'A & B' }], TENURES);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(pages.renderPage(d, [], TENURES)).toContain('The task-by-task plan is published when you start.');
});

test('the sitemap gets every offered domain, and the retired duplicates get no page', () => {
    const urls = pages.pages().map((p) => p.url);
    expect(urls).toHaveLength(pages.offered().length);
    expect(urls).toEqual(['artificial-intelligence', 'data-science', 'cyber-security', 'software-engineering']
        .map((slug) => seo.SITE + '/internships/' + slug));
    expect(urls.join(' ')).not.toMatch(/hr-management|space-research|\/hr$|python-development/);
});

describe('a domain closed to new sign-ups keeps its old address working', () => {
    const request = require('supertest');
    const app = require('express')().use('/internships', pages);

    test.each([
        ['python-development', '/internships/software-engineering'],
        ['mern-stack-development', '/internships/software-engineering'],
        ['devops-with-aws', '/internships/software-engineering'],
        ['flutter-development', '/internships/software-engineering'],
        ['hr', '/domains'],
        ['venture-capital', '/domains'],
        ['space-intern', '/domains']
    ])('/internships/%s moves for good to %s', async (slug, to) => {
        const res = await request(app).get('/internships/' + slug);
        expect(res.status).toBe(301);
        expect(res.headers.location).toBe(to);
    });

    test("the visitor's source goes with them", async () => {
        const res = await request(app).get('/internships/web-development?ref=blog-mern-guide');
        expect(res.headers.location).toBe('/internships/software-engineering?ref=blog-mern-guide');
    });

    test('an address that never had a page is still not found', async () => {
        expect((await request(app).get('/internships/hr-management')).status).toBe(404);
        expect((await request(app).get('/internships/painting')).status).toBe(404);
    });
});

test('the AI page title starts with the words students search ("ai internship"), and og:title matches', () => {
    const d = pages.offered().find((o) => o.name === 'Artificial Intelligence');
    const html = pages.renderPage(d, [], TENURES);
    const title = head(html).match(/<title>([^<]*)<\/title>/)[1];
    expect(title).toBe('AI Internship Online (Artificial Intelligence) | TEN');
    expect(meta(html, 'property="og:title"')).toBe(title);
});

test('a domain page links to its blog guides, escaped, and shows no empty section without one', () => {
    const d = pages.offered().find((o) => o.name === 'Artificial Intelligence');
    const html = pages.renderPage(d, [], TENURES, [{ slug: 'ai-internship-for-students-skills-projects', title: 'AI <Internship> & You' }]);
    expect(html).toContain('<h2>Guides for this internship</h2>');
    expect(html).toContain('<a href="/blog/ai-internship-for-students-skills-projects">AI &lt;Internship&gt; &amp; You</a>');
    expect(pages.renderPage(d, [], TENURES)).not.toContain('Guides for this internship');
});

test('without a database the guides lookup gives none and does not throw', async () => {
    await expect(pages.guidesFor('artificial-intelligence')).resolves.toEqual([]);
});

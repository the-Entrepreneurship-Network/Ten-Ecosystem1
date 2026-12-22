'use strict';

/**
 * @jest-environment node
 *
 * /blog: the SEO agent writes and publishes posts by itself (routes/blog.js).
 * Nobody reads a post before it goes live, so these are the limits that must
 * hold whatever the agent sends: only its key publishes, at most 2 new posts in
 * a week, no HTML or script in a post, and a hide that takes effect at once.
 */
jest.mock('mongoose', () => ({ connection: { readyState: 1 } }));
jest.mock('../../models/BlogPost', () => {
    // An in-memory collection that answers the queries routes/blog.js makes.
    const docs = [];
    const matches = (d, filter) => Object.entries(filter).every(([k, v]) => {
        if (v && v.$ne !== undefined) return d[k] !== v.$ne;
        if (v && v.$gte !== undefined) return d[k] >= v.$gte;
        return d[k] === v;
    });
    const query = (result) => {
        const q = {
            sort: (s) => {
                const [[k, dir]] = Object.entries(s);
                result = [...result].sort((a, b) => (a[k] - b[k]) * dir);
                return q;
            },
            limit: (n) => { result = result.slice(0, n); return q; },
            select: () => q,
            maxTimeMS: () => q,
            lean: () => Promise.resolve(result),
            then: (ok, fail) => Promise.resolve(result).then(ok, fail)
        };
        return q;
    };
    return {
        docs,
        find: jest.fn((filter) => query(docs.filter((d) => matches(d, filter)))),
        findOne: jest.fn((filter) => query(docs.find((d) => matches(d, filter)) || null)),
        countDocuments: jest.fn(async (filter) => docs.filter((d) => matches(d, filter)).length),
        create: jest.fn(async (fields) => {
            const now = new Date();
            const d = {
                hidden: false, domain: '', ...fields, createdAt: now, updatedAt: now,
                async save() { this.updatedAt = new Date(); }
            };
            docs.push(d);
            return d;
        })
    };
});

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const BlogPost = require('../../models/BlogPost');
const blog = require('../../routes/blog');
const internships = require('../../routes/internships');
const seo = require('../../utils/seo');

const KEY = 'k'.repeat(32);
const DAY = 24 * 60 * 60 * 1000;
const app = express();
app.use(express.json());
app.use(blog);

const draft = (slug, extra = {}) => ({
    slug,
    title: 'How to choose an internship domain',
    description: 'A guide for students choosing between the remote internship domains TEN offers, and what each one involves.',
    body: `## Start with what you enjoy\n\n${'Real words about choosing an internship. '.repeat(45)}`,
    domain: 'data-science',
    ...extra
});
const publish = (fields, key = KEY) => request(app).post('/api/blog/posts').set('Authorization', `Bearer ${key}`).send(fields);
const ld = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);

beforeEach(() => {
    BlogPost.docs.length = 0;
    mongoose.connection.readyState = 1;
    process.env.SEO_AGENT_KEY = KEY;
});
afterAll(() => { delete process.env.SEO_AGENT_KEY; delete process.env.SIGNUP_SOURCES_KEY; });

describe('only the agent\'s key publishes', () => {
    it.each([
        ['no key', undefined, KEY],
        ['a wrong key', 'x'.repeat(32), KEY],
        ['a key shorter than 24 characters, even sent correctly', 'short-key', 'short-key'],
        ['no key set on the server', '', '']
    ])('%s is refused', async (_, sent, set) => {
        process.env.SEO_AGENT_KEY = set;
        const req = request(app).post('/api/blog/posts');
        const res = await (sent === undefined ? req : req.set('Authorization', `Bearer ${sent}`)).send(draft('choose-a-domain'));
        expect(res.status).toBe(401);
        expect(BlogPost.docs).toHaveLength(0);
    });

    it('the marketing agent\'s key, which reads the sign-up report, cannot publish', async () => {
        process.env.SIGNUP_SOURCES_KEY = 'm'.repeat(32);
        expect((await publish(draft('choose-a-domain'), 'm'.repeat(32))).status).toBe(401);
        expect(BlogPost.docs).toHaveLength(0);
    });
});

describe('a new post goes live at once', () => {
    it('with its own page, labelled for Google, and every way to apply credited to it', async () => {
        const res = await publish(draft('choose-a-domain'));
        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({ success: true, created: true, post: { url: `${seo.SITE}/blog/choose-a-domain` } });

        const page = await request(app).get('/blog/choose-a-domain');
        expect(page.status).toBe(200);
        const html = page.text;
        expect(html).toContain('<title>How to choose an internship domain | TEN</title>');
        expect(html).toContain(`<link rel="canonical" href="${seo.SITE}/blog/choose-a-domain">`);
        expect(html).toContain('<script src="/ref.js" defer></script>');
        expect(html).not.toMatch(/noindex/);
        expect(html).toContain('<h2>Start with what you enjoy</h2>');
        expect(html).toContain('/register.html?role=student&amp;domain=Data%20Science&amp;ref=blog-choose-a-domain');
        expect(html).toContain('/internships/data-science?ref=blog-choose-a-domain');
        expect(ld(html)).toMatchObject({ '@type': 'BlogPosting', headline: 'How to choose an internship domain', url: `${seo.SITE}/blog/choose-a-domain` });

        const list = await request(app).get('/blog');
        expect(list.text).toContain('href="/blog/choose-a-domain"');
        expect(list.text).not.toMatch(/noindex/);
    });

    it('without a domain, it sends readers to the list of all domains', async () => {
        await publish(draft('remote-internships', { domain: '' }));
        const html = (await request(app).get('/blog/remote-internships')).text;
        expect(html).toContain('/domains?ref=blog-remote-internships');
        expect(html).toContain('/register.html?role=student&amp;ref=blog-remote-internships');
    });

    it('with an empty blog, the list page tells Google to leave it out', async () => {
        const res = await request(app).get('/blog');
        expect(res.status).toBe(200);
        expect(res.text).toContain('<meta name="robots" content="noindex">');
    });
});

describe('a domain closed to new sign-ups', () => {
    it('takes no new post', async () => {
        const res = await publish(draft('learn-python', { domain: 'python-development' }));
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("domain must be '' or one of: artificial-intelligence, data-science, cyber-security, software-engineering.");
        expect(BlogPost.docs).toHaveLength(0);
    });

    it('leaves a post already written about it live, applying to the open internships instead', async () => {
        await BlogPost.create({ ...draft('learn-mern'), domain: 'mern-stack-development' });
        const html = (await request(app).get('/blog/learn-mern')).text;
        expect(html).toContain('/register.html?role=student&amp;ref=blog-learn-mern');
        expect(html).toContain('/domains?ref=blog-learn-mern');
        expect(html).not.toContain('domain=MERN');
        expect(html).not.toContain('/internships/mern-stack-development');
    });
});

describe('at most 2 new posts a week, Monday to Sunday India time', () => {
    it('refuses a third, but edits and hides still work, and the limit counts hidden posts', async () => {
        expect((await publish(draft('post-one'))).status).toBe(201);
        expect((await publish(draft('post-two'))).status).toBe(201);
        const third = await publish(draft('post-three'));
        expect(third.status).toBe(429);
        expect(third.body.message).toMatch(/At most 2 new posts a week/);
        expect(new Date(third.body.nextAt).getTime()).toBe(blog.weekStart().getTime() + 7 * DAY);

        const edit = await publish({ slug: 'post-one', title: 'How to choose your first internship domain' });
        expect(edit.status).toBe(200);
        expect(edit.body.created).toBe(false);
        expect(BlogPost.docs[0].title).toBe('How to choose your first internship domain');
        expect((await publish({ slug: 'post-two', hidden: true })).status).toBe(200);
        expect((await publish(draft('post-three'))).status).toBe(429);

        // Last week's posts leave the count when the new week starts.
        BlogPost.docs[0].createdAt = new Date(blog.weekStart().getTime() - 1);
        expect((await publish(draft('post-three'))).status).toBe(201);
    });

    it('a week starts on Monday at midnight in India, so each Monday run finds the week free', () => {
        const week = (iso) => blog.weekStart(new Date(iso)).toISOString();
        expect(week('2026-12-08T10:00:00Z')).toBe('2026-12-06T18:30:00.000Z'); // Tuesday 15:30 IST
        expect(week('2026-12-13T18:29:00Z')).toBe('2026-12-06T18:30:00.000Z'); // Sunday 23:59 IST
        expect(week('2026-12-13T18:30:00Z')).toBe('2026-12-13T18:30:00.000Z'); // Monday 00:00 IST
        expect(week('2026-12-14T04:15:00Z')).toBe('2026-12-13T18:30:00.000Z'); // the Monday 09:45 IST run
    });
});

describe('a hidden post leaves the site and the sitemap at once', () => {
    it('and comes back when shown again', async () => {
        await publish(draft('choose-a-domain'));
        expect((await blog.pages()).map((p) => p.url)).toEqual([`${seo.SITE}/blog`, `${seo.SITE}/blog/choose-a-domain`]);

        await publish({ slug: 'choose-a-domain', hidden: true });
        expect((await request(app).get('/blog/choose-a-domain')).status).toBe(404);
        expect((await request(app).get('/blog')).text).not.toContain('choose-a-domain');
        expect(await blog.pages()).toEqual([]);

        await publish({ slug: 'choose-a-domain', hidden: false });
        expect((await request(app).get('/blog/choose-a-domain')).status).toBe(200);
    });
});

describe('what the agent sends is checked before anything is saved', () => {
    it.each([
        ['a slug with spaces', { ...draft('x'), slug: 'Bad Slug' }, /slug/],
        ['a slug too long for a ?ref= label', draft('a'.repeat(59)), /slug/],
        ['a slug that is a database query', { ...draft('x'), slug: { $ne: null } }, /slug/],
        ['a thin post', draft('thin-post', { body: 'Too short.' }), /body must be 1500 to 40000/],
        ['a title too long', draft('long-title', { title: 'T'.repeat(101) }), /title must be 10 to 100/],
        ['a description too short for Google', draft('short-desc', { description: 'Short.' }), /description must be 50 to 160/],
        ['a domain TEN does not offer', draft('no-domain', { domain: 'astrology' }), /domain must be/],
        ['hidden as text', draft('hidden-text', { hidden: 'yes' }), /hidden must be/],
        ['a promise of a job', draft('job-promise', { description: 'Finish the internship and get a guaranteed job offer at a top company, with stipend paid every month.' }), /promises a job/],
        ['a placement promise in the body', draft('placement', { body: `${'Real words about internships. '.repeat(60)} 100% placement for everyone.` }), /promises a job/],
        ['a new post with no body', { slug: 'no-body', title: 'A title for a post' }, /needs title, description and body/]
    ])('%s is refused', async (_, fields, message) => {
        const res = await publish(fields);
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(message);
        expect(BlogPost.docs).toHaveLength(0);
    });
});

describe('a post cannot carry HTML or a script', () => {
    it('everything is text, and links go only to https pages or pages on this site', () => {
        const html = blog.renderBody([
            '<script>alert(1)</script> <img src=x onerror=alert(1)>',
            '[one](javascript:alert(1)) [two](//evil.example) [three](/\\evil.example) [four](data:text/html,x)',
            '[python](/internships/python-development#tasks) [docs](https://docs.python.org/3/) [ours](https://virtualinternships.entrepreneurshipnetwork.net/domains)'
        ].join('\n\n'), 'blog-x');
        expect(html).not.toMatch(/<script|<img|javascript:|evil\.example|data:/);
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).toContain('<a href="/internships/python-development?ref=blog-x#tasks">python</a>');
        expect(html).toContain('<a href="https://docs.python.org/3/" rel="nofollow noopener">docs</a>');
        expect(html).toContain(`<a href="${seo.SITE}/domains">ours</a>`);
    });

    it('a title with markup is text in the page and in its Google label', () => {
        const now = new Date();
        const html = blog.renderPost({ ...draft('x'), title: '</title><script>alert(1)</script>', createdAt: now, updatedAt: now });
        expect(html).not.toContain('<script>alert(1)');
        expect(ld(html).headline).toBe('</title><script>alert(1)</script>');
    });

    it('headings, lists and bold come out as the agent meant', () => {
        expect(blog.renderBody('## Why\n\n- **one**\n- two\n  still two\n\n1. first\n2. second', 'blog-x')).toBe(
            '<h2>Why</h2>\n<ul><li><strong>one</strong></li><li>two still two</li></ul>\n<ol><li>first</li><li>second</li></ol>');
    });

    it('a numbered list with blank lines between its items is still one list, numbered 1, 2, 3', () => {
        expect(blog.renderBody('1. first\n\n2. second\n\n3. third\n\nAfter the list.', 'blog-x')).toBe(
            '<ol><li>first</li><li>second</li><li>third</li></ol>\n<p>After the list.</p>');
    });
});

describe('without the database', () => {
    it('the pages say so instead of a wrong 404, and the sitemap leaves the blog out', async () => {
        mongoose.connection.readyState = 0;
        expect((await request(app).get('/blog')).status).toBe(503);
        expect((await request(app).get('/blog/choose-a-domain')).status).toBe(503);
        expect((await publish(draft('choose-a-domain'))).status).toBe(503);
        expect(await blog.pages()).toEqual([]);
    });
});

test('every internship page links to the blog', () => {
    const d = internships.offered()[0];
    expect(internships.renderPage(d, [], internships.tenures())).toContain('<a href="/blog">Blog</a>');
});

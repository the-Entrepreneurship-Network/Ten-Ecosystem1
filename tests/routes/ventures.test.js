'use strict';

/**
 * @jest-environment node
 *
 * TEN venture projects (routes/ventures.js): interns choose to join a project on
 * one of TEN's own ventures. What must hold:
 *   - the public pages never show a leader's name (they are students, and this
 *     repository and Google are public); signed-in people see it;
 *   - only interns in the venture's domains can join, and only from this site;
 *   - members hand in https links, nothing else;
 *   - the team list is for the leader and the staff of those domains only.
 * The test names below are made up.
 */
jest.mock('mongoose', () => ({ connection: { readyState: 1 } }));
jest.mock('../../models/BlogPost', () => ({}));

jest.mock('../../models/Student', () => {
    const people = new Map();
    return {
        people,
        findOne: jest.fn(async (q) => [...people.values()].find((s) =>
            (q.employeeId && s.employeeId === q.employeeId) || (q.email && s.email === q.email)) || null),
        findById: jest.fn(async (id) => people.get(String(id)) || null),
        find: jest.fn()
    };
});

jest.mock('../../models/VentureLeader', () => {
    const docs = [];
    const chain = (result) => {
        const q = { select: () => q, maxTimeMS: () => q, lean: () => Promise.resolve(result) };
        return q;
    };
    return {
        docs,
        find: jest.fn(() => chain(docs)),
        findOne: jest.fn((f) => chain(docs.find((d) => d.venture === f.venture) || null))
    };
});

jest.mock('../../models/VentureMember', () => {
    const docs = [];
    const Student = require('../../models/Student');
    const matches = (d, f) => Object.entries(f).every(([k, v]) => String(d[k]) === String(v));
    const chain = (result) => {
        const q = {
            sort: () => q,
            populate: () => {
                result = result.map((d) => ({ ...d, student: Student.people.get(String(d.student)) || null }));
                return q;
            },
            maxTimeMS: () => q,
            lean: () => Promise.resolve(result),
            then: (ok, fail) => Promise.resolve(result).then(ok, fail)
        };
        return q;
    };
    return {
        docs,
        findOne: jest.fn((f) => chain(docs.find((d) => matches(d, f)) || null)),
        find: jest.fn((f) => chain(docs.filter((d) => matches(d, f)))),
        updateOne: jest.fn(async (f, { $set }, opts = {}) => {
            const d = docs.find((x) => matches(x, f));
            if (d) Object.assign(d, $set);
            else if (opts.upsert) {
                docs.push({ ...f, ...$set, links: [], createdAt: new Date('2026-12-09T06:00:00Z'), async save() {} });
            }
        })
    };
});

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const Student = require('../../models/Student');
const VentureLeader = require('../../models/VentureLeader');
const VentureMember = require('../../models/VentureMember');
const ventures = require('../../routes/ventures');
const internships = require('../../routes/internships');
const { VENTURES } = require('../../config/ventures');
const { DOMAINS, normalizeDomain } = require('../../config/domains');
const { findAccounts } = require('../../scripts/venture-leader');
const seo = require('../../utils/seo');

const PY = { _id: 'a'.repeat(24), employeeId: 'TEN-PY-1', name: 'Test Python Intern', domain: 'Python Development' };
const WEB = { _id: 'b'.repeat(24), employeeId: 'TEN-WEB-1', name: 'Test Web Intern', domain: 'Web Development' };
const LEAD = { _id: 'c'.repeat(24), employeeId: 'TEN-PY-9', name: 'Test Python Leader', domain: 'Python Development' };
const OLD_AI = { _id: 'd'.repeat(24), employeeId: 'TEN-AI-1', name: 'Test AI Intern', domain: 'AI' };
for (const s of [PY, WEB, LEAD, OLD_AI]) Student.people.set(s._id, s);

let session = {};
const app = express();
app.use((req, res, next) => { req.session = session; next(); });
app.use(ventures);

const as = (s) => { session = { student: { employeeId: s.employeeId, _id: s._id } }; };
const post = (path, body = {}) => request(app).post(path).type('form').send(body);
const head = (html) => html.slice(0, html.indexOf('</head>'));
const meta = (html, attr) => (head(html).match(new RegExp(`<meta ${attr} content="([^"]*)"`)) || [])[1];

beforeEach(() => {
    session = {};
    mongoose.connection.readyState = 1;
    VentureMember.docs.length = 0;
    VentureLeader.docs.length = 0;
    VentureLeader.docs.push({ venture: 'news-aggregator', name: 'Test Python Leader', student: LEAD._id });
});

describe('the ventures are real, and say only what may be public', () => {
    it.each(VENTURES.map((v) => [v.slug, v]))('%s: its domains are TEN internships and its texts fit their places', (_, v) => {
        // Domains interns are in: a venture whose domains closed to new sign-ups stays open to its interns.
        const { ACTIVE_DOMAIN_NAMES } = require('../../config/domains');
        for (const d of v.domains) expect(ACTIVE_DOMAIN_NAMES).toContain(normalizeDomain(d));
        expect(v.domains).toContain(v.leadDomain);
        expect(v.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(v.milestones).toHaveLength(4);
        expect(v.tagline).toMatch(/^(?=.*TEN).{50,160}$/);
        // No field for a person: names live in the database, never in this public file.
        expect(Object.keys(v).sort()).toEqual(['about', 'alsoAccepts', 'domains', 'leadDomain', 'milestones',
            'name', 'project', 'skills', 'slug', 'summary', 'tagline']);
    });
});

describe('the public pages', () => {
    it('list every venture, with no leader\'s name, for Google to read', async () => {
        const res = await request(app).get('/ventures');
        expect(res.status).toBe(200);
        for (const v of VENTURES) expect(res.text).toContain(`href="/ventures/${v.slug}"`);
        expect(res.text).not.toContain('Test Python Leader');
        expect(res.text).toContain("Led by TEN's Python Development leader");
        expect(res.text).toContain('Leader to be announced'); // TEN Investing has none yet
        expect(head(res.text)).toContain(`<link rel="canonical" href="${seo.SITE}/ventures">`);
        expect(head(res.text)).not.toMatch(/noindex/);
        expect(res.text).toContain('not a job or placement offer');
    });

    it.each(VENTURES.map((v) => [v.slug, v]))('/ventures/%s is a complete page of its own', async (slug, v) => {
        const res = await request(app).get(`/ventures/${slug}`);
        expect(res.status).toBe(200);
        const title = head(res.text).match(/<title>([^<]*)<\/title>/)[1];
        expect(title).toContain(v.name);
        expect(title.length).toBeLessThanOrEqual(60);
        expect(meta(res.text, 'name="description"')).toMatch(/^(?=.*TEN).{50,160}$/);
        expect(head(res.text)).toContain(`<link rel="canonical" href="${seo.SITE}/ventures/${slug}">`);
        expect(head(res.text)).toContain('<script src="/ref.js" defer></script>');
        if (require('../../config/domains').SELECTABLE_DOMAIN_NAMES.includes(v.leadDomain)) {
            expect(res.text).toContain(`/register.html?role=student&amp;domain=${encodeURIComponent(v.leadDomain)}&amp;ref=venture-${slug}`);
            expect(res.text).toContain(`Apply for the ${v.leadDomain} internship`);
        } else {
            // Joining needs one of its domains, and none takes new sign-ups: no Apply for one, and the page says so.
            expect(res.text).not.toMatch(/register\.html\?role=student&amp;domain=/);
            expect(res.text).toContain('closed to new sign-ups, so it takes no new interns.');
            expect(res.text).toContain(`/domains?ref=venture-${slug}`);
        }
        expect(res.text).toContain(`/login.html?next=${encodeURIComponent(`/ventures/${slug}`)}`);
        expect(res.text.match(/<li id="m\d">/g)).toHaveLength(4);
        expect(res.text).not.toMatch(/Test Python Leader|action="\/api\/ventures|class="team"/);
    });

    it('an unknown venture is not a page', async () => {
        expect((await request(app).get('/ventures/no-such-thing')).status).toBe(404);
    });

    it('still render without the database', async () => {
        mongoose.connection.readyState = 0;
        expect((await request(app).get('/ventures/news-aggregator')).status).toBe(200);
    });
});

describe('an intern joins, hands in work and leaves', () => {
    it('in their own domain, from start to finish', async () => {
        as(PY);
        let page = (await request(app).get('/ventures/news-aggregator')).text;
        expect(page).toContain('Leader: Test Python Leader');
        expect(page).toContain('action="/api/ventures/news-aggregator/join"');

        const joined = await post('/api/ventures/news-aggregator/join');
        expect(joined.status).toBe(303);
        expect(joined.headers.location).toBe('/ventures/news-aggregator#you');
        expect(VentureMember.docs).toEqual([expect.objectContaining({
            venture: 'news-aggregator', student: PY._id, employeeId: 'TEN-PY-1', domain: 'Python Development', left: false })]);

        page = (await request(app).get('/ventures/news-aggregator')).text;
        expect(page).toContain('You are in');
        expect(page.match(/action="\/api\/ventures\/news-aggregator\/milestones\/\d"/g)).toHaveLength(4);

        const handIn = await post('/api/ventures/news-aggregator/milestones/1', { url: 'https://github.com/example/news-collector' });
        expect(handIn.status).toBe(303);
        expect(handIn.headers.location).toBe('/ventures/news-aggregator#m2');
        expect(VentureMember.docs[0].links).toEqual([expect.objectContaining({ milestone: 1, url: 'https://github.com/example/news-collector' })]);
        expect((await request(app).get('/ventures/news-aggregator')).text).toContain('href="https://github.com/example/news-collector"');

        const left = await post('/api/ventures/news-aggregator/leave');
        expect(left.status).toBe(303);
        expect(VentureMember.docs[0].left).toBe(true);
        expect((await request(app).get('/ventures/news-aggregator')).text).toContain('action="/api/ventures/news-aggregator/join"');
    });

    it.each([
        ['an http link', 'http://example.com/work'],
        ['a script link', 'javascript:alert(1)'],
        ['no link', ''],
        ['a link too long', `https://example.com/${'a'.repeat(500)}`]
    ])('%s is refused as work', async (_, url) => {
        as(PY);
        await post('/api/ventures/news-aggregator/join');
        const res = await post('/api/ventures/news-aggregator/milestones/0', { url });
        expect(res.status).toBe(400);
        expect(VentureMember.docs[0].links).toEqual([]);
    });

    it('a milestone that does not exist is not a form', async () => {
        as(PY);
        await post('/api/ventures/news-aggregator/join');
        expect((await post('/api/ventures/news-aggregator/milestones/4', { url: 'https://example.com' })).status).toBe(404);
    });

    it('cannot hand in work without joining first', async () => {
        as(PY);
        const res = await post('/api/ventures/news-aggregator/milestones/0', { url: 'https://example.com/work' });
        expect(res.status).toBe(403);
    });

    it('an intern in another domain is told who it is for, and cannot join', async () => {
        as(WEB);
        const page = (await request(app).get('/ventures/news-aggregator')).text;
        expect(page).toContain('This project is for interns in Python Development, and your internship is in Web Development');
        expect(page).not.toContain('action="/api/ventures/news-aggregator/join"');
        expect((await post('/api/ventures/news-aggregator/join')).status).toBe(403);
        expect(VentureMember.docs).toHaveLength(0);
    });

    it('an older spelling of a domain still counts ("AI" for Artificial Intelligence)', async () => {
        as(OLD_AI);
        expect((await post('/api/ventures/resume-engine/join')).status).toBe(303);
        expect(VentureMember.docs[0]).toMatchObject({ venture: 'resume-engine', domain: 'AI' });
    });

    it('someone not signed in is sent to sign in, and comes back to the project', async () => {
        const res = await post('/api/ventures/news-aggregator/join');
        expect(res.status).toBe(303);
        expect(res.headers.location).toBe('/login.html?next=%2Fventures%2Fnews-aggregator');
        expect(VentureMember.docs).toHaveLength(0);
    });

    it('a form sent from another site is refused', async () => {
        as(PY);
        const res = await request(app).post('/api/ventures/news-aggregator/join').set('Origin', 'https://evil.example').type('form').send({});
        expect(res.status).toBe(403);
        expect(VentureMember.docs).toHaveLength(0);
        const ours = await request(app).post('/api/ventures/news-aggregator/join').set('Origin', seo.SITE).type('form').send({});
        expect(ours.status).toBe(303);
    });
});

describe('the team list is for the leader and the staff of those domains', () => {
    beforeEach(async () => {
        as(PY);
        await post('/api/ventures/news-aggregator/join');
        await post('/api/ventures/news-aggregator/milestones/0', { url: 'https://github.com/example/feeds' });
    });

    const teamFor = async (s) => {
        session = s;
        const page = (await request(app).get('/ventures/news-aggregator')).text;
        return page.includes('class="team"') ? page : null;
    };

    it('the leader sees each member and their work', async () => {
        const page = await teamFor({ student: { employeeId: LEAD.employeeId, _id: LEAD._id } });
        expect(page).toContain('You lead this project');
        expect(page).toContain('Test Python Intern');
        expect(page).toContain('href="https://github.com/example/feeds"');
        expect(page).toContain('1 of 4 handed in');
    });

    it.each([
        ['a coordinator of Python Development', { coordinator: { username: 'coord', domain: 'Python Development' } }, true],
        ['HR', { hr: { username: 'hr' } }, true],
        ['an admin', { adminUser: { username: 'admin' } }, true],
        ['a coordinator of another domain', { coordinator: { username: 'coord2', domain: 'Web Development' } }, false],
        ['another member', { student: { employeeId: PY.employeeId, _id: PY._id } }, false],
        ['nobody signed in', {}, false]
    ])('%s: sees it = %s', async (_, s, sees) => {
        expect(!!(await teamFor(s))).toBe(sees);
    });
});

test('the sitemap lists the ventures, and each domain page points at its venture', () => {
    expect(ventures.pages().map((p) => p.url)).toEqual([`${seo.SITE}/ventures`, ...VENTURES.map((v) => `${seo.SITE}/ventures/${v.slug}`)]);
    const page = (name) => internships.renderPage(internships.offered().find((d) => d.name === name), [], internships.tenures());
    // Only the open domains have a page; the ventures of the closed ones keep theirs.
    expect(page('Artificial Intelligence')).toContain('<a href="/ventures/resume-engine">TEN Resume Engine</a>');
    expect(page('Data Science')).toContain('<a href="/ventures/resume-engine">TEN Resume Engine</a>');
    expect(page('Cyber Security')).not.toContain('Work on a real TEN product');
    expect(page('Cyber Security')).toContain('<a href="/ventures">TEN ventures</a>');
});

test('the leader script finds an account by exact name in any case or spacing, or by email', async () => {
    const queries = [];
    const FakeStudent = { find: (q) => { queries.push(q); return { select: () => ({ limit: () => ({ lean: async () => [] }) }) }; } };
    await findAccounts(FakeStudent, 'Test  Leader (A.)');
    await findAccounts(FakeStudent, 'ignored', ' Leader@Example.COM ');
    const byName = queries[0].name;
    expect(byName.test('  test leader (a.) ')).toBe(true);
    expect(byName.test('Test Leader (A.) Junior')).toBe(false);
    expect(byName.test('Test Leader xA.)')).toBe(false);
    expect(queries[1]).toEqual({ email: 'leader@example.com' });
});

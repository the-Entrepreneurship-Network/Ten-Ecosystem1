'use strict';

/**
 * @jest-environment node
 *
 * What a student's hand-in can make the AI pre-check spend, and what it can
 * learn through it (services/submissionPrecheck.js).
 *
 *   - The daily limits counted only AI answers. A request that failed (Gemini
 *     busy: up to six requests) was logged as no AI at all, so a student's
 *     hand-ins went on asking past their 10 a day, and nobody's 150 held.
 *   - Hand-ins shared the one daily limit with the backlog, so hand-ins alone
 *     could use the whole day and leave no check for work already waiting.
 *   - A repository the server's GITHUB_TOKEN can read but a visitor cannot was
 *     stored under its name (a renamed one under its new name), which the
 *     student reads back: a private repository read differently from one that
 *     does not exist.
 *
 * The collections are small stand-ins; the network is a stub.
 */

const mockSubs = new Map();
const mockLogs = [];
const mockGemini = { ready: true, ask: jest.fn() };

jest.mock('mongoose', () => ({
    model: () => ({
        findById: (id) => ({ lean: async () => (mockSubs.has(String(id)) ? Object.assign({}, mockSubs.get(String(id))) : null) }),
        updateOne: async (filter, update) => {
            const row = mockSubs.get(String(filter._id));
            if (!row || row.reviewedOnce) return { modifiedCount: 0 };
            Object.assign(row, update.$set);
            return { modifiedCount: 1 };
        }
    })
}));
jest.mock('../../utils/gemini', () => ({ ready: () => true, ask: jest.fn(), Type: { OBJECT: 'OBJECT', STRING: 'STRING' } }));
jest.mock('../../models/new/DomainTask', () => ({
    findOne: () => ({ select: () => ({ lean: () => ({ catch: () => Promise.resolve({ taskDescription: 'Build a landing page.' }) }) }) })
}));
jest.mock('../../models/Notification', () => function Note(doc) {
    Object.assign(this, doc);
    this.$locals = {};
    this.save = async () => this;
});
// askReviewer as the real one behaves: the answer and the AI that gave it, or it throws when the AI fails.
jest.mock('../../services/aiCoordinator', () => ({
    SENDER: 'TEN Coordinator Team',
    scrub: (s) => String(s),
    reviewerReady: () => mockGemini.ready,
    askReviewer: async (prompt, schema) => ({ out: await mockGemini.ask(prompt, schema), engine: 'gemini' })
}));
// The log as MongoDB would count it: kind, engine $in, the day, one student, hand-ins.
jest.mock('../../models/AiCoordinatorLog', () => ({
    create: async (row) => { mockLogs.push(Object.assign({ createdAt: new Date() }, row)); return row; },
    countDocuments: async (q) => mockLogs.filter((r) => r.kind === q.kind
        && (!q.engine || q.engine.$in.includes(r.engine))
        && (!q.createdAt || r.createdAt >= q.createdAt.$gte)
        && (q.employeeId === undefined || r.employeeId === q.employeeId)
        && (q.handIn === undefined || !!r.handIn === q.handIn)).length
}));
jest.mock('../../services/aiCoordinatorJobs', () => ({ reviewOne: async () => false }));
const mockFetch = jest.fn();
jest.mock('../../services/v2/httpFetch', () => ({ httpFetch: (...a) => mockFetch(...a) }));

const precheck = require('../../services/submissionPrecheck');

const real = { checkLink: precheck.checkLink };
const add = (id, row) => mockSubs.set(id, Object.assign({
    _id: id, employeeId: 'TEN/WEB/1005', domain: 'Web Development', task: 'Task ' + id, githubLink: 'priya.netlify.app',
    note: 'done', status: 'Pending', reviewedOnce: false
}, row));
const logged = (n, extra) => { for (let i = 0; i < n; i++) mockLogs.push(Object.assign({ kind: 'precheck', engine: 'gemini', createdAt: new Date() }, typeof extra === 'function' ? extra(i) : extra)); };
const aiAnswer = { match: 'yes', reason: 'ok', draft: 'Clean page. Add alt text next time.', decision: 'approve' };

beforeEach(() => {
    mockSubs.clear();
    mockLogs.length = 0;
    mockGemini.ready = true;
    mockGemini.ask.mockReset();
    mockGemini.ask.mockResolvedValue(aiAnswer);
    mockFetch.mockReset();
    precheck.checkLink = async () => ({ url: 'https://priya.netlify.app', verdict: 'opens', status: 200 });
});
afterEach(() => { Object.assign(precheck, real); delete process.env.GITHUB_TOKEN; });

describe('the daily limits count every AI request', () => {
    it('an AI that was asked and did not answer still counts: a student\'s 11th hand-in that day is not sent to it', async () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        mockGemini.ask.mockRejectedValue(Object.assign(new Error('Gemini returned 429: quota'), { status: 429 }));
        for (let i = 1; i <= 11; i++) add('f' + i, {});
        for (let i = 1; i <= 11; i++) {
            expect(await precheck.run('f' + i, { screenshotExpected: false, review: true })).toMatchObject({ by: 'rules' });
        }
        // Ten requests, then none: the failed ones were logged as asked.
        expect(mockGemini.ask).toHaveBeenCalledTimes(10);
        expect(mockLogs.filter((l) => l.engine === 'failed')).toHaveLength(10);
        expect(mockLogs[10]).toMatchObject({ engine: '', handIn: true });
        console.warn.mockRestore();
    });

    it('an AI that was asked is counted even when the check could not be stored (reviewed meanwhile)', async () => {
        add('u1', {});
        mockGemini.ask.mockImplementation(async () => { mockSubs.get('u1').reviewedOnce = true; return aiAnswer; });
        await precheck.run('u1', { screenshotExpected: false, review: true });
        expect(mockSubs.get('u1').aiCheck).toBeUndefined();
        expect(mockLogs).toEqual([expect.objectContaining({ kind: 'precheck', employeeId: 'TEN/WEB/1005', engine: 'gemini', handIn: true })]);
    });
});

describe('hand-ins have their own share of the day, so the backlog keeps the rest', () => {
    it('past 100 hand-in checks today, a hand-in waits for a person; the backlog and a coordinator\'s re-check still get theirs', async () => {
        logged(100, (i) => ({ employeeId: 'TEN/WEB/2' + i, handIn: true }));
        add('h1', { employeeId: 'TEN/WEB/1006' });
        expect(await precheck.run('h1', { screenshotExpected: false, review: true })).toMatchObject({ by: 'rules' });
        expect(mockGemini.ask).not.toHaveBeenCalled();
        expect(mockLogs[100]).toMatchObject({ employeeId: 'TEN/WEB/1006', engine: '', handIn: true });

        // The backlog (and "check again") ask without `review`: 101 of 150 today, so the AI is asked.
        add('b1', { employeeId: 'TEN/WEB/1007' });
        expect(await precheck.run('b1', { screenshotExpected: false, notify: false })).toMatchObject({ by: 'ai' });
        expect(mockGemini.ask).toHaveBeenCalledTimes(1);
        expect(mockLogs[101]).toMatchObject({ employeeId: 'TEN/WEB/1007', engine: 'gemini', handIn: false });
    });

    it('checks the backlog made do not use the hand-ins\' share', async () => {
        logged(120, (i) => ({ employeeId: 'TEN/WEB/3' + i, handIn: false }));
        add('h2', { employeeId: 'TEN/WEB/1008' });
        expect(await precheck.run('h2', { screenshotExpected: false, review: true })).toMatchObject({ by: 'ai' });
    });

    it('a burst of hand-ins cannot all pass the hand-ins\' count either', async () => {
        logged(98, (i) => ({ employeeId: 'TEN/WEB/4' + i, handIn: true }));
        const ids = ['c1', 'c2', 'c3', 'c4', 'c5'];
        ids.forEach((id, i) => add(id, { employeeId: 'TEN/WEB/50' + i }));
        const out = await Promise.all(ids.map((id) => precheck.run(id, { screenshotExpected: false, review: true })));
        expect(out.filter((c) => c.by === 'ai')).toHaveLength(2);
        expect(mockGemini.ask).toHaveBeenCalledTimes(2);
    });

    it('the shares are the ones the backlog and the coordinators are told about', () => {
        expect(precheck.PRECHECKS_PER_DAY).toBe(150);
        expect(precheck.HANDIN_PRECHECKS_PER_DAY).toBe(100);
        expect(precheck.PRECHECKS_PER_STUDENT_DAY).toBe(10);
    });
});

describe('a repository the server\'s token can read but a visitor cannot is a missing one', () => {
    const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
    const isGit = (url) => /\.git\/info\/refs/.test(url);
    // GitHub as it answers a server holding a token that can read ten-org's private repositories.
    function github() {
        mockFetch.mockImplementation(async (url, opts = {}) => {
            const token = (opts.headers || {}).Authorization === 'Bearer server-token';
            if (isGit(url)) return reply(401, '');
            if (/\/repos\/ten-org\/internal$/.test(url) && token) {
                // Renamed since: the API follows the old name to the new one.
                return reply(200, { full_name: 'ten-org/billing-core-2027', private: true, visibility: 'private', description: 'Internal billing', language: 'Go', pushed_at: '2026-11-30T10:00:00Z', default_branch: 'main' });
            }
            if (/\/repos\/ten-org\/staff-only$/.test(url) && token) {
                return reply(200, { full_name: 'ten-org/staff-only', private: false, visibility: 'internal', description: 'Enterprise-internal', language: 'Python', default_branch: 'main' });
            }
            if (/\/git\/trees\//.test(url) && token) return reply(200, { tree: [{ path: 'payroll.csv', type: 'blob' }] });
            if (/raw\.githubusercontent/.test(url)) return reply(200, '# Internal notes');
            return reply(404, { message: 'Not Found' });
        });
    }

    it('githubRepo keeps nothing of it, not even its name, and reads no further', async () => {
        process.env.GITHUB_TOKEN = 'server-token';
        github();
        const r = await precheck.githubRepo({ owner: 'ten-org', repo: 'internal' });
        expect(r.public).toBe(false);
        expect(r.fullName).toBeUndefined();
        expect(JSON.stringify(r)).not.toMatch(/billing|Go|2026|ten-org/);
        expect(mockFetch).toHaveBeenCalledTimes(1);
        // Visible only inside an organisation is not public either.
        mockFetch.mockClear();
        const s = await precheck.githubRepo({ owner: 'ten-org', repo: 'staff-only' });
        expect(s.public).toBe(false);
        expect(JSON.stringify(s)).not.toMatch(/staff-only|Python|payroll/);
        expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('the student\'s own submission, and the AI\'s prompt, read exactly as for a repository that does not exist', async () => {
        process.env.GITHUB_TOKEN = 'server-token';
        github();
        add('p1', { task: 'Week 2: Landing page', githubLink: 'https://github.com/ten-org/internal' });
        add('p2', { task: 'Week 2: Landing page', githubLink: 'https://github.com/ten-org/no-such-repo' });
        await precheck.run('p1', { screenshotExpected: false });
        await precheck.run('p2', { screenshotExpected: false });
        const [a, b] = [mockSubs.get('p1').aiCheck, mockSubs.get('p2').aiCheck];
        expect(a.repo).toEqual({ public: false, fullName: '', language: '', pushedAt: null, empty: false, filesUnread: false, unknown: '' });
        expect(a.repo).toEqual(b.repo);
        expect(a.problems).toEqual(b.problems);
        expect(a.link).toEqual(Object.assign({}, b.link, { url: a.link.url }));
        const [pa, pb] = mockGemini.ask.mock.calls.map((c) => c[0]);
        expect(pa).toBe(pb);
        expect(pa).not.toMatch(/billing|ten-org/);
    });
});

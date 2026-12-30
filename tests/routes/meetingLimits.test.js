'use strict';

/**
 * @jest-environment node
 *
 * The Interview Room (routes/v2/meeting.js -> services/aiMeeting.js) pays for
 * AI turns (Gemini or Claude) and for Amazon Polly's voice. Its limits must
 * hold when requests arrive together, and it must pay only for its own work:
 *
 *   voice     another spelling of the session id is not another paid line; an
 *             interview that has ended is not voiced; each student has
 *             VOICES_PER_DAY (40) lines a day.
 *   limits    the day's AI turns, the month's Claude interviews, one interview
 *             per student and one paid turn per question are taken before the
 *             AI is paid. Checked first and counted after, requests sent
 *             together all passed. A turn that fails is given back.
 *   warnings  "left" or "object", not a name every plain object inherits; the
 *             report is emailed after the end is saved, and only once.
 *   records   a student record without an Employee ID never reads other
 *             students' records into its interview, and keeps the day's limit.
 *
 * The real router, service and services/aiCoordinator.js run on in-memory
 * models that act like MongoDB where it matters here: each request gets its
 * own copy of a session; a save checks the warning kind and can be made
 * conditional ($where); each update is atomic on its own; a filter on an
 * undefined field matches documents without that field (the driver sends
 * null); and every call yields, so requests sent together interleave as they
 * do on a server.
 */

const express = require('express');
const request = require('supertest');

const mockDb = {};
const mockTick = () => new Promise((resolve) => setImmediate(resolve));
// MongoDB's matching for the filters the room uses.
function mockWhere(doc, filter) {
    return Object.entries(filter || {}).every(([k, want]) => {
        const have = doc[k];
        if (want === undefined || want === null) return have === undefined || have === null;
        if (want instanceof Date) return have instanceof Date && have.getTime() === want.getTime();
        if (typeof want === 'object' && !Array.isArray(want)) {
            if ('$in' in want) return want.$in.map(String).includes(String(have));
            if ('$ne' in want) return want.$ne === null ? have != null : have !== want.$ne;
            if ('$gte' in want) return have >= want.$gte;
            if ('$lt' in want) return have < want.$lt;
            if ('$gt' in want) return have > want.$gt;
            return false;
        }
        return String(have) === String(want);
    });
}
const mockChain = (rows) => {
    const q = { sort: () => q, limit: () => q, select: () => q, lean: () => q, then: (res, rej) => mockTick().then(() => rows).then(res, rej) };
    return q;
};
function mockReply(prompt) {
    const m = prompt.match(/ask question (\d) of 8/);
    if (/The interview is starting/.test(prompt)) return { question: 'What breaks first when your API is slow?', done: false };
    return m ? { score: 6, feedback: 'Right idea.', ideal: 'An ideal answer.', question: `Why does question ${m[1]} matter?`, done: false }
        : { score: 7, feedback: 'Complete.', ideal: 'Ideal.', question: '', done: true, summary: 'A summary.', overall: 7 };
}

jest.mock('../../models/MeetingSession', () => {
    // Mongoose casts a 24-hex id in any letter case (or a 12-character string) to the same ObjectId.
    const castId = (v) => {
        const s = String(v);
        return /^[0-9a-f]{24}$/i.test(s) ? s.toLowerCase() : s.length === 12 ? Buffer.from(s).toString('hex') : null;
    };
    const matches = (doc, f) => Object.entries(f).every(([k, v]) => (k === '_id' ? castId(v) === doc._id : mockWhere(doc, { [k]: v })));
    const stored = () => [...mockDb.sessions.values()];
    class Session {
        constructor(doc) {
            Object.assign(this, { turns: [], topics: [], warnings: [], proctor: null, overall: null, summary: '', emailed: false, endedAt: null,
                trial: false, engine: 'gemini', claudeModel: '', difficulty: 'medium', startedAt: new Date() }, doc);
        }
        async save() {
            await mockTick();
            if (mockDb.failSaves > 0) { mockDb.failSaves -= 1; throw new Error('database unavailable'); }
            const bad = (this.warnings || []).find((w) => !['left', 'object'].includes(w.kind));
            if (bad) throw Object.assign(new Error(`warnings.kind: \`${bad.kind}\` is not a valid enum value`), { name: 'ValidationError' });
            const now = mockDb.sessions.get(this._id);
            if (this.$where && !(now && matches(now, this.$where))) throw Object.assign(new Error('No document found'), { name: 'DocumentNotFoundError' });
            const { $where, ...data } = this;   // $where is the save's condition, not a field
            mockDb.sessions.set(this._id, structuredClone(data));
            return this;
        }
        static async create(doc) {
            await mockTick();
            const s = new Session(doc);
            s._id = 'abcdef' + String(++mockDb.ids).padStart(18, '0');
            mockDb.sessions.set(s._id, structuredClone({ ...s }));
            return s;
        }
        static findOne(f) {
            const run = async () => {
                await mockTick();
                const row = stored().filter((d) => matches(d, f)).sort((a, b) => b.startedAt - a.startedAt)[0];
                return row ? new Session(structuredClone(row)) : null;
            };
            const q = { sort: () => q, lean: () => q, then: (res, rej) => run().then(res, rej) };
            return q;
        }
        static async exists(f) { await mockTick(); return stored().some((d) => matches(d, f)) ? { _id: 'x' } : null; }
        static async countDocuments(f) { await mockTick(); return stored().filter((d) => matches(d, f)).length; }
        static find(f) { return mockChain(stored().filter((d) => matches(d, f)).map((d) => structuredClone(d))); }
    }
    return Session;
});
jest.mock('../../models/InterviewSetting', () => ({ findById: () => ({ lean: async () => mockDb.setting }) }));
jest.mock('../../models/AiCoordinatorLog', () => ({
    create: async (row) => { await mockTick(); const r = Object.assign({ createdAt: new Date() }, row); mockDb.logs.push(r); return r; },
    countDocuments: async (f) => { await mockTick(); return mockDb.logs.filter((l) => mockWhere(l, f)).length; }
}));
jest.mock('../../models/TaskAssignment', () => ({ find: (f) => mockChain(mockDb.assignments.filter((a) => mockWhere(a, f))) }));
jest.mock('../../models/new/StudentTaskProgress', () => ({ find: () => mockChain([]) }));
jest.mock('../../services/v2/taskEngine', () => ({ journeyOf: async () => ({ rows: [] }) }));
jest.mock('../../models/new/DomainTask', () => ({ find: () => mockChain([]) }));
jest.mock('../../models/Coordinator', () => ({ find: () => mockChain([]), distinct: async () => [] }));
jest.mock('../../models/Attendance', () => ({ find: () => mockChain([]) }));
jest.mock('mongoose', () => {
    const real = jest.requireActual('mongoose');
    // The real models/MeetingUsage.js builds its schema here and gets this in-memory model: each
    // update is atomic, and a second row with the same _id is refused as MongoDB refuses it.
    class Schema { index() { return this; } }
    const usage = {
        updateOne: async ({ _id, used }, update) => {
            await mockTick();
            const row = mockDb.usage.get(_id);
            if (!row || !mockWhere(row, { used })) return { modifiedCount: 0 };
            row.used += update.$inc.used;
            Object.assign(row, update.$set || {});
            return { modifiedCount: 1 };
        },
        countDocuments: async ({ _id }) => { await mockTick(); return mockDb.usage.has(_id) ? 1 : 0; },
        create: async (row) => {
            await mockTick();
            if (mockDb.usage.has(row._id)) throw Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
            mockDb.usage.set(row._id, { ...row });
            return row;
        }
    };
    const submissions = { find: (f) => mockChain(mockDb.submissions.filter((s) => mockWhere(s, f))) };
    return {
        Schema,
        models: {},
        Types: { ObjectId: { isValid: (id) => real.Types.ObjectId.isValid(id) } },
        model: (name) => (name === 'MeetingUsage' ? usage : submissions)
    };
});
jest.mock('../../utils/gemini', () => ({
    ready: () => true,
    ask: async (prompt) => {
        mockDb.gemini.push(prompt);
        await mockTick(); await mockTick();
        if (mockDb.geminiFails > 0) { mockDb.geminiFails -= 1; throw new Error('503 overloaded'); }
        return mockReply(prompt);
    },
    Type: { OBJECT: 'OBJECT', STRING: 'STRING', BOOLEAN: 'BOOLEAN', INTEGER: 'INTEGER' }
}));
jest.mock('../../utils/claude', () => ({
    MODELS: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
    ready: () => mockDb.claudeReady,
    ask: async (prompt) => {
        mockDb.claude.push(prompt);
        await mockTick(); await mockTick();
        if (mockDb.claudeFails > 0) { mockDb.claudeFails -= 1; throw new Error('Claude did not answer'); }
        return mockReply(prompt);
    }
}));
jest.mock('../../utils/speech', () => ({
    ready: () => true,
    voice: () => 'Kajal',
    speak: async (text) => {
        await mockTick();
        if (mockDb.pollyFails > 0) { mockDb.pollyFails -= 1; return null; }
        mockDb.spoken.push(text);
        return Buffer.from('ID3 mp3 ' + mockDb.spoken.length);
    }
}));
jest.mock('../../utils/mailer', () => ({
    mailerReady: () => true,
    isSendableAddress: (a) => /@/.test(String(a || '')),
    escapeHtml: (s) => String(s),
    renderEmail: (o) => `${o.heading}|${o.bodyHtml}`,
    createEmailTransporter: () => ({ sendMail: async (m) => { await mockTick(); mockDb.mails.push(m); } }),
    EMAIL_FROM: 'TEN <noreply@test>',
    PORTAL_URL: 'https://portal.test'
}));
jest.mock('../../services/studioAccess', () => ({ getStudioAccess: async () => ({ portals: { course: { granted: false } } }) }));
jest.mock('../../middleware/sessionAuth', () => ({
    requireStudent: (req, res, next) => { req.student = mockDb.students[req.get('x-test-student')]; next(); }
}));

const meeting = require('../../services/aiMeeting');
const MeetingSession = require('../../models/MeetingSession');
const app = express();
app.use(express.json());
app.use('/api/v2/meeting', require('../../routes/v2/meeting'));

const SUNDAY = new Date('2026-12-13T06:00:00Z');   // an interview Sunday, 11:30 IST
const FACE = { checker: 'mediapipe' };
const ANSWERED = 'That question is already answered. Wait for the next one.';
const LIMIT = 'The AI has answered you many times today. It picks up again tomorrow; your coordinator is in Messages if it cannot wait.';
const VOICES_PER_DAY = 40;

const person = (name, n, extra = {}) => Object.assign({ _id: `64b7f0c2a1b2c3d4e5f607${String(n).padStart(2, '0')}`, name, email: `${name.toLowerCase().replace(/\s+/g, '')}@x.in`, domain: 'Web Development' }, extra);
const post = (path, body, who = 'priya') => request(app).post('/api/v2/meeting' + path).set('x-test-student', who).send(body);
const together = (n, fn) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const sessionsOf = (who) => [...mockDb.sessions.values()].filter((s) => s.studentId === mockDb.students[who]._id);
const starts = () => mockDb.gemini.concat(mockDb.claude).filter((p) => /The interview is starting/.test(p)).length;

/** An interview stored as the page left it: earlier questions answered, the last one waiting. */
async function stored(who, { questions = 1, warnings = 0, ended = false } = {}) {
    const s = await MeetingSession.create({
        studentId: mockDb.students[who]._id, employeeId: mockDb.students[who].employeeId || '', domain: 'Web Development', difficulty: 'medium',
        turns: Array.from({ length: questions }, (_, i) => ({ question: `Stored question ${i + 1} for ${who}?`, answer: i < questions - 1 ? 'An answer.' : '', score: i < questions - 1 ? 6 : null, feedback: '', ideal: '', seconds: 0 })),
        warnings: Array.from({ length: warnings }, () => ({ kind: 'left', at: new Date() })),
        endedAt: ended ? new Date() : null
    });
    return String(s._id);
}
const logTurns = (who, n) => {
    for (let i = 0; i < n; i++) {
        const s = mockDb.students[who];
        mockDb.logs.push({ kind: 'meeting', source: 'interview', employeeId: s.employeeId || '', studentId: s._id, question: 'q', reply: 'r', createdAt: new Date() });
    }
};

beforeAll(() => {
    // Only the clock is fixed; timers and setImmediate run as normal.
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'hrtime', 'performance'] });
    jest.setSystemTime(SUNDAY);
});
afterAll(() => jest.useRealTimers());
beforeEach(() => {
    delete process.env.INTERVIEW_OPEN;
    delete process.env.AI_COORDINATOR;
    meeting._internal.voiceCache.clear();
    Object.assign(mockDb, {
        sessions: new Map(), ids: 0, usage: new Map(), logs: [], submissions: [], assignments: [], setting: null,
        gemini: [], claude: [], spoken: [], mails: [], claudeReady: false, geminiFails: 0, claudeFails: 0, pollyFails: 0, failSaves: 0,
        students: {
            priya: person('Priya Nair', 1, { employeeId: 'TEN/WEB/1005' }),
            ravi: person('Ravi Kumar', 2, { employeeId: 'TEN/WEB/1006' }),
            // Older records: no Employee ID.
            old1: person('Asha Rao', 3),
            old2: person('Vikram Sen', 4)
        }
    });
    for (let i = 0; i <= 6; i++) mockDb.students['c' + i] = person('Claude Student' + i, 10 + i, { employeeId: `TEN/WEB/20${i}` });
});

describe('the interviewer\'s voice', () => {
    it('voices each line once: another spelling of the session id is not a new paid line', async () => {
        const id = await stored('priya');
        const line = { n: 1, lead: 'greet' };
        expect((await post('/voice', { sessionId: id, ...line })).status).toBe(200);
        const spellings = [id.toUpperCase(), 'A' + id.slice(1), 'aB' + id.slice(2), 'abC' + id.slice(3), 'abcD' + id.slice(4), 'ABCDEF' + id.slice(6)];
        const statuses = [];
        for (const sessionId of spellings) statuses.push((await post('/voice', { sessionId, ...line })).status);
        expect(statuses).toEqual([204, 204, 204, 204, 204, 204]);   // the page then uses the device's voice
        expect((await post('/voice', { sessionId: id, ...line })).status).toBe(200);   // the same line again, from memory
        expect(mockDb.spoken).toHaveLength(1);
    });

    it('does not voice an interview that has ended', async () => {
        const id = await stored('priya', { questions: 2, ended: true });
        expect((await post('/voice', { sessionId: id, n: 2, lead: 'ack' })).status).toBe(204);
        expect(mockDb.spoken).toEqual([]);
    });

    it('gives each student VOICES_PER_DAY paid lines a day; a line Polly did not send is not counted', async () => {
        const ids = [await stored('priya', { questions: 8 }), await stored('priya', { questions: 8 }), await stored('priya', { questions: 8 })];
        mockDb.pollyFails = 1;
        expect((await post('/voice', { sessionId: ids[0], n: 1, lead: 'begin' })).status).toBe(204);
        const statuses = [];
        for (const sessionId of ids) {
            for (let n = 1; n <= 8; n++) {
                for (const lead of ['begin', 'ack']) statuses.push((await post('/voice', { sessionId, n, lead })).status);
            }
        }
        expect(mockDb.spoken).toHaveLength(VOICES_PER_DAY);                         // 48 different lines asked for
        expect(statuses.filter((s) => s === 200)).toHaveLength(VOICES_PER_DAY);
        expect(statuses.slice(VOICES_PER_DAY)).toEqual(Array(48 - VOICES_PER_DAY).fill(204));
        expect((await post('/voice', { sessionId: ids[0], n: 1, lead: 'begin' })).status).toBe(200);   // a line already voiced still plays
        // Another student has a day of their own.
        expect((await post('/voice', { sessionId: await stored('ravi'), n: 1, lead: 'begin' }, 'ravi')).status).toBe(200);
    });
});

describe('limits taken before the AI is paid', () => {
    it('marks an answer sent ten times at once once, with one paid turn', async () => {
        const { body } = await post('/interview/start', { difficulty: 'medium' });
        const paid = mockDb.gemini.length;
        const replies = await together(10, () => post('/interview/answer', { sessionId: body.sessionId, answer: 'The request hangs.', seconds: 30, proctor: FACE }));
        expect(mockDb.gemini.length - paid).toBe(1);
        expect(replies.filter((r) => r.status === 200).map((r) => r.body.question)).toEqual(['Why does question 2 matter?']);
        expect(replies.filter((r) => r.status === 400).map((r) => r.body.message)).toEqual(Array(9).fill(ANSWERED));
        const s = mockDb.sessions.get(body.sessionId);
        expect(s.turns.map((t) => t.answer || '')).toEqual(['The request hangs.', '']);
    });

    it('holds the day\'s AI turns when answers to several interviews arrive together, and gives back a turn no AI answered', async () => {
        const ids = [];
        for (let i = 0; i < 8; i++) ids.push(await stored('priya'));   // interviews left open by earlier requests
        logTurns('priya', meeting.TURNS_PER_DAY - 1);
        mockDb.geminiFails = 1;
        expect((await post('/interview/answer', { sessionId: ids[0], answer: 'An answer.', proctor: FACE })).status).toBe(503);
        const paid = mockDb.gemini.length;
        const replies = await together(8, (i) => post('/interview/answer', { sessionId: ids[i], answer: 'An answer.', proctor: FACE }));
        expect(mockDb.gemini.length - paid).toBe(1);                              // the last turn of the day, once
        expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
        expect(replies.filter((r) => r.status === 400).map((r) => r.body.message)).toEqual(Array(7).fill(LIMIT));
    });

    it('begins one interview, with one paid first question, when a student\'s starts arrive together', async () => {
        const replies = await together(5, () => post('/interview/start', { difficulty: 'hard' }, 'ravi'));
        expect(sessionsOf('ravi')).toHaveLength(1);
        expect(starts()).toBe(1);
        const ok = replies.filter((r) => r.status === 200);
        expect(new Set(ok.map((r) => r.body.sessionId))).toEqual(new Set([sessionsOf('ravi')[0]._id]));
        for (const r of replies.filter((x) => x.status !== 200)) expect(r.body.message).toBe('Your interview is being set up. Wait a moment, then reload the page.');
        // Joining again resumes it.
        const again = await post('/interview/start', { difficulty: 'easy' }, 'ravi');
        expect(again.body).toMatchObject({ sessionId: sessionsOf('ravi')[0]._id, resumed: true });
    });

    it('holds the month\'s Claude interviews when interviews start together, and gives back one that did not begin', async () => {
        mockDb.setting = { engine: 'claude', claudeModel: 'claude-haiku-5-5', claudeMonthlyCap: 2 };
        mockDb.claudeReady = true;
        mockDb.claudeFails = 1; mockDb.geminiFails = 1;
        expect((await post('/interview/start', { difficulty: 'medium' }, 'c0')).status).toBe(503);   // no AI answered: nothing begun
        expect(sessionsOf('c0')).toEqual([]);
        const asked = mockDb.claude.length;
        const replies = await together(6, (i) => post('/interview/start', { difficulty: 'medium' }, 'c' + (i + 1)));
        expect(replies.map((r) => r.status)).toEqual(Array(6).fill(200));
        const engines = [...mockDb.sessions.values()].map((s) => s.engine);
        expect(engines.filter((e) => e === 'claude')).toHaveLength(2);
        expect(engines.filter((e) => e === 'gemini')).toHaveLength(4);
        expect(mockDb.claude.length - asked).toBe(2);
    });
});

describe('warnings', () => {
    it('knows only "left" and "object": a name every object inherits is unknown, and nothing is stored or sent', async () => {
        const id = await stored('priya', { questions: 2, warnings: 2 });
        for (const kind of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf']) {
            expect(await post('/interview/warning', { sessionId: id, kind, proctor: FACE }).then((r) => [r.status, r.body.message])).toEqual([400, 'Unknown warning.']);
        }
        expect(mockDb.mails).toEqual([]);
        expect(mockDb.sessions.get(id)).toMatchObject({ endedAt: null, warnings: [{ kind: 'left' }, { kind: 'left' }] });
    });

    it('emails the report only once the end is saved, and only once', async () => {
        const id = await stored('priya', { questions: 2, warnings: 2 });
        mockDb.failSaves = 1;
        expect((await post('/interview/warning', { sessionId: id, kind: 'left', proctor: FACE })).status).toBe(500);
        expect(mockDb.mails).toEqual([]);
        expect(mockDb.sessions.get(id).endedAt).toBeNull();
        expect((await post('/interview/warning', { sessionId: id, kind: 'left', proctor: FACE })).body).toMatchObject({ ended: true, warnings: 3 });
        expect(mockDb.mails).toHaveLength(1);
        expect((await post('/interview/warning', { sessionId: id, kind: 'left', proctor: FACE })).body.message).toBe('This interview is over.');
        expect(mockDb.mails).toHaveLength(1);
        expect(mockDb.sessions.get(id)).toMatchObject({ emailed: true, summary: expect.stringContaining('ended after 3 warnings') });
    });

    it('sends one report when the third warning and a finish arrive together', async () => {
        const id = await stored('priya', { questions: 2, warnings: 2 });
        const replies = await Promise.all([
            ...Array.from({ length: 3 }, () => post('/interview/warning', { sessionId: id, kind: 'left', proctor: FACE })),
            ...Array.from({ length: 2 }, () => post('/interview/finish', { sessionId: id, proctor: FACE }))
        ]);
        expect(mockDb.mails).toHaveLength(1);
        expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
        expect(replies.filter((r) => r.status === 400).map((r) => r.body.message)).toEqual(Array(4).fill('This interview is over.'));
        expect(mockDb.sessions.get(id).endedAt).not.toBeNull();
    });
});

describe('a student record without an Employee ID', () => {
    beforeEach(() => {
        mockDb.submissions = [
            { task: 'OLD2-TASK-MARKER', status: 'Rejected', feedback: 'OLD2-FEEDBACK-MARKER', reviewedOnce: true, submittedAt: new Date() },   // the other older record's work
            { employeeId: 'TEN/WEB/1005', task: 'PRIYA-OWN-TASK', status: 'Pending', feedback: 'No Feedback Yet', reviewedOnce: false, submittedAt: new Date() }
        ];
        mockDb.assignments = [{ employeeId: 'TEN/WEB/1005', title: 'PRIYA-ASSIGNMENT', description: 'Her own task.' }];
    });

    it('never reads another student\'s work or coordinator feedback into its interview', async () => {
        expect((await post('/interview/start', { difficulty: 'easy' }, 'old1')).status).toBe(200);
        const prompt = mockDb.gemini[mockDb.gemini.length - 1];
        expect(prompt).toContain('Domain: Web Development');
        expect(prompt).not.toMatch(/OLD2-TASK-MARKER|OLD2-FEEDBACK-MARKER|PRIYA-/);
        // A student with an Employee ID still gets their own tasks and work.
        expect((await post('/interview/start', { difficulty: 'easy' }, 'priya')).status).toBe(200);
        const own = mockDb.gemini[mockDb.gemini.length - 1];
        expect(own).toContain('PRIYA-ASSIGNMENT');
        expect(own).toContain('PRIYA-OWN-TASK');
        expect(own).not.toContain('OLD2-');
    });

    it('keeps the day\'s AI turn limit', async () => {
        logTurns('old1', meeting.TURNS_PER_DAY);
        const r = await post('/interview/start', { difficulty: 'easy' }, 'old1');
        expect([r.status, r.body.message]).toEqual([400, LIMIT]);
        expect(mockDb.gemini).toEqual([]);
    });
});

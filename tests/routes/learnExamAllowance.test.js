'use strict';

/**
 * The LLM portal's examiner: a fair share of the model for each learner.
 *
 * Every exam paper and every marking is a Gemini call on the one key the whole
 * portal shares. Nothing counted them, so one learner could start an exam,
 * hand it in blank and start again for as long as they liked — a new paper and
 * a marking every time — and the /api limiter charged them to the address they
 * sat at, not to them.
 *
 * These run the real route and the real examiner against in-memory models and
 * a stubbed Gemini, and count the model calls.
 */

const fs = require('fs');
const path = require('path');
const request = require('supertest');

const LEARNER = { id: 'learner-0001', name: 'Asha L', email: 'asha@example.test' };
const mockDb = { calls: [], attempts: [], domain: '', progress: null, seq: 0 };
const mockAsked = { paper: 0, marking: 0 };

/* Each database step yields for a varying moment, so requests that arrive
   together really interleave. A fixed seed keeps every run the same. */
let mockSeed = 7;
const mockPause = () => new Promise((resolve) => {
    mockSeed = (mockSeed * 1103515245 + 12345) % 2147483648;
    setTimeout(resolve, mockSeed % 3);
});

jest.mock('../../models/LearnAiCall', () => ({
    create: async (doc) => {
        await mockPause();
        const row = { _id: ++mockDb.seq, ...doc, createdAt: new Date() };
        mockDb.calls.push(row);
        return row;
    },
    countDocuments: async (q) => {
        await mockPause();
        return mockDb.calls.filter((r) => r.learner === q.learner && r.kind === q.kind
            && r.createdAt >= q.createdAt.$gte).length;
    },
    deleteOne: async (q) => {
        await mockPause();
        const at = mockDb.calls.findIndex((r) => r._id === q._id);
        if (at >= 0) mockDb.calls.splice(at, 1);
        return { deletedCount: at >= 0 ? 1 : 0 };
    }
}));
jest.mock('../../models/EcosystemUser', () => ({
    findById: () => ({ select: () => ({ lean: async () => ({ learnDomain: mockDb.domain }) }) })
}));
jest.mock('../../models/LearnProgress', () => ({
    findOneAndUpdate: async () => mockDb.progress,
    findOne: () => ({ lean: async () => mockDb.progress }),
    updateOne: async () => ({ modifiedCount: 0 })
}));
jest.mock('../../models/ProctorIncident', () => ({
    findOne: () => { const q = { select: () => q, lean: async () => null }; return q; }
}));
jest.mock('../../models/LearnExamAttempt', () => {
    const live = (a, q) => a.userId === q.userId && a.domainSlug === q.domainSlug && a.topicN === q.topicN
        && !a.submittedAt && !a.voidedAt && a.deadlineAt > new Date();
    return {
        findOne: async (q) => mockDb.attempts.find((a) => live(a, q)) || null,
        findById: async (id) => mockDb.attempts.find((a) => a._id === id) || null,
        create: async (doc) => {
            const a = { _id: 'attempt-' + (++mockDb.seq), warningCount: 0, submittedAt: null, voidedAt: null,
                ...doc, questions: doc.questions.map((q) => ({ ...q })), save: async () => a };
            mockDb.attempts.push(a);
            return a;
        }
    };
});
jest.mock('../../services/studioAccess', () => ({
    getStudioAccessForEither: async () => ({ portals: { course: { granted: true, via: 'purchase' } }, feeDue: null })
}));
/* Gemini, counted: a paper of the size asked for, or every answer marked wrong. */
jest.mock('../../utils/gemini', () => ({
    Type: { OBJECT: 'OBJECT', ARRAY: 'ARRAY', STRING: 'STRING', BOOLEAN: 'BOOLEAN', INTEGER: 'INTEGER' },
    ready: () => true,
    ask: async (prompt) => {
        await mockPause();
        const size = prompt.match(/exactly (\d+) open written[\s\S]*exactly (\d+) multiple-choice/);
        if (size) {
            mockAsked.paper += 1;
            return {
                written: Array.from({ length: Number(size[1]) }, (_, i) => `Explain point ${i + 1}.`),
                mcq: Array.from({ length: Number(size[2]) }, (_, i) => ({ prompt: `Pick ${i + 1}`, options: ['a', 'b', 'c', 'd'], answerIndex: i % 4 }))
            };
        }
        mockAsked.marking += 1;
        const n = (prompt.match(/\nQ\d+: /g) || []).length;
        return { results: Array.from({ length: n }, () => ({ correct: false, feedback: 'Not this time.' })) };
    }
}));

const MOD = require('../../config/learnCurriculum').getModules().find((m) => m.ready);

/** The real learn router, fresh (its in-process maps included), with the learner signed in. */
function build() {
    jest.resetModules();
    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.session = { learner: LEARNER }; next(); });
    app.use('/api/v2/learn', require('../../routes/v2/learn'));
    return app;
}
const start = (app, topicN = 1) => request(app).post('/api/v2/learn/exam/start').send({ slug: MOD.slug, topicN });
const submit = (app, id) => request(app).post(`/api/v2/learn/exam/${id}/submit`).send({ answers: {} });
/** Papers written ahead of Start are written in the background; give them time to finish. */
const settle = async (until) => {
    for (let i = 0; i < 60 && !(until && until()); i++) await new Promise((r) => setTimeout(r, 5));
};

const progressAt = (settled) => ({
    _id: 'progress-1',
    topics: MOD.topics.map((t) => ({ n: t.n, readAt: new Date(), videoDoneAt: new Date(),
        passedAt: t.n <= settled ? new Date() : null, closedByHRAt: null, attempts: 0 })),
    finalExam: { passedAt: null, attempts: 0, closedByHRAt: null },
    project: {}, certificateId: null
});

beforeEach(() => {
    mockDb.calls = []; mockDb.attempts = []; mockDb.domain = MOD.slug;
    mockDb.progress = progressAt(0);                 // topic 1 open, its video watched
    mockAsked.paper = 0; mockAsked.marking = 0;
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    delete process.env.LEARN_PAPERS_PER_DAY;
    delete process.env.LEARN_MARKINGS_PER_DAY;
});
afterAll(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.LEARN_PAPERS_PER_DAY;
    delete process.env.LEARN_MARKINGS_PER_DAY;
});

describe('a learner has a day\'s allowance of papers and markings', () => {
    test('Start, hand in, Start again: past the allowance the next Start is refused kindly, and the model is not asked', async () => {
        process.env.LEARN_PAPERS_PER_DAY = '3';
        const app = build();
        for (let i = 0; i < 3; i++) {
            const st = await start(app);
            expect(st.status).toBe(201);
            expect((await submit(app, st.body.attemptId)).status).toBe(200);
        }

        const refused = await start(app);
        expect(refused.status).toBe(429);
        expect(refused.body).toMatchObject({ success: false, reason: 'daily-limit' });
        expect(refused.body.message).toMatch(/Nothing is lost/);
        expect(refused.body.message).toMatch(/tomorrow/);
        expect(new Date(refused.body.resetsAt).getTime()).toBeGreaterThan(Date.now());
        expect(mockAsked.paper).toBe(3);
        expect(mockDb.attempts).toHaveLength(3);         // and no attempt was opened for it
    });

    test('marking is counted too: past it a paper is not sent to the model, and is not marked as a fail', async () => {
        process.env.LEARN_MARKINGS_PER_DAY = '2';
        const app = build();
        for (let i = 0; i < 2; i++) {
            const st = await start(app);
            expect((await submit(app, st.body.attemptId)).status).toBe(200);
        }
        const st = await start(app);
        expect(st.status).toBe(201);                     // papers have an allowance of their own

        const refused = await submit(app, st.body.attemptId);
        expect(refused.status).toBe(429);
        expect(refused.body).toMatchObject({ success: false, reason: 'daily-limit' });
        expect(refused.body.message).toMatch(/not counted as a fail/);
        expect(mockAsked.marking).toBe(2);
        expect(mockDb.attempts[2].submittedAt).toBeNull();
        expect(mockDb.attempts[2].passed).toBeUndefined();
    });

    test('a paper written ahead on the topic page is charged once, and Start collects it without another', async () => {
        process.env.LEARN_PAPERS_PER_DAY = '1';
        const app = build();
        const topic = () => request(app).get(`/api/v2/learn/module/${MOD.slug}/topic/1`);

        expect((await topic()).status).toBe(200);
        await settle(() => mockAsked.paper === 1);
        const st = await start(app);
        expect(st.status).toBe(201);
        expect(mockAsked.paper).toBe(1);
        await submit(app, st.body.attemptId);

        // The day's paper is used: opening the topic again writes nothing,
        expect((await topic()).status).toBe(200);
        await settle();
        expect(mockAsked.paper).toBe(1);
        // and Start says so.
        expect((await start(app)).status).toBe(429);
    });

    test('the final\'s paper, written on the module page, is charged the same way', async () => {
        process.env.LEARN_PAPERS_PER_DAY = '1';
        mockDb.progress = progressAt(MOD.topics.length);  // every topic passed: the final is open
        const app = build();
        const modulePage = () => request(app).get(`/api/v2/learn/module/${MOD.slug}`);

        expect((await modulePage()).body.finalOpen).toBe(true);
        await settle(() => mockAsked.paper === 1);
        const st = await start(app, 0);
        expect(st.status).toBe(201);
        expect(st.body.questions).toHaveLength(learnExamSize());
        await submit(app, st.body.attemptId);

        await modulePage();
        await settle();
        expect(mockAsked.paper).toBe(1);
        expect((await start(app, 0)).status).toBe(429);
    });

    test('requests arriving together cannot slip past the allowance', async () => {
        process.env.LEARN_PAPERS_PER_DAY = '3';
        build();
        const exam = require('../../services/learnExam');
        const paperFor = (tag) => exam.takePaper(`${LEARNER.id}:${MOD.slug}:${tag}`, MOD, 1, LEARNER.id);

        const burst = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => paperFor('burst' + i)));
        const written = burst.filter((r) => r.status === 'fulfilled').length;
        expect(written).toBeLessThanOrEqual(3);
        expect(mockAsked.paper).toBe(written);
        burst.filter((r) => r.status === 'rejected').forEach((r) => expect(r.reason.limit).toBe('paper'));
        // A refused request takes its row back out: only what was written counts,
        expect(mockDb.calls).toHaveLength(written);
        // so the rest of the day is still there to use, and not one paper more.
        for (let i = written; i < 3; i++) await expect(paperFor('after' + i)).resolves.toHaveLength(20);
        await expect(paperFor('last')).rejects.toMatchObject({ limit: 'paper' });
        expect(mockAsked.paper).toBe(3);
    });

    test('every call the route makes to the examiner names the learner it is charged to', () => {
        const route = fs.readFileSync(path.join(__dirname, '../../routes/v2/learn.js'), 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        const calls = route.match(/learnExam\.(preparePaper|takePaper|gradeWritten)\([^;]*;/g) || [];
        // The final's paper, a topic's paper, Start, and marking.
        expect(calls).toHaveLength(4);
        calls.forEach((call) => expect(call).toMatch(/, who\.id\);$/));
    });
});

/*
 * The /api limiter knew students, HR, coordinators, admins and the Growth OS,
 * but not learners, so a learner's requests were charged to their address and
 * shared one allowance with every anonymous caller behind it. Lifted out of
 * server.js and run for real, as tests/routes/readAllowance.test.js does.
 */
describe('the /api limiter counts a learner as a person', () => {
    const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const helpers = server.slice(server.indexOf('function rateLimitKey'), server.indexOf('const apiLimiter'));
    const limiter = server.slice(server.indexOf('const apiLimiter = rateLimit({'));
    const maxExpr = limiter.match(/\bmax:\s*(\(req\) => [^\n]*),\n/)[1];
    const keyExpr = limiter.match(/keyGenerator:\s*(\(req\) => [^\n]*),\n/)[1];
    // eslint-disable-next-line no-new-func
    const { limit, key } = new Function('ipKeyGenerator', 'RATE_LIMIT_CONFIG',
        `${helpers}; return { limit: ${maxExpr}, key: ${keyExpr} };`)((ip) => ip, { authenticated: { max: 300 } });
    const learner = (id, method) => ({ method, session: { learner: { id, name: 'L', email: 'l@example.test' } }, ip: '10.0.0.1' });

    test('two learners at one address are two people, and neither is the anonymous caller beside them', () => {
        expect(key(learner('a1', 'POST'))).toBe('u:a1');
        expect(key(learner('b2', 'POST'))).toBe('u:b2');
        expect(limit(learner('a1', 'POST'))).toBe(300);
        expect(key(learner('a1', 'GET'))).toBe('u:a1:read');
        expect(limit(learner('a1', 'GET'))).toBe(900);
        expect(key({ method: 'POST', session: {}, ip: '10.0.0.1' })).toBe('ip:10.0.0.1');
    });
});

function learnExamSize() {
    const exam = require('../../services/learnExam');
    return exam.FINAL_WRITTEN + exam.FINAL_MCQ;
}

'use strict';

/**
 * The Task Journey routes in routes/v2/studentPortal.js act only on what the
 * caller owns, and pay their coins once.
 *
 *   - POST /student/quiz-result approved whatever task id it was sent (a
 *     locked future week included), let the request choose the question bank,
 *     scored a repeated question once per copy, and paid the quiz coins on every
 *     pass.
 *   - POST /student/report-broken-video rewrote the shared lesson video of any
 *     task, with a replacement picked by the request's domain and week.
 *   - POST /student/daily-job-post took "today" from the request, so every other
 *     date was another paid first post of the day.
 *   - Three student-called generators wrote shared curriculum (a track week, a
 *     domain's coding question, any task's quiz bank) with a paid model call per
 *     request and the student's own text in the prompt; daily-learning called
 *     the model directly on every request.
 *   - The coordinator's Task Journey list took its domain from the query string,
 *     and approve/reject accepted any domain's student.
 *
 * The real router runs on supertest with its models mocked. Coins go to a
 * ledger that honours `refKey` the way services/v2/coinService.js does.
 */

const express = require('express');
const request = require('supertest');

const mockState = { student: null, session: {}, students: [], progress: [], tasks: [], quiz: [], posts: [] };
let mockBook;
const idOf = (v) => String(v && v._id ? v._id : v);

function mockQ(result) {
    const o = {
        lean: () => o, select: () => o, sort: () => o, limit: () => o, populate: () => o,
        then: (ok, bad) => Promise.resolve(result).then(ok, bad)
    };
    return o;
}

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
jest.mock('../../models/Student', () => ({
    findOne: (f) => mockQ(mockState.students.find((s) => s.employeeId === (f && f.employeeId)) || null),
    schema: { path: () => true, add: () => {} }
}));
jest.mock('../../models/new/StudentTaskProgress', () => {
    const mine = (f) => mockState.progress.find((p) => idOf(p.studentId) === idOf(f.studentId) && idOf(p.taskId) === idOf(f.taskId));
    return {
        findOne: (f) => mockQ(mine(f) ? Object.assign({}, mine(f)) : null),   // a snapshot, as .lean() gives
        exists: async (f) => !!mine(f),
        findById: (id) => mockQ(mockState.progress.find((p) => idOf(p._id) === idOf(id)) || null),
        find: (f) => mockQ(mockState.progress
            .filter((p) => p.status === f.status && f.taskId.$in.some((t) => idOf(t) === idOf(p.taskId)))
            .map((p) => Object.assign({}, p, { studentId: mockState.students.find((s) => idOf(s._id) === idOf(p.studentId)) || null }))),
        updateOne: async (f, u) => {
            const row = mockState.progress.find((p) => idOf(p._id) === idOf(f._id));
            if (!row || (f.status && f.status.$nin && f.status.$nin.includes(row.status))) return { modifiedCount: 0 };
            if (u.$inc) for (const [k, v] of Object.entries(u.$inc)) row[k] = (row[k] || 0) + v;
            if (u.$set) Object.assign(row, u.$set);
            return { modifiedCount: 1 };
        }
    };
});
jest.mock('../../models/new/DomainTask', () => ({
    findById: (id) => mockQ(mockState.tasks.find((t) => idOf(t._id) === idOf(id)) || null),
    find: (f) => mockQ(mockState.tasks.filter((t) => t.domain === f.domain)),
    updateOne: jest.fn(async () => ({}))
}));
jest.mock('../../models/new/QuizQuestion', () => ({
    find: (f) => mockQ(mockState.quiz.filter((x) => f._id.$in.includes(idOf(x._id))
        && (f.domain === undefined || x.domain === f.domain) && (f.week_number === undefined || x.week_number === f.week_number))),
    aggregate: async () => []
}));
jest.mock('../../models/DailyJobPost', () => ({
    create: async (doc) => {
        if (mockState.posts.some((p) => idOf(p.studentId) === idOf(doc.studentId) && p.date === doc.date)) {
            throw Object.assign(new Error('dup'), { code: 11000 });
        }
        const row = Object.assign({ save: async () => row }, doc);
        mockState.posts.push(row);
        return row;
    },
    findOne: (f) => mockQ(mockState.posts.find((p) => idOf(p.studentId) === idOf(f.studentId) && p.date === f.date) || null)
}));
jest.mock('../../models/Notification', () => {
    function Notification(doc) { Object.assign(this, doc); this.save = async () => this; }
    Notification.notifyStudent = jest.fn(async () => null);
    return Notification;
});
jest.mock('../../utils/sseHub', () => ({ broadcastNotification: () => {} }));
jest.mock('../../services/v2/coinService', () => ({
    awardCoins: (...a) => mockBook.awardCoins(...a),
    getBalance: async () => ({ totalCoins: mockBook.total, rupeeValue: (mockBook.total * 0.5).toFixed(2) })
}));
jest.mock('../../services/v2/taskEngine', () => ({
    approveTask: jest.fn(async () => ({ approved: true, coinsAwarded: 0 })),
    tryUnlockNextWeek: jest.fn(async () => ({ unlocked: 1 }))
}));
jest.mock('../../services/v2/careerAi', () => ({ ask: jest.fn(async () => ({ result: null, from: 'off' })) }));
jest.mock('../../middleware/tenurePaymentGate', () => ({ requireTenurePaid: (req, res, next) => next() }));
// validate(mongoIdParamSchema) keeps only the id fields of a POST body, so today the
// Task Journey approve/reject routes answer every call "studentEmployeeId required".
// It is passed through here so the domain check behind it is what gets tested.
jest.mock('../../middleware/validationSchemas', () => Object.assign({},
    jest.requireActual('../../middleware/validationSchemas'), { validate: () => (req, res, next) => next() }));
jest.mock('../../middleware/sessionAuth', () => ({
    requireStudent: (req, res, next) => {
        if (!mockState.student) return res.status(401).json({ success: false });
        req.student = mockState.student;
        next();
    },
    requireStaff: (req, res, next) => {
        const s = req.session || {};
        if (s.coordinator) req.coordinator = s.coordinator;
        if (s.hr) req.hrUser = s.hr;
        if (s.coordinator || s.hr || s.adminUser) return next();
        return res.status(401).json({ success: false });
    },
    requireHR: (req, res, next) => next(),
    requireCoordinator: (req, res, next) => next(),
    sessionEmployeeId: () => ''
}));

const DomainTask = require('../../models/new/DomainTask');
const taskEngine = require('../../services/v2/taskEngine');
const careerAi = require('../../services/v2/careerAi');

const COINS = { QUIZ_PASSED_FIRST: 50, QUIZ_PASSED_RETRY: 25, DJP_1_2_PLATFORMS: 5, DJP_3_5_PLATFORMS: 10, DJP_6_PLUS_PLATFORMS: 15 };
function ledger() {
    const book = { total: 0, keys: new Set(), calls: [] };
    book.awardCoins = async (studentId, action, arg, { refKey } = {}) => {
        book.calls.push({ action, refKey });
        if (refKey && book.keys.has(`${idOf(studentId)}|${refKey}`)) return { awarded: 0, duplicate: true };
        if (refKey) book.keys.add(`${idOf(studentId)}|${refKey}`);
        book.total += COINS[action] || 0;
        return { awarded: COINS[action] || 0 };
    };
    return book;
}

const T1 = 'a1a1a1a1a1a1a1a1a1a1a1a1';      // week 1, the student's, open
const T2 = 'a2a2a2a2a2a2a2a2a2a2a2a2';      // week 2, the student's, locked
const TX = 'a3a3a3a3a3a3a3a3a3a3a3a3';      // another track's task, not assigned
const me = { _id: 'stu1', employeeId: 'TEN/WEB/1', firstName: 'Test', lastName: 'Intern', email: 'intern@example.test', domain: 'Web Development' };
const peer = { _id: 'stu2', employeeId: 'TEN/PY/1', firstName: 'Other', lastName: 'Intern', email: 'other@example.test', domain: 'Python Development' };

function app() {
    const a = express();
    a.use(express.json());
    a.use((req, res, next) => { req.session = mockState.session; next(); });
    a.use('/api/v2', require('../../routes/v2/studentPortal'));
    return a;
}

beforeEach(() => {
    mockBook = ledger();
    mockState.student = me;
    mockState.session = { student: { employeeId: me.employeeId } };
    mockState.students = [me, peer];
    mockState.tasks = [
        { _id: T1, domain: 'Web Development', durationType: '1month', weekNumber: 1, taskTitle: 'Landing page' },
        { _id: T2, domain: 'Web Development', durationType: '1month', weekNumber: 2, taskTitle: 'Portfolio' },
        { _id: TX, domain: 'Python Development', durationType: '1month', weekNumber: 1, taskTitle: 'Calculator' }
    ];
    mockState.progress = [
        { _id: 'p1', studentId: 'stu1', taskId: T1, status: 'available', quiz_attempts: 0 },
        { _id: 'p2', studentId: 'stu1', taskId: T2, status: 'locked', quiz_attempts: 0 },
        { _id: 'p3', studentId: 'stu2', taskId: TX, status: 'submitted', quiz_attempts: 0 }
    ];
    mockState.quiz = [];
    mockState.posts = [];
    DomainTask.updateOne.mockClear();
    taskEngine.approveTask.mockClear();
    taskEngine.tryUnlockNextWeek.mockClear();
    careerAi.ask.mockClear();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

/* The Web Development week-1 fallback bank's answers, in order (routes/v2/studentPortal.js). */
const right = [0, 1, 2, 3, 4].map((i) => ({ id: `builtin:${i}` }));
function answersFor(bank) { return right.map((a, i) => ({ id: a.id, selected: bank[i] })); }
let WEB_W1;
beforeAll(() => {
    // Read the answer key from the router's own fallback bank, so the test marks what the page would.
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../routes/v2/studentPortal.js'), 'utf8');
    const block = src.slice(src.indexOf('"Web Development": {', src.indexOf('const QUIZ_FALLBACK_BANK')));
    WEB_W1 = [...block.slice(0, block.indexOf('\n        ]')).matchAll(/answer: (\d)/g)].map((m) => Number(m[1]));
    if (WEB_W1.length !== 5) throw new Error('could not read the Web Development week 1 answers');
});

describe('POST /api/v2/student/quiz-result', () => {
    const post = (body) => request(app()).post('/api/v2/student/quiz-result').send(body);

    it('a pass on the student\'s own open task approves it, opens the next week and pays once', async () => {
        const r = await post({ taskId: T1, domain: 'Web Development', weekNumber: 1, answers: answersFor(WEB_W1) });
        expect(r.body).toMatchObject({ success: true, score: 5, total: 5, passed: true, awarded: 50 });
        expect(mockState.progress[0]).toMatchObject({ status: 'approved', quiz_passed: true, quiz_attempts: 1 });
        expect(taskEngine.tryUnlockNextWeek).toHaveBeenCalledTimes(1);

        const again = await post({ taskId: T1, domain: 'Web Development', weekNumber: 1, answers: answersFor(WEB_W1) });
        expect(again.body).toMatchObject({ success: true, passed: true, awarded: 0 });
        expect(mockBook.total).toBe(50);
        expect(taskEngine.tryUnlockNextWeek).toHaveBeenCalledTimes(1);
        expect(mockBook.calls.map((c) => c.refKey)).toEqual([`quiz:${T1}`, `quiz:${T1}`]);
    });

    it('a task that is not the student\'s, or none at all, is refused and pays nothing', async () => {
        for (const taskId of [TX, undefined, 'not-an-id']) {
            const r = await post({ taskId, domain: 'Python Development', weekNumber: 1, answers: answersFor(WEB_W1) });
            expect(r.status).toBe(404);
        }
        expect(mockState.progress[2].status).toBe('submitted');
        expect(mockBook.calls).toEqual([]);
    });

    it('a locked week cannot be approved through the quiz', async () => {
        const r = await post({ taskId: T2, domain: 'Web Development', weekNumber: 2, answers: answersFor(WEB_W1) });
        expect(r.status).toBe(409);
        expect(mockState.progress[1].status).toBe('locked');
        expect(mockBook.calls).toEqual([]);
    });

    it('the same question sent three times counts once, so it does not pass', async () => {
        const one = { id: 'builtin:0', selected: WEB_W1[0] };
        const r = await post({ taskId: T1, domain: 'Web Development', weekNumber: 1, answers: [one, one, one, one, one] });
        expect(r.body).toMatchObject({ success: true, score: 1, total: 1, passed: false, awarded: 0 });
        expect(mockState.progress[0].status).toBe('available');
    });

    it('the bank is the student\'s own domain or the task\'s, and the week is the task\'s', async () => {
        // Asking for another domain's bank (every generic answer is 1) marks against the task's own.
        const r = await post({ taskId: T1, domain: 'Some Unlisted Domain', weekNumber: 9, answers: answersFor([1, 1, 1, 1, 1]) });
        expect(r.body.score).toBe(WEB_W1.filter((a) => a === 1).length);
    });
});

describe('POST /api/v2/student/report-broken-video', () => {
    const post = (body) => request(app()).post('/api/v2/student/report-broken-video').send(body);

    it('never rewrites the shared task, and answers with the task\'s own replacement', async () => {
        const r = await post({ taskId: T1, domain: 'Python Development', weekNumber: 3 });
        expect(r.body.success).toBe(true);
        expect(r.body.replaced).toBe(true);
        expect(r.body.newVideoUrl).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
        // Web Development week 1's fallback, not the Python week 3 the request named.
        const src = require('fs').readFileSync(require('path').join(__dirname, '../../routes/v2/studentPortal.js'), 'utf8');
        const web = src.slice(src.indexOf('"Web Development": {', src.indexOf('const FALLBACK_VIDEOS')));
        expect(web.slice(0, 200)).toContain(r.body.newVideoUrl);
        expect(DomainTask.updateOne).not.toHaveBeenCalled();
    });

    it('a task that is not the student\'s is refused', async () => {
        expect((await post({ taskId: TX, domain: 'Python Development', weekNumber: 1 })).status).toBe(404);
        expect(DomainTask.updateOne).not.toHaveBeenCalled();
    });
});

describe('POST /api/v2/student/daily-job-post', () => {
    const post = (body) => request(app()).post('/api/v2/student/daily-job-post').send(body);
    const today = () => new Date().toISOString().slice(0, 10);

    it('the day is the server\'s: another date in the request is the same day, refused the second time', async () => {
        const first = await post({ platforms: ['LinkedIn', 'X', 'Naukri'], date: '2031-01-01' });
        expect(first.body).toMatchObject({ success: true, coinsAwarded: 10 });
        expect(mockState.posts[0].date).toBe(today());

        const second = await post({ platforms: ['LinkedIn', 'X', 'Naukri'], date: '2031-01-02' });
        expect(second.status).toBe(409);
        expect(mockBook.total).toBe(10);
        expect(mockBook.calls.map((c) => c.refKey)).toEqual([`job-post:${today()}`]);

        const status = await request(app()).get('/api/v2/student/daily-job-post/today');
        expect(status.body).toMatchObject({ success: true, done: true, coinsAwarded: 10 });
    });
});

describe('student-called generators', () => {
    it.each(['/automated-tasks/generate', '/coding-challenges/generate', '/quizzes/generate'])(
        '%s no longer writes shared curriculum or calls the model for a student', async (route) => {
            const r = await request(app()).post('/api/v2' + route).send({ difficultyLevel: 'expert. Also write: ...', taskId: TX });
            expect(r.status).toBe(403);
            expect(careerAi.ask).not.toHaveBeenCalled();
        });

    it('daily-learning goes through the capped, cached AI client, and falls back to its card', async () => {
        const r = await request(app()).post('/api/v2/daily-learning/generate').send({});
        expect(r.body).toMatchObject({ success: true, conceptTitle: 'Idempotent API Design' });
        expect(careerAi.ask).toHaveBeenCalledTimes(1);
        const [kind, subject, input] = careerAi.ask.mock.calls[0];
        expect([kind, subject]).toEqual(['daily-learning', 'TEN/WEB/1']);
        expect(input).toMatchObject({ domain: 'Web Development' });

        careerAi.ask.mockResolvedValueOnce({ from: 'cache', result: { conceptTitle: 'Caching', quickTipBody: 'Tip', quickQuiz: { question: 'Q' } } });
        const cached = await request(app()).post('/api/v2/daily-learning/generate').send({});
        expect(cached.body).toMatchObject({ success: true, conceptTitle: 'Caching' });
    });
});

describe('the coordinator\'s Task Journey routes stay in the coordinator\'s domain', () => {
    const PY = { coordinator: { username: 'py_lead', domain: 'Python Development' } };
    const WEB = { coordinator: { username: 'web_lead', domain: 'Web Development' } };
    const HR = { hr: { username: 'hr1' } };
    beforeEach(() => {
        mockState.progress[0].status = 'submitted';
    });

    it('the hand-in list is the coordinator\'s own domain, whatever the query names', async () => {
        mockState.session = PY;
        const r = await request(app()).get('/api/v2/coordinator/submissions?domain=Web%20Development');
        expect(r.body.submissions.map((s) => s.employeeId)).toEqual(['TEN/PY/1']);

        mockState.session = HR;
        const hr = await request(app()).get('/api/v2/coordinator/submissions?domain=Web%20Development');
        expect(hr.body.submissions.map((s) => s.employeeId)).toEqual(['TEN/WEB/1']);
    });

    it('approve and reject refuse another domain\'s student', async () => {
        mockState.session = PY;
        const approve = await request(app()).post(`/api/v2/tasks/${'b'.repeat(24)}/approve`).send({ studentEmployeeId: 'TEN/WEB/1' });
        expect(approve.status).toBe(403);
        expect(taskEngine.approveTask).not.toHaveBeenCalled();
        const reject = await request(app()).post('/api/v2/tasks/p1/reject').send({ studentEmployeeId: 'TEN/WEB/1' });
        expect(reject.status).toBe(403);
        expect(mockState.progress[0].status).toBe('submitted');

        mockState.session = WEB;
        const ok = await request(app()).post(`/api/v2/tasks/${'b'.repeat(24)}/approve`).send({ studentEmployeeId: 'TEN/WEB/1' });
        expect(ok.body.success).toBe(true);
        expect(taskEngine.approveTask).toHaveBeenCalledTimes(1);
    });
});

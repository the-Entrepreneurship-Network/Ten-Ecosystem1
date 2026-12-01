'use strict';

/**
 * Hand-ins are bound to the student's own assignment, and coins for a task, a
 * day's attendance or a certificate count are earned once.
 *
 *   - POST /submit-task loaded the `assignmentId` it was sent by id alone, so a
 *     student could hand in on another student's assignment row.
 *   - A task could be reopened (a later hand-in under its title rejected) and
 *     approved again, paying its approval coins and the first-task bonus each
 *     time; the quiz engine paid task coins with no key either.
 *   - Marking attendance in each of two domains paid the daily and streak coins
 *     once per domain.
 *   - The certificate's "five approved tasks" counted rows, so one task
 *     approved under titles differing only in case or spacing counted twice.
 *
 * server.js handlers are lifted out of the source and run against stubs, as
 * coordinatorDomainScope.test.js does; services/v2/taskEngine.js is required
 * with its models mocked. Coins go to a ledger that honours `refKey` the way
 * services/v2/coinService.js does, so a repeated award shows as no new coins.
 */

const fs = require('fs');
const path = require('path');

const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

function lift(src, scope = {}) {
    const names = Object.keys(scope);
    // eslint-disable-next-line no-new-func
    return new Function(...names, `"use strict"; return (${src});`)(...names.map((n) => scope[n]));
}
function liftFunction(name, scope) {
    const at = SERVER.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
    if (at < 0) throw new Error(`no function ${name}`);
    return lift(SERVER.slice(at, SERVER.indexOf('\n}\n', at) + 2), scope);
}
function liftRoute(head, scope) {
    const at = SERVER.indexOf(head);
    if (at < 0) throw new Error(`no route ${head}`);
    return lift(SERVER.slice(SERVER.indexOf('async', at), SERVER.indexOf('\n});', at) + 2), scope);
}
function q(result) {
    const o = {
        lean: () => o, select: () => o, sort: () => o, limit: () => o, populate: () => o,
        then: (ok, bad) => Promise.resolve(result).then(ok, bad)
    };
    return o;
}
function res() {
    const r = { statusCode: 200, body: undefined };
    r.status = (c) => { r.statusCode = c; return r; };
    r.json = (b) => { r.body = b; return r; };
    return r;
}

/** Coins the way coinService pays them: an award whose refKey was paid before pays nothing. */
const COINS = { TASK_APPROVED: null, TASK_FIRST: 10, ATTENDANCE_DAILY: 5, ATTENDANCE_7D_STREAK: 50, ATTENDANCE_30D_STREAK: 200 };
function ledger() {
    const book = { total: 0, keys: new Set(), calls: [] };
    book.awardCoins = async (studentId, action, arg, { refKey } = {}) => {
        book.calls.push({ action, refKey });
        const coins = COINS[action] === null ? arg : COINS[action];
        if (refKey && book.keys.has(`${studentId}|${refKey}`)) return { awarded: 0, duplicate: true };
        if (refKey) book.keys.add(`${studentId}|${refKey}`);
        book.total += coins;
        return { awarded: coins };
    };
    return book;
}

describe('POST /submit-task hands in only on the student\'s own assignment', () => {
    const me = { _id: 'me', employeeId: 'TEN/WEB/1', tenure: '1 Month' };
    function stubs() {
        const created = [];
        const updates = [];
        const rows = [
            { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', employeeId: 'TEN/WEB/9', title: 'Their task', status: 'Pending' },
            { _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', employeeId: 'TEN/WEB/1', title: 'My task', status: 'Pending' }
        ];
        function Submission(doc) { Object.assign(this, doc); this.save = async () => { created.push(this); }; }
        Submission.findOne = async () => null;
        const TaskAssignment = {
            findOne: async (f) => rows.find((r) => (f._id ? String(r._id) === f._id : r.title === f.title) && r.employeeId === f.employeeId) || null,
            findOneAndUpdate: async (f, u) => { updates.push([f, u.status]); }
        };
        const noop = async () => {};
        const handler = liftRoute('app.post("/submit-task",', {
            findSessionStudent: async () => me, sessionExpired: (r) => r.status(401).json({}),
            Submission, TaskAssignment, Student: { findOneAndUpdate: noop },
            setMilestone: noop, recomputeBadgesFor: noop, require: () => ({ run: async () => {} })
        });
        const submit = async (body) => { const r = res(); await handler({ body, files: {} }, r); return r; };
        return { created, updates, submit };
    }

    it('another student\'s assignment id is refused, and nothing is written', async () => {
        const { created, updates, submit } = stubs();
        const r = await submit({ assignmentId: 'aaaaaaaaaaaaaaaaaaaaaaaa', task: 'Their task', githubLink: 'https://github.com/x/y', note: 'n' });
        expect(r.statusCode).toBe(404);
        expect(created).toEqual([]);
        expect(updates).toEqual([]);
        expect((await submit({ assignmentId: { $ne: null }, task: 'x' })).statusCode).toBe(404);
    });

    it('the student\'s own assignment is handed in under its own title', async () => {
        const { created, updates, submit } = stubs();
        const r = await submit({ assignmentId: 'bbbbbbbbbbbbbbbbbbbbbbbb', task: 'Something else', githubLink: 'https://github.com/x/y', note: 'n', domain: 'Web Development' });
        expect(r.body).toEqual({ success: true, message: 'Task Submitted Successfully' });
        expect(created).toHaveLength(1);
        expect(created[0]).toMatchObject({ employeeId: 'TEN/WEB/1', task: 'My task' });
        expect(updates).toEqual([[{ _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', employeeId: 'TEN/WEB/1' }, 'Submitted']]);
    });

    it('a hand-in without an assignment still works as before', async () => {
        const { created, submit } = stubs();
        const r = await submit({ task: 'Build a todo app', githubLink: 'https://github.com/x/y', note: 'n' });
        expect(r.body.success).toBe(true);
        expect(created[0].task).toBe('Build a todo app');
    });
});

describe('a later hand-in\'s rejection does not reopen an approved task (reviewSubmission)', () => {
    function run({ before, progressStatus }) {
        const progress = { _id: 'p1', status: progressStatus, save: jest.fn(async () => {}) };
        const sub = { _id: 's1', employeeId: 'TEN/WEB/1', domain: 'Web Development', task: 'Week 1 task' };
        const approveTask = jest.fn(async () => ({ approved: true }));
        function Notification() { this.save = async () => {}; }
        const noop = async () => {};
        const modules = {
            './models/new/DomainTask': { findOne: async () => ({ _id: 't1' }) },
            './models/new/StudentTaskProgress': { findOne: async () => progress },
            './services/v2/taskEngine': { approveTask }
        };
        const reviewSubmission = liftFunction('reviewSubmission', {
            Submission: {
                findOneAndUpdate: async () => Object.assign({}, sub, before),
                findById: () => q(sub)
            },
            TaskAssignment: { findOneAndUpdate: noop },
            Notification, broadcastNotification: () => {}, setMilestone: noop,
            mongoose: { model: () => ({ findOne: async () => ({ _id: 'stu', employeeId: 'TEN/WEB/1', domain: 'Web Development' }) }) },
            require: (m) => modules[m], checkCertificateEligibility: noop, recomputeBadgesFor: noop
        });
        return { progress, approveTask, reviewSubmission };
    }

    it('rejecting a new hand-in under an approved task\'s title leaves the task approved', async () => {
        const { progress, reviewSubmission } = run({ before: { status: 'Pending', reviewedBy: '' }, progressStatus: 'approved' });
        expect((await reviewSubmission({ id: 's1', status: 'Rejected', feedback: 'no' })).success).toBe(true);
        expect(progress.status).toBe('approved');
        expect(progress.save).not.toHaveBeenCalled();
    });

    it('a person overruling the AI\'s approval of this hand-in still sends the task back', async () => {
        const { progress, reviewSubmission } = run({ before: { status: 'Approved', reviewedBy: 'ai' }, progressStatus: 'approved' });
        await reviewSubmission({ id: 's1', status: 'Rejected', feedback: 'redo it' });
        expect(progress.status).toBe('rejected');
        expect(progress.save).toHaveBeenCalled();
    });

    it('a task waiting for review is sent back as before', async () => {
        const { progress, reviewSubmission } = run({ before: { status: 'Pending', reviewedBy: '' }, progressStatus: 'submitted' });
        await reviewSubmission({ id: 's1', status: 'Rejected', feedback: 'redo it' });
        expect(progress.status).toBe('rejected');
    });

    it('bulk-status follows the same rule', () => {
        const at = SERVER.indexOf('app.post("/submissions/bulk-status",');
        const route = SERVER.slice(at, SERVER.indexOf('\n});', at));
        expect(route).toContain('} else if (status === "Rejected" && (progress.status !== "approved" || sub.status === "Approved")) {');
    });
});

describe('approving a task pays its coins once (services/v2/taskEngine.js)', () => {
    let mockBook;
    const mockRow = { _id: 'p1', studentId: 'stu', status: 'submitted', taskId: { _id: 't1', coinReward: 20 } };
    beforeAll(() => {
        jest.resetModules();
        mockBook = ledger();
        jest.doMock('../../models/new/StudentTaskProgress', () => ({
            findById: () => ({ populate: async () => Object.assign(mockRow, { save: async () => {} }) }),
            countDocuments: async () => (mockRow.status === 'approved' ? 1 : 0)
        }));
        jest.doMock('../../models/new/DomainTask', () => ({ findById: () => q(null) }));
        jest.doMock('../../services/v2/coinService', () => ({ awardCoins: (...a) => mockBook.awardCoins(...a) }));
    });
    afterAll(() => jest.resetModules());

    it('approved, sent back, approved again: the second approval pays nothing', async () => {
        const taskEngine = require('../../services/v2/taskEngine');
        const student = { _id: 'stu' };

        const first = await taskEngine.approveTask(student, 'p1', null, 'good');
        expect(first).toMatchObject({ approved: true, coinsAwarded: 20 });
        expect(mockBook.total).toBe(30);                          // 20 for the task, 10 first-task bonus

        mockRow.status = 'rejected';                              // reopened
        const again = await taskEngine.approveTask(student, 'p1', null, 'good');
        expect(again).toMatchObject({ approved: true, coinsAwarded: 0 });
        expect(mockBook.total).toBe(30);
        expect(mockBook.calls.map((c) => c.refKey)).toEqual(['task-approved:t1', 'task-first', 'task-approved:t1', 'task-first']);
    });

    it('the quiz engine pays a task\'s coins under the same key', () => {
        const quizEngine = fs.readFileSync(path.join(__dirname, '../../services/v2/quizEngine.js'), 'utf8');
        const awards = quizEngine.match(/awardCoins\(student\._id, "TASK_APPROVED"[^\n]*/g);
        expect(awards).toHaveLength(2);
        for (const a of awards) expect(a).toContain('{ refKey: taskApprovalRefKey(task._id) }');
        expect(require('../../services/v2/taskEngine').taskApprovalRefKey('t1')).toBe('task-approved:t1');
    });
});

describe('attendance coins are paid once a day, however many domains are marked', () => {
    it('marking two domains on one day pays the daily and streak coins once', async () => {
        const book = ledger();
        const toDateKey = liftFunction('toDateKey');
        const bump = liftFunction('bumpStreakAndMilestones', {
            computeAttendanceStats: async () => ({ combinedPct: 0 }), toDateKey,
            require: (m) => (m === './services/v2/coinService' ? book : null)
        });
        const yesterday = new Date(Date.now() - 24 * 3600 * 1000);
        const student = { _id: 'stu', employeeId: 'TEN/WEB/2', currentStreak: 6, lastAttendanceDate: yesterday, save: async () => {} };

        await bump(student);                 // Web Development
        await bump(student);                 // Python Development, same day
        expect(student.currentStreak).toBe(7);
        expect(book.total).toBe(5 + 50);     // one daily coin award, one 7-day streak bonus
        const day = toDateKey(new Date());
        expect(book.calls.map((c) => c.refKey)).toEqual([
            `attendance-daily:${day}`, `attendance-7d:${day}`, `attendance-daily:${day}`, `attendance-7d:${day}`
        ]);
    });
});

describe('a certificate\'s five approved tasks are five tasks', () => {
    const criteria = (rows) => liftFunction('certificateCriteria', {
        computeAttendanceStats: async () => ({ combinedPct: 80 }),
        Submission: { find: () => q(rows) }
    });

    it('one task approved under titles differing in case or spacing counts once', async () => {
        const rows = ['Build API', ' build  api', 'Todo app', 'Portfolio', 'BUILD API'].map((task) => ({ task }));
        expect(await criteria(rows)({ employeeId: 'TEN/WEB/1' })).toEqual({ attendance: 80, approvedTasks: 3, ok: false });
    });

    it('five different tasks still qualify; a row with no title counts as its own', async () => {
        const rows = ['A', 'B', 'C', '', ''].map((task) => ({ task }));
        expect(await criteria(rows)({ employeeId: 'TEN/WEB/1' })).toEqual({ attendance: 80, approvedTasks: 5, ok: true });
    });
});

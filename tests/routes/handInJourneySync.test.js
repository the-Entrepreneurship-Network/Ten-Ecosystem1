'use strict';

/**
 * A reviewed hand-in counts on the Task Journey only for a task the student
 * has and that is open to them.
 *
 * A dashboard hand-in carries a free-text title. When it is decided (by a
 * coordinator, or by the AI Coordinator through the same reviewSubmission),
 * the decision is copied to the student's Task Journey task with that title.
 * It was copied whatever state that task was in, so a hand-in named like a
 * locked week's task approved it (its coins, and the next week opened), and a
 * rejection set it to "rejected", which the Task Journey treats as open. A
 * locked task is now left alone; the student's open task still follows the
 * decision, as before.
 *
 * reviewSubmission() and POST /submissions/bulk-status are lifted out of
 * server.js and run with the engine's own lookup, against stubs that honour the
 * filters they get.
 */

const fs = require('fs');
const path = require('path');

const DomainTask = require('../../models/new/DomainTask');
const StudentTaskProgress = require('../../models/new/StudentTaskProgress');
const { openLessonNamed } = require('../../services/v2/taskEngine');

const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

function lift(src, scope) {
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

/** A status condition as MongoDB reads it. */
function statusMatches(value, cond) {
    if (cond === undefined) return true;
    if (typeof cond === 'string') return value === cond;
    const ops = Object.keys(cond);
    if (ops.some((op) => !['$ne', '$in', '$nin', '$eq'].includes(op))) throw new Error('unexpected status filter ' + JSON.stringify(cond));
    return (!('$ne' in cond) || value !== cond.$ne)
        && (!('$eq' in cond) || value === cond.$eq)
        && (!('$in' in cond) || cond.$in.includes(value))
        && (!('$nin' in cond) || !cond.$nin.includes(value));
}

const OPEN_TITLE = 'Week 1: Portfolio page';
const LOCKED_TITLE = 'Week 3: REST API';
const student = { _id: 'stu', employeeId: 'TEN/WEB/1', domain: 'Web Development', tenure: '1 Month' };

/** One student's journey: week 1 handed in on the Task Journey, week 3 still locked. */
function journey() {
    const tasks = [
        { _id: 't1', domain: 'Web Development', taskTitle: OPEN_TITLE, weekNumber: 1 },
        { _id: 't3', domain: 'Web Development', taskTitle: LOCKED_TITLE, weekNumber: 3 },
        // Another plan's lesson with the same title, which the student does not have.
        { _id: 'other', domain: 'Web Development', taskTitle: OPEN_TITLE, weekNumber: 1 }
    ];
    const rows = [
        { _id: 'p1', studentId: 'stu', taskId: 't1', status: 'submitted' },
        { _id: 'p3', studentId: 'stu', taskId: 't3', status: 'locked' }
    ];
    for (const row of rows) row.save = jest.fn(async () => row);
    const approveTask = jest.fn(async (who, progressId) => {
        rows.find((r) => r._id === progressId).status = 'approved';
        return { approved: true };
    });
    jest.spyOn(DomainTask, 'find').mockImplementation((f) => q(tasks.filter((t) => t.domain === f.domain && t.taskTitle === f.taskTitle)));
    jest.spyOn(StudentTaskProgress, 'find').mockImplementation((f) => q(rows.filter((r) => r.studentId === String(f.studentId)
        && f.taskId.$in.includes(r.taskId) && statusMatches(r.status, f.status))));
    const modules = { './services/v2/taskEngine': { approveTask, openLessonNamed } };
    const row = (id) => rows.find((r) => r._id === id);
    return { modules, approveTask, row };
}

const noop = async () => {};
function Notification() { this.save = async () => {}; }

describe('reviewSubmission: the Task Journey follows a decision only for an open task', () => {
    function review(world, title, before = { status: 'Pending', reviewedBy: '' }) {
        const sub = { _id: 's1', employeeId: student.employeeId, domain: student.domain, task: title };
        return liftFunction('reviewSubmission', {
            Submission: {
                findOneAndUpdate: async () => Object.assign({}, sub, before),
                findById: () => q(sub)
            },
            TaskAssignment: { findOneAndUpdate: noop },
            Notification, broadcastNotification: () => {}, setMilestone: noop,
            mongoose: { model: () => ({ findOne: async () => student }) },
            require: (m) => world.modules[m], checkCertificateEligibility: noop, recomputeBadgesFor: noop
        });
    }

    it('an approval approves the student\'s open task, and never a locked task with the same title', async () => {
        const world = journey();
        const locked = await review(world, LOCKED_TITLE)({ id: 's1', status: 'Approved', feedback: 'ok' });
        expect(locked.success).toBe(true);
        expect(world.row('p3').status).toBe('locked');

        await review(world, OPEN_TITLE)({ id: 's1', status: 'Approved', feedback: 'good work' });
        expect(world.approveTask.mock.calls.map((c) => c[1])).toEqual(['p1']);
        expect(world.approveTask).toHaveBeenCalledWith(student, 'p1', null, 'good work');
        expect(world.row('p1').status).toBe('approved');
    });

    it('the AI Coordinator\'s approval follows the same rule', async () => {
        const world = journey();
        await review(world, LOCKED_TITLE)({ id: 's1', status: 'Approved', feedback: 'ok', from: 'TEN AI Coordinator', reviewedBy: 'ai' });
        expect(world.approveTask).not.toHaveBeenCalled();
        expect(world.row('p3').status).toBe('locked');
    });

    it('a rejection sends the student\'s open task back, and leaves a locked one locked', async () => {
        const world = journey();
        await review(world, LOCKED_TITLE)({ id: 's1', status: 'Rejected', feedback: 'no' });
        expect(world.row('p3').status).toBe('locked');
        expect(world.row('p3').save).not.toHaveBeenCalled();

        await review(world, OPEN_TITLE)({ id: 's1', status: 'Rejected', feedback: 'redo it' });
        expect(world.row('p1').status).toBe('rejected');
        expect(world.row('p1').coordinatorFeedback).toBe('redo it');
    });
});

describe('POST /submissions/bulk-status follows the same rule', () => {
    function bulk(world, subs) {
        const decided = [];
        const handler = liftRoute('app.post("/submissions/bulk-status",', {
            Submission: { find: async () => subs, findByIdAndUpdate: async (id, u) => { decided.push([id, u.status]); } },
            Student: { find: () => q([student]) },
            staffScope: { mayActOnStudentRecord: () => true },
            Notification, broadcastNotification: () => {}, setMilestone: noop,
            mongoose: { model: () => ({ findOne: async () => student }) },
            require: (m) => world.modules[m], checkCertificateEligibility: noop, recomputeBadgesFor: noop
        });
        return async (body) => { const r = res(); await handler({ session: {}, body }, r); return { r, decided }; };
    }
    const handIn = (id, title) => ({ _id: id, employeeId: student.employeeId, domain: student.domain, task: title, status: 'Pending', reviewedOnce: false });

    it('approving hand-ins approves the open task only', async () => {
        const world = journey();
        const { r, decided } = await bulk(world, [handIn('s-locked', LOCKED_TITLE), handIn('s-open', OPEN_TITLE)])({ ids: ['s-locked', 's-open'], status: 'Approved' });
        expect(r.body).toEqual({ success: true, updated: 2, skipped: 0, outOfDomain: 0 });
        expect(decided).toEqual([['s-locked', 'Approved'], ['s-open', 'Approved']]);
        expect(world.row('p3').status).toBe('locked');
        expect(world.approveTask.mock.calls.map((c) => c[1])).toEqual(['p1']);
    });

    it('rejecting a hand-in named like a locked task leaves it locked', async () => {
        const world = journey();
        await bulk(world, [handIn('s-locked', LOCKED_TITLE), handIn('s-open', OPEN_TITLE)])({ ids: ['s-locked', 's-open'], status: 'Rejected' });
        expect(world.row('p3').status).toBe('locked');
        expect(world.row('p3').save).not.toHaveBeenCalled();
        expect(world.row('p1').status).toBe('rejected');
    });
});

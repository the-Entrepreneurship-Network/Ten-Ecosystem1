'use strict';

/**
 * A coordinator acts on their own domain only; HR and admins on every domain.
 *
 * The coordinator routes in server.js were guarded by "is this a coordinator,
 * HR or admin session?" and took the domain from the request, or acted on
 * whatever submission, attendance row, student or question id they were given.
 * Signed in for one domain, a coordinator could replace another domain's test,
 * delete its coding questions, review its submissions, mark and edit its
 * attendance and read its students' records.
 *
 * The routes live inline in server.js, so their handlers and helpers are lifted
 * out of the source and run against stub models, as readAllowance.test.js does
 * with the rate limiter; utils/staffScope.js is required directly.
 */

const fs = require('fs');
const path = require('path');
const staffScope = require('../../utils/staffScope');
const attendanceDomain = require('../../utils/attendanceDomain');

const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

/** Evaluate a function's source with the names it uses bound to `scope`. */
function lift(src, scope = {}) {
    const names = Object.keys(scope);
    // eslint-disable-next-line no-new-func
    return new Function(...names, `"use strict"; return (${src});`)(...names.map((n) => scope[n]));
}
/** A named function declaration in server.js. */
function liftFunction(name, scope) {
    const at = SERVER.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
    if (at < 0) throw new Error(`no function ${name}`);
    return lift(SERVER.slice(at, SERVER.indexOf('\n}\n', at) + 2), scope);
}
/** The handler of an inline route: the async function after its guards. */
function liftRoute(head, scope) {
    const at = SERVER.indexOf(head);
    if (at < 0) throw new Error(`no route ${head}`);
    return lift(SERVER.slice(SERVER.indexOf('async', at), SERVER.indexOf('\n});', at) + 2), scope);
}
const liftConst = (name) => {
    const at = SERVER.indexOf(`const ${name} = `);
    return lift(SERVER.slice(at + `const ${name} = `.length, SERVER.indexOf(';\n', at)));
};

/** A query result that can be chained like a Mongoose query and awaited. */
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
    r.set = () => r;
    return r;
}

const WEB = { coordinator: { username: 'web_lead', domain: 'Web Development' } };
const PY = { coordinator: { username: 'py_lead', domain: 'Python Development' } };
const HR = { hr: { username: 'hr1' } };
const ADMIN = { adminUser: { username: 'admin' } };

const webStudent = { _id: 'w1', employeeId: 'TEN/WEB/1', domain: 'Web Development' };
const pyStudent = { _id: 'p1', employeeId: 'TEN/PY/1', domain: 'Python Development' };
// One account on two domains (register-hub shape).
const dualStudent = { _id: 'd1', employeeId: 'TEN/WEB/2', domain: 'Web Development', domains: ['Web Development', 'Python Development'] };
const students = [webStudent, pyStudent, dualStudent];
const byEmployeeId = (id) => students.find((s) => s.employeeId === id) || null;
const StudentStub = {
    findOne: (f) => q(byEmployeeId(f && f.employeeId)),
    find: (f) => q(students.filter((s) => f.employeeId.$in.includes(s.employeeId)))
};

describe('utils/staffScope', () => {
    it('HR and admins act on every student and record; nobody else without a coordinator domain', () => {
        for (const session of [HR, ADMIN]) {
            expect(staffScope.mayActOnStudent({ session }, webStudent)).toBe(true);
            expect(staffScope.mayActOnStudentRecord({ session }, { domain: 'Data Science' }, pyStudent)).toBe(true);
        }
        expect(staffScope.mayActOnStudent({ session: {} }, webStudent)).toBe(false);
        expect(staffScope.mayActOnStudent({ session: { coordinator: { domain: '' } } }, webStudent)).toBe(false);
    });

    it('a coordinator acts on their own domain\'s students only, case and spacing aside', () => {
        expect(staffScope.mayActOnStudent({ session: WEB }, webStudent)).toBe(true);
        expect(staffScope.mayActOnStudent({ session: { coordinator: { domain: ' web development ' } } }, webStudent)).toBe(true);
        expect(staffScope.mayActOnStudent({ session: PY }, webStudent)).toBe(false);
        expect(staffScope.mayActOnStudent({ session: PY }, null)).toBe(false);
        // A student on two domains belongs to both coordinators.
        expect(staffScope.mayActOnStudent({ session: WEB }, dualStudent)).toBe(true);
        expect(staffScope.mayActOnStudent({ session: PY }, dualStudent)).toBe(true);
    });

    it('a two-domain student\'s record belongs to the coordinator of the domain it is filed under', () => {
        expect(staffScope.mayActOnStudentRecord({ session: PY }, { domain: 'Python Development' }, dualStudent)).toBe(true);
        expect(staffScope.mayActOnStudentRecord({ session: PY }, { domain: 'Web Development' }, dualStudent)).toBe(false);
        expect(staffScope.mayActOnStudentRecord({ session: WEB }, { domain: 'Web Development' }, dualStudent)).toBe(true);
        // A one-domain student's records are all theirs, whatever label a row carries.
        expect(staffScope.mayActOnStudentRecord({ session: WEB }, { domain: 'web dev typo' }, webStudent)).toBe(true);
        expect(staffScope.mayActOnStudentRecord({ session: PY }, { domain: 'Python Development' }, webStudent)).toBe(false);
    });

    it('a coordinator\'s list is their own domain, whatever was asked; HR names one', () => {
        expect(staffScope.domainForStaff({ session: PY }, 'Web Development')).toBe('Python Development');
        expect(staffScope.domainForStaff({ session: PY })).toBe('Python Development');
        expect(staffScope.domainForStaff({ session: HR }, ' Web Development ')).toBe('Web Development');
        expect(staffScope.domainForStaff({ session: HR })).toBe('');
    });
});

describe('routes that name a domain hold a coordinator to their own (requireStaffForDomain)', () => {
    const staffMayUseDomain = liftFunction('staffMayUseDomain', { require: (m) => (m === './utils/attendanceDomain' ? attendanceDomain : null) });
    const requireStaffForDomain = liftFunction('requireStaffForDomain', { staffMayUseDomain });
    const paramDomain = liftConst('paramDomain');
    const bodyDomain = liftConst('bodyDomain');

    it.each([
        'app.post("/save-test-questions", requireStaffForDomain(bodyDomain),',
        'app.post("/attendance/coordinator/bulk", requireStaffForDomain(bodyDomain),',
        'app.get("/coordinator/coding-questions/:domain", requireStaffForDomain(paramDomain),',
        'app.post("/coordinator/coding-questions", requireStaffForDomain(bodyDomain),',
        'app.get("/coordinator/coding-submissions/:domain", requireStaffForDomain(paramDomain),'
    ])('%s', (signature) => {
        expect(SERVER).toContain(signature);
    });

    function run(guard, req) {
        const r = res();
        let passed = false;
        guard(req, r, () => { passed = true; });
        return { passed, status: r.statusCode };
    }

    it('another domain is refused, the coordinator\'s own passes, HR and admins pass for any', () => {
        const body = requireStaffForDomain(bodyDomain);
        const param = requireStaffForDomain(paramDomain);
        expect(run(body, { session: PY, body: { domain: 'Web Development' } })).toEqual({ passed: false, status: 403 });
        expect(run(param, { session: PY, params: { domain: 'Web%20Development' } })).toEqual({ passed: false, status: 403 });
        expect(run(body, { session: PY, body: {} })).toEqual({ passed: false, status: 403 });
        expect(run(body, { session: WEB, body: { domain: 'Web Development' } }).passed).toBe(true);
        expect(run(param, { session: WEB, params: { domain: 'Web%20Development' } }).passed).toBe(true);
        expect(run(body, { session: HR, body: { domain: 'Python Development' } }).passed).toBe(true);
        expect(run(param, { session: ADMIN, params: { domain: 'Data%20Science' } }).passed).toBe(true);
        expect(run(body, { session: {}, body: { domain: 'Web Development' } })).toEqual({ passed: false, status: 401 });
    });
});

describe('routes that act on a student or a record check whose it is', () => {
    it('POST /update-status: another domain\'s submission is refused before any review', async () => {
        const subs = { aaaaaaaaaaaaaaaaaaaaaaaa: { employeeId: 'TEN/WEB/1', domain: 'Web Development' } };
        const Submission = { findById: (id) => q(subs[id] || null) };
        const staffMayReviewSubmission = liftFunction('staffMayReviewSubmission', { staffScope, Submission, Student: StudentStub });
        const reviewSubmission = jest.fn(async () => ({ success: true }));
        const handler = liftRoute('app.post("/update-status",', { staffMayReviewSubmission, reviewSubmission });
        const call = async (session, id) => {
            const r = res();
            await handler({ session, body: { id, status: 'Approved', feedback: 'ok' } }, r);
            return r;
        };

        const refused = await call(PY, 'aaaaaaaaaaaaaaaaaaaaaaaa');
        expect(refused.statusCode).toBe(403);
        expect(reviewSubmission).not.toHaveBeenCalled();
        expect((await call(PY, 'not-an-id')).statusCode).toBe(403);
        expect(reviewSubmission).not.toHaveBeenCalled();

        expect((await call(WEB, 'aaaaaaaaaaaaaaaaaaaaaaaa')).body).toEqual({ success: true });
        expect((await call(HR, 'aaaaaaaaaaaaaaaaaaaaaaaa')).body).toEqual({ success: true });
        expect(reviewSubmission).toHaveBeenCalledTimes(2);
    });

    it('POST /submissions/bulk-status: another domain\'s submissions are skipped, not decided', async () => {
        const rows = [
            { _id: 's-web', employeeId: 'TEN/WEB/1', domain: 'Web Development', task: 'A', status: 'Pending', reviewedOnce: false },
            { _id: 's-py', employeeId: 'TEN/PY/1', domain: 'Python Development', task: 'B', status: 'Pending', reviewedOnce: false }
        ];
        const decided = [];
        const Submission = {
            find: () => Promise.resolve(rows),
            findByIdAndUpdate: async (id, update) => { decided.push([id, update.status]); }
        };
        function Notification() { this.save = async () => {}; }
        const noop = async () => {};
        const handler = liftRoute('app.post("/submissions/bulk-status",', {
            Submission, Student: StudentStub, staffScope, Notification, broadcastNotification: () => {},
            setMilestone: noop, checkCertificateEligibility: noop, recomputeBadgesFor: noop,
            mongoose: { model: () => ({ findOne: async () => null }) }, require: () => ({})
        });

        const r = res();
        await handler({ session: PY, body: { ids: ['s-web', 's-py'], status: 'Approved' } }, r);
        expect(r.body).toEqual({ success: true, updated: 1, skipped: 0, outOfDomain: 1 });
        expect(decided).toEqual([['s-py', 'Approved']]);

        decided.length = 0;
        const hr = res();
        await handler({ session: HR, body: { ids: ['s-web', 's-py'], status: 'Rejected' } }, hr);
        expect(hr.body).toEqual({ success: true, updated: 2, skipped: 0, outOfDomain: 0 });
    });

    function attendanceStubs() {
        const saved = [];
        function Attendance(doc) { Object.assign(this, doc); this.save = async () => { saved.push(this); return this; }; }
        Attendance.findOne = async () => null;
        function Notification() { this.save = async () => {}; }
        return { saved, Attendance, Notification };
    }
    const toDateKey = liftFunction('toDateKey');

    it('POST /attendance/coordinator: another domain\'s student is refused; the mark is for the coordinator\'s domain', async () => {
        const { saved, Attendance, Notification } = attendanceStubs();
        const handler = liftRoute('app.post("/attendance/coordinator",', {
            Student: { findOne: async (f) => byEmployeeId(f.employeeId) }, staffScope, attendanceDomain,
            toDateKey, Attendance, Notification, broadcastNotification: () => {}
        });
        const call = async (session, body) => { const r = res(); await handler({ session, body }, r); return r; };

        expect((await call(PY, { employeeId: 'TEN/WEB/1', date: '2026-11-30', status: 'Present' })).statusCode).toBe(403);
        expect(saved).toHaveLength(0);

        // The Python coordinator marks the two-domain student's Python class, even when the page names Web.
        const ok = await call(PY, { employeeId: 'TEN/WEB/2', date: '2026-11-30', status: 'Present', domain: 'Web Development' });
        expect(ok.body.success).toBe(true);
        expect(saved).toHaveLength(1);
        expect(saved[0]).toMatchObject({ employeeId: 'TEN/WEB/2', domain: 'Python Development', dateKey: '2026-11-30', markedBy: 'coordinator' });

        // HR names the domain, as before.
        await call(HR, { employeeId: 'TEN/WEB/2', date: '2026-11-30', status: 'Present', domain: 'Web Development' });
        expect(saved[1].domain).toBe('Web Development');
    });

    it('PUT /attendance/:id: another domain\'s record is refused and left as it was', async () => {
        const record = { _id: 'att1', employeeId: 'TEN/WEB/1', domain: 'Web Development', markedBy: 'coordinator', status: 'Present' };
        record.save = jest.fn(async () => record);
        const handler = liftRoute('app.put("/attendance/:id",', {
            Attendance: { findById: async () => record }, Student: StudentStub, staffScope
        });
        const r = res();
        await handler({ session: PY, params: { id: 'att1' }, body: { status: 'Absent' } }, r);
        expect(r.statusCode).toBe(403);
        expect(record.status).toBe('Present');
        expect(record.save).not.toHaveBeenCalled();

        const ok = res();
        await handler({ session: WEB, params: { id: 'att1' }, body: { status: 'Absent' } }, ok);
        expect(ok.body.success).toBe(true);
        expect(record.status).toBe('Absent');
    });

    it('GET /coordinator/proctoring/:employeeId: another domain\'s student is refused', async () => {
        const events = [{ reason: 'tab switch' }];
        const handler = liftRoute('app.get("/coordinator/proctoring/:employeeId",', {
            staffScope, Student: StudentStub, ProctoringEvent: { find: () => q(events) }
        });
        const call = async (session, employeeId) => { const r = res(); await handler({ session, params: { employeeId } }, r); return r; };
        const refused = await call(PY, 'TEN/WEB/1');
        expect(refused.statusCode).toBe(403);
        expect(refused.body.events).toEqual([]);
        expect((await call(WEB, 'TEN/WEB/1')).body).toEqual({ success: true, events });
        expect((await call(HR, 'TEN/PY/1')).body).toEqual({ success: true, events });
    });

    it('DELETE /coordinator/coding-questions/:id: another domain\'s question is not deleted', async () => {
        const staffMayUseDomain = liftFunction('staffMayUseDomain', { require: () => attendanceDomain });
        const deleted = [];
        const CodingQuestion = {
            findById: () => q({ domain: 'Web Development' }),
            findByIdAndDelete: async (id) => { deleted.push(id); }
        };
        const handler = liftRoute('app.delete("/coordinator/coding-questions/:id",', { CodingQuestion, staffMayUseDomain });
        const r = res();
        await handler({ session: PY, params: { id: 'q1' } }, r);
        expect(r.statusCode).toBe(403);
        expect(deleted).toEqual([]);
        const ok = res();
        await handler({ session: WEB, params: { id: 'q1' } }, ok);
        expect(ok.body).toEqual({ success: true });
        expect(deleted).toEqual(['q1']);
    });

    it('a student\'s records (requireSelfOrStaff): a coordinator reads their own domain\'s students only', async () => {
        const guard = liftFunction('requireSelfOrStaff', {
            Student: StudentStub, staffScope,
            sessionEmployeeId: (req) => (req.session.student && req.session.student.employeeId) || '',
            sessionExpired: (r) => r.status(401).json({ success: false })
        });
        const run = (session, employeeId) => new Promise((done) => {
            const r = res();
            const out = guard({ session, params: { employeeId }, query: {} }, r, () => done('next'));
            Promise.resolve(out).then(() => setImmediate(() => done(r.statusCode)));
        });
        expect(await run(PY, 'TEN/WEB/1')).toBe(403);
        expect(await run(PY, 'NOBODY')).toBe(403);
        expect(await run(WEB, 'TEN/WEB/1')).toBe('next');
        expect(await run(PY, 'TEN/WEB/2')).toBe('next');
        expect(await run(HR, 'TEN/PY/1')).toBe('next');
        expect(await run({ student: { employeeId: 'TEN/PY/1' } }, 'TEN/PY/1')).toBe('next');
    });
});

describe('every coordinator attendance write keys the day the same way', () => {
    it('the route that stored the request\'s raw date as the day key is gone', () => {
        expect(SERVER).not.toContain('app.post("/coordinator-mark-attendance"');
    });

    it.each([
        'app.post("/attendance/coordinator",',
        'app.post("/attendance/coordinator/bulk",'
    ])('%s derives dateKey from the parsed date', (head) => {
        const at = SERVER.indexOf(head);
        const route = SERVER.slice(at, SERVER.indexOf('\n});', at));
        expect(route).toMatch(/const d = new Date\(date\);\s*if\(isNaN\(d\.getTime\(\)\)\) return res\.json\(\{ success:false, message:"Invalid date" \}\);\s*const dateKey = toDateKey\(d\);/);
    });

    it('two spellings of one day are one day', () => {
        const toDateKey = liftFunction('toDateKey');
        expect(toDateKey(new Date('2026-11-30T00:00:00'))).toBe(toDateKey(new Date('Nov 30 2026')));
    });
});

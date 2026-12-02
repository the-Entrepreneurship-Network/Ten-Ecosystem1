'use strict';

/**
 * @jest-environment node
 *
 * The premium section's coordinator side keeps a coordinator to their own
 * domain, like every other coordinator route (utils/staffScope.js).
 *
 * The routes checked only that a coordinator was signed in. Given another
 * domain's Employee ID or project id, a coordinator could send that student
 * notes and projects, read everything sent to them, and approve or reject
 * their submitted work. The real router runs here against stub models; the
 * final handler of each route is called after its guards would have passed.
 */

jest.mock('../../models/Student', () => ({ findOne: jest.fn(), findById: jest.fn(), find: jest.fn() }));
jest.mock('../../models/PremiumAssignment', () => ({ create: jest.fn(), find: jest.fn(), findOne: jest.fn() }));
jest.mock('../../models/BadgeAward', () => ({}));
jest.mock('../../models/Notification', () => ({ notifyStudent: jest.fn(async () => {}) }));

const Student = require('../../models/Student');
const PremiumAssignment = require('../../models/PremiumAssignment');
const router = require('../../routes/v2/premium');

/** A query result that can be chained like a Mongoose query and awaited. */
function q(result) {
    const o = {
        lean: () => o, select: () => o, sort: () => o, limit: () => o,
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
/** The last handler of a route: the one that runs once its guards have passed. */
function handler(method, path) {
    const layer = router.stack.find((l) => l.route && l.route.path === path && l.route.methods[method]);
    if (!layer) throw new Error(`no route ${method} ${path}`);
    return layer.route.stack[layer.route.stack.length - 1].handle;
}
async function call(method, path, session, { body = {}, query = {}, params = {} } = {}) {
    const r = res();
    await handler(method, path)({ session, coordinator: session.coordinator, body, query, params }, r);
    return r;
}

const WEB = { coordinator: { username: 'web_lead', domain: 'Web Development' } };
const PY = { coordinator: { username: 'py_lead', domain: 'Python Development' } };

// Settled paid tracks, so every one of them is premium.
const paid = { tenure: '1 Month', createdAt: new Date(), shortCoursePaid: true };
const webStudent = { _id: 'w1', employeeId: 'TEN/WEB/1', name: 'Web Student', domain: 'Web Development', ...paid };
const pyStudent = { _id: 'p1', employeeId: 'TEN/PY/1', name: 'Py Student', domain: 'Python Development', ...paid };
// One account on two domains (register-hub shape): both coordinators run one of its internships.
const dualStudent = { _id: 'd1', employeeId: 'TEN/WEB/2', name: 'Dual Student', domain: 'Web Development', domains: ['Web Development', 'Python Development'], ...paid };
const students = [webStudent, pyStudent, dualStudent];

function project(id, student) {
    return {
        _id: id, kind: 'project', studentId: student._id, employeeId: student.employeeId,
        title: 'Landing page', status: 'submitted', submittedAt: new Date(), save: jest.fn(async () => {})
    };
}
let projects;

beforeEach(() => {
    jest.clearAllMocks();
    Student.findOne.mockImplementation((f) => q(students.find((s) => s.employeeId === (f && f.employeeId)) || null));
    Student.findById.mockImplementation((id) => q(students.find((s) => s._id === id) || null));
    PremiumAssignment.create.mockImplementation(async (doc) => ({ _id: 'new1', createdAt: new Date(), ...doc }));
    PremiumAssignment.find.mockImplementation((f) => q([{ _id: 'a1', kind: 'note', title: 'Hello', employeeId: f.employeeId }]));
    projects = [project('pw', webStudent), project('pp', pyStudent), project('pd', dualStudent)];
    PremiumAssignment.findOne.mockImplementation(async (f) => projects.find((p) => p._id === f._id) || null);
});

describe('POST /assign', () => {
    it("refuses another domain's student as not found, and writes nothing", async () => {
        const r = await call('post', '/assign', WEB, { body: { employeeId: 'TEN/PY/1', title: 'Your next project', kind: 'project' } });
        expect(r.statusCode).toBe(404);
        expect(r.body.message).toBe('Student not found.');
        expect(PremiumAssignment.create).not.toHaveBeenCalled();
    });

    it("says nothing about another domain's student's plan", async () => {
        const unpaid = { _id: 'p2', employeeId: 'TEN/PY/2', name: 'Unpaid Py', domain: 'Python Development', tenure: '1 Month', createdAt: new Date() };
        students.push(unpaid);
        try {
            const r = await call('post', '/assign', WEB, { body: { employeeId: 'TEN/PY/2', title: 'Hello there' } });
            expect(r.statusCode).toBe(404);
            expect(JSON.stringify(r.body)).not.toMatch(/paid track/);
        } finally {
            students.pop();
        }
    });

    it("still sends to the coordinator's own student", async () => {
        const r = await call('post', '/assign', WEB, { body: { employeeId: 'TEN/WEB/1', title: 'Your next project', kind: 'project' } });
        expect(r.statusCode).toBe(200);
        expect(PremiumAssignment.create).toHaveBeenCalledTimes(1);
        expect(PremiumAssignment.create.mock.calls[0][0]).toMatchObject({ employeeId: 'TEN/WEB/1', createdByDomain: 'Web Development' });
    });

    it('a student on two domains can be reached by both of their coordinators', async () => {
        expect((await call('post', '/assign', WEB, { body: { employeeId: 'TEN/WEB/2', title: 'From web' } })).statusCode).toBe(200);
        expect((await call('post', '/assign', PY, { body: { employeeId: 'TEN/WEB/2', title: 'From python' } })).statusCode).toBe(200);
    });
});

describe('GET /assignments?employeeId=', () => {
    it("refuses another domain's student, and reads nothing", async () => {
        const r = await call('get', '/assignments', WEB, { query: { employeeId: 'TEN/PY/1' } });
        expect(r.statusCode).toBe(404);
        expect(r.body.assignments).toEqual([]);
        expect(PremiumAssignment.find).not.toHaveBeenCalled();
    });

    it("lists the coordinator's own student's rows", async () => {
        const r = await call('get', '/assignments', WEB, { query: { employeeId: 'TEN/WEB/1' } });
        expect(r.statusCode).toBe(200);
        expect(PremiumAssignment.find).toHaveBeenCalledWith(expect.objectContaining({ employeeId: 'TEN/WEB/1' }));
        expect(r.body.assignments).toHaveLength(1);
    });

    it("without an Employee ID, lists only what the coordinator's own domain sent", async () => {
        const r = await call('get', '/assignments', WEB);
        expect(r.statusCode).toBe(200);
        expect(PremiumAssignment.find).toHaveBeenCalledWith(expect.objectContaining({ createdByDomain: 'Web Development' }));
    });
});

describe('POST /projects/:id/review', () => {
    it("refuses another domain's project as not found, and saves nothing", async () => {
        const r = await call('post', '/projects/:id/review', WEB, { params: { id: 'pp' }, body: { action: 'approve' } });
        expect(r.statusCode).toBe(404);
        expect(r.body.message).toBe('Project not found.');
        const py = projects.find((p) => p._id === 'pp');
        expect(py.save).not.toHaveBeenCalled();
        expect(py.status).toBe('submitted');
    });

    it("still reviews the coordinator's own student's project", async () => {
        const r = await call('post', '/projects/:id/review', WEB, { params: { id: 'pw' }, body: { action: 'approve' } });
        expect(r.statusCode).toBe(200);
        const web = projects.find((p) => p._id === 'pw');
        expect(web.save).toHaveBeenCalledTimes(1);
        expect(web.status).toBe('approved');
    });

    it("finds the owner by account, so a changed Employee ID does not move the project", async () => {
        const r = await call('post', '/projects/:id/review', PY, { params: { id: 'pd' }, body: { action: 'changes', feedback: 'Add the contact form.' } });
        expect(r.statusCode).toBe(200);
        expect(Student.findById).toHaveBeenCalledWith('d1');
    });
});

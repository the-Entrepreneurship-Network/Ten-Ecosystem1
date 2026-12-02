'use strict';

/**
 * GET /test-leaderboard/:domain answered anyone, for any domain, with every
 * test taker's name, Employee ID and score. Now staff for the domain see every
 * row (HR and admins any domain, a coordinator their own); a signed-in student
 * sees their own domain's names and scores, with an Employee ID only on their
 * own row, which is how test.html and the dashboard's badge find it.
 *
 * The route lives inline in server.js, so its handler is lifted out of the
 * source and run against stub models, as coordinatorDomainScope.test.js does.
 */

const fs = require('fs');
const path = require('path');
const attendanceDomain = require('../../utils/attendanceDomain');
const { sessionExpired } = require('../../middleware/sessionAuth');

const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

function lift(src, scope = {}) {
    const names = Object.keys(scope);
    // eslint-disable-next-line no-new-func
    return new Function(...names, `"use strict"; return (${src});`)(...names.map((n) => scope[n]));
}
function liftFunction(name, scope) {
    const at = SERVER.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
    return lift(SERVER.slice(at, SERVER.indexOf('\n}\n', at) + 2), scope);
}
function liftRoute(head, scope) {
    const at = SERVER.indexOf(head);
    if (at < 0) throw new Error(`no route ${head}`);
    return lift(SERVER.slice(SERVER.indexOf('async', at), SERVER.indexOf('\n});', at) + 2), scope);
}
const liftConst = (name) => {
    const at = SERVER.indexOf(`const ${name} = `);
    return lift(SERVER.slice(at + `const ${name} = `.length, SERVER.indexOf(';\n', at)));
};

function q(result) {
    const o = { lean: () => o, select: () => o, sort: () => o, limit: () => o, then: (ok, bad) => Promise.resolve(result).then(ok, bad) };
    return o;
}
function res() {
    const r = { statusCode: 200, body: undefined, headers: {} };
    r.status = (c) => { r.statusCode = c; return r; };
    r.json = (b) => { r.body = b; return r; };
    r.set = (k, v) => { r.headers[k] = v; return r; };
    return r;
}

const ROWS = [
    { employeeId: 'TEN/WEB/1', studentName: 'Asha Web', domain: 'Web Development', score: 8, totalQuestions: 10, percentage: 80, submittedAt: new Date('2026-11-01') },
    { employeeId: 'TEN/WEB/2', studentName: 'Bala Web', domain: 'Web Development', score: 6, totalQuestions: 10, percentage: 60, submittedAt: new Date('2026-11-02') },
    { employeeId: 'TEN/PY/3', studentName: 'Chitra Py', domain: 'Python Development', score: 9, totalQuestions: 10, percentage: 90, submittedAt: new Date('2026-11-03') }
];
const TestResult = { find: (f) => q(ROWS.filter((r) => r.domain === f.domain)) };

const STUDENTS = {
    'TEN/WEB/1': { _id: 'w1', employeeId: 'TEN/WEB/1', domain: 'Web Development' },
    // A two-domain account: this row is Web, its linked row is Python.
    'TEN/WEB/9': { _id: 'w9', employeeId: 'TEN/WEB/9', domain: 'Web Development',
        linkedDomains: [{ domain: 'Python Development', employeeId: 'TEN/PY/3' }] }
};

const staffMayUseDomain = liftFunction('staffMayUseDomain', { require: () => attendanceDomain });
const paramDomain = liftConst('paramDomain');

function handlerWith({ refused = null } = {}) {
    return liftRoute('app.get("/test-leaderboard/:domain",', {
        TestResult,
        paramDomain,
        staffMayUseDomain,
        sessionExpired,
        attendanceDomain,
        studentSessionRefusal: async () => refused,
        findSessionStudent: async (req) => (req.session.student && STUDENTS[req.session.student.employeeId]) || null,
        console: { log() {} }
    });
}

async function ask(session, domain, opts) {
    const r = res();
    await handlerWith(opts)({ session, params: { domain } }, r);
    return r;
}

const ids = (body) => JSON.stringify(body).match(/TEN\/[A-Z]+\/\d+/g) || [];

describe('nobody signed in', () => {
    it('is refused, and told to sign in', async () => {
        const r = await ask({}, 'Web Development');
        expect(r.statusCode).toBe(401);
        expect(r.headers['X-Session-Expired']).toBe('1');
        expect(ids(r.body)).toEqual([]);
    });
});

// The coordinator dashboard's table: rank, name, Employee ID, score, percentage, date.
const staffRow = ({ studentName, employeeId, score, totalQuestions, percentage, submittedAt }) =>
    ({ studentName, employeeId, score, totalQuestions, percentage, submittedAt });

describe('staff', () => {
    it('a coordinator sees their own domain as the dashboard shows it, and not another domain', async () => {
        const COORD = { coordinator: { username: 'web_lead', domain: 'Web Development' } };
        const own = await ask(COORD, 'Web Development');
        expect(own.statusCode).toBe(200);
        expect(own.body.leaderboard).toEqual([staffRow(ROWS[0]), staffRow(ROWS[1])]);

        const other = await ask(COORD, 'Python Development');
        expect(other.statusCode).toBe(403);
        expect(ids(other.body)).toEqual([]);
    });

    it('HR and admins see any domain', async () => {
        expect((await ask({ hr: { username: 'hr1' } }, 'Python Development')).body.leaderboard).toEqual([staffRow(ROWS[2])]);
        expect((await ask({ adminUser: { username: 'admin' } }, 'Web Development')).body.leaderboard).toEqual([staffRow(ROWS[0]), staffRow(ROWS[1])]);
    });
});

describe('a signed-in student', () => {
    const ME = { student: { employeeId: 'TEN/WEB/1', domain: 'Web Development' } };

    it('sees their domain\'s names and scores, and only their own Employee ID', async () => {
        const r = await ask(ME, 'Web Development');
        expect(r.statusCode).toBe(200);
        expect(r.body.leaderboard).toEqual([
            { studentName: 'Asha Web', score: 8, totalQuestions: 10, percentage: 80, employeeId: 'TEN/WEB/1' },
            { studentName: 'Bala Web', score: 6, totalQuestions: 10, percentage: 60 }
        ]);
        expect(ids(r.body)).toEqual(['TEN/WEB/1']);
        // test.html and the dashboard's badge find their own row by Employee ID.
        expect(r.body.leaderboard.find((e) => e.employeeId === 'TEN/WEB/1').percentage).toBe(80);
    });

    it('is refused a domain they are not in', async () => {
        const r = await ask(ME, 'Python Development');
        expect(r.statusCode).toBe(403);
        expect(ids(r.body)).toEqual([]);
    });

    it('on two domains, sees the other one too, with that row as their own', async () => {
        const r = await ask({ student: { employeeId: 'TEN/WEB/9', domain: 'Web Development' } }, 'Python Development');
        expect(r.statusCode).toBe(200);
        expect(r.body.leaderboard).toEqual([{ studentName: 'Chitra Py', score: 9, totalQuestions: 10, percentage: 90, employeeId: 'TEN/PY/3' }]);
    });

    it('whose session was replaced or removed is refused', async () => {
        const r = await ask(ME, 'Web Development', { refused: { code: 'SESSION_SUPERSEDED', message: 'x' } });
        expect(r.statusCode).toBe(401);
        expect(ids(r.body)).toEqual([]);
    });
});

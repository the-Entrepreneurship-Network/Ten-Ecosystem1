'use strict';

/**
 * POST /login answers who signed in, never the account's secrets.
 *
 * The HR branch answered with the stored HR record itself: the bcrypt hash,
 * the password-reset token and its expiry, and the lockout counters, to
 * whoever signed in as that HR. The student branches already send their
 * record through sanitizeStudent and the partner branch names its fields;
 * this holds every branch to that rule, and the HR branch to the identity
 * /hr-login answers.
 *
 * The route lives inline in server.js, so its handler is lifted out of the
 * source and served by express on supertest, with the model lookups stubbed.
 * The records are real mongoose documents (no database), so the reply is
 * serialized exactly as it is in production.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const request = require('supertest');
const bcrypt = require('bcryptjs');

const HR = require('../../models/HR');
const Student = require('../../models/Student');
const EcosystemUser = require('../../models/EcosystemUser');
const { STUDENT_PRIVATE_FIELDS } = require('../../utils/studentPrivateFields');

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

const PASSWORD = 'Right-pass-1';
const HASH = bcrypt.hashSync(PASSWORD, 4);
const RESET_TOKEN = crypto.randomBytes(16).toString('hex');
const RESET_EXPIRY = new Date(Date.now() + 3600 * 1000);
const SECRET_KEYS = ['password', 'plainPassword', 'passwordResetToken', 'passwordResetExpiry'];

/** Every key anywhere in a JSON value. */
function keysOf(value, out = new Set()) {
    if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
    else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) { out.add(k); keysOf(v, out); }
    }
    return out;
}

/** The account each case signs in as; the stubs below hand out whichever is set. */
const world = { hr: null, student: null, eco: null };

const noop = async () => {};
const profile = { findOne: async () => ({ verificationStatus: 'approved' }) };
const modules = {
    './models/EcosystemUser': { findOne: async () => world.eco },
    './models/StudentProfile': profile,
    './models/FounderProfile': profile,
    './models/MentorProfile': profile,
    './models/InvestorProfile': profile,
    './models/ContractorProfile': profile,
    crypto
};
const sanitizeStudent = liftFunction('sanitizeStudent', {
    certFile: require('../../services/certificateFile'),
    STUDENT_PRIVATE_FIELDS
});
const handler = liftRoute('app.post("/login",', {
    require: (m) => { if (!(m in modules)) throw new Error('unexpected require ' + m); return modules[m]; },
    bcrypt,
    HR: { findOne: async () => world.hr },
    Student: {
        findOne: async () => world.student,
        find: async () => (world.student ? [world.student] : []),
        updateOne: noop,
        updateMany: noop
    },
    loginIdentity: {
        findStudentByEmail: async () => world.student,
        findStudentByEmployeeId: async () => world.student
    },
    checkLockout: async () => false,
    clearFailedAttempts: noop,
    recordFailedAttempt: async (res, user, model, message) => res.json({ success: false, message }),
    loginEvents: { record: () => {} },
    sanitizeStudent,
    rotateSession: noop,
    establishStudentSession: () => {},
    refuseDeactivated: liftFunction('refuseDeactivated', { DEACTIVATED_MESSAGE: 'deactivated' }),
    passwordTag: () => 'tag',
    UNKNOWN_EMPLOYEE_ID_MESSAGE: 'unknown'
});

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = {}; next(); });
app.post('/login', (req, res) => handler(req, res));

function hrRecord() {
    return new HR({
        username: 'hr.lead', email: 'hr.lead@ten.test', name: 'HR Lead', level: 4,
        password: HASH, passwordResetToken: RESET_TOKEN, passwordResetExpiry: RESET_EXPIRY,
        failedLoginAttempts: 2
    });
}
function studentRecord() {
    return new Student({
        firstName: 'Asha', lastName: 'Rao', name: 'Asha Rao', email: 'asha@ten.test',
        employeeId: 'TEN/WEB/1001', domain: 'Web Development', tenure: '1 Month',
        password: HASH, passwordResetToken: RESET_TOKEN, passwordResetExpiry: RESET_EXPIRY
    });
}
function founderRecord() {
    const user = new EcosystemUser({
        role: 'founder', fullName: 'Ravi Founder', email: 'ravi@ten.test', phone: '99999',
        password: HASH, passwordResetToken: RESET_TOKEN, passwordResetExpiry: RESET_EXPIRY
    });
    user.save = async () => user;
    return user;
}

beforeEach(() => { world.hr = null; world.student = null; world.eco = null; });

describe('POST /login', () => {
    it('answers every kind of account without its password hash or reset token', async () => {
        const cases = [
            ['HR, by email', () => { world.hr = hrRecord(); }, { email: 'hr.lead@ten.test', password: PASSWORD }],
            ['student, by email', () => { world.student = studentRecord(); }, { email: 'asha@ten.test', password: PASSWORD, role: 'student' }],
            ['student, by Employee ID', () => { world.student = studentRecord(); }, { employeeId: 'TEN/WEB/1001', password: PASSWORD, role: 'student' }],
            ['founder', () => { world.eco = founderRecord(); }, { email: 'ravi@ten.test', password: PASSWORD, role: 'founder' }]
        ];
        const leaks = [];
        for (const [name, setUp, body] of cases) {
            world.hr = null; world.student = null; world.eco = null;
            setUp();
            const r = await request(app).post('/login').send(body);
            expect([name, r.status, r.body.success]).toEqual([name, 200, true]);
            const text = JSON.stringify(r.body);
            const keys = [...keysOf(r.body)].filter((k) => SECRET_KEYS.includes(k));
            if (keys.length || text.includes(HASH) || text.includes(RESET_TOKEN)) leaks.push([name, keys]);
        }
        expect(leaks).toEqual([]);
    });

    it('answers HR with the identity /hr-login gives, and nothing else of the record', async () => {
        world.hr = hrRecord();
        const r = await request(app).post('/login').send({ email: 'hr.lead@ten.test', password: PASSWORD, role: 'hr' });
        expect(r.body).toEqual({
            success: true,
            role: 'hr',
            hr: { username: 'hr.lead', email: 'hr.lead@ten.test', name: 'HR Lead', role: 'hr', level: 4 }
        });
    });

    it('refuses the stored hash itself as the HR password', async () => {
        world.hr = hrRecord();
        const r = await request(app).post('/login').send({ email: 'hr.lead@ten.test', password: HASH, role: 'hr' });
        expect(r.body.success).toBe(false);
        expect(JSON.stringify(r.body)).not.toContain(HASH);
    });
});

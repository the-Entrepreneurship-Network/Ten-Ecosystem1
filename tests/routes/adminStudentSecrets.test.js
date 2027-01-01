'use strict';

/**
 * The admin console's student endpoints answered with the whole Student
 * document: the password hash, the live reset and session tokens, and, on
 * rows written before the field left the schema, the cleartext password in
 * plainPassword, which Mongoose still loads and serializes. They now go
 * through the same deny-list as a student's own sign-in, plus the student's
 * session token.
 *
 * The real admin router, with real Student documents (hydrated, as a database
 * read returns them) behind mocked queries.
 */

const express = require('express');
const request = require('supertest');

const HASH = '$2b$04$abcdefghijklmnopqrstuvabcdefghijklmnopqrstuvabcdefgh';
const SECRETS = ['password', 'plainPassword', 'passwordResetToken', 'passwordResetExpiry', 'activeSessionToken'];

const mockState = { row: null };

jest.mock('../../models/Student', () => {
    const Real = jest.requireActual('../../models/Student');
    const q = (v) => {
        const o = { select: () => o, lean: () => o, then: (r, j) => Promise.resolve(v).then(r, j), catch: (j) => Promise.resolve(v).catch(j) };
        return o;
    };
    return {
        findById: () => q(mockState.row && Real.hydrate({ ...mockState.row })),
        findByIdAndUpdate: (_id, update) => q(Real.hydrate({ ...mockState.row, ...(update.$set || {}) })),
        findOne: () => q(null),
        countDocuments: async () => 0
    };
});
jest.mock('../../models/AuditLog', () => ({ create: async (e) => e }));
jest.mock('../../services/studentPropagation', () => ({
    ...jest.requireActual('../../services/studentPropagation'),
    propagateStudentChange: async () => ({ tasks: 'unchanged' })
}));
// Their account and sign-up form, which a correction reaches too: hrEditMember.test.js.
jest.mock('../../services/personDetails', () => ({ carryFromInternship: async (_app, _intern, patch) => ({ patch }) }));
jest.mock('node-cron', () => ({ schedule: () => ({ stop() {} }) }));

const mongoose = require('mongoose');
const adminRouter = require('../../routes/adminPortal');

function adminApp() {
    const app = express();
    app.use(express.json());
    // requireAdminAPI expires an idle admin session, so it needs lastActivity.
    app.use((req, _res, next) => { req.session = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } }; next(); });
    app.use('/api/admin-internal', adminRouter);
    return app;
}

const ID = new mongoose.Types.ObjectId();

beforeEach(() => {
    mockState.row = {
        _id: ID,
        name: 'Dummy Legacy', firstName: 'Dummy', lastName: 'Legacy',
        email: 'legacy@example.org', employeeId: 'TEN/WEB/9001', domain: 'Web Development',
        tenure: '1 Month', joiningDate: '2026-07-01', whatsapp: '9000000000',
        password: HASH,
        plainPassword: 'LEGACY-CLEARTEXT-DUMMY',
        passwordResetToken: 'live-reset-token', passwordResetExpiry: new Date(Date.now() + 3600e3),
        activeSessionToken: 'ten_sess_live',
        reminderEmailsSent: { week1: new Date('2026-07-08T00:00:00Z') }
    };
});

/** No secret in the record, and nothing else lost from it. */
function expectStaffView(res, data) {
    expect(res.status).toBe(200);
    for (const k of SECRETS) expect(data).not.toHaveProperty(k);
    expect(res.text).not.toContain('LEGACY-CLEARTEXT');
    expect(res.text).not.toContain(HASH);
    expect(res.text).not.toContain('live-reset-token');
    expect(res.text).not.toContain('ten_sess_live');
    expect(data).toMatchObject({ _id: String(ID), name: 'Dummy Legacy', email: 'legacy@example.org', employeeId: 'TEN/WEB/9001' });
    // Serialized as res.json() did before: a Map field still arrives as an object.
    expect(data.reminderEmailsSent).toEqual({ week1: '2026-07-08T00:00:00.000Z' });
}

describe('the admin console student endpoints never return secrets', () => {
    it('GET /students/:id', async () => {
        const res = await request(adminApp()).get(`/api/admin-internal/students/${ID}`);
        expectStaffView(res, res.body.data);
    });

    it('PUT /students/:id (every edit in the console)', async () => {
        const res = await request(adminApp()).put(`/api/admin-internal/students/${ID}`).send({ whatsapp: '9000000001' });
        expectStaffView(res, res.body.data);
        expect(res.body.data.whatsapp).toBe('9000000001');
        expect(res.body.success).toBe(true);
    });

    it('POST /students/:id/extend-tenure', async () => {
        const res = await request(adminApp()).post(`/api/admin-internal/students/${ID}/extend-tenure`).send({ tenure: '3 Months' });
        expectStaffView(res, res.body.data);
        expect(res.body).toMatchObject({ success: true, previousTenure: '1 Month', newTenure: '3 Months' });
    });
});

describe('staffStudentView', () => {
    it('drops the shared private fields and the session token, from a document or a plain object', () => {
        const { staffStudentView, STUDENT_PRIVATE_FIELDS } = require('../../utils/studentPrivateFields');
        const fromDoc = staffStudentView(jest.requireActual('../../models/Student').hydrate({ ...mockState.row }));
        const fromPlain = staffStudentView({ ...mockState.row });
        for (const v of [fromDoc, fromPlain]) {
            for (const k of [...STUDENT_PRIVATE_FIELDS, 'activeSessionToken']) expect(v).not.toHaveProperty(k);
            expect(v.employeeId).toBe('TEN/WEB/9001');
        }
        expect(STUDENT_PRIVATE_FIELDS).toEqual(expect.arrayContaining(['password', 'plainPassword', 'passwordResetToken']));
        expect(staffStudentView(null)).toBeNull();
    });
});

/* These two live inline in server.js, so the source is read, as the other
   server.js route tests do. */
describe('server.js uses the same list', () => {
    const fs = require('fs');
    const path = require('path');
    const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

    it("the student's own sign-in (sanitizeStudent) reads the shared list, not a copy", () => {
        expect(server).toMatch(/const \{ STUDENT_PRIVATE_FIELDS, staffStudentView \} = require\("\.\/utils\/studentPrivateFields"\)/);
        expect(server).not.toMatch(/const STUDENT_PRIVATE_FIELDS\s*=\s*\[/);
    });

    it('the HR and admin student edit (PUT /students/:id) answers with the staff view', () => {
        const start = server.indexOf('app.put("/students/:id"');
        expect(start).toBeGreaterThan(-1);
        const route = server.slice(start, server.indexOf('\napp.', start + 1));
        expect(route).toMatch(/res\.json\(\{\s*message: "Student Updated",[\s\S]*?student: staffStudentView\(updated\),/);
    });
});

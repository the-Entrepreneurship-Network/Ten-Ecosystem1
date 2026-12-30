'use strict';

/**
 * A new start date in the admin portal (the Tenure and Edit buttons).
 *
 * The buttons moved internshipStartDate, the date on the letters, while
 * attendance went on counting from joiningDate, the day of registration, and
 * the portal took the internship for finished by it. A student who waited weeks
 * for a plan change and was given a fresh start kept every missed day.
 *
 * On a real database with the real routes: CI runs MongoDB 5 for this; on a
 * computer without one there is nothing to check it on.
 */
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const Attendance = require('../../models/Attendance');
const AuditLog = require('../../models/AuditLog');
const { getAttendanceSummary, countWorkingDays } = require('../../utils/attendanceUtils');
const { hasEndedOnRecord } = require('../../utils/internshipStatus');
const { resetOnboarding } = require('../../services/onboardingReset');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session']); next(); });
app.use('/admin', require('../../routes/adminPortal'));
app.use('/api/v2', require('../../routes/v2/studentPortal'));

const ADMIN = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } };
const call = (method, url, body, session = ADMIN) => request(app)[method](url).set('x-session', JSON.stringify(session)).send(body);
const asStudent = (s) => ({ student: { _id: String(s._id), employeeId: s.employeeId } });

/** The day n days ago, as a date field sends it. */
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const REGISTERED = 30, START = 6;

/** Registered 30 days ago on a 15-day plan; came on three days then and on two in the last week. */
async function waiting(more = {}) {
    const s = await Student.create({
        name: 'Priya Sharma', email: 'priya@test-mail.org', password: 'x', employeeId: 'TEN/TEST/9901', domain: 'Web Development',
        tenure: '15 Days', v2DurationType: '15days', joiningDate: ago(REGISTERED), createdAt: new Date(ago(REGISTERED) + 'T06:00:00Z'), ...more
    });
    await Attendance.insertMany([22, 21, 20, 3, 2].map((n) => ({
        studentId: s._id, employeeId: s.employeeId, domain: s.domain, date: new Date(ago(n)), dateKey: ago(n), status: 'Present', markedBy: 'self'
    })));
    return s;
}
/** What every page works out for the student now. */
async function now(s) {
    const student = await Student.findById(s._id);
    const { startDate, daysPresent, workingDaysElapsed, percentage, preportalCreditedDays } =
        getAttendanceSummary(await Attendance.find({ employeeId: s.employeeId }), student);
    return { student, from: startDate.toISOString().slice(0, 10), daysPresent, workingDaysElapsed, percentage, preportalCreditedDays };
}
const elapsedSince = (n) => countWorkingDays(ago(n), new Date());

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_admin_start_date_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (up) await mongoose.connection.db.dropDatabase();
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 60000);

describe('a new start date in the admin portal', () => {
    const TENURE = (s, internshipStartDate) => call('post', `/admin/students/${s._id}/extend-tenure`, { tenure: '15 Days', internshipStartDate });
    const EDIT = (s, internshipStartDate) => call('put', `/admin/students/${s._id}`, { domain: 'Web Development', tenure: '15 Days', internshipStartDate });

    for (const [button, press] of [['Tenure', TENURE], ['Edit', EDIT]]) {
        onDb(`${button}: attendance, the end of the internship and the stored figure count from it`, async () => {
            const s = await waiting();
            expect(await now(s)).toMatchObject({ from: ago(REGISTERED), daysPresent: 5 });
            expect(hasEndedOnRecord(s)).toBe(true);

            const res = await press(s, ago(START));
            expect(res.status).toBe(200);

            const after = await now(s);
            // The three days of the old start are not days of the new one.
            expect(after).toMatchObject({ from: ago(START), daysPresent: 2, workingDaysElapsed: elapsedSince(START) });
            expect(after.student).toMatchObject({ joiningDate: ago(START), attendancePercentage: after.percentage, calculatedAttendance: 2 });
            // 15 days from the new start are not over.
            expect(hasEndedOnRecord(after.student)).toBe(false);
            expect(after.student.internshipEndDate.getTime()).toBeGreaterThan(Date.now());

            const log = await AuditLog.findOne({ userId: String(s._id) }).lean();
            expect(log.oldState.joiningDate).toBe(ago(REGISTERED));
        });
    }

    onDb('a mistake can be put right: the first date brings back what was there', async () => {
        const s = await waiting();
        const before = await now(s);
        await TENURE(s, ago(START));
        await TENURE(s, ago(REGISTERED));
        expect(await now(s)).toMatchObject({ from: before.from, daysPresent: 5, percentage: before.percentage });
    });

    onDb('a start before the account credits a WhatsApp joiner, and counts no missed days for anyone else', async () => {
        const whatsapp = await waiting({ joinerType: 'whatsapp', tenure: '3 Months' });
        await call('post', `/admin/students/${whatsapp._id}/extend-tenure`, { tenure: '3 Months', internshipStartDate: ago(REGISTERED + 10) });
        expect(await now(whatsapp)).toMatchObject({ from: ago(REGISTERED + 10), preportalCreditedDays: countWorkingDays(ago(REGISTERED + 10), ago(REGISTERED + 1)) });

        await mongoose.connection.db.dropDatabase();
        const other = await waiting();
        await TENURE(other, ago(REGISTERED + 10));
        expect(await now(other)).toMatchObject({ from: ago(REGISTERED), daysPresent: 5 });
    });

    onDb('it stays when the student answers the joining questions afterwards', async () => {
        const s = await waiting();
        await TENURE(s, ago(START));
        const answer = (body) => call('post', '/api/v2/student/complete-onboarding', { joinerType: 'whatsapp', joiningDate: ago(REGISTERED), ...body }, asStudent(s));

        const preview = await answer({ preview: true });
        expect(preview.body.student.progress.message).toMatch(/^Our team has set your start date to \d\d\/\d\d\/\d{4}, so it stays\. /);
        expect((await answer({})).status).toBe(200);
        expect(await now(s)).toMatchObject({ from: ago(START), daysPresent: 2, preportalCreditedDays: 0 });
    });

    onDb('HR can still reopen the questions, and only days before the account are credited then', async () => {
        const s = await waiting({ tenure: '3 Months' });
        await call('post', `/admin/students/${s._id}/extend-tenure`, { tenure: '3 Months', internshipStartDate: ago(START) });
        await resetOnboarding(await Student.findById(s._id), { by: 'dir', byLevel: 7, reason: 'Picked the wrong answer' });
        expect(await now(s)).toMatchObject({ from: ago(START) });

        const picked = await call('post', '/api/v2/student/complete-onboarding', { joinerType: 'whatsapp', joiningDate: ago(REGISTERED + 10) }, asStudent(s));
        expect(picked.status).toBe(200);
        expect(await now(s)).toMatchObject({ from: ago(REGISTERED + 10), preportalCreditedDays: countWorkingDays(ago(REGISTERED + 10), ago(REGISTERED + 1)) });
    });
});

describe('opening the dashboard saves the figure every other page shows', () => {
    onDb('with the days a WhatsApp joiner is credited for', async () => {
        const s = await waiting({ joinerType: 'whatsapp', tenure: '3 Months', internshipStartDate: new Date(ago(REGISTERED + 10)) });
        const { percentage, daysPresent, preportalCreditedDays } = await now(s);
        expect(preportalCreditedDays).toBeGreaterThan(0);
        const res = await call('get', '/api/v2/student/me', undefined, asStudent(s));
        expect(res.body.student).toMatchObject({ attendancePercentage: percentage, calculatedAttendance: daysPresent });
        expect((await now(s)).student.attendancePercentage).toBe(percentage);
    });
});

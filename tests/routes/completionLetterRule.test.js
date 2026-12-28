'use strict';

/**
 * The Letter of Completion the portal sends by itself.
 *
 * On 28 December 2026 two students who had signed up the evening before were
 * emailed one: every task was approved within a day, and opening My Documents
 * looked at nothing else. A student who finished properly could get two, with
 * two numbers: the certificate job sent one, did not mark the student, and My
 * Documents then sent another.
 *
 * What must hold: one letter per student, and by itself only after the end date
 * the letter prints and with attendance above 75%, whichever automatic sender
 * gets there first. HR can issue one by hand at any time.
 *
 * The real routes, job, PDF and database: CI has one, a computer without one
 * skips them. The mail server is a stand-in.
 */

const fs = require('fs');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const mockMails = [];
const mockJobs = {};
jest.mock('node-cron', () => ({ schedule: (when, run) => { (mockJobs[when] = mockJobs[when] || []).push(run); return { stop() {}, start() {} }; } }));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    mailerReady: () => true,
    createEmailTransporter: () => ({ sendMail: async (mail) => { mockMails.push(mail); } })
}));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const Attendance = require('../../models/Attendance');
const CertificateRequest = require('../../models/CertificateRequest');
const CertificateApplication = require('../../models/new/CertificateApplication');
const DocumentHistory = require('../../models/DocumentHistory');
const StudentDocument = require('../../models/new/StudentDocument');
const StudentProfile = require('../../models/StudentProfile');
const StudentTaskProgress = require('../../models/new/StudentTaskProgress');
const certFile = require('../../services/certificateFile');
const { initAutomation } = require('../../services/automationCron');
const { pdfText } = require('../../services/v2/pdfText');
const { toDateKey, isSunday, recomputeAndSaveAttendance } = require('../../utils/attendanceUtils');

const DAY = 864e5;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

let session = {};
const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = session; next(); });
app.use('/certificates', require('../../routes/v2/certificates'));
app.use('/certificate-applications', require('../../routes/v2/certificateApplications'));
app.use(require('../../routes/v2/documents'));

const as = (s) => { session = { student: { id: String(s._id), _id: String(s._id), employeeId: s.employeeId } }; };
const asHR = () => { session = { hr: { username: 'dir', name: 'Test Director', level: 7 } }; };

/**
 * The student opens My Documents. A letter is made after the answer, so wait
 * until there are `sent` in all, then a moment longer for one there should not be.
 */
async function open(s, { sent = 0, times = 1 } = {}) {
    as(s);
    await Promise.all(Array.from({ length: times }, () => request(app).get('/documents/my-status').expect(200)));
    for (let i = 0; i < 400 && (await letters()).length < sent; i += 1) await wait(50);
    await wait(300);
}
/** The certificate job from start to end: the internship is noticed, then both 24-hour waits pass. */
async function job() {
    const passed = { coordinatorDeadline: daysAgo(1), hrDeadline: daysAgo(1) };
    for (const when of ['0 9 * * *', '*/30 * * * *', '*/30 * * * *']) {
        for (const run of mockJobs[when]) await run();
        await CertificateRequest.updateMany({ processed: { $ne: true } }, { $set: passed });
    }
}
/** The older hourly job, and a student in its queue: a coordinator approved them over a day ago. */
const hourly = () => mockJobs['20 * * * *'][0]();
const QUEUED = { locStatus: 'pending_hr', lorStatus: 'issued', coordinatorApprovedAt: daysAgo(2) };
/** What HR does on the Certificates screen. */
const hrIssue = (s) => { asHR(); return request(app).post('/certificates/hr-issue').send({ employeeId: s.employeeId, certType: 'LOC', acknowledged: true, reason: 'finished early' }); };

const letters = () => DocumentHistory.find({ documentKey: 'loc' }).lean();
const mailed = () => mockMails.filter((m) => m.attachments && m.attachments.some((a) => /LOC|Completion/.test(a.filename)));
const rule = async (s) => { as(s); return (await request(app).get('/certificate-applications/eligibility')).body.certificates.LOC; };

let count = 0;
/**
 * Someone on the 45 Days plan who joined that many days ago, was present on
 * that share of the working days so far, and has every task approved. `stored`:
 * an attendance number left from an earlier day; else today's, as the dashboard
 * stores it.
 */
async function intern({ joined = 50, present = 1, tasks = 6, stored, ...more } = {}) {
    count += 1;
    const start = daysAgo(joined);
    const s = await Student.create({
        name: 'Priya Sharma', email: `priya${count}@test-mail.org`, password: 'x', employeeId: `TEN/TEST/97${String(count).padStart(2, '0')}`,
        domain: 'Web Development', tenure: '45 Days', joiningDate: toDateKey(start), createdAt: start,
        gender: 'female', collegeName: 'ABC College', ...more
    });
    await StudentProfile.collection.insertOne({ userId: s._id, email: s.email, degree: 'BCA' });
    const days = [];
    for (let d = 0; d < Math.min(45, joined + 1); d += 1) if (!isSunday(new Date(start.getTime() + d * DAY))) days.push(new Date(start.getTime() + d * DAY));
    const came = days.slice(0, Math.round(days.length * present));
    await Attendance.insertMany(came.map((date) => ({ employeeId: s.employeeId, studentName: s.name, domain: s.domain, date, dateKey: toDateKey(date), status: 'Present', markedBy: 'self' })));
    for (let i = 0; i < 6; i += 1) await StudentTaskProgress.create({ studentId: s._id, taskId: new mongoose.Types.ObjectId(), status: i < tasks ? 'approved' : 'available' });
    if (stored) await Student.updateOne({ _id: s._id }, { $set: { attendancePercentage: stored } });
    else await recomputeAndSaveAttendance(Student, Attendance, s.employeeId);
    return Student.findById(s._id);
}

let up = false;
beforeAll(async () => {
    initAutomation();
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_completion_letter_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);

const made = [];
beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    mockMails.length = 0;
});
afterEach(async () => {
    if (up) made.push(...await Student.find({}).select('employeeId').lean());
    jest.restoreAllMocks();
});
afterAll(async () => {
    for (const s of made) for (const type of ['LOC', 'LOR']) certFile.remove(s, type);
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 60000);

describe('none is sent', () => {
    onDb('on the first day, though every task is approved', async () => {
        const s = await intern({ joined: 1 });
        await open(s);
        expect(mailed()).toHaveLength(0);
        expect((await Student.findById(s._id)).locStatus).toBe('not_eligible');
        const r = await rule(s);
        expect(r.eligible).toBe(false);
        expect(r.reason).toMatch(/^Available after your internship ends on \d{1,2} \w+ \d{4}/);
    });

    onDb('before the end date HR gave the letter, when that is later than the plan', async () => {
        await open(await intern({ certificateDates: { LOC: { end: daysAgo(-10) } } }));
        await open(await intern({ internshipEndDate: daysAgo(-10) }));
        await job();
        expect(mailed()).toHaveLength(0);
    });

    onDb('on 75% attendance or less, whatever number was stored earlier', async () => {
        const s = await intern({ present: 0.74, stored: 100 });
        expect((await rule(s)).reason).toMatch(/Requires above 75% attendance — yours is 74%/);
        await open(s);
        await open(await intern({ present: 0.05, stored: 100 }));
        await job();
        expect(mailed()).toHaveLength(0);
    });

    onDb('on opening My Documents with a task left, though the dates are over', async () => {
        await open(await intern({ tasks: 5, milestones: { internshipCompleted: daysAgo(4) } }));
        expect(mailed()).toHaveLength(0);
    });

    onDb('by the hourly job: before the end, on a number stored earlier, or after another job sent one', async () => {
        await intern({ ...QUEUED, joined: 5 });
        await intern({ ...QUEUED, joined: 5, present: 0.2 });
        await intern({ ...QUEUED, present: 0.3, stored: 100 });
        const has = await intern(QUEUED);
        await DocumentHistory.logSend({ studentId: has._id, documentType: 'Letter of Completion', documentKey: 'loc', documentNumber: 'TEN-LOC-2026-AAAAAA' }, 'automation');
        await hourly();
        expect(mailed()).toHaveLength(0);
        expect(await Student.countDocuments({ locStatus: 'pending_hr', pendingFines: [] })).toBe(4);   // and nobody is fined
    });

    onDb('to a student whose letter HR declined', async () => {
        const s = await intern();
        await CertificateRequest.create({ studentId: s._id, status: 'completed', processed: true, hrApproved: true, approveLoC: false });
        await open(s);
        expect(mailed()).toHaveLength(0);
    });

    onDb('on a WhatsApp start date nobody has confirmed; the student can apply, and HR decides', async () => {
        const s = await intern({ joined: 30, joinerType: 'whatsapp', internshipStartDate: daysAgo(50) });
        await open(s);
        expect(mailed()).toHaveLength(0);
        expect((await rule(s)).eligible).toBe(true);
        await Student.updateOne({ _id: s._id }, { $set: { preportalCreditConfirmedAt: new Date() } });
        await open(s, { sent: 1 });
        expect(mailed()).toHaveLength(1);
    });
});

describe('one is sent, after the end date and above 75% attendance', () => {
    /** One letter in all: mailed, on record, in My Documents, and printed with the internship's own dates. */
    async function exactlyOne(s) {
        const [row, ...more] = await letters();
        expect(more).toHaveLength(0);
        expect(mailed()).toHaveLength(1);
        expect(await Student.findById(s._id).lean()).toMatchObject({ locStatus: 'issued', locIssuedAt: expect.any(Date) });
        expect((await StudentDocument.findOne({ studentId: s._id }).lean()).locDocumentNumber).toBe(row.documentNumber);
        const pdf = mailed()[0].attachments.find((a) => /LOC|Completion/.test(a.filename));
        const text = (await pdfText(pdf.content || fs.readFileSync(pdf.path))).replace(/\s+/g, ' ');
        expect(text).toContain(row.documentNumber);
        expect(text).toContain('Priya Sharma of BCA from ABC College has Successfully Completed her internship tenure');
        const { start, end } = require('../../services/certificateDates').datesFor(s, 'LOC');
        expect(text).toContain(`from ${start.toLocaleDateString('en-GB')} To ${end.toLocaleDateString('en-GB')}`);
    }

    onDb('when the student opens My Documents, even three times at once', async () => {
        const s = await intern({ present: 0.8 });
        await open(s, { sent: 1, times: 3 });
        await open(s, { sent: 1 });
        await exactlyOne(s);
    });

    onDb('on the next visit, when making it failed the first time', async () => {
        const s = await intern();
        await Student.collection.updateOne({ _id: s._id }, { $unset: { locStatus: 1 } });   // an account older than the field
        const save = jest.spyOn(certFile, 'save').mockImplementationOnce(() => { throw new Error('disk full'); });
        await open(s);
        expect(save).toHaveBeenCalledTimes(1);
        expect(await Student.collection.findOne({ _id: s._id })).not.toHaveProperty('locStatus');
        await open(s, { sent: 1 });
        await exactlyOne(s);
    });

    onDb('by the certificate job, and not again on opening My Documents', async () => {
        const s = await intern();
        await job();
        await open(s, { sent: 1 });
        await exactlyOne(s);
    });

    onDb('by My Documents, and not again by the certificate job', async () => {
        const s = await intern();
        await open(s, { sent: 1 });
        await job();
        await exactlyOne(s);
    });

    onDb('by the hourly job, and not again by the others', async () => {
        const s = await intern(QUEUED);
        await Promise.all([hourly(), hourly()]);
        await open(s, { sent: 1 });
        await job();
        await exactlyOne(s);
    });

    onDb('by the hourly job for a student who paid the attendance fine, whatever their attendance', async () => {
        const s = await intern({ ...QUEUED, present: 0.3, pendingFines: [{ fineType: 'loc_attendance', amount: 100, paid: true }] });
        await hourly();
        await exactlyOne(s);
    });

    onDb('when the job runs while the student opens My Documents', async () => {
        const s = await intern();
        await CertificateRequest.create({ studentId: s._id, status: 'awaiting_hr', hrDeadline: daysAgo(1) });
        await Promise.all([open(s, { sent: 1 }), ...mockJobs['*/30 * * * *'].map((run) => run())]);
        await exactlyOne(s);
    });
});

describe('a student who has one', () => {
    onDb('gets no other, though an older sender recorded it in one place only', async () => {
        const inHistory = await intern();
        await DocumentHistory.logSend({ studentId: inHistory._id, documentType: 'Letter of Completion', documentKey: 'loc', documentNumber: 'TEN-LOC-2026-AAAAAA' }, 'automation');
        await open(inHistory, { sent: 1 });
        const inDocuments = await intern();
        await StudentDocument.create({ studentId: inDocuments._id, locUrl: '/uploads/loc/x_loc.pdf' });
        await open(inDocuments, { sent: 1 });
        expect(mailed()).toHaveLength(0);
    });

    onDb('cannot apply for it, and an application still waiting makes no second one', async () => {
        const s = await intern();
        as(s);
        expect((await request(app).post('/certificate-applications/apply').send({ certificateType: 'LOC' })).status).toBe(200);
        await open(s, { sent: 1 });
        expect(mailed()).toHaveLength(1);

        asHR();
        const waiting = await CertificateApplication.findOne({ studentId: s._id });
        const { body } = await request(app).post('/certificate-applications/hr/review').send({ applicationIds: [String(waiting._id)], action: 'approve' });
        expect(body.results[0]).toMatchObject({ ok: false, message: expect.stringMatching(/already been issued/) });
        expect((await CertificateApplication.findById(waiting._id)).status).toBe('issued');   // off HR's list
        await CertificateApplication.deleteMany({});
        as(s);
        const again = await request(app).post('/certificate-applications/apply').send({ certificateType: 'LOC' });
        expect([again.status, again.body.message]).toEqual([409, expect.stringMatching(/already been issued/)]);
        expect(mailed()).toHaveLength(1);
    });
});

describe('by hand', () => {
    onDb('HR issues one at any time, is told what is missing, and the portal adds none later', async () => {
        const s = await intern({ joined: 10, present: 0.2, tasks: 2 });
        asHR();
        const check = (await request(app).get('/certificates/hr-issue/precheck').query({ employeeId: s.employeeId, certType: 'LOC' })).body;
        expect(check.failedChecks[0]).toMatch(/^Available after your internship ends on .* \(currently \d+%\)/);
        expect((await hrIssue(s)).status).toBe(200);
        expect(mailed()).toHaveLength(1);

        const start = daysAgo(60);
        await Student.collection.updateOne({ _id: s._id }, { $set: { createdAt: start, joiningDate: toDateKey(start) } });
        await StudentTaskProgress.updateMany({}, { $set: { status: 'approved' } });
        await open(s, { sent: 1 });
        await job();
        expect(mailed()).toHaveLength(1);
    });

    onDb('an application HR approves makes one, however many times it is pressed', async () => {
        const s = await intern({ joined: 30, joinerType: 'whatsapp', internshipStartDate: daysAgo(50) });
        as(s);
        await request(app).post('/certificate-applications/apply').send({ certificateType: 'LOC' }).expect(200);
        asHR();
        const applicationIds = [String((await CertificateApplication.findOne({ studentId: s._id }))._id)];
        const press = () => request(app).post('/certificate-applications/hr/review').send({ applicationIds, action: 'approve' });
        await Promise.all([press(), press()]);
        expect(mailed()).toHaveLength(1);
        expect(await letters()).toHaveLength(1);
    });
});

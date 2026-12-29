'use strict';

/**
 * Letters to Check (HR portal, level 7 and above): completion and
 * recommendation letters the portal gave out by itself that are not earned.
 *
 * What must hold: every such letter is listed, whoever sent it and however
 * long ago; one HR decided on, or a student paid for, never is; nothing
 * changes until HR presses a button; a withdrawn letter is gone everywhere, and
 * a kept one is made again so that an employer can check it.
 *
 * On a real database, with the real routes, files and PDFs: CI runs MongoDB 5
 * for this; on a computer without one there is nothing to check it on. The mail
 * server is a stand-in.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const mockMails = [];
jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    mailerReady: () => true,
    createEmailTransporter: () => ({ sendMail: async (mail) => { mockMails.push(mail); } })
}));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const Attendance = require('../../models/Attendance');
const AuditLog = require('../../models/AuditLog');
const Payment = require('../../models/Payment');
const Notification = require('../../models/Notification');
const DocumentHistory = require('../../models/DocumentHistory');
const CertificateOverride = require('../../models/CertificateOverride');
const CertificateRequest = require('../../models/CertificateRequest');
const CertificateApplication = require('../../models/new/CertificateApplication');
const StudentDocument = require('../../models/new/StudentDocument');
const StudentTaskProgress = require('../../models/new/StudentTaskProgress');
const certFile = require('../../services/certificateFile');
const certificates = require('../../routes/v2/certificates');
const { signalsFor } = require('../../services/internFunnel');
const { pdfText } = require('../../services/v2/pdfText');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session'] || '{}'); next(); });
app.use('/a', require('../../routes/v2/certificateAppeals'));
app.use('/certificates', certificates);
app.use('/admin', require('../../routes/adminPortal'));

const LEVEL7 = { hr: { username: 'dir', name: 'Test Director', level: 7 } };
const ADMIN = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } };
const call = (method, url, body, session = LEVEL7) => request(app)[method](url).set('x-session', JSON.stringify(session)).send(body);
const REASON = 'The portal issued it by mistake.';
const keep = async (...items) => (await call('post', '/a/hr/letters/keep', { items, reason: 'Did it on WhatsApp' })).body.results;
const withdraw = async (...items) => (await call('post', '/a/hr/letters/withdraw', { items, reason: REASON })).body.results;
const item = (s, ...types) => ({ id: String(s._id), types: types.length ? types : ['LOC', 'LOR'] });

/** The whole list, as the screen loads it: { 'TEN/TEST/9801': { LOC: 'unearned' } }. */
async function list() {
    const students = [];
    let next = '';
    do {
        const { body } = await call('get', '/a/hr/letters?after=' + next);
        students.push(...body.students);
        next = body.next;
    } while (next);
    list.students = students;
    return Object.fromEntries(students.map((s) => [s.employeeId, Object.fromEntries(s.letters.map((l) => [l.type, l.group]))]));
}

const JOINED = new Date('2026-08-01T06:00:00Z');   // a 45-day internship: over on 15 September
const DAY = 864e5;
let count = 0;
const made = [];
/** Someone who finished, came on that share of the days, and has every task approved. */
async function intern(share, more = {}) {
    count += 1;
    const s = await Student.create({
        name: 'Priya Sharma', email: `priya${count}@test-mail.org`, password: 'x', employeeId: `TEN/TEST/98${String(count).padStart(2, '0')}`,
        domain: 'Web Development', tenure: '45 Days', joiningDate: '2026-08-01', createdAt: JOINED, gender: 'female', collegeName: 'ABC College', ...more
    });
    made.push({ _id: s._id, employeeId: s.employeeId });
    const days = Array.from({ length: 45 }, (_, d) => new Date(+JOINED + d * DAY)).filter((d) => d.getUTCDay() !== 0);
    await Attendance.insertMany(days.slice(0, Math.round(days.length * share)).map((date) => ({ employeeId: s.employeeId, date, dateKey: date.toISOString().slice(0, 10), status: 'Present', markedBy: 'self' })));
    await StudentTaskProgress.insertMany([1, 2, 3, 4].map(() => ({ studentId: s._id, taskId: new mongoose.Types.ObjectId(), status: 'approved' })));
    return s;
}
const SEPT = new Date('2026-09-14T18:00:00Z');
const FIELD = { LOC: 'loc', LOR: 'lor' };
const row = (s, type, sentBy, documentNumber, over = {}) => DocumentHistory.collection.insertOne({
    studentId: s._id, studentName: s.name, employeeId: s.employeeId, documentType: type, documentKey: FIELD[type], documentNumber, sentBy, sentAt: SEPT, emailStatus: 'sent', ...over
});
/** What the old copy did, every six hours: the PDF on the record, the status, a row with its own kind of number. No email arrived. */
async function markedByOldCopy(s, ...types) {
    for (const type of types) {
        await Student.collection.updateOne({ _id: s._id }, { $set: { [`${FIELD[type]}Status`]: 'issued', [`${FIELD[type]}IssuedAt`]: SEPT, [`${FIELD[type]}PdfBase64`]: Buffer.from('%PDF-1.4 old').toString('base64') } });
        await StudentDocument.collection.updateOne({ studentId: s._id }, { $set: { [`${FIELD[type]}Url`]: '/uploads/x.pdf', [`${FIELD[type]}SentAt`]: SEPT } }, { upsert: true });
        for (const hours of [0, 6, 12]) await row(s, type, 'System Automation', `TEN-${type}-${s.employeeId.replace(/\//g, '-')}`, { sentAt: new Date(+SEPT + hours * 36e5) });
    }
    return s;
}
/** Everything the student sees about a letter. */
async function sees(s, type) {
    const me = { student: { id: String(s._id), _id: String(s._id), employeeId: s.employeeId } };
    const docs = (await call('get', '/certificates/my-certs', undefined, me)).body;
    const file = await call('get', `/certificates/download/${type}?employeeId=${encodeURIComponent(s.employeeId)}`, undefined, me);
    return { status: docs[`${FIELD[type]}Status`], pdf: docs[type === 'LOC' ? 'hasLocPdf' : 'hasLorPdf'], number: docs[`${FIELD[type]}DocumentNumber`], byHR: docs.hrIssued[type], download: file.status };
}

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_letter_review_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    mockMails.length = 0;
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    for (const s of made) for (const type of ['LOC', 'LOR', 'STAR']) certFile.remove(s, type);
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 60000);

describe('the list', () => {
    onDb('has every letter that is not earned, once, whoever sent it', async () => {
        const old = await markedByOldCopy(await intern(0.5), 'LOC', 'LOR');
        const live = await intern(0.1, { locStatus: 'issued' });
        await row(live, 'LOC', 'System Automation', 'TEN-LOC-2026-A1B2C3', { sentAt: new Date('2026-08-20T06:00:00Z') });
        const unrecorded = await intern(0, { lorStatus: 'issued' });
        const urlOnly = await intern(0);
        await StudentDocument.create({ studentId: urlOnly._id, locUrl: '/uploads/certificates/x_loc.pdf' });
        const byEmail = await intern(0.6);   // "Auto System" emailed it and did not mark the student
        await row(byEmail, 'LOC', 'Auto System', 'TEN-LOC-2026-D4E5F6');
        await intern(0);                     // no letter

        expect(await list()).toEqual({
            [old.employeeId]: { LOC: 'unearned', LOR: 'unearned' },
            [live.employeeId]: { LOC: 'unearned' },
            [unrecorded.employeeId]: { LOR: 'unearned' },
            [urlOnly.employeeId]: { LOC: 'unearned' },
            [byEmail.employeeId]: { LOC: 'unearned' }
        });
        const [first] = list.students;
        expect(first).toMatchObject({ id: String(old._id), name: 'Priya Sharma', domain: 'Web Development', attendance: 50, tasks: 100 });
        expect([first.start, first.end].map((d) => d.slice(0, 10))).toEqual(['2026-08-01', '2026-09-15']);
        expect(first.letters[0]).toMatchObject({ label: 'Letter of Completion', reason: 'Requires above 75% attendance — yours is 50%.', givenAt: SEPT.toISOString(), hasFile: true, shown: true });
        expect(list.students.find((s) => s.employeeId === unrecorded.employeeId).letters[0]).toMatchObject({ givenAt: null, hasFile: false });
        expect(list.students.find((s) => s.employeeId === byEmail.employeeId).letters[0].shown).toBe(false);
    });

    onDb('leaves out what a person decided, and what the student paid for', async () => {
        const marked = async (over) => markedByOldCopy(await intern(0.3, over), 'LOC');
        await row(await marked(), 'LOC', 'Test Director (Direct issue)', 'TEN-LOC-2026-A1B2C3');
        await row(await marked(), 'LOC', 'HR Portal', 'TEN-LOC-2026-A1B2C4');
        await row(await marked(), 'LOC', 'System', 'TEN-LOC-2026-A1B2C5');   // a person pressed Generate
        await marked({ locIssuedByOverride: true });
        await marked({ certificateApprovedByHR: true });
        await marked({ pendingFines: [{ fineType: 'loc_attendance', amount: 100, paid: true }] });
        await marked({ pendingFines: [{ fineType: 'low_attendance', amount: 400, paid: true }] });
        for (const status of ['success', 'pending_verification']) {
            const s = await marked({ pendingFines: [{ fineType: 'loc_attendance', amount: 100, paid: false }] });
            await Payment.create({ orderId: 'o-' + status, studentId: s._id, amount: 100, provider: 'manual', purpose: 'fine_low_attendance', status, metadata: { fineId: String(s.pendingFines[0]._id) } });
            await Payment.create({ orderId: 'x-' + status, studentId: (await marked())._id, amount: 100, provider: 'manual', purpose: 'fine_low_attendance', status });
        }
        await CertificateRequest.create({ studentId: (await marked())._id, approveLoC: true });
        const applied = await marked();
        await CertificateApplication.create({ studentId: applied._id, employeeId: applied.employeeId, certificateType: 'LOC', status: 'issued', reviewedBy: 'Test Director' });
        expect(await list()).toEqual({});
    });

    onDb('does not take a word about the other letter, an unpaid fine or a refused payment for a decision', async () => {
        const marked = async (over) => markedByOldCopy(await intern(0.3, over), 'LOC');
        const all = [
            await marked({ lorIssuedByOverride: true }),
            await marked({ pendingFines: [{ fineType: 'loc_attendance', amount: 100, paid: false }, { fineType: 'lor_criteria', amount: 50, paid: true }] }),
            await marked(), await marked(), await marked()
        ];
        await Payment.create({ orderId: 'o-1', studentId: all[2]._id, amount: 100, provider: 'manual', purpose: 'fine_low_attendance', status: 'failed' });
        await Payment.create({ orderId: 'o-2', studentId: all[1]._id, amount: 50, provider: 'manual', purpose: 'fine_low_attendance', status: 'pending_verification', metadata: { fineId: String(all[1].pendingFines[1]._id) } });
        await CertificateRequest.create({ studentId: all[3]._id, approveLoC: false, approveLor: true });
        await CertificateApplication.create({ studentId: all[4]._id, employeeId: all[4].employeeId, certificateType: 'LOC', status: 'rejected' });
        await row(all[4], 'LOC', 'HR Portal', 'TEN-LOC-2026-A1B2C3', { revokedAt: SEPT });
        expect(Object.keys(await list())).toEqual(all.map((s) => s.employeeId));
    });

    onDb('has an earned letter only when the student never got the email', async () => {
        const never = await markedByOldCopy(await intern(1), 'LOC', 'LOR');
        await row(never, 'LOR', 'Auto System', 'TEN-LOR-2026-A1B2C3', { emailStatus: 'failed' });
        const emailed = await markedByOldCopy(await intern(1), 'LOC');
        await row(emailed, 'LOC', 'System Automation', 'TEN-LOC-2026-A1B2C3');
        await intern(1, { locStatus: 'issued' });   // not known, and earned: nothing to check
        expect(await list()).toEqual({ [never.employeeId]: { LOC: 'unsent', LOR: 'unsent' } });
    });

    onDb('goes through everybody in steps, and misses or repeats nobody', async () => {
        const many = Array.from({ length: 120 }, (_, i) => ({ _id: new mongoose.Types.ObjectId(), employeeId: `TEN/MANY/${i}`, email: `many${i}@test-mail.org`, joiningDate: '2026-08-01', tenure: '45 Days', ...(i % 9 ? {} : { locStatus: 'issued' }) }));
        await Student.collection.insertMany(many);
        let at = Date.now();
        jest.spyOn(Date, 'now').mockImplementation(() => { at += 5000; return at; });   // every step runs out of time
        expect(Object.keys(await list())).toEqual(many.filter((s) => s.locStatus).map((s) => s.employeeId));
        const first = (await call('get', '/a/hr/letters')).body;
        expect([first.students.length, first.next]).toEqual([6, String(many[49]._id)]);
        expect((await call('get', '/a/hr/letters?after=nonsense')).status).toBe(400);
    });
});

describe('Withdraw', () => {
    onDb('takes both letters away everywhere, and tells the student once, without an email', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC', 'LOR');
        const other = await markedByOldCopy(await intern(0.5), 'LOC');
        for (const type of ['LOC', 'LOR']) certFile.save(s, type, Buffer.from('%PDF-1.4 file'));
        expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued', pdf: true, download: 200 });

        expect(await withdraw(item(s))).toEqual(['LOC', 'LOR'].map((type) => ({ id: String(s._id), type, ok: true, message: '' })));

        for (const type of ['LOC', 'LOR']) {
            expect(await sees(s, type)).toEqual({ status: 'not_eligible', pdf: false, number: null, byHR: false, download: 404 });
            expect(certFile.findFor(s, type)).toBeNull();
        }
        expect(await DocumentHistory.countDocuments({ studentId: s._id, revokedAt: null })).toBe(0);   // the verify page answers "revoked"
        expect((await Student.findOne({ _id: s._id }).lean()).locPdfBase64).toBeUndefined();
        const told = await Notification.find({}).lean();
        expect(told).toHaveLength(1);
        expect(told[0]).toMatchObject({
            targetEmployeeId: s.employeeId, title: 'Letter of Completion and Letter of Recommendation withdrawn',
            message: `HR has withdrawn your Letter of Completion and Letter of Recommendation. Reason: ${REASON} If you think this is wrong, write to complaints@entrepreneurshipnetwork.net.`
        });
        expect(mockMails).toEqual([]);
        expect((await signalsFor([s])).get(String(s._id)).loc).toBe(false);

        // Nobody else's, and off the list.
        expect(await sees(other, 'LOC')).toMatchObject({ status: 'issued', pdf: true, download: 200 });
        expect(await list()).toEqual({ [other.employeeId]: { LOC: 'unearned' } });
    });

    onDb('keeps a record of who, why and what the numbers were', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC', 'LOR');
        await withdraw(item(s, 'LOC'));
        expect(await AuditLog.findOne({}).lean()).toMatchObject({ actionType: 'letter_withdrawn', performedBy: 'Test Director', description: `Withdrew the Letter of Completion of ${s.employeeId}: not earned, and issued by the portal`, newState: { reason: REASON } });
        const { students } = (await call('get', '/a/hr/letters/withdrawn')).body;
        expect(students).toEqual([expect.objectContaining({
            id: String(s._id), employeeId: s.employeeId, attendance: 50,
            letters: [expect.objectContaining({ type: 'LOC', group: 'withdrawn', by: 'Test Director', reason: REASON })]
        })]);
        expect(await list()).toEqual({ [s.employeeId]: { LOR: 'unearned' } });
    });

    onDb('says so when the student could not be told', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        jest.spyOn(Notification.prototype, 'save').mockRejectedValue(new Error('the database is busy'));
        expect(await withdraw(item(s, 'LOC'))).toEqual([{ id: String(s._id), type: 'LOC', ok: true, message: 'The student was not told.' }]);
        expect(await sees(s, 'LOC')).toMatchObject({ status: 'not_eligible', download: 404 });
    });

    onDb('one sent only by email stops verifying too', async () => {
        const s = await intern(0.6);
        await row(s, 'LOC', 'Auto System', 'TEN-LOC-2026-D4E5F6');
        expect((await withdraw(item(s, 'LOC')))[0].ok).toBe(true);
        expect((await DocumentHistory.findOne({}).lean()).revokedAt).toBeInstanceOf(Date);
        expect(await list()).toEqual({});
    });

    onDb('the automatic sender does not send it again, and HR can issue it later', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        await withdraw(item(s, 'LOC'));
        const more = await Attendance.find({ employeeId: s.employeeId }).lean();
        const days = Array.from({ length: 45 }, (_, d) => new Date(+JOINED + d * DAY)).filter((d) => d.getUTCDay() !== 0).slice(more.length);
        await Attendance.insertMany(days.map((date) => ({ employeeId: s.employeeId, date, dateKey: date.toISOString().slice(0, 10), status: 'Present', markedBy: 'coordinator' })));   // the register was corrected
        expect(await certificates.sendCompletionLetter(await Student.findById(s._id).lean())).toBe(false);
        expect(mockMails).toEqual([]);
        expect((await call('post', '/certificates/hr-issue', { employeeId: s.employeeId, certType: 'LOC', acknowledged: true })).body.success).toBe(true);
        expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued', byHR: true, download: 200 });
        expect((await call('get', '/a/hr/letters/withdrawn')).body.students).toEqual([]);
    });

    onDb('from a page left open: not what HR has issued since, not an earned one, not twice', async () => {
        const byHand = await markedByOldCopy(await intern(0.5), 'LOC');
        await call('post', '/certificates/hr-issue', { employeeId: byHand.employeeId, certType: 'LOC', acknowledged: true });
        const earned = await markedByOldCopy(await intern(1), 'LOC');
        const gone = await markedByOldCopy(await intern(0.5), 'LOC');
        await withdraw(item(gone, 'LOC'));
        const before = await Notification.countDocuments();

        const results = await withdraw(item(byHand, 'LOC'), item(earned, 'LOC'), item(gone, 'LOC'), { id: 'f'.repeat(24), types: ['LOC'] });
        expect(results.map((r) => [r.ok, r.message])).toEqual([
            ...Array(3).fill([false, 'This letter is not on the list any more.']), [false, 'This student no longer has an account.']
        ]);
        for (const s of [byHand, earned]) expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued', download: 200 });
        expect(await Notification.countDocuments()).toBe(before);
    });

    onDb('one whose rule could not be checked is listed with why, and cannot be withdrawn', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        const find = jest.spyOn(Attendance, 'find').mockImplementation(() => { throw new Error('the database is busy'); });
        expect(await list()).toEqual({ [s.employeeId]: { LOC: 'unearned' } });
        const why = 'Could not be checked: the database is busy';
        expect(list.students[0].letters[0].reason).toBe(why);
        expect(await withdraw(item(s, 'LOC'))).toEqual([{ id: String(s._id), type: 'LOC', ok: false, message: why }]);
        find.mockRestore();
        expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued', download: 200 });
        expect((await withdraw(item(s, 'LOC')))[0].ok).toBe(true);
    });

    onDb('needs a reason and a letter', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        expect((await call('post', '/a/hr/letters/withdraw', { items: [item(s)], reason: ' ' })).body.message).toBe('Write a reason. The student will see it.');
        for (const items of [undefined, [], 'x', [null], [{ id: { $ne: null }, types: ['LOC'] }], [{ id: String(s._id) }]]) {
            expect((await call('post', '/a/hr/letters/withdraw', { items, reason: REASON })).body.message).toBe('Choose at least one letter.');
        }
        expect((await withdraw({ id: String(s._id), types: ['OFFER', 'STAR'] }))).toEqual([]);
        expect(await list()).toEqual({ [s.employeeId]: { LOC: 'unearned' } });
    });
});

describe('Keep', () => {
    onDb('makes the letter again, with a number that verifies, and emails it', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC', 'LOR');
        expect(await keep(item(s, 'LOC'))).toEqual([{ id: String(s._id), type: 'LOC', ok: true, message: '' }]);

        expect(mockMails).toHaveLength(1);
        expect(mockMails[0].to).toBe(s.email);
        const { number, ...seen } = await sees(s, 'LOC');
        expect(seen).toEqual({ status: 'issued', pdf: true, byHR: true, download: 200 });
        expect(await pdfText(certFile.read(s, 'LOC'))).toContain(number);
        expect(await DocumentHistory.findOne({ documentNumber: number }).lean()).toMatchObject({ sentBy: 'Test Director (Kept by HR)', revokedAt: null });
        // The admin sees it beside what HR issued directly.
        expect(await CertificateOverride.findOne({}).lean()).toMatchObject({
            studentId: s._id, certificateType: 'LOC', issuedBy: 'Test Director', metRequirements: false, reason: 'Did it on WhatsApp', snapshot: { attendancePercentage: 50 }
        });
        expect(await list()).toEqual({ [s.employeeId]: { LOR: 'unearned' } });
    });

    onDb('sends an earned one that was never emailed', async () => {
        const s = await markedByOldCopy(await intern(1), 'LOR');
        expect((await keep(item(s)))).toEqual([
            { id: String(s._id), type: 'LOC', ok: false, message: 'This letter is not on the list any more.' },
            { id: String(s._id), type: 'LOR', ok: true, message: '' }
        ]);
        expect(mockMails.map((m) => m.to)).toEqual([s.email]);
        expect(await list()).toEqual({});
    });

    onDb('gives back one that was withdrawn here, but not one that was never given', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        await withdraw(item(s, 'LOC'));
        const results = await keep(item(s), item(await intern(0.5), 'LOC'));
        expect(results.map((r) => r.ok)).toEqual([true, false, false]);
        expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued', download: 200 });
        expect((await call('get', '/a/hr/letters/withdrawn')).body.students).toEqual([]);
        expect((await DocumentHistory.findOne({ revokedAt: null }).lean()).sentBy).toBe('Test Director (Given back by HR)');
    });

    onDb('one that cannot be made stays as it was, and can be tried again', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        const save = jest.spyOn(certFile, 'save').mockReturnValue(null);
        expect((await keep(item(s, 'LOC')))[0]).toMatchObject({ ok: false, message: expect.stringContaining('Could not write LOC PDF') });
        expect(await list()).toEqual({ [s.employeeId]: { LOC: 'unearned' } });
        expect(await CertificateOverride.countDocuments()).toBe(0);
        save.mockRestore();
        expect((await keep(item(s, 'LOC')))[0].ok).toBe(true);
    });

    onDb('pressed twice, or by two people who disagree: one decision', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        const results = (await Promise.all([keep(item(s, 'LOC')), keep(item(s, 'LOC')), withdraw(item(s, 'LOC'))])).flat();
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect(mockMails.length + await AuditLog.countDocuments()).toBe(1);
        expect(await CertificateOverride.countDocuments()).toBe(mockMails.length);
    });
});

onDb('is for level 7 and above', async () => {
    const s = await markedByOldCopy(await intern(0.5), 'LOC');
    const level6 = { hr: { username: 'x', level: 6 } };
    for (const [method, url] of [['get', ''], ['get', '/withdrawn'], ['post', '/keep'], ['post', '/withdraw']]) {
        const body = { items: [item(s)], reason: REASON };
        expect((await call(method, '/a/hr/letters' + url, body, level6)).status).toBe(403);
        expect((await call(method, '/a/hr/letters' + url, body, {})).status).toBe(401);
    }
    expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued' });
});

describe('the admin takes back what HR issued directly', () => {
    onDb('and the student has nothing left: no file, no old PDF on the record, nothing that verifies', async () => {
        const s = await markedByOldCopy(await intern(0.5), 'LOC');
        const { overrideId } = (await call('post', '/certificates/hr-issue', { employeeId: s.employeeId, certType: 'LOC', acknowledged: true, reason: 'on WhatsApp' })).body;
        // Issue Directly records every issue, and marks the student.
        expect(await CertificateOverride.findById(overrideId).lean()).toMatchObject({ metRequirements: false, reason: 'on WhatsApp', issuedBy: 'Test Director', snapshot: { attendancePercentage: 50 } });
        expect(await sees(s, 'LOC')).toMatchObject({ status: 'issued', byHR: true });

        expect((await call('post', `/admin/certificate-overrides/${overrideId}/revoke`, { reason: 'not true' }, ADMIN)).body.success).toBe(true);
        expect(await sees(s, 'LOC')).toEqual({ status: 'not_eligible', pdf: false, number: null, byHR: false, download: 404 });
        expect(certFile.findFor(s, 'LOC')).toBeNull();
        expect(await DocumentHistory.countDocuments({ revokedAt: null })).toBe(0);
        expect(await CertificateOverride.findById(overrideId).lean()).toMatchObject({ revokedBy: 'tenadmin', revokeReason: 'not true' });
        expect(await list()).toEqual({});
    });

    onDb('records one that met the requirements as well, and takes back any type', async () => {
        const s = await intern(1, { internshipCompleted: true });
        await CertificateApplication.create({ studentId: s._id, employeeId: s.employeeId, certificateType: 'LOC' });
        const { overrideId, metRequirements } = (await call('post', '/certificates/hr-issue', { employeeId: s.employeeId, certType: 'LOC' })).body;
        expect(metRequirements).toBe(true);
        expect((await CertificateOverride.findById(overrideId).lean()).metRequirements).toBe(true);

        const star = (await call('post', '/certificates/hr-issue', { employeeId: s.employeeId, certType: 'STAR', acknowledged: true })).body.overrideId;
        expect((await call('post', `/admin/certificate-overrides/${star}/revoke`, {}, ADMIN)).body.success).toBe(true);
        expect(await Student.findById(s._id).lean()).toMatchObject({ starStatus: 'not_submitted', starIssuedByOverride: false, locStatus: 'issued' });
        expect(certFile.findFor(s, 'STAR')).toBeNull();
    });
});

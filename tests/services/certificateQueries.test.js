'use strict';

/**
 * Student Queries (HR portal, Certificate Appeals): emails that say a
 * certificate is wrong are listed beside the appeals, and Correct makes the
 * certificate exactly as the student asks.
 *
 * What must hold: HR sees the certificate before it goes out, and what they see
 * is what is sent; a warning never stops them; sending replaces the old file
 * and the student is told so; the student's own record is not touched; and an
 * email is never lost, listed twice, or acted on by itself.
 *
 * On a real database, with the real routes and PDFs: CI runs MongoDB 5 for
 * this; on a computer without one there is nothing to check it on. The AI, the
 * mail server and the uploads folder are stand-ins.
 */
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const mongoose = require('mongoose');

const mockUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'queries-'));
const mockMails = [];
/** What the AI answers: by default, that the email is about nothing. */
const mockAi = { calls: [], answer: null };

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
jest.mock('../../utils/gemini', () => ({
    ...jest.requireActual('../../utils/gemini'),
    ask: async (prompt) => { mockAi.calls.push(prompt); if (!mockAi.answer) throw new Error('busy'); return mockAi.answer(prompt); }
}));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    mailerReady: () => true,
    createEmailTransporter: () => ({ sendMail: async (m) => { mockMails.push(m); return { messageId: 'test' }; } })
}));
jest.mock('../../services/certificateFile', () => {
    const real = jest.requireActual('../../services/certificateFile');
    const mfs = require('fs');
    const at = (s, t) => real.pathFor(s, t).replace(real.UPLOADS, mockUploads);
    const findFor = (s, t) => (mfs.existsSync(at(s, t)) ? at(s, t) : null);
    return {
        ...real, UPLOADS: mockUploads, findFor,
        read: (s, t) => (findFor(s, t) ? mfs.readFileSync(at(s, t)) : null),
        save: (s, t, pdf) => { mfs.mkdirSync(require('path').dirname(at(s, t)), { recursive: true }); mfs.writeFileSync(at(s, t), pdf); return at(s, t); }
    };
});

// The bulk offer letter screen writes into the uploads folder by itself.
jest.mock('../../services/v2/offerLetterService', () => {
    const real = jest.requireActual('../../services/v2/offerLetterService');
    return { ...real, generateOfferLetterPDF: (data, to) => real.generateOfferLetterPDF(data, to.replace(/^.*offer-letters/, mockUploads)) };
});

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const StudentProfile = require('../../models/StudentProfile');
const SupportTicket = require('../../models/SupportTicket');
const CertificateAppeal = require('../../models/new/CertificateAppeal');
const StudentDocument = require('../../models/new/StudentDocument');
const DocumentHistory = require('../../models/DocumentHistory');
const Notification = require('../../models/Notification');
const CertificateOverride = require('../../models/CertificateOverride');
const certFile = require('../../services/certificateFile');
const certificates = require('../../routes/v2/certificates');
const { pdfText } = require('../../services/v2/pdfText');
const { collect, _internal: { WRONG, certificatesIn } } = require('../../services/certificateQueries');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session'] || '{}'); next(); });
app.use('/a', require('../../routes/v2/certificateAppeals'));
app.use('/docs', require('../../routes/v2/documents'));
app.use('/admin', require('../../routes/adminPortal'));

const LEVEL7 = { hr: { username: 'dir', name: 'Test Director', level: 7 } };
const hr = (method, url, body, session = LEVEL7) => request(app)[method]('/a/hr' + url).set('x-session', JSON.stringify(session)).send(body);
const cards = async (status = 'pending') => (await hr('get', '/queries?status=' + status)).body.queries;
const wants = (field, wanted, printed = '') => ({ field, wanted, printed, asRegistered: false });
const about = (...items) => () => ({ aboutThis: true, items });
const text = async (pdf) => (await pdfText(pdf)).replace(/\s+/g, ' ');

let up = false;
let priya;
let sent = 0;
/** An email to complaints@ the help desk has handled. */
const email = (subject, excerpt, over = {}) => SupportTicket.create({
    gmailId: `g${sent += 1}`, threadId: `t${sent}`, from: 'priya@test-mail.org', subject, excerpt, action: 'held', verified: true, ...over
});

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_certificate_queries_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);

afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    fs.rmSync(mockUploads, { recursive: true, force: true });
});

beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    mockMails.length = 0;
    Object.assign(mockAi, { calls: [], answer: () => ({ aboutThis: false, items: [] }) });
    priya = await Student.create({
        name: 'Priya Sharma', email: 'priya@test-mail.org', password: 'x', employeeId: 'TEN/DATA/1001', domain: 'Data Science', tenure: '45 Days',
        collegeName: 'ABC College', gender: 'female', joiningDate: '2026-09-01', offerLetterStatus: 'issued', locStatus: 'issued'
    });
    await StudentProfile.create({ userId: new mongoose.Types.ObjectId(), fullName: 'Priya Sharma', email: 'priya@test-mail.org', degree: 'BCA', university: 'ABC College' });
    for (const type of ['OFFER', 'LOC']) certFile.save(priya, type, (await certificates.buildCertPDF(priya, type)).pdfBuffer);
});
afterEach(() => jest.restoreAllMocks());

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 30000);

describe('collecting the emails', () => {
    onDb('lists one that asks for a correction, once, and reads it beside the certificate', async () => {
        await email('Correction in my offer letter', 'The role should be Web Developer, not Data Science.'.padEnd(2000, ' x')); // the longest the help desk keeps
        mockAi.answer = about(wants('domain', 'Web Development', 'Data Science'));
        await collect();
        await collect();

        expect(mockAi.calls).toHaveLength(1);
        expect(mockAi.calls[0]).toContain('Correction in my offer letter');
        expect(mockAi.calls[0]).toContain('Priya Sharma');           // the letter itself
        const [card, ...others] = await cards();
        expect(others).toEqual([]);
        expect(card).toMatchObject({
            certificateType: 'OFFER', studentName: 'Priya Sharma', mismatch: true, canCorrect: true, correctedBefore: null,
            messages: [{ source: 'email', from: 'priya@test-mail.org', confirmed: true, otherAddress: false, read: true, hasCopy: true }],
            items: [{ field: 'domain', printed: 'Data Science', asked: 'Web Development', registered: 'Data Science', score: 0 }]
        });
        // The Appeals list is for the portal's Appeal button only.
        const appeals = (await hr('get', '')).body;
        expect([appeals.appeals, appeals.waiting]).toEqual([[], 1]);
    });

    onDb('leaves the rest of the mail to the help desk, without asking the AI', async () => {
        await email('Offer letter', 'I have not received my offer letter yet.');
        await email('Any update on my certificate?', 'When will it come?');
        await email('Wrong name in my LOR', 'Please correct it.');                                     // they have no LOR
        await email('Offer letter correction', 'My name is wrong.', { from: 'nobody@test-mail.org' }); // no account
        await email('Offer letter correction', 'My name is wrong.', { action: 'skipped' });            // a robot, or the team replied
        await collect();
        expect(mockAi.calls).toEqual([]);
        expect(await CertificateAppeal.countDocuments()).toBe(0);
        expect(await SupportTicket.countDocuments({ certificateChecked: true })).toBe(4);
    });

    onDb('closes, with the reason, what the AI says is not about this certificate or is already right', async () => {
        await email('Certificate', 'The website shows an error when I open my certificate.');
        await collect();
        await email('Offer letter', 'Please change the role to Data Science.');
        mockAi.answer = about(wants('domain', 'Data Science', 'Data Science'));
        await collect();
        expect(await cards()).toEqual([]);
        expect((await cards('rejected')).map((c) => [c.certificateType, c.reviewedBy, c.reviewNote, c.canCorrect])).toEqual([
            ['OFFER', 'AI', 'The certificate already says what this email asks for.', true],
            ['LOC', 'AI', 'The AI found nothing about a mistake on this certificate in the email.', true]
        ]);
    });

    onDb('keeps one the AI was too busy for, and tries it again later', async () => {
        await email('Wrong name on my offer letter', 'Please correct my name.');
        await email('Wrong dates in my completion letter', 'Please correct the dates.');
        mockAi.answer = null;
        await collect();
        expect(mockAi.calls).toHaveLength(1);                        // the first failure ends the run
        expect((await cards()).map((c) => c.messages[0].read)).toEqual([false, false]);

        mockAi.answer = about(wants('name', 'Priya S. Sharma'));
        await collect();                                             // the other one; the failed one rests for half an hour
        expect((await cards()).filter((c) => c.messages[0].read)).toHaveLength(1);
        await CertificateAppeal.updateMany({ 'check.status': 'failed' }, { $set: { 'check.checkedAt': new Date(Date.now() - 31 * 60000) } });
        await collect();
        expect((await cards()).every((c) => c.messages[0].read)).toBe(true);
    });

    onDb('one it cannot list does not hide the others, and is tried again', async () => {
        await email('Wrong name on my offer letter', 'Please correct my name.');
        await email('Wrong dates in my completion letter', 'Please correct the dates.');
        mockAi.answer = about(wants('name', 'Priya S. Sharma'));
        jest.spyOn(CertificateAppeal, 'create').mockRejectedValueOnce(new Error('no space left'));
        await collect();
        expect(await cards()).toHaveLength(1);
        await collect();
        expect(await cards()).toHaveLength(2);
    });

    onDb('finds the student by Employee ID, and warns that the email is not from their address', async () => {
        await email('Correction', 'My ID is ten/data/1001. My offer letter and completion letter have a wrong name.', { from: 'friend@test-mail.org', verified: false });
        mockAi.answer = about(wants('name', 'Priya S. Sharma'));
        await collect();
        const found = await cards();
        expect(found.map((c) => c.certificateType).sort()).toEqual(['LOC', 'OFFER']);
        for (const c of found) expect(c.messages[0]).toMatchObject({ from: 'friend@test-mail.org', confirmed: false, otherAddress: true });
    });

    it.each([
        ['request a correction in my offer letter', true], ['the role mentioned in my offer letter is incorrect', true],
        ['provide the revised offer letter', true], ['please update the domain in my certificate', true], ['mera naam galat hai certificate me', true],
        ['my certificate says 45 days instead of 3 months', true], ['name does not match', true],
        ['any update on my certificate', false], ['I have not received my offer letter', false], ['request for offer letter', false]
    ])('"%s" asks for a correction: %s', (words, yes) => expect(WRONG.test(words)).toBe(yes));

    it('takes "my certificate" as the completion letter, or whatever they have', () => {
        const has = (...types) => Object.fromEntries(types.map((t) => [{ OFFER: 'offerLetterStatus', LOC: 'locStatus', LOR: 'lorStatus', STAR: 'starStatus' }[t], 'issued']));
        expect(certificatesIn('my certificate is wrong', has('OFFER', 'LOC', 'STAR'))).toEqual(['LOC']);
        expect(certificatesIn('my certificate is wrong', has('OFFER'))).toEqual(['OFFER']);
        expect(certificatesIn('wrong name in my LOR and star performer certificate', has('LOC', 'LOR', 'STAR'))).toEqual(['LOR', 'STAR']);
        expect(certificatesIn('wrong name in my recommendation letter', has('LOC'))).toEqual([]);
    });
});

describe('correcting', () => {
    /** An email in the list, read as `items`; its card. */
    const query = async (subject, ...items) => { mockAi.answer = about(...items); await email(subject, 'Please correct it.'); await collect(); return (await cards())[0]; };

    onDb('shows the certificate first, exactly as asked, and changes nothing yet', async () => {
        const before = certFile.read(priya, 'OFFER');
        const card = await query('Wrong offer letter', wants('domain', 'web development'), wants('tenure', '3 months'), wants('mode', 'Office'), wants('college', 'XYZ Institute'), wants('other', ''));
        const { body } = await hr('post', `/${card.id}/preview`, {});

        expect(body).toMatchObject({
            success: true, problem: '', email: 'priya@test-mail.org', certificateType: 'OFFER', certificates: [{ type: 'OFFER' }, { type: 'LOC' }],
            alsoAsked: [{ field: 'college', asked: 'XYZ Institute' }],  // not on an offer letter
            // The last day follows the new duration. The student did not ask for another one.
            mismatch: ['domain', 'tenure', 'endDate', 'mode']
        });
        expect(body.fields.map((f) => [f.field, f.registered, f.value])).toEqual([
            ['name', 'Priya Sharma', 'Priya Sharma'], ['domain', 'Data Science', 'Web Development'], ['tenure', '45 Days', '3 Months'],
            ['startDate', '2026-09-01', '2026-09-01'], ['endDate', '2026-10-16', '2026-11-30'], ['mode', 'Remote', 'Office']
        ]);
        const shown = await text(Buffer.from(body.pdf, 'base64'));
        for (const words of ['Web Development', '3 Months', '01/09/2026', '30/11/2026', 'Mode Office']) expect(shown.replace(/Mode\s*/, 'Mode ')).toContain(words);
        expect(shown).not.toMatch(/Data Science|Remote/);

        expect(certFile.read(priya, 'OFFER').equals(before)).toBe(true);
        expect(mockMails).toEqual([]);
        expect((await Student.findById(priya._id).lean()).certificateDates).toBeUndefined();
        expect((await cards())[0].status).toBe('pending');
    });

    onDb('sends what HR left in the form: the new file, a new email, and a number that verifies', async () => {
        const card = await query('Wrong completion letter', wants('college', 'XYZ Institute'), wants('course', 'MBA'), wants('gender', 'male'), wants('domain', 'Finance'));
        const values = { name: 'Priya S Sharma', college: 'XYZ Institute of Technology', employeeId: 'TEN/DATA/99' };
        const gmail = require('../../services/supportDesk/gmail');
        jest.spyOn(gmail, 'configured').mockReturnValue(true);
        const label = jest.spyOn(gmail, 'labelThread').mockResolvedValue({});
        const res = await hr('post', `/${card.id}/correct`, { values, ids: card.ids });
        expect(res.body).toEqual({ success: true, emailSent: true, message: "The corrected Letter of Completion is in the student's My Documents and email." });
        // Nobody has to answer that conversation any more.
        expect(label.mock.calls).toEqual([[`t${sent}`, ['Help desk/Answered'], ['Help desk/Needs reply']]]);

        const now = await text(certFile.read(priya, 'LOC'));
        for (const words of ['Priya S Sharma', 'XYZ Institute of Technology', 'MBA', 'Finance-Intern', 'TEN/DATA/99', 'he worked as']) expect(now).toContain(words);
        expect(now).not.toMatch(/ABC College|BCA|Data Science|\bher\b/);

        expect(mockMails).toHaveLength(1);
        expect(mockMails[0]).toMatchObject({ to: 'priya@test-mail.org', subject: expect.stringContaining('Your corrected Letter of Completion') });
        expect(mockMails[0].html).toContain('ignore or delete the earlier email');
        expect(mockMails[0].attachments[0].content.equals(certFile.read(priya, 'LOC'))).toBe(true);
        expect((await Notification.findOne({ targetEmployeeId: 'TEN/DATA/1001' }).lean()).title).toContain('Letter of Completion Corrected');

        // The public verify page answers from this row, so it has to say what the paper says.
        const logged = await DocumentHistory.findOne({ studentId: priya._id }).lean();
        expect(logged).toMatchObject({ studentName: 'Priya S Sharma', college: 'XYZ Institute of Technology', domain: 'Finance', employeeId: 'TEN/DATA/99', sentBy: 'Test Director (Student query)' });
        expect(now).toContain(logged.documentNumber);
        expect((await StudentDocument.findOne({ studentId: priya._id }).lean()).locDocumentNumber).toBe(logged.documentNumber);

        // The record itself stays, and keeps only what differs from it.
        const after = await Student.findById(priya._id).lean();
        expect(after).toMatchObject({ name: 'Priya Sharma', domain: 'Data Science', collegeName: 'ABC College', gender: 'female', employeeId: 'TEN/DATA/1001' });
        expect(after.certificateDates.LOC).toMatchObject({ start: null, end: null, name: 'Priya S Sharma', gender: 'male', tenure: '', corrected: true, setBy: 'Test Director', setByLevel: 7 });

        expect(await cards()).toEqual([]);
        const [done] = await cards('approved');
        expect(done).toMatchObject({ reviewedBy: 'Test Director', warningOverridden: true, correctedBefore: { by: 'Test Director' } });
        expect(done.changes).toContainEqual({ field: 'domain', from: 'Data Science', to: 'Finance' });
    });

    onDb('can be corrected again, from the corrected one, and says who did it before', async () => {
        const card = await query('Wrong completion letter', wants('domain', 'Finance'));
        await hr('post', `/${card.id}/correct`, { values: { domain: 'Financial Analysis' } });       // HR worded it themselves
        const again = (await hr('post', `/${card.id}/preview`, {})).body;
        expect(again).toMatchObject({ correctedBefore: { by: 'Test Director' }, mismatch: [] });
        expect(again.fields).toContainEqual({ field: 'domain', registered: 'Data Science', was: 'Financial Analysis', value: 'Financial Analysis' });
        await hr('post', `/${card.id}/correct`, { values: { domain: 'Data Science' } });
        expect(await text(certFile.read(priya, 'LOC'))).toContain('Data Science-Intern');
        expect((await Student.findById(priya._id).lean()).certificateDates.LOC.domain).toBe('');
        expect(mockMails).toHaveLength(2);
    });

    onDb('puts an appeal and an email about one certificate on one card, and closes only what HR saw', async () => {
        const portal = `${priya._id}-LOC`;
        await CertificateAppeal.create({
            _id: portal, studentId: priya._id, certificateType: 'LOC', message: 'The domain and the name are wrong.', createdAt: new Date(Date.now() - 864e5),
            check: { status: 'done', items: [{ field: 'domain', asked: 'Finance' }, { field: 'name', asked: 'Priya S Sharma' }] }
        });
        const card = await query('My certificate is still wrong', wants('domain', ''), wants('name', 'Priya K Sharma'));
        expect(card.messages.map((m) => m.source)).toEqual(['email', 'portal']);
        // The newest message wins, unless it does not say what it should be.
        expect(card.items.map((i) => [i.field, i.asked])).toEqual([['domain', 'Finance'], ['name', 'Priya K Sharma']]);

        const later = await email('Certificate correction', 'Also my college is wrong.');
        await collect();
        await hr('post', `/${card.id}/correct`, { ids: card.ids });
        expect((await CertificateAppeal.find({ status: 'approved' }).lean()).map((r) => r._id).sort()).toEqual([...card.ids].sort());
        expect((await cards())[0].ids).toEqual([`${priya._id}-LOC-${later._id}`]);
    });

    onDb('refuses only what no certificate can say, and uses nothing up', async () => {
        const card = await query('Wrong offer letter', wants('endDate', '2026-08-01'));
        const shown = (await hr('post', `/${card.id}/preview`, {})).body;
        expect(shown).toMatchObject({ success: true, pdf: null, problem: 'The end date is before the start date.' });
        expect((await hr('post', `/${card.id}/correct`, {})).status).toBe(400);

        await Student.create({ name: 'Rohan', email: 'rohan@test-mail.org', password: 'x', employeeId: 'TEN/DATA/1002' });
        const other = (await hr('post', `/${card.id}/preview`, { certificateType: 'LOC', values: { employeeId: 'TEN/DATA/1002', endDate: '' } })).body;
        expect(other.problem).toBe("TEN/DATA/1002 is another student's Employee ID.");
        expect((await hr('post', `/${card.id}/preview`, { certificateType: 'LOR' })).status).toBe(409); // they have none

        // It could not be written: still waiting, nothing stored, and free to try again.
        jest.spyOn(certFile, 'save').mockReturnValueOnce(null);
        expect((await hr('post', `/${card.id}/correct`, { values: { endDate: '2026-10-20' } })).status).toBe(500);
        expect((await Student.findById(priya._id).lean()).certificateDates).toBeUndefined();
        expect((await hr('post', `/${card.id}/correct`, { values: { endDate: '2026-10-20' } })).status).toBe(200);
        expect(await text(certFile.read(priya, 'OFFER'))).toContain('20/10/2026');
    });

    onDb('sends one certificate for two clicks', async () => {
        const card = await query('Wrong offer letter', wants('name', 'Priya S Sharma'));
        const both = await Promise.all([hr('post', `/${card.id}/correct`, {}), hr('post', `/${card.id}/correct`, {})]);
        expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
        expect(mockMails).toHaveLength(1);
    });

    onDb('closes an email without telling the student; an appeal still needs a reason they see', async () => {
        const card = await query('Wrong offer letter', wants('name', 'Someone Else'));
        expect((await hr('post', `/${card.id}/reject`, {})).body.success).toBe(true);
        expect(await Notification.countDocuments()).toBe(0);
        expect((await cards('rejected'))[0]).toMatchObject({ reviewedBy: 'Test Director' });

        await CertificateAppeal.create({ _id: `${priya._id}-OFFER`, studentId: priya._id, certificateType: 'OFFER', message: 'It is wrong.' });
        expect((await hr('post', `/${priya._id}-OFFER/reject`, {})).status).toBe(400);
    });

    onDb('stays corrected when HR makes the offer letters again', async () => {
        const card = await query('Wrong offer letter', wants('domain', 'Web Development'), wants('tenure', '3 months'), wants('mode', 'Office'), wants('name', 'Priya S Sharma'));
        await hr('post', `/${card.id}/correct`, {});
        await StudentDocument.updateOne({ studentId: priya._id }, { uploadStatus: 'pending' });   // they uploaded their documents again
        const res = await request(app).post('/docs/admin/documents/generate-offer-letters').set('x-session', JSON.stringify(LEVEL7)).send({ studentIds: [priya._id] });
        expect(res.body.message).toBe('Generated 1 of 1 offer letters');
        const again = await text(fs.readFileSync(path.join(mockUploads, 'TEN-DATA-1001_offer_letter.pdf')));
        for (const words of ['Priya S Sharma', 'Web Development', '3 Months', 'Office', '30 November 2026']) expect(again).toContain(words);
        expect(again).not.toMatch(/Data Science|Remote|45 Days/);
        expect(await DocumentHistory.findOne({ documentKey: 'offer_letter' }).lean()).toMatchObject({ studentName: 'Priya S Sharma', domain: 'Web Development' });
    });

    onDb('stops verifying when the admin revokes it, also with another Employee ID printed on it', async () => {
        const override = await CertificateOverride.create({ studentId: priya._id, employeeId: 'TEN/DATA/1001', certificateType: 'LOC' });
        const card = await query('Wrong completion letter', wants('employeeId', 'TEN/DATA/99'));
        await hr('post', `/${card.id}/correct`, {});
        const admin = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } };
        expect((await request(app).post(`/admin/certificate-overrides/${override._id}/revoke`).set('x-session', JSON.stringify(admin)).send({})).body.success).toBe(true);
        expect((await DocumentHistory.findOne({ employeeId: 'TEN/DATA/99' }).lean()).revokedAt).toBeInstanceOf(Date);
    });

    onDb('is for level 7 and above', async () => {
        const card = await query('Wrong offer letter', wants('name', 'Priya S Sharma'));
        const level6 = { hr: { username: 'x', level: 6 } };
        for (const [method, url] of [['get', '/queries'], ['post', `/${card.id}/preview`], ['post', `/${card.id}/correct`]]) {
            expect((await hr(method, url, {}, level6)).status).toBe(403);
            expect((await hr(method, url, {}, {})).status).toBe(401);
        }
        expect(mockMails).toEqual([]);
    });
});

/* Each certificate prints every detail the form offers for it. */
describe('what HR leaves in the form is what is printed', () => {
    const { correctionForm, correctionRow } = require('../../services/certificateAppeal');
    const values = {
        name: 'Zara Khan', employeeId: 'TEN/ZED/7', course: 'Zoology Honours', college: 'Zenith University', domain: 'Zoo Research',
        tenure: '2 Months', startDate: '2031-02-01', endDate: '2032-04-03', mode: 'Zigzag Office', gender: 'male'
    };
    const printed = { ...values, startDate: '01/02/2031', endDate: '03/04/2032', gender: /\bhis\b|\bhe\b/ };

    it.each(['OFFER', 'LOC', 'LOR', 'STAR'])('on the %s', async (type) => {
        const student = {
            name: 'Priya Sharma', employeeId: 'TEN/DATA/1001', domain: 'Data Science', tenure: '45 Days', collegeName: 'ABC College', gender: 'female',
            joiningDate: new Date('2026-09-01T00:00:00Z'), degreeCourse: 'BCA', certificateDates: {}
        };
        const form = correctionForm([], student, type);
        const { problem, row } = correctionRow(form, values, student, type);
        expect(problem).toBe('');
        student.certificateDates[type] = row;
        const { pdfBuffer } = await certificates.buildCertPDF(student, type, { preview: true });
        const page = (await text(pdfBuffer)).toLowerCase();
        // A number that is never stored would look like a certificate that does not verify.
        if (type !== 'OFFER') expect(page).toContain('preview');     // an offer letter prints its own reference
        for (const { field } of form) expect(page).toMatch(typeof printed[field] === 'string' ? new RegExp(printed[field].toLowerCase()) : printed[field]);
        expect(page).not.toMatch(/priya|ten\/data\/1001|data science|45 days|abc college|bca\b|\bher\b|\bshe\b|2026-09|01\/09\/2026/);
    });
});

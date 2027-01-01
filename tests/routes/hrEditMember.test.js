'use strict';

/**
 * HR's two Edit windows: TEN Ecosystem -> Users Directory, and Students. The
 * admin portal has a third, like the Students one.
 *
 * The first did nothing from the day it was added (25 July 2026): the page
 * called a function that exists nowhere. The save behind it emptied the
 * person's skills, and gave an intern's account a new email while the
 * internship stayed on the old one, which ends their sign-in. The Students
 * window did the reverse: the internship got the new email, the account and the
 * sign-up form kept the old one, and the intern's resume was not found again.
 *
 * The saves run on a real database: CI runs MongoDB 5 for this; on a computer
 * without one there is nothing to check them on.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const AuditLog = require('../../models/AuditLog');
const EcosystemUser = require('../../models/EcosystemUser');
const Student = require('../../models/Student');
const StudentProfile = require('../../models/StudentProfile');
const ContractorProfile = require('../../models/ContractorProfile');
const CoinRedemption = require('../../models/new/CoinRedemption');
const HR = require('../../models/HR');
const { findStudentByEmail } = require('../../services/loginIdentity');
const { repairMovedEmails } = require('../../services/personDetails');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const server = read('server.js');
const app = express();
app.set('rosterStaff', [{ id: 'roster@ten.test', name: 'Roster' }]);
app.use(express.json());
app.use((req, res, next) => { req.session = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } }; next(); });
app.put('/users/:id', require('../../controllers/editMemberController').editMember);
app.use('/admin', require('../../routes/adminPortal'));
// The Students page's own route, out of server.js.
new Function('app', 'requireHROrAdminAPI', 'studentPropagation', 'staffStudentView',
    server.slice(server.indexOf('const LEGACY_STUDENT_EDITABLE_FIELDS = ['), server.indexOf('// ================= DEACTIVATE / REACTIVATE STUDENT')))(
    app, (req, res, next) => next(), require('../../services/studentPropagation'), require('../../utils/studentPrivateFields').staffStudentView);

let count = 0;
const account = (role, email, more = {}) => EcosystemUser.create({ role, fullName: 'Kiran Jain', email, password: `$2b$12$hash-${++count}`, phone: '9000000001', ...more });
const internship = (email, more = {}) => Student.create({ name: 'Kiran Jain', firstName: 'Kiran', lastName: 'Jain', email, whatsapp: '9000000001',
    password: `$2b$12$hash-${++count}`, employeeId: `TEN/TEST/${9000 + ++count}`, domain: 'Web Development', tenure: '3 Months', ...more });
/** An intern as the sign-up form leaves them: account, form and internship, with one password hash. */
async function intern(email, more) {
    const user = await account('student', email);
    await StudentProfile.create({ userId: user._id, fullName: 'Kiran Jain', email, mobile: '9000000001', city: 'Kochi', skills: ['HTML', 'CSS'], resume: '/uploads/documents/resume-1-1.pdf', verificationStatus: 'approved' });
    return { user, row: await internship(email, { password: user.password, ...more }) };
}
const booking = (more) => CoinRedemption.create({ studentId: new mongoose.Types.ObjectId(), employeeId: 'TEN/TEST/1', itemType: 'mentorship', itemKey: 'm', title: 'Session',
    retailPrice: 250, discountAmount: 0, coinsRedeemed: 0, netPaidAmount: 250, studentName: 'Kiran Jain', studentEmail: 'kiran@mail.test', mentorEmail: 'mentor@mail.test', mentorName: 'Kiran Jain', ...more });
const now = async (doc) => doc.constructor.findById(doc._id).lean();
const form = (user) => StudentProfile.findOne({ userId: user._id }).lean();

/** What each window sends: everything it shows, with what HR typed. */
const inUsersDirectory = async ({ user }, typed) => {
    const { fullName, email, phone } = { ...await now(user), ...typed };
    return request(app).put(`/users/${user._id}`).send({ fullName, email, phone });
};
const onStudentsPage = async ({ row }, { fullName, phone, ...typed }) => {
    const on = await now(row);
    const [firstName, ...more] = (fullName === undefined ? `${on.firstName} ${on.lastName}` : fullName).trim().split(/\s+/);
    return request(app).put(`/students/${row._id}`).send({ firstName, lastName: more.join(' '), email: on.email, whatsapp: phone === undefined ? on.whatsapp : phone,
        domain: on.domain, secondDomain: '', collegeName: '', college: '', tenure: on.tenure, ...typed });
};
const inAdminPortal = async ({ row }, { fullName, phone, ...typed }) => {
    const list = (await request(app).get('/admin/students').query({ search: row.employeeId })).body.data;
    const on = list.find((s) => s._id === String(row._id));
    return request(app).put(`/admin/students/${row._id}`).send({ name: fullName === undefined ? on.name : fullName, email: on.email, whatsapp: phone === undefined ? on.whatsapp || '' : phone,
        domain: on.domain, tenure: on.tenure, gender: on.gender || '', college: on.college || on.collegeName || '', ...typed });
};
const WINDOWS = [['the Users Directory', inUsersDirectory], ['the Students page', onStudentsPage], ['the admin portal', inAdminPortal]];

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_hr_edit_member_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    for (const method of ['log', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (up) await mongoose.connection.db.dropDatabase();
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});
const onDb = (name, fn) => test(name, async () => { if (up) await fn(); });

describe.each(WINDOWS)('an intern, corrected in %s', (where, save) => {
    const saved = async (person, typed) => { const res = await save(person, typed); expect([res.status, res.text]).toEqual([200, expect.any(String)]); return res; };

    onDb('a name, email and phone reach all their records, and nothing else changes', async () => {
        const person = await intern('kiran@mail.test'), { user, row } = person;
        const second = await internship('Kiran@Mail.test', { domain: 'Python Development', password: user.password });
        const older = await internship('KIRAN@mail.test', { whatsapp: '+91 90000 00001' });   // from before there were accounts
        const other = await intern('someone@mail.test', { name: 'Dev Shah', whatsapp: '9000000009' });
        const session = await booking({ studentId: second._id }), others = await booking({ studentId: other.row._id });

        await saved(person, { fullName: ' Kiran K Jain ', email: 'Kiran.New@mail.test', phone: '9000000002' });

        expect(await now(user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', phone: '9000000002', password: user.password, role: 'student' });
        expect(await form(user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', mobile: '9000000002',
            city: 'Kochi', skills: ['HTML', 'CSS'], resume: '/uploads/documents/resume-1-1.pdf' });
        for (const one of [row, second, older]) {
            expect(await now(one)).toMatchObject({ name: 'Kiran K Jain', firstName: 'Kiran', lastName: 'K Jain', email: 'kiran.new@mail.test', whatsapp: '9000000002',
                password: one.password, employeeId: one.employeeId, domain: one.domain, tenure: '3 Months' });
            expect((await now(one)).previousEmail.toLowerCase()).toBe('kiran@mail.test');
        }
        // The meeting link is mailed to the address on the booking.
        expect(await now(session)).toMatchObject({ studentName: 'Kiran K Jain', studentEmail: 'kiran.new@mail.test', mentorEmail: 'mentor@mail.test', updatedAt: session.updatedAt });
        // What sign-in asks after it found the account by the new email.
        expect(await findStudentByEmail(Student, 'kiran.new@mail.test')).not.toBeNull();
        expect(await now(other.row)).toMatchObject({ name: 'Dev Shah', whatsapp: '9000000009', email: 'someone@mail.test', previousEmail: null });
        expect(await now(others)).toMatchObject({ studentName: 'Kiran Jain', studentEmail: 'kiran@mail.test' });
    });

    onDb('an email somebody else uses, or a wrong one, is refused and nothing changes', async () => {
        const person = await intern('kiran@mail.test');
        await account('founder', 'founder@mail.test');
        await internship('Only.Internship@mail.test');
        await HR.create({ username: 'hr', name: 'HR', email: 'hr@ten.test', password: 'x' });
        const before = [await now(person.user), await form(person.user), await now(person.row)];

        for (const email of ['founder@mail.test', 'only.internship@mail.test', 'hr@ten.test', 'Roster@ten.test']) {
            const res = await save(person, { fullName: 'Kiran K Jain', email, phone: '9000000002', tenure: '6 Months' });
            expect([res.status, res.body.error || res.body.message]).toEqual([409, 'That email is already used by another account. Nothing was changed.']);
        }
        for (const wrong of [{ fullName: 'K' }, { email: 'kiran' }, { email: '' }, { email: 'a b@mail.test' }]) {
            expect((await save(person, { phone: '9000000002', tenure: '6 Months', ...wrong })).status).toBe(400);
        }
        expect([await now(person.user), await form(person.user), await now(person.row)]).toEqual(before);
    });

    onDb('a save that fails half way is complete after HR presses Save again', async () => {
        const person = await intern('kiran@mail.test');
        const wanted = { fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', phone: '9000000002' };
        for (const model of [StudentProfile, EcosystemUser]) jest.spyOn(model, 'updateOne').mockRejectedValueOnce(new Error('the database went away'));

        for (const attempt of [500, 500]) expect((await save(person, wanted)).status).toBe(attempt);
        await saved(person, wanted);

        expect(await now(person.user)).toMatchObject(wanted);
        expect(await form(person.user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', mobile: '9000000002' });
        expect(await now(person.row)).toMatchObject({ name: 'Kiran K Jain', email: 'kiran.new@mail.test', previousEmail: 'kiran@mail.test', whatsapp: '9000000002' });
    });

    onDb('an emptied phone number is deleted only where it was emptied', async () => {
        const person = await intern('kiran@mail.test'), second = await internship('kiran@mail.test', { password: person.user.password });
        await saved(person, { phone: '' });
        const phones = [(await now(person.user)).phone, (await form(person.user)).mobile, (await now(person.row)).whatsapp, (await now(second)).whatsapp];
        const emptied = where === 'the Users Directory' ? 0 : 2;
        expect(phones).toEqual(phones.map((_, i) => (i === emptied ? '' : '9000000001')));
    });

    onDb('a reset link mailed to the old address stops working, and only then', async () => {
        const person = await intern('kiran@mail.test');
        const link = { passwordResetToken: 'abc', passwordResetExpiry: new Date(Date.now() + 3600000) };
        for (const one of [person.user, person.row]) await one.constructor.updateOne({ _id: one._id }, { $set: link });

        await saved(person, { phone: '9000000002' });
        for (const one of [person.user, person.row]) expect(await now(one)).toMatchObject(link);
        await saved(person, { email: 'kiran.new@mail.test' });
        for (const one of [person.user, person.row]) expect(await now(one)).toMatchObject({ passwordResetToken: null, passwordResetExpiry: null });
    });

    // Two interns can have one address by mistake.
    onDb('somebody else who was given their address by mistake stays as they are', async () => {
        const person = await intern('kiran@mail.test');
        const asha = await intern('asha@mail.test', { name: 'Asha Rao', firstName: 'Asha', lastName: 'Rao', whatsapp: '9000000008' });
        await EcosystemUser.updateOne({ _id: asha.user._id }, { $set: { fullName: 'Asha Rao', phone: '9000000008' } });
        await Student.updateOne({ _id: asha.row._id }, { $set: { email: 'kiran@mail.test' } });
        // And one from before there were accounts.
        const dev = { row: await internship('kiran@mail.test', { name: 'Dev Shah', firstName: 'Dev', lastName: 'Shah', whatsapp: '9000000009' }) };

        await saved(person, { fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', phone: '9000000002' });
        expect(await now(asha.row)).toMatchObject({ name: 'Asha Rao', email: 'kiran@mail.test', whatsapp: '9000000008' });
        expect(await now(asha.user)).toMatchObject({ fullName: 'Asha Rao', email: 'asha@mail.test' });
        expect(await now(dev.row)).toMatchObject({ name: 'Dev Shah', email: 'kiran@mail.test', whatsapp: '9000000009' });

        // The mistake itself can be put right: back to the address of their own account.
        await saved(asha, { fullName: 'Asha M Rao', email: where === 'the Users Directory' ? 'asha.rao@mail.test' : 'asha@mail.test' });
        expect((await now(asha.row)).email).toBe((await now(asha.user)).email);
        expect(await now(asha.row)).toMatchObject({ name: 'Asha M Rao' });
        if (where !== 'the Users Directory') {   // without an account they are not in it
            await saved(dev, { email: 'dev@mail.test' });
            expect(await now(dev.row)).toMatchObject({ name: 'Dev Shah', email: 'dev@mail.test', previousEmail: 'kiran@mail.test' });
        }
        expect(await now(person.row)).toMatchObject({ name: 'Kiran K Jain', email: 'kiran.new@mail.test' });
        expect(await now(person.user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test' });
    });

    onDb('somebody whose address is on another intern too is corrected alone', async () => {
        const person = await intern('kiran@mail.test');
        const dev = { row: await internship('kiran@mail.test', { name: 'Dev Shah', firstName: 'Dev', lastName: 'Shah', whatsapp: '9000000009' }) };
        if (where === 'the Users Directory') return;
        await saved(dev, { fullName: 'Dev K Shah', email: 'dev@mail.test' });
        expect(await now(dev.row)).toMatchObject({ name: 'Dev K Shah', email: 'dev@mail.test' });
        expect(await now(person.user)).toMatchObject({ fullName: 'Kiran Jain', email: 'kiran@mail.test' });
        expect(await now(person.row)).toMatchObject({ name: 'Kiran Jain', email: 'kiran@mail.test', previousEmail: null });
    });

    // The admin portal and the intern change the email on the internship alone
    // and keep the old one; a new password after that is saved there only.
    onDb('an intern with a new email and password keeps that password when the records are joined', async () => {
        const person = await intern('kiran@mail.test');
        await Student.updateOne({ _id: person.row._id }, { $set: { email: 'kiran.two@mail.test', previousEmail: 'kiran@mail.test', password: '$2b$12$in-use-now' } });

        await saved(person, { fullName: 'Kiran K Jain' });   // no new email: the account still waits for its own
        expect(await now(person.user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran@mail.test', password: person.user.password });

        await saved(person, { email: 'kiran.new@mail.test' });
        for (const one of [person.user, person.row]) expect(await now(one)).toMatchObject({ email: 'kiran.new@mail.test', password: '$2b$12$in-use-now' });

        // A record from before passwords were hashed: nobody signs in with that.
        const old = await intern('old@mail.test');
        await Student.updateOne({ _id: old.row._id }, { $set: { email: 'old.two@mail.test', previousEmail: 'old@mail.test', password: 'as typed' } });
        await saved(old, { email: 'old.new@mail.test' });
        expect(await now(old.user)).toMatchObject({ email: 'old.new@mail.test', password: old.user.password });
    });
});

describe('only what HR changed is saved', () => {
    onDb('in the Users Directory: a name corrected on the internship before stays', async () => {
        const person = await intern('kiran@mail.test', { name: 'Kiran Kumar Jain', lastName: 'Kumar Jain' });

        for (const time of [1, 2]) expect([time, (await inUsersDirectory(person, { phone: '9000000002' })).status]).toEqual([time, 200]);

        expect(await now(person.row)).toMatchObject({ name: 'Kiran Kumar Jain', lastName: 'Kumar Jain', whatsapp: '9000000002', email: 'kiran@mail.test', previousEmail: null });
        expect(await form(person.user)).toMatchObject({ mobile: '9000000002', fullName: 'Kiran Jain', skills: ['HTML', 'CSS'] });
    });

    onDb('on the Students page: a new plan leaves the person alone, and a name the admin had corrected', async () => {
        const person = await intern('kiran@mail.test', { name: 'Kiran Kumar Jain' });   // that window saved the full name only
        const before = [await now(person.user), await form(person.user)];

        expect((await onStudentsPage(person, { tenure: '6 Months' })).body).toMatchObject({ message: 'Student Updated', propagated: { changed: ['tenure'] }, student: { name: 'Kiran Kumar Jain', tenure: '6 Months' } });

        expect([await now(person.user), await form(person.user)]).toEqual(before);
        expect(await now(person.row)).toMatchObject({ name: 'Kiran Kumar Jain', email: 'kiran@mail.test', previousEmail: null });
    });

    onDb('in the admin portal: a new plan keeps the number, gender and college', async () => {
        const person = await intern('kiran@mail.test', { gender: 'female', college: 'Test College' });
        const before = [await now(person.user), await form(person.user)];
        expect((await inAdminPortal(person, { tenure: '6 Months' })).status).toBe(200);
        expect(await now(person.row)).toMatchObject({ tenure: '6 Months', whatsapp: '9000000001', gender: 'female', college: 'Test College' });
        expect([await now(person.user), await form(person.user)]).toEqual(before);
    });

    onDb('in the admin portal: the log of changes holds no reset link', async () => {
        const person = await intern('kiran@mail.test', { passwordResetToken: 'a-live-link' });
        expect((await inAdminPortal(person, { email: 'kiran.new@mail.test' })).status).toBe(200);
        const [entry] = await AuditLog.find().lean();
        expect(entry).toMatchObject({ actionType: 'student_updated', oldState: { email: 'kiran@mail.test' }, newState: { email: 'kiran.new@mail.test' } });
        expect(JSON.stringify(entry)).not.toMatch(/a-live-link|hash-\d/);
    });
});

describe('who belongs together', () => {
    onDb('an intern from before there were accounts: both their internships follow', async () => {
        const row = await internship('kiran@mail.test', { password: 'same' }), second = await internship('kiran@mail.test', { password: 'same' });
        const other = await internship('kiran@mail.test');

        expect((await onStudentsPage({ row }, { email: 'kiran.new@mail.test' })).status).toBe(200);
        for (const one of [row, second]) expect(await now(one)).toMatchObject({ email: 'kiran.new@mail.test', previousEmail: 'kiran@mail.test' });
        expect(await now(other)).toMatchObject({ email: 'kiran@mail.test' });
    });

    onDb('an address two different people once had changes neither of their internships', async () => {
        const user = await account('student', 'shared@mail.test');
        const rows = [await internship('one@mail.test', { name: 'Asha Rao', whatsapp: '9000000008', previousEmail: 'shared@mail.test' }),
            await internship('two@mail.test', { name: 'Dev Shah', whatsapp: '9000000009', previousEmail: 'shared@mail.test' })];

        expect((await inUsersDirectory({ user }, { fullName: 'Somebody Else' })).status).toBe(200);
        for (const one of rows) expect(await now(one)).toMatchObject({ name: one.name, email: one.email });
    });

    onDb('interns whose email HR had changed before get it on their account at start-up, once', async () => {
        const people = {};
        for (const who of ['moved', 'fine', 'own', 'taken', 'waiting', 'suspended']) people[who] = await intern(`${who}@mail.test`);
        const unfinished = await account('student', 'unfinished@mail.test');
        const session = await booking({ studentId: people.moved.row._id, studentEmail: 'moved@mail.test' });
        const move = (who, more) => Student.updateOne({ _id: people[who].row._id }, { $set: { email: `${who}.New@mail.test`, ...more } });
        await move('moved');
        await move('own', { previousEmail: 'own@mail.test' });      // by themselves, or by the admin
        await move('taken', { email: 'fine@mail.test' });            // somebody else's
        await move('waiting');                                       // not approved
        await StudentProfile.updateOne({ userId: people.waiting.user._id }, { $set: { verificationStatus: 'pending' } });
        await move('suspended');
        await EcosystemUser.updateOne({ _id: people.suspended.user._id }, { $set: { isActive: false } });
        const before = {};
        for (const who of ['fine', 'own', 'taken', 'waiting', 'suspended']) before[who] = [await now(people[who].user), await form(people[who].user), await now(people[who].row)];

        await repairMovedEmails();
        expect(console.log.mock.calls).toEqual([[expect.stringMatching(/^\[emails\] 1 intern/)]]);
        await repairMovedEmails();
        expect([console.log.mock.calls.length, console.error.mock.calls]).toEqual([1, []]);

        const { user, row } = people.moved;
        expect(await now(user)).toMatchObject({ email: 'moved.new@mail.test', fullName: 'Kiran Jain', phone: '9000000001', password: user.password });
        expect(await form(user)).toMatchObject({ email: 'moved.new@mail.test', fullName: 'Kiran Jain', resume: '/uploads/documents/resume-1-1.pdf' });
        expect(await now(row)).toMatchObject({ email: 'moved.New@mail.test', previousEmail: 'moved@mail.test', name: 'Kiran Jain', password: row.password });
        expect(await now(session)).toMatchObject({ studentEmail: 'moved.new@mail.test', studentName: 'Kiran Jain' });
        for (const who of Object.keys(before)) expect([await now(people[who].user), await form(people[who].user), await now(people[who].row)]).toEqual(before[who]);
        expect((await now(unfinished)).email).toBe('unfinished@mail.test');
    });
});

describe('everyone else, in the Users Directory', () => {
    onDb('a mentor keeps their bookings', async () => {
        const mentor = await account('mentor', 'mentor@mail.test');
        const theirs = await booking({}), others = await booking({ mentorEmail: 'other@mail.test' });

        expect((await inUsersDirectory({ user: mentor }, { fullName: 'Kiran K Jain', email: 'mentor.new@mail.test' })).status).toBe(200);

        expect(await now(mentor)).toMatchObject({ fullName: 'Kiran K Jain', email: 'mentor.new@mail.test' });
        expect(await now(theirs)).toMatchObject({ mentorEmail: 'mentor.new@mail.test', mentorName: 'Kiran K Jain', studentEmail: 'kiran@mail.test' });
        expect(await now(others)).toMatchObject({ mentorEmail: 'other@mail.test', mentorName: 'Kiran Jain' });
    });

    onDb('a contractor keeps their skills, and their profile follows', async () => {
        const user = await account('contractor', 'con@mail.test');
        await ContractorProfile.create({ userId: user._id, name: 'Kiran Jain', email: 'con@mail.test', mobile: '9000000001', skills: ['Figma'], hourlyRate: 500 });

        expect((await inUsersDirectory({ user }, { fullName: 'Kiran K Jain', email: 'con.new@mail.test', phone: '9000000002' })).status).toBe(200);

        expect(await ContractorProfile.findOne({ userId: user._id }).lean()).toMatchObject({
            name: 'Kiran K Jain', email: 'con.new@mail.test', mobile: '9000000002', skills: ['Figma'], hourlyRate: 500 });
    });

    onDb('nobody with that id', async () => {
        for (const url of ['/users/', '/students/', '/admin/students/']) {
            expect((await request(app).put(url + new mongoose.Types.ObjectId()).send({ fullName: 'Kiran', name: 'Kiran' })).status).toBe(404);
        }
    });
});

test('only HR and admins reach these saves, and the repair runs at start-up', () => {
    expect(server).toContain('app.put("/api/ecosystem/users/:id", requireHROrAdminAPI, require("./controllers/editMemberController").editMember);');
    expect(server).toContain('app.put("/students/:id", requireHROrAdminAPI, ');
    expect(server).toContain("mongoose.connection.once('open', require('./services/personDetails').repairMovedEmails);");
});

/** The page's own Edit window code, on a small made-up page. */
function editWindow(users, answer) {
    const html = read('public/hr-portal.html');
    const box = {};
    const el = (id) => (box[id] = box[id] || { value: '', textContent: '', open: false, classList: { add: (c) => { box[id].open = c === 'open'; }, remove: () => { box[id].open = false; } } });
    const sent = [], said = [];
    const page = { ecoUsers: users, ecoSearchQuery: '', window: { loadEcosystem: () => { said.push('list loaded again'); } }, document: { getElementById: el },
        localStorage: { getItem: () => 'token' }, showToastHR: (text, type) => { said.push(`${type}: ${text}`); },
        fetch: async (url, options) => { sent.push({ url, method: options.method, body: JSON.parse(options.body) }); return { json: async () => answer }; } };
    vm.runInNewContext(html.slice(html.indexOf('window.openEcoEdit = function'), html.indexOf('function showToastHR(')), page);
    return { ...page.window, box, el, sent, said, search: () => page.ecoSearchQuery };
}

test.each(['student', 'founder', 'mentor', 'investor', 'contractor', 'learner'])('the Edit button opens the window for a %s', (role) => {
    const page = editWindow([{ _id: 'u1', role, fullName: 'Kiran Jain', email: 'kiran@mail.test' }]);
    page.openEcoEdit('u1');
    expect(page.box.modalEcoEdit.open).toBe(true);
    expect([page.box.editEcoName.value, page.box.editEcoEmail.value, page.box.editEcoPhone.value]).toEqual(['Kiran Jain', 'kiran@mail.test', '']);
});

test('Save sends the three fields; a refusal is shown and the window stays open', async () => {
    const open = (answer) => {
        const page = editWindow([{ _id: 'u1', role: 'student', fullName: 'Kiran Jain', email: 'Kiran@mail.test', phone: '1' }], answer);
        page.el('ecoSearchDir').value = 'Kiran Jain';
        page.openEcoEdit('u1');
        page.el('editEcoName').value = 'Kiran K Jain';
        return page;
    };
    const press = { preventDefault() {} };

    const fine = open({ success: true });
    await fine.saveEcoMember(press);
    expect(fine.sent).toEqual([{ url: '/api/ecosystem/users/u1', method: 'PUT', body: { fullName: 'Kiran K Jain', email: 'Kiran@mail.test', phone: '1' } }]);
    expect([fine.box.modalEcoEdit.open, fine.said]).toEqual([false, ['success: Profile updated successfully!', 'list loaded again']]);
    // The list was searched by the name that is gone now; the person must still be in it.
    expect([fine.box.ecoSearchDir.value, fine.search()]).toEqual(['Kiran@mail.test', 'kiran@mail.test']);

    const refused = open({ success: false, error: 'That email is already used by another account. Nothing was changed.' });
    await refused.saveEcoMember(press);
    expect([refused.box.modalEcoEdit.open, refused.said]).toEqual([true, ['error: That email is already used by another account. Nothing was changed.']]);
});

test('HR\'s message box: a message is not hidden by the timer of the one before', () => {
    jest.useFakeTimers();
    try {
        const box = { style: {} };
        const say = vm.runInNewContext(`(${read('public/hr-portal.html').match(/function showHRToast\(.+/)[0]})`, { document: { getElementById: () => box }, setTimeout, clearTimeout });
        say('Student updated');
        jest.advanceTimersByTime(3000);
        say('That email is already used');
        jest.advanceTimersByTime(3000);
        expect([box.textContent, box.style.display]).toEqual(['That email is already used', 'block']);
        jest.advanceTimersByTime(1000);
        expect(box.style.display).toBe('none');
    } finally {
        jest.useRealTimers();
    }
});

'use strict';

/**
 * HR's Edit window in TEN Ecosystem -> Users Directory.
 *
 * The button did nothing from the day it was added (25 July 2026): the page
 * called a function that exists nowhere. The save behind it emptied the
 * person's skills, and gave an intern's account a new email while the
 * internship stayed on the old one, which ends their sign-in.
 *
 * The save runs on a real database: CI runs MongoDB 5 for this; on a computer
 * without one there is nothing to check it on.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const EcosystemUser = require('../../models/EcosystemUser');
const Student = require('../../models/Student');
const StudentProfile = require('../../models/StudentProfile');
const ContractorProfile = require('../../models/ContractorProfile');
const CoinRedemption = require('../../models/new/CoinRedemption');
const HR = require('../../models/HR');
const { findStudentByEmail } = require('../../services/loginIdentity');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const app = express();
app.set('rosterStaff', [{ id: 'roster@ten.test', name: 'Roster' }]);
app.use(express.json());
app.put('/users/:id', require('../../controllers/editMemberController').editMember);
const save = (user, body) => request(app).put(`/users/${user._id}`).send(body);

let count = 0;
const account = (role, email, more = {}) => EcosystemUser.create({ role, fullName: 'Kiran Jain', email, password: 'hash', phone: '9000000001', ...more });
const internship = (email, more = {}) => Student.create({ name: 'Kiran Jain', firstName: 'Kiran', lastName: 'Jain', email, whatsapp: '9000000001',
    password: 'hash', employeeId: `TEN/TEST/${9000 + ++count}`, domain: 'Web Development', ...more });
/** An intern as the sign-up form leaves them: account, form and internship, with one password hash. */
async function intern(email) {
    const password = `hash ${++count}`;
    const user = await account('student', email, { password });
    await StudentProfile.create({ userId: user._id, fullName: 'Kiran Jain', email, mobile: '9000000001', city: 'Kochi', skills: ['HTML', 'CSS'], resume: '/uploads/documents/resume-1-1.pdf' });
    return { user, row: await internship(email, { password }) };
}
const now = async (doc) => doc.constructor.findById(doc._id).lean();
const form = (user) => StudentProfile.findOne({ userId: user._id }).lean();

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_hr_edit_member_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    if (up) await mongoose.connection.db.dropDatabase();
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});
const onDb = (name, fn) => test(name, async () => { if (up) await fn(); });

describe('an intern', () => {
    onDb('a corrected name, email and phone reach all their records, and nothing else changes', async () => {
        const { user, row } = await intern('kiran@mail.test');
        const second = await internship('Kiran@Mail.test', { domain: 'Python Development' });
        const other = await intern('someone@mail.test');

        await save(user, { fullName: ' Kiran K Jain ', email: 'Kiran.New@mail.test', phone: '9000000002' }).expect(200, { success: true, message: 'User profile updated successfully.' });

        expect(await now(user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', phone: '9000000002', password: user.password, role: 'student' });
        expect(await form(user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', mobile: '9000000002',
            city: 'Kochi', skills: ['HTML', 'CSS'], resume: '/uploads/documents/resume-1-1.pdf' });
        for (const one of [row, second]) {
            expect(await now(one)).toMatchObject({ name: 'Kiran K Jain', firstName: 'Kiran', lastName: 'K Jain', email: 'kiran.new@mail.test',
                whatsapp: '9000000002', password: one.password, employeeId: one.employeeId, domain: one.domain });
            expect((await now(one)).previousEmail.toLowerCase()).toBe('kiran@mail.test');
        }
        // What sign-in asks after it found the account by the new email.
        expect(await findStudentByEmail(Student, 'kiran.new@mail.test')).not.toBeNull();
        expect(await now(other.row)).toMatchObject({ name: 'Kiran Jain', email: 'someone@mail.test', previousEmail: null });
    });

    onDb('only what HR changed is saved: a name already corrected on the internship stays', async () => {
        const { user, row } = await intern('kiran@mail.test');
        await Student.updateOne({ _id: row._id }, { $set: { name: 'Kiran Kumar Jain', firstName: 'Kiran', lastName: 'Kumar Jain' } });

        await save(user, { fullName: 'Kiran Jain', email: 'kiran@mail.test', phone: '9000000002' }).expect(200);

        await save(user, { fullName: 'Kiran Jain', email: 'kiran@mail.test', phone: '9000000002' }).expect(200);   // nothing new

        expect(await now(row)).toMatchObject({ name: 'Kiran Kumar Jain', lastName: 'Kumar Jain', whatsapp: '9000000002', email: 'kiran@mail.test', previousEmail: null });
        expect(await form(user)).toMatchObject({ mobile: '9000000002', fullName: 'Kiran Jain', skills: ['HTML', 'CSS'] });
    });

    // HR's Students page changes the email on the internship alone; the admin
    // portal and the intern do too, and keep the old one in previousEmail. A new
    // password after that reaches the internship only.
    test.each([['on the Students page', {}], ['in the admin portal, with a new password since', { previousEmail: 'kiran@mail.test', password: 'hash since then' }]])(
        'an email corrected before %s joins the two again', async (where, before) => {
            if (!up) return;
            const { user, row } = await intern('kiran@mail.test');
            await intern('someone@mail.test');
            await Student.updateOne({ _id: row._id }, { $set: { email: 'kiran.new@mail.test', ...before } });

            await save(user, { fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', phone: '9000000001' }).expect(200);

            expect(await now(user)).toMatchObject({ email: 'kiran.new@mail.test' });
            expect(await now(row)).toMatchObject({ name: 'Kiran K Jain', email: 'kiran.new@mail.test', previousEmail: before.previousEmail || null });
        });

    onDb('an address two different people once had changes neither of their internships', async () => {
        const user = await account('student', 'shared@mail.test');
        const rows = [await internship('one@mail.test', { previousEmail: 'shared@mail.test', password: 'a' }), await internship('two@mail.test', { previousEmail: 'shared@mail.test', password: 'b' })];

        await save(user, { fullName: 'Somebody Else' }).expect(200);
        for (const one of rows) expect(await now(one)).toMatchObject({ name: 'Kiran Jain' });
    });

    onDb('a save that fails half way is complete after HR presses Save again', async () => {
        const { user, row } = await intern('kiran@mail.test');
        const wanted = { fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', phone: '9000000002' };
        jest.spyOn(StudentProfile, 'updateOne').mockRejectedValueOnce(new Error('the database went away'));

        await save(user, wanted).expect(500, { success: false, error: 'Failed to update profile.' });
        await save(user, wanted).expect(200);

        expect(await now(user)).toMatchObject(wanted);
        expect(await form(user)).toMatchObject({ fullName: 'Kiran K Jain', email: 'kiran.new@mail.test', mobile: '9000000002' });
        expect(await now(row)).toMatchObject({ name: 'Kiran K Jain', email: 'kiran.new@mail.test', previousEmail: 'kiran@mail.test', whatsapp: '9000000002' });
    });

    onDb('a reset link mailed to the old address stops working, and only then', async () => {
        const { user, row } = await intern('kiran@mail.test');
        const link = { passwordResetToken: 'abc', passwordResetExpiry: new Date(Date.now() + 3600000) };
        await Student.updateOne({ _id: row._id }, { $set: link });
        await EcosystemUser.updateOne({ _id: user._id }, { $set: link });

        await save(user, { phone: '9000000002' }).expect(200);
        for (const one of [user, row]) expect(await now(one)).toMatchObject(link);
        await save(user, { email: 'kiran.new@mail.test' }).expect(200);
        for (const one of [user, row]) expect(await now(one)).toMatchObject({ passwordResetToken: null, passwordResetExpiry: null });
    });
});

describe('everyone else', () => {
    onDb('a mentor keeps their bookings', async () => {
        const mentor = await account('mentor', 'mentor@mail.test');
        const booking = (mentorEmail) => CoinRedemption.create({ studentId: new mongoose.Types.ObjectId(), employeeId: 'TEN/TEST/1', itemType: 'mentorship',
            itemKey: 'm', title: 'Session', retailPrice: 250, discountAmount: 0, coinsRedeemed: 0, netPaidAmount: 250, mentorEmail, mentorName: 'Kiran Jain' });
        const theirs = await booking('mentor@mail.test'), others = await booking('other@mail.test');

        await save(mentor, { fullName: 'Kiran K Jain', email: 'mentor.new@mail.test', phone: '9000000001' }).expect(200);

        expect(await now(mentor)).toMatchObject({ fullName: 'Kiran K Jain', email: 'mentor.new@mail.test' });
        expect(await now(theirs)).toMatchObject({ mentorEmail: 'mentor.new@mail.test', mentorName: 'Kiran K Jain' });
        expect(await now(others)).toMatchObject({ mentorEmail: 'other@mail.test', mentorName: 'Kiran Jain' });
    });

    onDb('a contractor keeps their skills, and their profile follows', async () => {
        const user = await account('contractor', 'con@mail.test');
        await ContractorProfile.create({ userId: user._id, name: 'Kiran Jain', email: 'con@mail.test', mobile: '9000000001', skills: ['Figma'], hourlyRate: 500 });

        await save(user, { fullName: 'Kiran K Jain', email: 'con.new@mail.test', phone: '9000000002' }).expect(200);

        expect(await ContractorProfile.findOne({ userId: user._id }).lean()).toMatchObject({
            name: 'Kiran K Jain', email: 'con.new@mail.test', mobile: '9000000002', skills: ['Figma'], hourlyRate: 500 });
    });

    onDb('an email somebody else uses, or a wrong entry, is refused and nothing changes', async () => {
        const { user, row } = await intern('kiran@mail.test');
        await account('founder', 'founder@mail.test');
        await internship('Only.Internship@mail.test');
        await HR.create({ username: 'hr', name: 'HR', email: 'hr@ten.test', password: 'x' });

        for (const email of ['founder@mail.test', 'only.internship@mail.test', 'hr@ten.test', 'Roster@ten.test']) {
            await save(user, { fullName: 'Kiran K Jain', email, phone: '9000000002' })
                .expect(409, { success: false, error: 'That email is already used by another account. Nothing was changed.' });
        }
        for (const wrong of [{ fullName: ' ' }, { email: 'kiran' }, { email: '' }, { email: 'a b@mail.test' }]) await save(user, { phone: '9000000002', ...wrong }).expect(400);
        await request(app).put(`/users/${new mongoose.Types.ObjectId()}`).send({ fullName: 'Kiran' }).expect(404);

        expect(await now(user)).toMatchObject({ fullName: 'Kiran Jain', email: 'kiran@mail.test', phone: '9000000001' });
        expect(await now(row)).toMatchObject({ name: 'Kiran Jain', email: 'kiran@mail.test', whatsapp: '9000000001' });
    });
});

test('only HR and admins reach this save', () => {
    expect(read('server.js')).toContain('app.put("/api/ecosystem/users/:id", requireHROrAdminAPI, require("./controllers/editMemberController").editMember);');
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

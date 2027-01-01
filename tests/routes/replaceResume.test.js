'use strict';

/**
 * "Replace resume" on My Documents.
 *
 * A resume could be sent only once, on the sign-up form. An intern who chose the
 * wrong file there wrote to HR that they could not replace it (1 January 2027),
 * and HR had no way to change it either.
 *
 * The routes run on a real database with real files: CI runs MongoDB 5 for this;
 * on a computer without one there is nothing to check them on.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const StudentProfile = require('../../models/StudentProfile');

const ROOT = path.join(__dirname, '../..');
const app = express();
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session'] || '{}'); next(); });
app.use('/api/v2', require('../../routes/v2/documents'));
app.use('/uploads/documents', require('../../routes/privateDocuments'));

const PDF = (text) => Buffer.from(`%PDF-1.4 ${text}`);
const onDisk = (address) => path.join(ROOT, address);
const made = new Set();
let count = 0;

/** A file the sign-up form saved. */
function signUpFile(text) {
    const address = `/uploads/documents/resume-${process.pid}-${++count}.pdf`;
    fs.mkdirSync(path.dirname(onDisk(address)), { recursive: true });
    fs.writeFileSync(onDisk(address), PDF(text));
    made.add(address);
    return address;
}
/** An intern with the two records a sign-up makes. */
async function intern(email, resume, more = {}) {
    await StudentProfile.create({ userId: new mongoose.Types.ObjectId(), fullName: 'Riya Sharma', email, resume });
    return Student.create({ name: 'Riya Sharma', email, password: 'x', employeeId: `TEN/TEST/${9000 + ++count}`, domain: 'Web Development', ...more });
}
const as = (s) => JSON.stringify({ student: { _id: String(s._id), employeeId: s.employeeId } });
const HR = JSON.stringify({ hr: { username: 'hr', level: 1 } });
const status = async (s) => (await request(app).get('/api/v2/documents/my-status').set('x-session', as(s)).expect(200)).body.hasResume;
async function replace(session, body = PDF('the right one'), filename = 'my cv.pdf', contentType = 'application/octet-stream') {
    const res = await request(app).post('/api/v2/documents/upload-resume').set('x-session', session).attach('resume', body, { filename, contentType });
    if (res.body.filePath) made.add(res.body.filePath);
    return res;
}
const saved = async (email) => (await StudentProfile.findOne({ email })).resume;
/** What HR gets from the Resume link. */
const opened = async (address) => String((await request(app).get(address).set('x-session', HR).expect(200)).body);

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_replace_resume_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (up) await mongoose.connection.db.dropDatabase();
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    for (const address of made) fs.rmSync(onDisk(address), { force: true });
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});
const onDatabase = (name, run) => it(name, async () => { if (up) await run(); });

describe('the new resume', () => {
    onDatabase('is the one HR opens, as often as it is replaced, and the wrong one is gone', async () => {
        const wrong = signUpFile('the wrong one'), other = signUpFile('of another intern');
        const riya = await intern('riya@test-mail.org', wrong);
        await intern('dev@test-mail.org', other);
        expect(await status(riya)).toBe(true);

        const first = await replace(as(riya));
        expect([first.status, first.body.success]).toEqual([200, true]);
        expect(await saved('riya@test-mail.org')).toBe(first.body.filePath);
        expect(await opened(first.body.filePath)).toContain('the right one');
        expect(fs.existsSync(onDisk(wrong))).toBe(false);

        const second = await replace(as(riya), PDF('a newer one'));
        expect(await opened(await saved('riya@test-mail.org'))).toContain('a newer one');
        expect(second.body.filePath).not.toBe(first.body.filePath);
        expect(fs.existsSync(onDisk(first.body.filePath))).toBe(false);

        expect(await saved('dev@test-mail.org')).toBe(other);
        expect(await opened(other)).toContain('of another intern');
    });

    onDatabase('can be the first one, or take the place of a link', async () => {
        const none = await intern('none@test-mail.org', ''), link = await intern('link@test-mail.org', 'https://drive.example/my-cv-pdf');
        expect([await status(none), await status(link)]).toEqual([false, true]);
        for (const s of [none, link]) {
            const { body } = await replace(as(s));
            expect(await saved(s.email)).toBe(body.filePath);
        }
        expect(await status(none)).toBe(true);
    });

    onDatabase('does not take a file away that another profile opens', async () => {
        const both = signUpFile('sent with two sign-ups');
        const riya = await intern('riya@test-mail.org', both);
        await intern('riya.second@test-mail.org', both);
        expect((await replace(as(riya))).status).toBe(200);
        expect(await opened(await saved('riya.second@test-mail.org'))).toContain('sent with two sign-ups');
    });
});

onDatabase('a file that is no resume changes nothing', async () => {
    const resume = signUpFile('the one HR has');
    const riya = await intern('riya@test-mail.org', resume);
    const answers = [
        await replace(as(riya), Buffer.from('a Word file'), 'cv.docx', 'application/msword'),
        await replace(as(riya), Buffer.from('a photo with another name'), 'cv.pdf', 'application/pdf'),
        await replace(as(riya), Buffer.concat([PDF('far too big'), Buffer.alloc(25 * 1024 * 1024)])),
        await request(app).post('/api/v2/documents/upload-resume').set('x-session', as(riya))
    ];
    expect(answers.map((a) => a.status)).toEqual([400, 400, 413, 400]);
    for (const { body } of answers) expect([body.success, body.message]).toEqual([false, expect.stringMatching(/PDF|too large/)]);
    expect(await saved('riya@test-mail.org')).toBe(resume);
    expect(await opened(resume)).toContain('the one HR has');
});

onDatabase('only a signed-in intern can send one', async () => {
    const resume = signUpFile('the one HR has');
    await intern('riya@test-mail.org', resume);
    const res = await replace('{}');
    expect([res.status, res.body.success]).toEqual([401, false]);
    expect(await saved('riya@test-mail.org')).toBe(resume);
});

describe('an intern whose email was changed after the sign-up', () => {
    onDatabase('still reaches the profile, which keeps the old address', async () => {
        const riya = await intern('riyaa@test-mail.org', signUpFile('the wrong one'));
        await Student.updateOne({ _id: riya._id }, { email: 'riya@test-mail.org', previousEmail: 'Riyaa@test-mail.org' });
        expect(await status(riya)).toBe(true);
        const { body } = await replace(as(riya));
        expect(await saved('riyaa@test-mail.org')).toBe(body.filePath);
    });

    for (const [when, theirs] of [['has', { email: 'dev@test-mail.org' }], ['had', { email: 'dev.new@test-mail.org', previousEmail: 'dev@test-mail.org' }]]) {
        onDatabase(`never reaches one of another student who ${when} that address`, async () => {
            const resume = signUpFile('of another intern');
            const dev = await intern('dev@test-mail.org', resume);
            await Student.updateOne({ _id: dev._id }, theirs);
            const riya = await Student.create({ name: 'Riya Sharma', email: 'riya@test-mail.org', previousEmail: 'dev@test-mail.org', password: 'x', employeeId: 'TEN/TEST/9901', domain: 'Web Development' });
            expect(await status(riya)).toBe(null);
            expect((await replace(as(riya))).status).toBe(404);
            expect(await saved('dev@test-mail.org')).toBe(resume);
        });
    }
});

describe('the card on My Documents', () => {
    const page = fs.readFileSync(path.join(ROOT, 'public/my-documents.html'), 'utf8');
    const code = page.slice(page.indexOf('// ── Resume ──'), page.indexOf('\nfunction animateBar('));

    function card(answer, has) {
        const els = {};
        const document = { getElementById: (id) => (els[id] = els[id] || { style: {}, textContent: '' }) };
        const ctx = { document, docData: { hasResume: has }, TENResumeUpload: { upload: jest.fn(async () => answer) } };
        vm.runInNewContext(`${code}\nthis.showResume = showResume; this.replaceResume = replaceResume;`, ctx);
        ctx.showResume(has);
        return { ...ctx, els };
    }

    it('offers to replace the resume HR has, or to send the first one, and is not there without a sign-up form', () => {
        const seen = (has) => { const { els } = card(null, has); return [els.resumeSection.style.display, els.resumeBtn.textContent]; };
        expect(seen(true)).toEqual(['flex', 'Replace resume']);
        expect(seen(false)).toEqual(['flex', 'Upload resume']);
        expect(seen(null)[0]).toBe('none');
        expect(seen(undefined)[0]).toBe('none');
    });

    it('sends the chosen file to the signed-in address and says what HR sees now', async () => {
        const { els, replaceResume, TENResumeUpload, docData } = card({ ok: true, filePath: '/uploads/documents/resume-1-1.pdf' }, false);
        const input = { files: [{ name: 'my cv.pdf' }], value: 'my cv.pdf' };
        await replaceResume(input);
        expect(TENResumeUpload.upload).toHaveBeenCalledWith(input.files[0], '/api/v2/documents/upload-resume');
        expect(els.resumeNote.textContent).toBe('✓ HR now sees your new resume: my cv.pdf');
        expect([els.resumeBtn.textContent, els.resumeBtn.disabled, input.value, docData.hasResume]).toEqual(['Replace resume', false, '', true]);
    });

    it('says why a file did not go through, and the button works again', async () => {
        const { els, replaceResume, docData } = card({ ok: false, message: 'That file is not a real PDF.' }, false);
        await replaceResume({ files: [{ name: 'cv.pdf' }] });
        expect([els.resumeNote.textContent, els.resumeBtn.textContent, els.resumeBtn.disabled, docData.hasResume])
            .toEqual(['That file is not a real PDF.', 'Upload resume', false, false]);
    });
});

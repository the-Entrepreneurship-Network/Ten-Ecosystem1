'use strict';

/**
 * Pending Documents (HR portal): offer letters for many students together.
 *
 * On 28 December 2026 HR sent 17 at once. One request for all of them outlasted
 * the web server, so the page said "Network error" while every letter went out;
 * pressing again sent them again, 39 letters for 17 students.
 *
 * What must hold: a student gets one letter, however often the button is
 * pressed and whoever presses it, the half-hourly job included; nobody else on
 * the list is touched; and HR reads what really happened, for each student.
 *
 * The routes run on a real database: CI has one, a computer without one skips
 * them. HR's PDF and the mail server are stand-ins.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const mockMails = [];
/** What goes wrong, and how many more times. */
const mockFail = { mail: 0, pdf: 0 };
const mockPdf = async () => { if (mockFail.pdf > 0) { mockFail.pdf -= 1; throw new Error('disk full'); } };

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
jest.mock('../../services/v2/offerLetterService', () => ({ generateOfferLetterPDF: () => mockPdf() }));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    createEmailTransporter: () => ({
        sendMail: async (mail) => {
            if (mockFail.mail > 0) { mockFail.mail -= 1; throw new Error('421 try again later'); }
            mockMails.push(mail.to);
        }
    })
}));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const StudentDocument = require('../../models/new/StudentDocument');
const { autoGenerateOfferLetter } = require('../../services/automationCron');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = { hr: { username: 'dir', name: 'Test Director', level: 7 } }; next(); });
app.use(require('../../routes/v2/documents'));

const send = async (...students) => (await request(app).post('/admin/documents/generate-offer-letters').send({ studentIds: students.map((s) => String(s._id)) })).body.results;
const list = async () => (await request(app).get('/admin/documents/pending')).body.documents.map((d) => d.studentName);
const record = (s) => StudentDocument.findOne({ studentId: s._id }).lean();

let up = false;
let priya;
let rohan;

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_offer_letter_batch_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);

afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
    fs.rmSync(path.join(__dirname, '../../uploads/offer-letters/TEN-TEST-9002_offer_letter.pdf'), { force: true });   // the job draws its own
});

beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    mockMails.length = 0;
    Object.assign(mockFail, { mail: 0, pdf: 0 });
    const waiting = async (name, n) => {
        const student = await Student.create({ name, email: `${name.toLowerCase()}@test-mail.org`, password: 'x', employeeId: `TEN/TEST/900${n}`, domain: 'Web Development', tenure: '45 Days', joiningDate: '2026-12-28' });
        await StudentDocument.create({ studentId: student._id, addressProofUrl: '/a.pdf', marksheetUrl: '/m.pdf', uploadStatus: 'pending', uploadedAt: new Date(Date.now() - n * 864e5) });
        return student;
    };
    priya = await waiting('Priya', 1);
    rohan = await waiting('Rohan', 2);
});
afterEach(() => jest.restoreAllMocks());

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 30000);

describe('on the server', () => {
    onDb('one letter each, however many times it is asked for', async () => {
        const both = (await Promise.all([send(priya, rohan), send(priya, rohan)])).flat();
        expect(both.filter((r) => r.success)).toHaveLength(2);
        expect(mockMails.sort()).toEqual(['priya@test-mail.org', 'rohan@test-mail.org']);

        expect(await send(priya)).toEqual([expect.objectContaining({ success: false, skipped: true, error: 'They already have their letter.' })]);
        expect(mockMails).toHaveLength(2);
        expect(await list()).toEqual([]);
    });

    onDb('only for the students who were ticked', async () => {
        await send(priya);
        expect(mockMails).toEqual(['priya@test-mail.org']);
        expect(await list()).toEqual(['Rohan']);
    });

    onDb('not for one whose documents were sent back', async () => {
        await StudentDocument.updateOne({ studentId: priya._id }, { uploadStatus: 'rejected' });
        expect(await send(priya)).toEqual([expect.objectContaining({ success: false, skipped: false, error: 'Their documents are not waiting for review.' })]);
        expect(mockMails).toEqual([]);
        expect((await record(priya)).uploadStatus).toBe('rejected');
    });

    onDb('one that could not be made stays on the list, and can be tried again at once', async () => {
        mockFail.pdf = 1;
        expect(await send(priya)).toEqual([expect.objectContaining({ success: false, error: 'The letter could not be made. Please try again.' })]);
        expect(await list()).toContain('Priya');
        expect((await send(priya))[0].success).toBe(true);
        expect(mockMails).toEqual(['priya@test-mail.org']);
    });

    onDb('one being made is left alone, unless a restart cut it short', async () => {
        const startedAgo = (minutes) => StudentDocument.updateOne({ studentId: priya._id }, { offerLetterStartedAt: new Date(Date.now() - minutes * 60000) });
        await startedAgo(1);
        expect((await send(priya))[0]).toMatchObject({ success: false, skipped: false, error: expect.stringContaining('being made right now') });
        await startedAgo(6);
        expect((await send(priya))[0].success).toBe(true);
    });

    onDb('a refused email is tried once more, and said when it still did not go', async () => {
        mockFail.mail = 1;
        expect((await send(priya))[0]).toMatchObject({ success: true, emailStatus: 'sent' });
        mockFail.mail = 2;
        expect((await send(rohan))[0]).toMatchObject({ success: true, emailStatus: 'failed' });
        expect(mockMails).toEqual(['priya@test-mail.org']);
        expect((await record(rohan)).offerLetterUrl).toBeTruthy();
    });

    onDb('the half-hourly job skips who HR has sent since it read its list, and still sends the others', async () => {
        const read = await StudentDocument.find().sort({ uploadedAt: -1 });
        await send(priya);
        for (const doc of read) await autoGenerateOfferLetter(doc);
        expect(mockMails).toEqual(['priya@test-mail.org', 'rohan@test-mail.org']);
        expect(await record(rohan)).toMatchObject({ uploadStatus: 'approved', autoGenerated: true });
    });
});

describe('on the page', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../public/hr-portal.html'), 'utf8');
    const between = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));

    /** The page's own code, with a server that answers `reply(id)` for each letter; a letter it made leaves the list. */
    const open = async (names, reply) => {
        const els = {};
        const el = (id) => (els[id] = els[id] || { style: {}, innerHTML: '', textContent: '' });
        const page = { asked: [], counts: [], popups: [], signedOut: 0, waiting: Object.entries(names).map(([studentId, studentName]) => ({ studentId, studentName })), listDown: false, el };
        Object.defineProperty(el('offerProgress'), 'textContent', { set: (t) => page.counts.push(t) });
        const json = (body, status = 200) => ({ status, json: async () => body });
        page.done = (id) => { page.waiting = page.waiting.filter((d) => d.studentId !== id); };
        const sandbox = {
            console: { error() {} }, hrToken: 'x', document: { getElementById: el, querySelectorAll: () => [] },
            handleHRSessionExpired: () => { page.signedOut += 1; },
            Swal: { fire: (o) => page.popups.push(o), close() {}, showLoading() {} },
            fetch: async (url, options) => {
                if (url.endsWith('/pending')) return page.listDown ? json({ success: false, message: 'Server error' }, 500) : json({ success: true, count: page.waiting.length, documents: page.waiting });
                const { studentIds } = JSON.parse(options.body);
                page.asked.push(studentIds);
                return reply(studentIds[0], page, json);
            }
        };
        vm.runInNewContext(`${between('function _hrEsc(', 'function _hrArg(')}\n${between('function _hrArg(', '\n')}\n${between('function _hrUrl(', '\n}\n')}\n}\n`
            + `${between('let pendingDocSelections = new Set();', 'async function rejectPendingDoc(')}\nthis.load = loadPendingDocs; this.send = generateOfferLettersForIds;`, sandbox);
        await sandbox.load();
        return Object.assign(page, { load: sandbox.load, send: sandbox.send });
    };

    it('asks for one student at a time, counts, and says how many were sent', async () => {
        const page = await open({ a: 'Priya', b: 'Rohan', c: 'Asha' }, (id, p, json) => { p.done(id); return json({ success: true, results: [{ success: true, emailStatus: 'sent' }] }); });
        await page.send(['a', 'b']);
        expect(page.asked).toEqual([['a'], ['b']]);
        expect(page.counts).toEqual(['1 of 2 done', '2 of 2 done']);
        expect(page.popups.at(-1)).toMatchObject({ title: '2 of 2 offer letters sent', icon: 'success' });
        expect(page.el('pendingDocCount').textContent).toBe('1 submission pending review');
    });

    it('goes on after a problem, and names each student with what happened to them', async () => {
        const answers = {
            sent: { success: true, emailStatus: 'sent' }, had: { success: false, skipped: true, error: 'They already have their letter.' },
            noMail: { success: true, emailStatus: 'failed' }, notMade: { success: false, error: 'The letter could not be made. Please try again.' }
        };
        const page = await open({ sent: 'Priya', had: 'Rohan', noMail: 'Asha', notMade: '<img src=x>', lateButDone: 'Kabir', lost: 'Meera' }, (id, p, json) => {
            if (id !== 'notMade' && id !== 'lost') p.done(id);
            if (!answers[id]) return { status: 504, json: async () => JSON.parse('<html>504 Gateway Time-out</html>') };
            return json({ success: true, results: [answers[id]] });
        });
        await page.send(['sent', 'had', 'noMail', 'notMade', 'lateButDone', 'lost']);
        const { title, html: said, icon } = page.popups.at(-1);
        expect({ title, icon }).toEqual({ title: '1 of 6 offer letters sent', icon: 'warning' });
        expect(said).toContain('1 already had their letter, so it was not sent again.');
        expect(said).toMatch(/<b>Asha, Kabir<\/b>: The letter is in their portal, but the email may not have gone\./);
        expect(said).toContain('<b>&lt;img src=x&gt;</b>: The letter could not be made. Please try again.');
        expect(said).toContain('<b>Meera</b>: No answer from the server. Please try again.');
    });

    it('stops when HR is signed out', async () => {
        const page = await open({ a: 'Priya', b: 'Rohan' }, (id, p, json) => json({ success: false }, 401));
        await page.send(['a', 'b']);
        expect(page).toMatchObject({ asked: [['a']], signedOut: 1 });
    });

    it('does not call a list it could not read empty', async () => {
        const page = await open({}, null);
        expect(page.el('pendingDocEmpty').innerHTML).toContain('All submissions have been reviewed!');
        page.listDown = true;
        await page.load();
        expect(page.el('pendingDocEmpty').innerHTML).toContain('The list could not be loaded. Tap Refresh to try again.');
        expect(page.el('pendingDocCount').textContent).toBe('');
        page.listDown = false;
        await page.load();
        expect(page.el('pendingDocEmpty').innerHTML).toContain('All submissions have been reviewed!');
    });
});

'use strict';

/**
 * scripts/server/correctOfferLetters.js, run by "Server ops" →
 * correct-letters. What must hold: a letter that says 45 Days for another plan
 * is made again with that plan and nothing else changed, its student is
 * emailed once, and every other letter stays as it is. The whole script runs on
 * a real database with real letters. CI has MongoDB 5 for this; on a computer
 * without one there is nothing to run it on.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const certFile = require('../../services/certificateFile');
const { pdfText } = require('../../services/v2/pdfText');
const { generateOfferLetterPDF } = require('../../services/v2/offerLetterService');
const { rowsOn } = require('../../scripts/server/offerLetterCheck');

const root = path.join(__dirname, '../..');
const uri = 'mongodb://127.0.0.1:27017/ten_correct_letters_test';
const [WEB, SPACE] = ['Web Development', 'Space Intern'];

it('corrects the plan on the wrong letters, tells their students, and leaves the rest', async () => {
    const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 }).catch(() => null);
    if (!client && !process.env.CI) return;
    const db = client.db(), students = db.collection('students');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ten-letters-'));
    const mailed = path.join(tmp, 'mailed.txt'), preload = path.join(tmp, 'mail.js');
    // A mail server that writes down what it would send. Its first FAIL tries are cut off.
    fs.writeFileSync(preload, `let tries = 0;
        require(${JSON.stringify(require.resolve('nodemailer'))}).createTransport = () => ({ sendMail: async (m) => {
            if (++tries <= +process.env.FAIL) throw new Error('connection closed for ' + m.to);
            require('fs').appendFileSync(${JSON.stringify(mailed)}, JSON.stringify({ to: m.to, subject: m.subject, html: m.html, files: m.attachments.length }) + '\\n');
        } });`);
    const made = [];
    /** Student `n`, whose letter prints this plan, domain and name. */
    const student = async (n, record, plan, { domain = WEB, name = 'Asha Verma', at = '2026-12-15' } = {}) => {
        const s = { employeeId: `TEN/CORRECT/${n}`, name: 'Asha Verma', email: `correct${n}@test-mail.org`, domain: WEB, domains: [WEB], tenure: '3 Months',
            joiningDate: '2026-12-10', offerLetterStatus: 'issued', offerLetterGeneratedAt: new Date(at), ...record };
        const file = certFile.pathFor(s, 'OFFER');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        await generateOfferLetterPDF({ studentName: name, employeeId: s.employeeId, domain, durationText: plan, startDate: '10/12/2026', cohort: 'December 2026 Cohort' }, file);
        made.push(s);
        return (await students.insertOne(s)).insertedId;
    };
    const correct = (FAIL) => {
        fs.writeFileSync(mailed, '');
        const r = spawnSync(process.execPath, ['--require', preload, 'scripts/server/correctOfferLetters.js'], {
            cwd: root, encoding: 'utf8', timeout: 40000, env: { ...process.env, MONGODB_URI: uri, TZ: 'UTC', EMAIL_USER: 'portal@test-mail.org', EMAIL_PASS: 'x', FAIL }
        });
        return { ...r, report: r.stdout.slice(r.stdout.indexOf('CORRECTED AND EMAILED')), mails: fs.readFileSync(mailed, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
    };
    const onDisk = (n) => certFile.read(made.find((s) => s.employeeId === `TEN/CORRECT/${n}`), 'OFFER');
    try {
        await db.dropDatabase();
        // Two domains: the dashboard is on Web Development now, and the letter is for Space Intern.
        const id = await student(1, { domains: [WEB, SPACE] }, '45 Days', { domain: SPACE });
        // The name has changed since: more than the plan would change, so a person has to look.
        await student(2, {}, '45 Days', { name: 'Asha V' });
        // Right as they are: a 45 Days plan, and a letter with its plan.
        await student(3, { tenure: '45 Days' }, '45 Days');
        await student(4, { tenure: '6 Months' }, '6 Months');
        await student(5, { tenure: '1 Week' }, '45 Days', { at: '2026-11-20' });
        const others = [2, 3, 4, 5].map(onDisk), before = await students.find({ _id: { $ne: id } }).toArray();

        // The first try of the email is cut off.
        const r = correct('1');
        expect(r.report.trim().split('\n').filter(Boolean)).toEqual([
            'CORRECTED AND EMAILED: 1',
            '  TEN/CORRECT/1 | Duration: 45 Days → 3 Months | End Date: N/A → 10/03/2027',
            'LEFT AS THEY ARE, because more than the plan and the end date would change: 1',
            '  TEN/CORRECT/2 | Intern Name: Asha V → Asha Verma | Duration: 45 Days → 3 Months | End Date: N/A → 10/03/2027',
            'CORRECTED, BUT THE EMAIL FAILED. The run stopped here; run it again for the others: 0',
            'OLDER LETTERS WITH THE SAME MISTAKE, not changed (1 read): 1',
            '  TEN/CORRECT/5 | plan is 1 Week | 2026-11-20'
        ]);
        expect(r.status).toBe(1);   // one is left for a person

        expect(r.mails).toEqual([{ to: 'correct1@test-mail.org', subject: expect.stringContaining('Your corrected Offer Letter'), files: 1, html: expect.any(String) }]);
        expect(r.mails[0].html).toContain('The earlier one said 45 Days by mistake, and your plan is 3 Months.');

        // The letter in My Documents is the new one, still for its own domain, and its number can be verified.
        expect(await rowsOn(onDisk(1))).toEqual({
            'Intern Name': 'Asha Verma', Domain: SPACE, Duration: '3 Months', 'Start Date': '10/12/2026', 'End Date': '10/03/2027', Mode: 'Remote', Cohort: 'December 2026 Cohort'
        });
        const number = (await pdfText(onDisk(1))).match(/Ref:\s*(\S+)/)[1];
        expect(await db.collection('documenthistories').find().toArray()).toMatchObject([{ studentId: id, documentNumber: number, domain: SPACE, method: 'automation' }]);
        expect(await db.collection('studentdocuments').findOne({ studentId: id })).toMatchObject({ offerLetterDocumentNumber: number });
        expect(await db.collection('notifications').find().toArray()).toMatchObject([{ title: '📄 Offer Letter Corrected', targetEmployeeId: 'TEN/CORRECT/1' }]);

        // Nothing else moved: not the student's active domain, not the other students or their letters.
        expect(await students.findOne({ _id: id })).toMatchObject({ domain: WEB, domains: [WEB, SPACE], tenure: '3 Months', offerLetterStatus: 'issued' });
        expect(await students.find({ _id: { $ne: id } }).toArray()).toEqual(before);
        expect([2, 3, 4, 5].map(onDisk)).toEqual(others);
        expect(await students.indexes()).toHaveLength(1);

        // Run again: the corrected one is not sent a second time. A mail server that is down stops the run at the first student.
        await student(6, {}, '45 Days');
        await student(7, {}, '45 Days');
        const down = correct('2');
        expect(down.status).toBe(1);
        expect(down.mails).toEqual([]);
        expect(down.report).toContain('CORRECTED AND EMAILED: 0');
        expect(down.report).toMatch(/THE EMAIL FAILED[^\n]*: 1\n {2}TEN\/CORRECT\/6 /);
        expect((await rowsOn(onDisk(7))).Duration).toBe('45 Days');
    } finally {
        made.forEach((s) => certFile.remove(s, 'OFFER'));
        fs.rmSync(tmp, { recursive: true, force: true });
        await db.dropDatabase();
        await client.close();
    }
}, 90000);

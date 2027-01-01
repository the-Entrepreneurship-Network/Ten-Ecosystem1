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
    /** Student `n`, whose letter prints this plan and, where given, something else than usual. */
    const student = async (n, record, plan, printed = {}) => {
        const s = { employeeId: `TEN/CORRECT/${n}`, name: 'Asha Verma', email: `correct${n}@test-mail.org`, domain: WEB, domains: [WEB], tenure: '6 Months',
            joiningDate: '2026-10-04', offerLetterStatus: 'issued', offerLetterGeneratedAt: new Date('2026-10-05'), ...record };
        const file = certFile.pathFor(s, 'OFFER');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        await generateOfferLetterPDF({ studentName: s.name, employeeId: s.employeeId, domain: WEB, durationText: plan, startDate: '04/10/2026', cohort: 'October 2026 Cohort', ...printed }, file);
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
        // The plan of the first was changed after the letter, that of the second before it.
        await db.collection('notifications').insertMany([[1, '2026-10-20'], [2, '2026-10-04']].map(([n, day]) => ({ targetEmployeeId: `TEN/CORRECT/${n}`, createdAt: new Date(day),
            title: 'Internship details updated', message: 'Your internship record was updated — your internship duration is now 6 Months.' })));
        // Two domains: the dashboard is on Web Development now, and the letter is for Space Intern.
        const id = await student(1, { domains: [WEB, SPACE] }, '45 Days', { domain: SPACE });
        // Made with HR's own button, which printed the plan of that day: more than the plan would change, so a person has to look.
        await student(2, {}, '45 Days', { startDate: '04 October 2026', endDate: '18 November 2026', cohort: 'Active Cohort' });
        // Right as they are: a 45 Days plan, and a letter with its plan.
        await student(3, { tenure: '45 Days', joiningDate: '2026-12-01' }, '45 Days');
        await student(4, {}, '6 Months');
        // Not for this run: the internship was over, the letter is from December, the account is closed.
        await student(5, { tenure: '1 Month' }, '45 Days');
        await student(6, { offerLetterGeneratedAt: new Date('2026-12-20') }, '45 Days');
        await student(7, { deactivated: true }, '45 Days');
        const rest = [2, 3, 4, 5, 6, 7];
        const others = rest.map(onDisk), before = await students.find({ _id: { $ne: id } }).toArray();

        // The first try of the email is cut off.
        const r = correct('1');
        expect(r.report.trim().split('\n').filter(Boolean)).toEqual([
            'CORRECTED AND EMAILED: 1',
            '  TEN/CORRECT/1 | Duration: 45 Days → 6 Months | End Date: N/A → 02/04/2027 | plan changed on 2026-10-20, after this letter',
            'LEFT AS THEY ARE, because more than the plan and the end date would change: 1',
            '  TEN/CORRECT/2 | Duration: 45 Days → 6 Months | Start Date: 04 October 2026 → 04/10/2026 | End Date: 18 November 2026 → 02/04/2027 | Cohort: Active Cohort → October 2026 Cohort',
            'CORRECTED, BUT THE EMAIL FAILED. The run stopped here; run it again for the others: 0'
        ]);
        expect(r.status).toBe(0);

        expect(r.mails).toEqual([{ to: 'correct1@test-mail.org', subject: expect.stringContaining('Your corrected Offer Letter'), files: 1, html: expect.any(String) }]);
        expect(r.mails[0].html).toContain('The earlier one said 45 Days, and your plan is 6 Months.');

        // The letter in My Documents is the new one, still for its own domain, and its number can be verified.
        expect(await rowsOn(onDisk(1))).toEqual({
            'Intern Name': 'Asha Verma', Domain: SPACE, Duration: '6 Months', 'Start Date': '04/10/2026', 'End Date': '02/04/2027', Mode: 'Remote', Cohort: 'October 2026 Cohort'
        });
        const number = (await pdfText(onDisk(1))).match(/Ref:\s*(\S+)/)[1];
        expect(await db.collection('documenthistories').find().toArray()).toMatchObject([{ studentId: id, documentNumber: number, domain: SPACE, method: 'automation' }]);
        expect(await db.collection('studentdocuments').findOne({ studentId: id })).toMatchObject({ offerLetterDocumentNumber: number });
        expect(await db.collection('notifications').find({ title: /Letter/ }).toArray()).toMatchObject([{ title: '📄 Offer Letter Corrected', targetEmployeeId: 'TEN/CORRECT/1' }]);

        // Nothing else moved: not the student's active domain, not the other students or their letters.
        expect(await students.findOne({ _id: id })).toMatchObject({ domain: WEB, domains: [WEB, SPACE], tenure: '6 Months', offerLetterStatus: 'issued' });
        expect(await students.find({ _id: { $ne: id } }).toArray()).toEqual(before);
        expect(rest.map(onDisk)).toEqual(others);
        expect(await students.indexes()).toHaveLength(1);

        // Run again: the corrected one is not sent a second time. A mail server that is down stops the run at the first student.
        await student(8, {}, '45 Days');
        await student(9, {}, '45 Days');
        const down = correct('2');
        expect(down.status).toBe(1);
        expect(down.mails).toEqual([]);
        expect(down.report).toContain('CORRECTED AND EMAILED: 0');
        expect(down.report).toMatch(/THE EMAIL FAILED[^\n]*: 1\n {2}TEN\/CORRECT\/8 /);
        expect((await rowsOn(onDisk(9))).Duration).toBe('45 Days');
    } finally {
        made.forEach((s) => certFile.remove(s, 'OFFER'));
        fs.rmSync(tmp, { recursive: true, force: true });
        await db.dropDatabase();
        await client.close();
    }
}, 90000);

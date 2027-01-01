'use strict';
/**
 * Corrects the offer letters that say "45 Days" although the student is on
 * another plan, and emails each student the new one. Until 22 December 2026
 * the letters of one kind said that for every plan.
 *
 * Only the plan and the end date may change. A letter on which anything else
 * would change is left as it is, and the report says what: a person has to
 * look at it. A corrected letter has a new date, so a second run does not find
 * it again.
 *
 * Run on the production server by "Server ops" → correct-letters
 * (scripts/server/ops.sh), which emails the report to the team inbox: it holds
 * Employee IDs. It has this one job, and can be deleted once that is done.
 */
const path = require('path');

const ROOT = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
const mongoose = require('mongoose');
// The certificate routes start hourly jobs when they load. Those belong to the portal, not to this script.
require('node-cron').schedule = () => {};
const certificates = require('../../routes/v2/certificates');
const Student = require('../../models/Student');
const certFile = require('../../services/certificateFile');
const { holdsDomain } = require('../../utils/attendanceDomain');
const { compareIssued, rowsOn } = require('./offerLetterCheck');

const WRONG = '45 Days';
// The first of these letters is from 4 December, the last from 22 December.
const FROM = new Date('2026-12-03'), UNTIL = new Date('2026-12-23');

/** The letters made on these days that say 45 Days for another plan. */
async function wrongOnes(days) {
    const letters = await Student.find({ offerLetterStatus: { $in: ['approved', 'issued'] }, offerLetterGeneratedAt: days })
        .select('employeeId tenure v2DurationType offerLetterGeneratedAt certificateDates').lean();
    const { read, wrong } = await compareIssued(letters);
    return { read, wrong: wrong.filter((letter) => letter.printed === WRONG) };
}

async function correct() {
    const sent = [], left = [], notEmailed = [];
    for (const { _id, employeeId, expected } of (await wrongOnes({ $gte: FROM, $lt: UNTIL })).wrong) {
        // On this copy of the student only; nothing here is saved.
        const student = await Student.findById(_id);
        const old = await rowsOn(certFile.read(student, 'OFFER'));
        // A student with two domains switches between them on the dashboard. The letter stays about its own.
        if (holdsDomain(student, old.Domain)) student.domain = old.Domain;
        const now = await rowsOn((await certificates.buildCertPDF(student, 'OFFER', { preview: true })).pdfBuffer);
        const changes = Object.keys(now).filter((row) => now[row] !== old[row]);
        const line = `  ${employeeId} | ` + changes.map((row) => `${row}: ${old[row]} → ${now[row]}`).join(' | ');
        const onlyThePlan = old.Duration === WRONG && now.Duration === expected && changes.every((row) => row === 'Duration' || row === 'End Date');
        if (!onlyThePlan) { left.push(line); continue; }
        const { emailSent } = await certificates.generateAndSaveCert(_id, 'OFFER', student, 'Automation (plan corrected)',
            { corrected: `The earlier one said ${WRONG} by mistake, and your plan is ${expected}.` });
        // The mail server has a problem: the others wait for the next run.
        if (!emailSent) { notEmailed.push(line); break; }
        sent.push(line);
    }
    return { sent, left, notEmailed };
}

async function main() {
    mongoose.set('strictQuery', true);
    // autoIndex and autoCreate off: a model loaded here would otherwise make its indexes, and some of those delete old records.
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
    const { sent, left, notEmailed } = await correct();
    const older = await wrongOnes({ $lt: FROM });
    const part = (title, list) => ['', `${title}: ${list.length}`, ...list];
    console.log([
        'Offer letters that said 45 Days for another plan, made 3 to 22 December 2026.',
        ...part('CORRECTED AND EMAILED', sent),
        ...part('LEFT AS THEY ARE, because more than the plan and the end date would change', left),
        ...part('CORRECTED, BUT THE EMAIL FAILED. The run stopped here; run it again for the others', notEmailed),
        ...part(`OLDER LETTERS WITH THE SAME MISTAKE, not changed (${older.read} read)`,
            older.wrong.map((letter) => `  ${letter.employeeId} | plan is ${letter.expected} | ${letter.issuedAt.toISOString().slice(0, 10)}`)),
        ''
    ].join('\n'));
    if (left.length || notEmailed.length) process.exitCode = 1;
    // The notice in the portal also goes to the student's phone, and nobody waits for that.
    if (sent.length) await new Promise((done) => setTimeout(done, 5000));
}

main().catch((err) => {
    console.log('The offer letters could not be corrected: ' + String((err && err.stack) || err).slice(0, 600));
    process.exitCode = 1;
}).finally(() => process.exit());

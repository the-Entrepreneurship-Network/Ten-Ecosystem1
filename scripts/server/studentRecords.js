'use strict';
/**
 * What is saved for each student: domain, plan, dates, and whether the last
 * offer letter prints the same. For seeing that a change is on the record
 * before the student is told so.
 *
 * Run on the production server by "Server ops" → students
 * (scripts/server/ops.sh), which emails the report to the team inbox. It holds
 * Employee IDs and no names. stderr gets one fixed line, for the workflow's
 * public log. Read-only.
 */
const path = require('path');

const ROOT = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
const mongoose = require('mongoose');
const certDates = require('../../services/certificateDates');
const certFile = require('../../services/certificateFile');
const { studentDomains, domainKey } = require('../../utils/attendanceDomain');
const { istNow } = require('../../utils/dateKey');
const { printedOn } = require('./offerLetterCheck');

const DAY = 864e5;
const FIELDS = 'employeeId domain domains linkedDomains tenure v2DurationType joiningDate internshipStartDate internshipEndDate '
    + 'offerLetterStatus offerLetterGeneratedAt certificateDates';
const day = (d) => (d ? d.toISOString().slice(0, 10) : '?');
const indian = (d) => istNow(d).toISOString().slice(0, 16).replace('T', ' ');

/** The last offer letter: when it was made, and what it prints when that is not what is saved. */
async function letterOf(s, domains, plan) {
    if (!certFile.isIssued(s, 'OFFER')) return { text: 'no offer letter' };
    const at = s.offerLetterGeneratedAt;
    const letter = `letter ${at ? indian(at) : '?'}`;
    // Only the recent ones: reading every letter would keep the server busy for a minute or two.
    if (!at || Date.now() - at > 30 * DAY) return { text: `${letter}, not read` };
    const pdf = certFile.read(s, 'OFFER');
    const printed = pdf && await printedOn(pdf).catch(() => null);
    if (!printed || !printed.domain) return { text: `${letter}, cannot be read` };
    // HR may have had something else printed because the student asked.
    const asked = certDates.overrideFor(s, 'OFFER') || {};
    const same = (asked.domain ? [asked.domain] : domains).some((d) => domainKey(d) === domainKey(printed.domain))
        && (printed.plan || '') === (asked.tenure || plan);
    return same ? { text: `${letter}, same` } : { text: `${letter}, prints ${printed.domain}, ${printed.plan || 'no plan'}`, differs: true };
}

async function report() {
    const Student = require('../../models/Student');
    const all = await Student.find({ deactivated: { $ne: true } }).select(FIELDS).sort({ createdAt: -1 }).lean();
    // ponytail: mail-team.js sends 200,000 characters, about 1,700 students. Send it in parts if there are ever more.
    const current = all.filter((s) => { const end = certDates.derivedEnd(s); return !end || Date.now() - end < 60 * DAY; });
    const lines = [];
    for (const s of current) {
        const domains = studentDomains(s), plan = certDates.durationTextFor(s);
        const letter = await letterOf(s, domains, plan);
        lines.push({
            differs: !!letter.differs,
            text: '  ' + [s.employeeId || 'no employee ID', domains.join(' + ') || 'no domain', plan || 'no plan',
                `${day(certDates.derivedStart(s))} to ${day(certDates.derivedEnd(s))}`, letter.text].join(' | ')
        });
    }
    const part = (title, list) => ['', `${title}: ${list.length}`, ...list.map((l) => l.text)];
    return [
        `What is saved for each student at ${indian(new Date())}, Indian time.`,
        'Employee ID | domain | plan | start to end | last offer letter, Indian time',
        '"same": the letter prints what is saved. "not read": it is older than 30 days.',
        `Left out: deactivated accounts, and ${all.length - current.length} whose internship ended more than 60 days ago.`,
        'This only reads the database. It changed nothing.',
        ...part('THE LETTER PRINTS SOMETHING ELSE', lines.filter((l) => l.differs)),
        ...part('EVERYONE ELSE, NEWEST FIRST', lines.filter((l) => !l.differs)),
        ''
    ].join('\n');
}

async function main() {
    mongoose.set('strictQuery', true);
    // autoIndex and autoCreate off: a model loaded here would otherwise make its indexes, and some of those delete old records.
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
    try {
        console.log(await report());
        console.error('students: done');
    } finally {
        await mongoose.disconnect();
    }
}

main().catch((err) => {
    console.log('The list of students could not be made: ' + String((err && err.message) || err).slice(0, 300));
    console.error('students: could not run');
    process.exitCode = 1;
});

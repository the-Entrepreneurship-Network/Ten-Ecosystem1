'use strict';
/**
 * Which letters did the old copy of the portal mark as issued?
 *
 * A copy from 18 July ran beside the live portal as `ten-portal-staging`, on
 * the live database (HANDOVER.md 13.2). When an internship ended it marked the
 * offer, completion and recommendation letter as issued, without the rule in
 * services/certificateEligibility.js, and its emails failed. This lists
 * those letters and says which are earned by that rule today.
 *
 * Its rows are known by their number, TEN-LOC-<employee ID>: the live portal
 * has numbered letters differently since the deploy of 15 August.
 * services/letterReview.js, HR's "Letters to Check", tells them apart the same way.
 *
 * Run on the production server by "Server ops" → old-letters
 * (scripts/server/ops.sh). The report names students, so it is emailed to the
 * team inbox; stderr gets one fixed line, for the workflow's public log.
 * Read-only.
 */
const path = require('path');

const ROOT = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
const mongoose = require('mongoose');

const SINCE = new Date('2026-08-16T00:00:00Z');
// From this day Gmail is known to have refused the old copy's login, and it recorded a refused mail as sent.
const REFUSED = new Date('2026-10-20T00:00:00Z');
const NAMES = { offer: 'Offer', loc: 'Completion', lor: 'Recommendation', star: 'Star' };
// mail-team.js sends the last 200,000 characters, and the totals are at the top.
const ROOM = 190000;

// HR's own button records an offer letter as offer_letter.
const kindOf = (row) => (row.documentKey === 'offer_letter' ? 'offer' : row.documentKey);

function oldNumber(row) {
    const who = row.employeeId ? row.employeeId.replace(/\//g, '-') : String(row.studentId).slice(-6);
    return row.documentNumber === `TEN-${row.documentKey}-${who}`.toUpperCase();
}
const fromOldCopy = (row) => row.sentAt >= SINCE && oldNumber(row);

/** The letters, one entry per student and kind, and three counts. Reads only. */
async function collect() {
    const DocumentHistory = require('../../models/DocumentHistory');
    const MailHistory = require('../../models/MailHistory');
    const Student = require('../../models/Student');
    const { evaluate } = require('../../services/certificateEligibility');
    const { isIssued, LEGACY_B64 } = require('../../services/certificateFile');
    // The old copy kept each PDF on the student's record, about a megabyte: fetch only whether it is there.
    const pdfs = Object.fromEntries(Object.values(LEGACY_B64).map((field) => [field, { $gt: ['$' + field, ''] }]));
    // Both copies fined students on a performance that nobody had counted, so it read 0% for everyone.
    const fined = (paid) => Student.countDocuments({ pendingFines: { $elemMatch: { paid, reason: /Performance 0%/ } } });

    // One pass over the history: it has no index on studentId.
    const history = new Map();
    for (const row of await DocumentHistory.find().sort({ sentAt: 1 })
        .select('studentId studentName employeeId documentKey documentNumber sentAt sentBy revokedAt').lean()) {
        const id = String(row.studentId);
        if (!history.has(id)) history.set(id, []);
        history.get(id).push(row);
    }

    const letters = [];
    let older = 0;
    for (const [id, rows] of history) {
        const marked = rows.filter(fromOldCopy);
        older += rows.filter((r) => r.sentAt < SINCE && oldNumber(r)).length;
        if (!marked.length) continue;
        const [student] = await Student.aggregate([{ $match: { _id: marked[0].studentId } }, { $addFields: pdfs }]);
        const mails = await MailHistory.find({ studentId: id, sentAt: { $gte: SINCE } }).select('mailType sentAt status').lean();
        const rule = await evaluate(student).catch((err) => {
            const unknown = { reason: 'Could not be checked: ' + err.message };
            return { LOC: unknown, LOR: unknown, STAR: unknown };
        });
        for (const kind of Object.keys(NAMES)) {
            const mine = marked.filter((r) => kindOf(r) === kind);
            if (!mine.length) continue;
            const { eligible, reason } = rule[kind.toUpperCase()] || {};
            letters.push({
                id, kind, at: mine[0].sentAt, last: mine[mine.length - 1].sentAt,
                name: mine[0].studentName, employeeId: mine[0].employeeId,
                // The old copy wrote the letter's row and its mail's row one after the other.
                mails: mine.map((r) => mails.find((m) => m.mailType === r.documentKey && Math.abs(m.sentAt - r.sentAt) < 2000) || {}),
                other: rows.find((r) => kindOf(r) === kind && !r.revokedAt && !fromOldCopy(r)) || null,
                shown: isIssued(student, kind),
                earned: !!eligible, reason: reason || ''
            });
        }
    }
    return { letters: letters.sort((a, b) => a.at - b.at), older, unpaid: await fined({ $ne: true }), paid: await fined(true) };
}

function report({ letters, older, unpaid, paid }) {
    const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    // One formatter each: toLocaleString makes a new one per date, and thousands of those took 800 MB.
    const indian = (how) => { const f = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...how }); return (d) => f.format(new Date(d)); };
    const day = indian({ day: 'numeric', month: 'short', year: 'numeric' });
    const month = indian({ month: 'short', year: 'numeric' });
    const minute = indian({ day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const count = (list, of) => {
        const tally = {};
        for (const l of list) tally[of(l)] = (tally[of(l)] || 0) + 1;
        return Object.entries(tally).map(([k, c]) => `${k} ${c}`).join(', ');
    };
    const size = (list) => `${n(list.length, 'letter')}, ${n(new Set(list.map((l) => l.id)).size, 'student')}`
        + (list.length ? ` (${count(list, (l) => NAMES[l.kind])})` : '');
    const besides = [
        `Before 16 August both copies numbered letters this way, so ${n(older, 'older letter')} cannot be told apart.`,
        `Fines that say "Performance 0%", a number nobody had counted (either copy wrote them): ${unpaid} unpaid, ${paid} paid.`
    ];
    if (!letters.length) return ['The old copy has marked no letter as issued since 16 August 2026.', ...besides, ''].join('\n');

    const offers = letters.filter((l) => l.kind === 'offer');
    const rest = letters.filter((l) => l.kind !== 'offer');
    const alone = rest.filter((l) => l.shown && !l.other);
    const mails = letters.flatMap((l) => l.mails);
    const maybe = (m) => m.status === 'sent' && m.sentAt < REFUSED;
    const byOthers = (ls) => [...new Set(ls.map((l) => `by ${l.other.sentBy} on ${day(l.other.sentAt)}`))].join(', ');
    // Title, what it means, the letters, and what to say after a student's letters.
    const groups = [
        ['EARNED, BUT NOT EMAILED', 'The live portal takes these for sent, so it will not send them.',
            alone.filter((l) => l.earned), (ls) => (ls.some((l) => l.mails.some(maybe)) ? 'its email may have arrived' : '')],
        ['NOT EARNED, BUT SHOWN AS ISSUED', 'The student can see and download it.',
            // A recommendation letter's reason starts with the completion letter's.
            alone.filter((l) => !l.earned), (ls) => ls[ls.length - 1].reason],
        ['OFFER LETTER MARKED, AND NO OTHER ON RECORD', 'The student may never have been emailed an offer letter.',
            offers.filter((l) => !l.other), () => ''],
        ['ALSO ISSUED BY HR OR THE LIVE PORTAL', 'Nothing to do, unless that one was a mistake.',
            letters.filter((l) => l.other && (l.shown || l.kind === 'offer')), byOthers]
    ];
    const text = [
        `Letters the old copy marked as issued since 16 August 2026: ${size(letters)}`,
        ...groups.map(([title, , list]) => `  ${title}: ${size(list)}`),
        `  NO LONGER SHOWN AS ISSUED: ${size(rest.filter((l) => !l.shown))}`,
        `By month: ${count(letters, (l) => month(l.at))}. The latest: ${minute(Math.max(...letters.map((l) => l.last)))}, Indian time.`,
        `Marked ${n(mails.length, 'time')} in all. Its emails: ${mails.filter((m) => m.status === 'failed').length} failed, `
            + `${mails.filter((m) => m.status === 'sent' && !maybe(m)).length} refused but recorded as sent, `
            + `${mails.filter(maybe).length} recorded as sent before 20 October (these may have arrived), ${mails.filter((m) => !m.status).length} not recorded.`,
        ...besides,
        'This only reads the database. It changed nothing.'
    ];
    for (const [title, about, list, note] of groups) {
        if (!list.length) continue;
        const students = new Map();
        for (const l of list) students.set(l.id, [...(students.get(l.id) || []), l]);
        text.push('', title, about);
        for (const ls of students.values()) {
            text.push('  ' + [day(ls[0].at), ls[0].employeeId || '(no employee ID)', ls[0].name || '(no name)', ls.map((l) => NAMES[l.kind]).join(', '), note(ls)].filter(Boolean).join(' | '));
        }
    }
    const all = text.join('\n') + '\n';
    return all.length > ROOM ? all.slice(0, ROOM) + '\n... The rest did not fit in one email. The totals at the top count all of it.\n' : all;
}

async function main() {
    mongoose.set('strictQuery', true);
    // autoIndex and autoCreate off: a model loaded here would otherwise make its indexes, and some of those delete old records.
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
    try {
        console.log(report(await collect()));
        console.error('old letters: done');
    } finally {
        await mongoose.disconnect();
    }
}

module.exports = { fromOldCopy, report };

if (require.main === module) {
    main().catch((err) => {
        console.log('The list of old letters could not be made: ' + String((err && err.message) || err).slice(0, 300));
        console.error('old letters: could not run');
        process.exitCode = 1;
    });
}

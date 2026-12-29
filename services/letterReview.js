'use strict';

/**
 * Letters to Check (HR portal): completion and recommendation letters the
 * portal gave out by itself, where the rule in certificateEligibility.js says
 * they are not earned.
 *
 * Until 21 August 2026 a job sent both to everyone whose dates had passed, and
 * an old copy of the portal marked them as issued until 29 December (HANDOVER.md
 * 13.2). Some of those students did the internship on WhatsApp and earned the
 * letter, so nobody can sort them by rule: HR keeps or withdraws each one.
 *
 * A letter a person in HR has issued or approved, or whose fine is paid, is
 * never listed.
 */

const mongoose = require('mongoose');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const AuditLog = require('../models/AuditLog');
const DocumentHistory = require('../models/DocumentHistory');
const StudentDocument = require('../models/new/StudentDocument');
const CertificateRequest = require('../models/CertificateRequest');
const CertificateApplication = require('../models/new/CertificateApplication');
const Notification = require('../models/Notification');
const certFile = require('./certificateFile');
const { evaluate } = require('./certificateEligibility');
const { datesFor } = require('./certificateDates');
const { LABELS } = require('./certificateAppeal');
const { fromOldCopy } = require('../scripts/server/oldCopyLetters');

const WITHDRAWN = 'letter_withdrawn';

/** The two letters a job can give out: where each is shown, and what HR or a fine says about it. */
const LETTERS = {
    LOC: { key: 'loc', url: 'locUrl', flag: 'locIssuedByOverride', approved: 'approveLoC', fine: 'loc_attendance' },
    LOR: { key: 'lor', url: 'lorUrl', flag: 'lorIssuedByOverride', approved: 'approveLor', fine: 'lor_criteria' }
};

// The old copy kept each PDF on the student's record, about a megabyte: fetch only whether it is there.
const PDFS = Object.fromEntries(Object.values(certFile.LEGACY_B64).map((field) => [field, { $gt: ['$' + field, ''] }]));

/** How long one step of the list may take, and how many students it reads at a time. */
const STEP_MS = 4000;
const CHUNK = 50;

/**
 * Of these students, the letters that are on the list.
 *
 * `group`: 'unearned', or 'unsent' for one that is earned but was only ever
 * marked by the old copy, so the student never got the email.
 */
async function check(students) {
    const ids = students.map((s) => s._id);
    const theirs = { studentId: { $in: ids } };
    const [history, docs, paid, requests, applications] = await Promise.all([
        // The old copy wrote a row every six hours, hundreds for one letter.
        DocumentHistory.aggregate([
            { $match: { ...theirs, documentKey: { $in: ['loc', 'lor'] }, revokedAt: null } },
            { $group: {
                _id: {
                    studentId: '$studentId', documentKey: '$documentKey', documentNumber: '$documentNumber',
                    employeeId: '$employeeId', sentBy: '$sentBy', failed: { $eq: ['$emailStatus', 'failed'] }
                },
                sentAt: { $min: '$sentAt' }
            } }
        ]),
        StudentDocument.find(theirs).select('studentId locUrl lorUrl').lean(),
        Payment.find({ ...theirs, purpose: 'fine_low_attendance', status: { $in: ['success', 'pending_verification'] } }).select('studentId metadata').lean(),
        CertificateRequest.find({ ...theirs, $or: [{ approveLoC: true }, { approveLor: true }] }).select('studentId approveLoC approveLor').lean(),
        CertificateApplication.find({ ...theirs, status: { $in: ['approved', 'issued'] } }).select('studentId certificateType').lean()
    ]);

    const found = [];
    for (const student of students) {
        const own = (row) => String(row.studentId) === String(student._id);
        const doc = docs.find(own) || {};
        const letters = [];
        for (const [type, f] of Object.entries(LETTERS)) {
            const fines = (student.pendingFines || []).filter((p) => ['low_attendance', f.fine].includes(p.fineType));
            const sends = history.map((h) => ({ ...h._id, sentAt: h.sentAt })).filter((s) => own(s) && s.documentKey === f.key);
            const decided = student[f.flag] || student.certificateApprovedByHR
                || sends.some((s) => DocumentHistory.resolveMethod(undefined, s.sentBy) === 'manual')
                || requests.some((r) => own(r) && r[f.approved])
                || applications.some((a) => own(a) && a.certificateType === type)
                || paid.some((p) => own(p) && (!p.metadata?.fineId || fines.some((x) => String(x._id) === p.metadata.fineId)))
                || fines.some((p) => p.paid);
            if (decided) continue;

            const emailed = sends.filter((s) => !s.failed && !fromOldCopy(s));
            // "Auto System" emailed its letters and never marked the student.
            const byEmail = emailed.some((s) => s.sentBy === 'Auto System');
            const shown = certFile.isIssued(student, type) || !!doc[f.url];
            if (shown || byEmail) letters.push({ type, shown, never: sends.length > 0 && !emailed.length, givenAt: sends.length ? new Date(Math.min(...sends.map((s) => s.sentAt))) : null });
        }
        if (!letters.length) continue;

        const rule = await evaluate(student).catch((err) => {
            const unknown = { unknown: true, reason: 'Could not be checked: ' + err.message };
            return { LOC: unknown, LOR: unknown, measured: {} };
        });
        const listed = letters
            .filter((l) => !rule[l.type].eligible || l.never)
            .map(({ never, ...l }) => ({ ...l, group: rule[l.type].eligible ? 'unsent' : 'unearned', unknown: rule[l.type].unknown, reason: rule[l.type].reason }));
        if (listed.length) found.push({ student, letters: listed, measured: rule.measured });
    }
    return found;
}

/** One student as the screen shows them. */
const row = ({ student, letters, measured }) => {
    const { start, end } = datesFor(student, letters[0].type);
    return {
        id: student._id, name: student.name || student.fullName || '', employeeId: student.employeeId || '', domain: student.domain || '',
        start, end,
        attendance: measured.attendancePercentage, tasks: measured.taskCompletionPercent, performance: measured.performanceScore,
        letters: letters.map((l) => ({
            ...l, label: LABELS[l.type],
            hasFile: !!(certFile.findFor(student, l.type) || student[certFile.LEGACY_B64[l.type]])
        }))
    };
};

/** The students after this _id with letters on the list. `next` is where the following step starts, or null at the end. */
async function list(after) {
    const found = [];
    const until = Date.now() + STEP_MS;
    let last = after ? new mongoose.Types.ObjectId(after) : null;
    for (;;) {
        const students = await Student.aggregate([
            { $match: last ? { _id: { $gt: last } } : {} }, { $sort: { _id: 1 } }, { $limit: CHUNK }, { $addFields: PDFS }
        ]);
        found.push(...(await check(students)).map(row));
        if (students.length < CHUNK) return { students: found, next: null };
        last = students[students.length - 1]._id;
        if (Date.now() > until) return { students: found, next: String(last) };
    }
}

/** What HR withdrew here and the student does not have again, newest first. */
async function withdrawn() {
    const records = await AuditLog.find({ actionType: WITHDRAWN }).sort({ createdAt: -1 }).lean();
    const now = new Map((await Student.find({ _id: { $in: records.map((r) => r.oldState.id) } }).select('locStatus lorStatus').lean()).map((s) => [String(s._id), s]));
    const students = new Map();
    for (const { oldState, newState, performedBy, createdAt } of records) {
        const id = String(oldState.id);
        const [letter] = oldState.letters;
        const seen = students.get(id) || { ...oldState, letters: [] };
        if (!now.has(id) || certFile.isIssued(now.get(id), letter.type) || seen.letters.some((l) => l.type === letter.type)) continue;
        seen.letters.push({ type: letter.type, label: LABELS[letter.type], group: 'withdrawn', reason: newState.reason, by: performedBy, at: createdAt });
        students.set(id, seen);
    }
    return [...students.values()];
}

/** What each document loses, besides the status and file named in certificateFile.js. */
const TAKEN = {
    LOC:   { date: 'locIssuedAt',            flag: 'locIssuedByOverride',   status: 'not_eligible',  doc: { locUrl: null, locSentAt: null, locDocumentNumber: null } },
    LOR:   { date: 'lorIssuedAt',            flag: 'lorIssuedByOverride',   status: 'not_eligible',  doc: { lorUrl: null, lorSentAt: null, lorDocumentNumber: null } },
    STAR:  { date: 'starIssuedAt',           flag: 'starIssuedByOverride',  status: 'not_submitted' },
    OFFER: { date: 'offerLetterGeneratedAt', flag: 'offerIssuedByOverride', status: 'not_uploaded',  doc: { offerLetterUrl: null, offerLetterSentAt: null, offerLetterDocumentNumber: null } },
    LOP:   { date: 'lopIssuedAt',            flag: 'lopIssuedByOverride',   status: 'not_eligible' }
};

/**
 * Take a document back: the file is deleted, the public verify page answers
 * "revoked", and My Documents stops showing it. The admin's Revoke uses this
 * too. The student's record comes last, so one that stops half-way still shows
 * as issued and can be taken back again.
 */
async function takeBack({ studentId, employeeId }, type) {
    const t = TAKEN[type];
    certFile.remove({ employeeId, _id: studentId }, type);
    await DocumentHistory.updateMany(
        { $or: [{ studentId }, ...(employeeId ? [{ employeeId }] : [])], documentKey: type.toLowerCase(), revokedAt: null },
        { $set: { revokedAt: new Date() } }
    );
    if (t.doc) await StudentDocument.updateOne({ studentId }, { $set: t.doc });
    // The old PDF column is not on the schema any more: without strict: false Mongoose drops it from the update, and the letter stays.
    await Student.updateOne({ _id: studentId }, {
        $set: { [certFile.STATUS[type].field]: t.status, [t.date]: null, [t.flag]: false },
        $unset: { [certFile.LEGACY_B64[type]]: 1 }
    }, { strict: false });
}

/** Letters somebody is deciding on right now. ponytail: in memory, because the portal is one process; a claim in the database if that changes. */
const busy = new Set();

/**
 * Decide on one letter, looked up again first: the list may be old, and
 * another HR user may have been quicker. Returns what `act` returns.
 */
async function decide(id, type, act) {
    const key = `${id}-${type}`;
    if (busy.has(key)) throw new Error('Someone is deciding on this letter right now.');
    busy.add(key);
    try {
        const [student] = await Student.aggregate([{ $match: { _id: new mongoose.Types.ObjectId(id) } }, { $addFields: PDFS }]);
        if (!student) throw new Error('This student no longer has an account.');
        const [found] = await check([student]);
        const letter = found && found.letters.find((l) => l.type === type);
        return await act(student, letter && row({ ...found, letters: [letter] }));
    } finally { busy.delete(key); }
}
const GONE = 'This letter is not on the list any more.';

/** The letter is made again with a number an employer can check, and emailed. Also gives back one that was withdrawn here. */
const keep = (id, type, hr, reason) => decide(id, type, async (student, listed) => {
    if (!listed && (certFile.isIssued(student, type)
        || !await AuditLog.exists({ actionType: WITHDRAWN, 'oldState.id': student._id, 'oldState.letters.type': type }))) throw new Error(GONE);
    if (!student.employeeId) throw new Error('This student has no Employee ID, and the letter prints one.');
    const { emailSent } = await require('../routes/v2/certificates').issueByHand(
        await Student.findById(id), type, { name: hr.name, role: 'hr' }, { how: listed ? 'Kept by HR' : 'Given back by HR', reason });
    return emailSent ? '' : 'The email did not go out.';
});

const withdraw = (id, type, hr, reason) => decide(id, type, async (student, listed) => {
    if (!listed || listed.letters[0].group !== 'unearned') throw new Error(GONE);
    if (listed.letters[0].unknown) throw new Error(listed.letters[0].reason); // it may be earned
    await AuditLog.create({
        userId: hr.id, actionType: WITHDRAWN, performedBy: hr.name,
        description: `Withdrew the ${LABELS[type]} of ${listed.employeeId || listed.name}: not earned, and issued by the portal`,
        oldState: listed, newState: { reason }
    });
    await takeBack({ studentId: student._id, employeeId: student.employeeId }, type);
    return '';
});

/** One message for all of a student's letters that were withdrawn together. No email: the portal message says it all. Null when it was not saved. */
async function tellWithdrawn(id, types, reason) {
    const names = types.map((t) => LABELS[t]).join(' and ');
    return Notification.notifyStudent(await Student.findById(id).select('employeeId domain').lean(), {
        title: `${names} withdrawn`,
        message: `HR has withdrawn your ${names}. Reason: ${reason.replace(/([^.!?])$/, '$1.')} If you think this is wrong, write to complaints@entrepreneurshipnetwork.net.`,
        type: 'warning',
        email: false
    });
}

module.exports = { LETTERS, list, withdrawn, takeBack, keep, withdraw, tellWithdrawn };

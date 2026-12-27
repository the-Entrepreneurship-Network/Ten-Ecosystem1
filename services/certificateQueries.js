'use strict';

/**
 * Student Queries: everyone who says a certificate is wrong, in one list for
 * HR level 7 and above (routes/v2/certificateAppeals.js).
 *
 * Appeals from the portal are rows of CertificateAppeal already. collect()
 * adds the emails to complaints@ that ask for a correction. The help desk
 * calls it after each run (supportDesk/agent.js). It reads the emails from the
 * help desk's own records, so old ones and new ones take the same path, and
 * one missed today is picked up on the next run.
 *
 * Nothing is decided or sent from here.
 */

const fs = require('fs');
const path = require('path');
const Student = require('../models/Student');
const SupportTicket = require('../models/SupportTicket');
const CertificateAppeal = require('../models/new/CertificateAppeal');
const certFile = require('./certificateFile');
const certDates = require('./certificateDates');
const { compare, alreadyRight, readAppeal } = require('./certificateAppeal');
const { findStudent } = require('./supportDesk/facts');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
/** How far back a first run looks. */
const LOOK_BACK_DAYS = 60;
/** AI reads in one run, which holds up the help desk's next one. */
const READS_PER_RUN = 5;

/** The certificate as it was when the student wrote. Under certificates/, which is never served publicly. */
const copyPath = (id) => path.join(certFile.UPLOADS, 'certificates', 'appeals', `${id}.pdf`);

function keepCopy(id, student, type) {
    try {
        const pdf = certFile.read(student, type);
        if (!pdf) return;
        fs.mkdirSync(path.dirname(copyPath(id)), { recursive: true });
        fs.writeFileSync(copyPath(id), pdf);
    } catch (err) {
        console.error('[cert-appeal] could not keep a copy of the certificate:', err.message);
    }
}

/**
 * Have the AI read one appeal or email, and store what it found beside the
 * record. Returns whether the AI answered. An answer already stored is never
 * replaced by a failure.
 *
 * An email with nothing to correct is closed with the reason on it. HR still
 * finds it under Closed, and can still correct the certificate from there.
 */
async function runCheck(id) {
    const appeal = await CertificateAppeal.findById(id).lean();
    if (!appeal || appeal.status !== 'pending') return false;
    const email = appeal.source === 'email';
    let check;
    let nothing = '';
    try {
        const pdf = fs.existsSync(copyPath(id)) ? fs.readFileSync(copyPath(id)) : null;
        const read = await readAppeal({
            type: appeal.certificateType, message: [appeal.subject, appeal.message].filter(Boolean).join('\n'), pdf, email
        });
        const [student] = await certDates.addDegrees([(await Student.findById(appeal.studentId).lean()) || {}]);
        const { items, matchPercent } = compare(read || [], student, appeal.certificateType);
        check = { status: 'done', checkedAt: new Date(), items, matchPercent };
        if (email && !read) nothing = 'The AI found nothing about a mistake on this certificate in the email.';
        else if (email && alreadyRight(items)) nothing = 'The certificate already says what this email asks for.';
    } catch (err) {
        console.warn('[cert-appeal] the AI could not check an appeal:', err.message);
        if (appeal.check && appeal.check.status === 'done') return false;
        check = { status: 'failed', checkedAt: new Date(), items: [], matchPercent: 0 };
    }
    await CertificateAppeal.updateOne({ _id: id, status: 'pending' }, { $set: {
        check, ...(nothing ? { status: 'rejected', reviewedBy: 'AI', reviewedAt: new Date(), reviewNote: nothing } : {})
    } });
    return check.status === 'done';
}

// ── Which emails are about a wrong certificate ─────────────────────────────

const NAMED = {
    OFFER: /\boffer\s*-?\s*letters?\b|\bjoining\s+letters?\b/i,
    LOC: /\bloc\b|\b(?:letter|certificate)s?\s+of\s+completion|\b(?:completion|experience|internship)\s+(?:letter|certificate)/i,
    LOR: /\blor\b|recommendation/i,
    STAR: /\bstar[\s-]*(?:performer|performance|certificate)/i
};
const ANY = /certificate/i;
// ponytail: a word list, which lets some other emails through; the AI closes those.
const WRONG = new RegExp([
    'correct', 'wrong', 'mistake', 'errors?\\b', 'spell', 'typo', 'mismatch', 'not\\s+match', 'discrepan', 'instead\\s+of',
    'should\\s+be', 'different\\s+from', '\\bchang', 'modif', 'revis', 'rectif', '\\bamend', '\\bedit', 're-?issue',
    '\\bupdate[ds]?\\s+(?:the|my|this|it|offer|certificate|name|domain|role|dates?|duration|tenure|college|version)', 'galat|galti'
].join('|'), 'i');

/** Which of this student's certificates the text is about. Plain "certificate" is the completion letter, when they have one. */
function certificatesIn(text, student) {
    const has = (type) => certFile.isIssued(student, type);
    const named = Object.keys(NAMED).filter((type) => NAMED[type].test(text));
    if (named.length) return named.filter(has);
    return ANY.test(text) ? ['LOC', 'LOR', 'STAR', 'OFFER'].filter(has).slice(0, 1) : [];
}

/** The account an email is about: its sender's, or the one whose Employee ID it gives. */
async function accountFor(ticket, text) {
    const student = await findStudent(ticket.from);
    if (student) return { student, otherAddress: false };
    const id = (/\bTEN\/[A-Z][A-Z ]{0,30}\/\d{3,10}\b/i.exec(text) || [''])[0].toUpperCase();
    return { student: id ? await Student.findOne({ employeeId: id }) : null, otherAddress: true };
}

/** List one email under each certificate it is about. */
async function list(ticket) {
    const text = `${ticket.subject}\n${ticket.excerpt}`;
    if (!WRONG.test(text) || !(ANY.test(text) || Object.values(NAMED).some((re) => re.test(text)))) return;
    const { student, otherAddress } = await accountFor(ticket, text);
    // No account, or no such certificate: the email stays with the help desk.
    for (const type of student ? certificatesIn(text, student) : []) {
        const _id = `${student._id}-${type}-${ticket._id}`;
        try {
            await CertificateAppeal.create({
                _id,
                source: 'email',
                studentId: student._id,
                employeeId: student.employeeId || '',
                studentName: student.name || '',
                domain: student.domain || '',
                certificateType: type,
                message: ticket.excerpt || ticket.subject,
                subject: ticket.subject,
                from: ticket.from,
                threadId: ticket.threadId,
                confirmed: ticket.verified === true,
                otherAddress,
                createdAt: ticket.createdAt
            });
            keepCopy(_id, student, type);
        } catch (err) {
            if (err.code !== 11000) throw err; // listed by an earlier run that stopped half-way
        }
    }
}

/** One pass over the emails nobody has looked at yet. Never throws: the help desk goes on without it. */
async function collect() {
    try {
        const tickets = await SupportTicket.find({
            certificateChecked: { $ne: true },
            action: { $nin: ['working', 'skipped'] },
            createdAt: { $gte: new Date(Date.now() - LOOK_BACK_DAYS * DAY) }
        }).sort({ createdAt: -1 }).limit(200).lean();
        for (const ticket of tickets) {
            try {
                await list(ticket);
                await SupportTicket.updateOne({ _id: ticket._id }, { $set: { certificateChecked: true } });
            } catch (err) {
                // One email that cannot be listed must not hide the ones behind it.
                console.error('[cert-appeal] could not list an email:', err.message);
            }
        }

        // Read what is new, and once in a while what the AI was too busy for.
        const unread = await CertificateAppeal.find({ source: 'email', status: 'pending', $or: [
            { 'check.status': 'pending' },
            { 'check.status': 'failed', 'check.checkedAt': { $lt: new Date(Date.now() - 30 * MIN) } }
        ] }).sort({ createdAt: -1 }).limit(READS_PER_RUN).select('_id').lean();
        for (const { _id } of unread) if (!(await runCheck(_id))) break; // busy: the rest wait for a later run
    } catch (err) {
        console.error('[cert-appeal] could not collect the emails about certificates:', err.message);
    }
}

/** The certificate is corrected: their conversations in the complaints@ mailbox need no reply any more. */
async function markAnswered(rows) {
    const gmail = require('./supportDesk/gmail');
    if (!gmail.configured()) return;
    const { LABEL } = require('./supportDesk/agent');
    for (const threadId of new Set(rows.map((r) => r.threadId).filter(Boolean))) {
        await gmail.labelThread(threadId, [LABEL.answered], [LABEL.human])
            .catch((err) => console.error('[cert-appeal] could not label the conversation:', err.message));
    }
}

module.exports = { copyPath, keepCopy, runCheck, collect, markAnswered, _internal: { WRONG, certificatesIn } };

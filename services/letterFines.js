'use strict';

/**
 * The fine on a letter: ₹100 for the completion letter, ₹50 for the
 * recommendation letter. The hourly certificate job adds it when a student
 * falls short (checkAndIssueCerts in routes/v2/certificates.js), and paying it
 * unlocks that one letter.
 *
 * The student pays by UPI from My Documents and types the UTR. The admin or HR
 * finds the money and approves it, and the letter goes out.
 */

const Student = require('../models/Student');
const Payment = require('../models/Payment');
const StudentDocument = require('../models/new/StudentDocument');
const certFile = require('./certificateFile');
const { LABELS } = require('./certificateAppeal');

const PURPOSE = 'fine_low_attendance';

/** The letter each fine unlocks. */
const UNLOCKS = { loc_attendance: 'LOC', lor_criteria: 'LOR' };

/**
 * What this student still has to pay. Nothing for a letter that is out already:
 * HR can issue one by hand without the fine. `checking`: the student has paid,
 * and nobody has looked for the money yet.
 */
async function openFines(student) {
    const unpaid = (student.pendingFines || []).filter((f) => !f.paid && UNLOCKS[f.fineType] && !certFile.isIssued(student, UNLOCKS[f.fineType]));
    if (!unpaid.length) return [];
    const theirs = { studentId: student._id };
    const [doc, sent] = await Promise.all([
        StudentDocument.findOne(theirs).select('locUrl lorUrl').lean(),
        Payment.distinct('metadata.fineId', { ...theirs, purpose: PURPOSE, status: 'pending_verification' })
    ]);
    return unpaid.map((f) => ({
        id: String(f._id), type: UNLOCKS[f.fineType], label: `${LABELS[UNLOCKS[f.fineType]]} fine`,
        amount: f.amount, reason: f.reason, checking: sent.includes(String(f._id))
    })).filter((f) => !(doc && doc[f.type.toLowerCase() + 'Url']));
}

/**
 * This payment was approved. If it was for a fine, the fine is paid and its
 * letter goes out now; one that cannot be made now is left for the hourly job.
 * Never throws: the payment stays approved whatever happens to the letter.
 */
async function release({ purpose, studentId, metadata, orderId }) {
    const fineId = purpose === PURPOSE && metadata && metadata.fineId;
    if (!fineId) return;
    try {
        const student = await Student.findOneAndUpdate(
            { _id: studentId, 'pendingFines._id': fineId }, { $set: { 'pendingFines.$.paid': true } }
        ).select('pendingFines').lean();
        if (!student) return;
        const { field } = certFile.STATUS[UNLOCKS[student.pendingFines.find((f) => String(f._id) === fineId).fineType]];
        await Student.updateOne({ _id: studentId, [field]: { $ne: 'issued' } }, { $set: { [field]: 'pending_hr' } });   // the job's queue
        await require('../routes/v2/certificates').checkAndIssueCerts(studentId);
    } catch (err) {
        console.error(`[Fine] ${orderId} is approved, but its letter did not go out:`, err.message);
    }
}

module.exports = { PURPOSE, openFines, release };

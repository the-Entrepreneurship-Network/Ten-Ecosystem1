'use strict';

/**
 * Employee-ID generation and availability, in one place.
 *
 * There used to be two copies of this — server.js and
 * controllers/registerHubController.js — with different domain maps and
 * different unknown-domain fallbacks, so the same student could get
 * TEN/FOO/1002 from one route and TEN/GEN/1002 from the other. Both derived the
 * sequence from Student.countDocuments(), which collides under concurrency and
 * rewinds on deletion (see models/Counter.js).
 */

const Counter = require('../models/Counter');
const Student = require('../models/Student');
const { getDomainShortCode } = require('../config/domains');

const COUNTER_NAME = 'employeeId';
const FIRST_SEQUENCE = 1001;

/** TEN/<CODE>/<number> — the shape printed on offer letters and certificates. */
function formatEmployeeId(shortCode, sequence) {
    return `TEN/${shortCode}/${sequence}`;
}

/**
 * Highest sequence number currently in use, so the counter can be advanced past
 * any IDs that predate it.
 */
async function findHighestExistingSequence() {
    try {
        const students = await Student.find({ employeeId: { $ne: null } })
            .select('employeeId')
            .lean();
        let highest = 0;
        for (const s of students) {
            const match = /\/(\d+)\s*$/.exec(s.employeeId || '');
            if (!match) continue;
            const n = Number.parseInt(match[1], 10);
            if (Number.isFinite(n) && n > highest) highest = n;
        }
        return highest;
    } catch (err) {
        console.error('[employeeId] Could not scan existing IDs:', err.message);
        return 0;
    }
}

/**
 * Align the counter with the IDs already issued. Call once at startup —
 * without it the first generated ID after deploying would collide with an
 * existing student.
 */
async function initEmployeeIdCounter() {
    const highest = await findHighestExistingSequence();
    if (highest >= FIRST_SEQUENCE) {
        await Counter.ensureAtLeast(COUNTER_NAME, highest - FIRST_SEQUENCE + 1);
        console.log(`[employeeId] Counter aligned past the highest existing ID (${highest}).`);
    }
}

/**
 * Generate the next employee ID for a domain.
 *
 * Retries on the vanishingly rare case where the reserved number is already
 * taken (an ID created outside this generator).
 */
async function generateEmployeeId(domain, { maxAttempts = 5 } = {}) {
    const shortCode = getDomainShortCode(domain);

    let realigned = false;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const sequence = await Counter.next(COUNTER_NAME, FIRST_SEQUENCE);
        const candidate = formatEmployeeId(shortCode, sequence);
        const clash = await Student.findOne({ employeeId: candidate }).select('_id').lean();
        if (!clash) return candidate;

        // A clash means the counter is BEHIND the IDs actually in use.
        //
        // initEmployeeIdCounter() is supposed to prevent that at startup, but
        // it ran inside the server.listen callback, which fires before the
        // database connection is established — so the scan could come back
        // empty and leave the counter at zero. New students were then issued
        // 1004, 1005, 1006 while real students already held 1758 and 1759.
        //
        // Retrying +1 cannot recover from that: it crawls one number at a time
        // through hundreds of taken IDs and gives up after maxAttempts. Re-align
        // once from the real data instead, then carry on from the true top.
        if (!realigned) {
            realigned = true;
            await initEmployeeIdCounter();
            console.warn(`[employeeId] ${candidate} was taken — counter re-aligned from the IDs in the database.`);
            continue;
        }

        console.warn(`[employeeId] ${candidate} is already taken; taking the next number.`);
    }
    throw new Error('Could not allocate a unique employee ID. Please try again.');
}

/**
 * Is an employee ID free?
 * Backs the pre-submit availability check on the registration form, so a
 * student sees "already taken" inline instead of a generic server error.
 *
 * @param {string} employeeId
 * @param {string} [excludeStudentId] ignore this student (for edits)
 */
async function isEmployeeIdAvailable(employeeId, excludeStudentId = null) {
    const value = String(employeeId || '').trim();
    if (!value) return { available: false, reason: 'Employee ID is required.' };
    if (value.length > 50) return { available: false, reason: 'That Employee ID is too long.' };
    if (!/^[A-Za-z0-9/_-]+$/.test(value)) {
        return { available: false, reason: 'Employee IDs may only contain letters, numbers, slashes, hyphens and underscores.' };
    }

    const query = { employeeId: value };
    if (excludeStudentId) query._id = { $ne: excludeStudentId };

    const existing = await Student.findOne(query).select('_id').lean();
    if (existing) {
        return { available: false, reason: 'This Employee ID is already taken.' };
    }
    return { available: true };
}

/**
 * An Employee ID a student typed for themselves, tidied and checked.
 *
 * A WhatsApp joiner types the ID from their offer letter, and what they type
 * replaces the one the portal issued: attendance, submissions and the session
 * all move onto it. Nothing checked its shape, so a typo became the student's
 * ID, and the ID on their letter, their WhatsApp group and the attendance form
 * no longer matched the portal's. "ten/sde/1266 " is TEN/SDE/1266; anything
 * that is not TEN/<letters>/<number>, the shape formatEmployeeId prints, is
 * refused before it replaces anything.
 *
 * For a student's own change only. Admins may set other shapes on purpose,
 * which is why isEmployeeIdAvailable does not apply this.
 *
 * @returns {{ok: true, id: string} | {ok: false, reason: string}}
 */
function typedEmployeeId(value) {
    const id = String(value || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!id) return { ok: false, reason: 'Employee ID cannot be empty.' };
    if (!/^TEN\/[A-Z]{2,10}\/\d{3,10}$/.test(id)) {
        return { ok: false, reason: 'That does not look like a TEN Employee ID. It should look like TEN/SDE/1234. Please type it exactly as it is on your offer letter.' };
    }
    return { ok: true, id };
}

/**
 * Move everything keyed by a student's Employee ID onto their new one.
 *
 * One list, for every path that changes a student's own ID. The onboarding
 * wizard had its own shorter copy that moved attendance and submissions only,
 * so tasks, badges and documents stayed behind on the old ID.
 */
async function moveEmployeeIdRecords(oldId, newId) {
    const keyed = ['Attendance', 'Submission', 'TaskAssignment', 'BadgeAward', 'DocumentHistory'];
    await Promise.all(keyed.map((name) =>
        require('../models/' + name).updateMany({ employeeId: oldId }, { $set: { employeeId: newId } })));
}

const OWN_CHANGE_USED = 'You can only change your Employee ID yourself once, while answering the joining questions. Ask HR if it still needs correcting.';
const HELD_BY_ANOTHER = 'This Employee ID is already registered by another student.';
const OTHERS_RECORDS = 'This Employee ID already has another student\'s records on the portal, so it cannot be linked to your account here. If it is the ID on your offer letter, ask HR to check it.';

/**
 * Has this student already made their own change of Employee ID?
 *
 * The joiner wizard's rule: once, and once more each time HR reopens the
 * wizard (services/onboardingReset.js clears joinerWizardCompletedAt and adds
 * a row to onboardingResets). POST /save-employee-id-override is the same
 * change through another door and counts against the same opening. It had no
 * rule of its own, so after the wizard refused a second change with 409, that
 * door took it, and a third.
 */
function ownEmployeeIdChangeUsed(student) {
    if (student.joinerWizardCompletedAt) return true;
    let reopenedAt = 0;
    for (const reset of student.onboardingResets || []) {
        const at = reset && reset.at ? new Date(reset.at).getTime() : 0;
        if (at > reopenedAt) reopenedAt = at;
    }
    // A change made before employeeIdChangedAt was recorded counts against the
    // first opening.
    const changedAt = student.employeeIdChangedAt ? new Date(student.employeeIdChangedAt).getTime()
        : student.employeeIdOverride ? 0 : -1;
    return changedAt >= reopenedAt;
}

/**
 * Is anything filed under this Employee ID somebody else's?
 *
 * The ID is the key a student's records are filed under. A change of ID moves
 * only the collections in moveEmployeeIdRecords and never the PDFs in
 * uploads/, and deleting a student moves nothing. So an ID that nobody holds
 * can still carry a previous holder's attendance, submissions, certificates and
 * generated documents, and whoever took it was shown them as their own. A row
 * is this student's only when it carries their own _id.
 */
async function hasOthersRecords(employeeId, studentId) {
    const model = (name) => require('../models/' + name);
    const first = (name, filter) => model(name).findOne(filter).select('_id').lean();
    const notTheirs = { employeeId, studentId: { $ne: studentId } };   // rows with no owner too

    const [heldBefore, documentLog, ...rows] = await Promise.all([
        // Somebody changed away from it, and what a change does not move
        // (notifications, chat, PDFs) is still filed under it.
        Student.find({ employeeIdBeforeOverride: employeeId }).select('_id').lean(),
        // HR's manual letters are logged against the ID they print before the
        // intern has an account, which is what a WhatsApp joiner's own offer
        // letter leaves behind. Only a row tied to another account counts.
        model('DocumentHistory').find({ employeeId }).select('studentId').lean(),
        first('Attendance', notTheirs),
        first('BadgeAward', notTheirs),
        first('CertificateOverride', notTheirs),
        first('new/CertificateApplication', notTheirs),
        // No owner field: these were filed by whoever held the ID.
        first('Submission', { employeeId }),
        first('TaskAssignment', { employeeId })
    ]);
    if (heldBefore.some((s) => String(s._id) !== studentId)) return true;
    if (documentLog.some((d) => d.studentId && String(d.studentId) !== studentId)) return true;
    if (rows.some(Boolean)) return true;

    // Generated documents are found by the Employee ID alone.
    const certificateFile = require('../services/certificateFile');
    return certificateFile.TYPES.some((type) => !!certificateFile.findFor({ employeeId }, type));
}

/**
 * May this student make `newId` their own Employee ID?
 *
 * Both doors a student changes their own ID through ask this, and nothing
 * else: the joiner wizard (POST /api/v2/student/complete-onboarding) and POST
 * /save-employee-id-override. HR changes IDs its own way, not through here.
 *
 * A WhatsApp joiner correcting the portal's ID to the one on their offer
 * letter keeps working. What is refused is an ID that is already somebody's:
 * held now, held before, or still carrying their records or documents.
 * "Nobody holds it right now" was the only check, and it is not the same thing.
 *
 * @param {object} student  the signed-in student's own record
 * @param {string} newId    tidied by typedEmployeeId, and not their current ID
 * @returns {Promise<{ok: true} | {ok: false, reason: string}>}
 */
async function checkOwnEmployeeIdChange(student, newId) {
    if (ownEmployeeIdChangeUsed(student)) return { ok: false, reason: OWN_CHANGE_USED };

    const self = String(student._id);
    const holder = await Student.findOne({ employeeId: newId }).select('_id').lean();
    if (holder && String(holder._id) !== self) return { ok: false, reason: HELD_BY_ANOTHER };

    if (await hasOthersRecords(newId, self)) return { ok: false, reason: OTHERS_RECORDS };
    return { ok: true };
}

module.exports = {
    COUNTER_NAME,
    FIRST_SEQUENCE,
    formatEmployeeId,
    generateEmployeeId,
    isEmployeeIdAvailable,
    typedEmployeeId,
    moveEmployeeIdRecords,
    checkOwnEmployeeIdChange,
    initEmployeeIdCounter,
    findHighestExistingSequence
};

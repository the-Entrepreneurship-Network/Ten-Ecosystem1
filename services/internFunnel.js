'use strict';

/**
 * Where each intern stopped, and the likely reason.
 *
 * Nothing new is tracked: every step below is already a record the portal
 * keeps (a sign-in date, the New Joiner choice, the documents row, the offer
 * letter, attendance, Task Journey progress, the Letter of Completion). The
 * HR Internship Tracker shows the result as a funnel and a "Stuck at / Why"
 * column (routes/v2/hr.js).
 */

const STEPS = [
    'Registered',
    'Signed in',
    'Chose how they joined',
    'Uploaded documents',
    'Got the offer letter',
    'Marked attendance',
    'Started tasks',
    'Finished Week 1',
    'Halfway through tasks',
    'All tasks done',
    'Letter of Completion'
];

/** What an intern can answer from the sign-in reminder email (public/why.html). */
const STOP_REASONS = {
    busy: 'Too busy (college, exams or work)',
    stuck: 'Stuck on a task or quiz',
    technical: 'A problem with the portal',
    not_interested: 'Not interested anymore',
    other: 'Something else'
};

const DAY = 24 * 60 * 60 * 1000;

function taskReason(g) {
    if (g.noTasks) return 'No tasks set up for this domain yet';
    if (g.quizLocked) return 'Quiz locked after 3 failed tries';
    if (g.tasksRejected) return 'Changes asked on a task; not resubmitted';
    if (g.tasksWaiting) return 'Waiting for the coordinator to review a task';
    if (g.videoUnfinished) return 'Video not finished (80% needed)';
    if (g.quizFailing) return 'Quiz not passed yet';
    return 'No task progress';
}

function reasonFor(step, g) {
    switch (step) {
        case 1: return 'Never signed in';
        case 2: return 'Signed in but never chose New Joiner or WhatsApp Joiner';
        case 3: return 'Documents not uploaded';
        case 4:
            if (g.docs === 'rejected') return 'Documents rejected' + (g.docsRejectedFor ? `: ${g.docsRejectedFor}` : '');
            if (g.docs === 'approved') return 'Documents approved; offer letter not sent yet';
            return 'Waiting for HR to check documents';
        case 5: return 'Never marked attendance';
        case 6: return g.noTasks ? 'No tasks set up for this domain yet' : 'Has not started Task Journey';
        case 10: return 'All tasks done; Letter of Completion not issued yet';
        default: return taskReason(g);
    }
}

/**
 * @param {object} g one intern's signals (see signalsFor)
 * @param {Date} [now]
 * @returns {{steps: number[], stuckAt: string, reason: string}}
 */
function progressOf(g, now = new Date()) {
    const done = [
        true,
        !!g.signedIn,
        !!g.joinerChosen,
        !!g.docs && g.docs !== 'not_uploaded',
        !!g.offerLetter,
        g.attendanceDays > 0,
        !!g.tasksStarted,
        !!g.weekDone,
        !!g.halfDone,
        !!g.allDone,
        !!g.loc
    ];
    const at = done.indexOf(false);
    if (at === -1) return { steps: done.map(Number), stuckAt: '', reason: '' };

    let reason = reasonFor(at, g);
    if (g.myTaskRejected && at >= 6 && !/^Changes asked/.test(reason)) reason += ' · Changes asked on a My Tasks submission';
    const idle = g.lastActivity ? Math.floor((now - new Date(g.lastActivity)) / DAY) : null;
    if (idle !== null && idle >= 14) reason = `No activity for ${idle} days · ${reason}`;
    return { steps: done.map(Number), stuckAt: STEPS[at], reason };
}

/** The intern's own answer, for the tracker: "Too busy (college, exams or work) · 12 Nov". */
function saidOf(stopReason) {
    if (!stopReason || !STOP_REASONS[stopReason.code]) return '';
    const when = stopReason.at ? new Date(stopReason.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '';
    return [STOP_REASONS[stopReason.code], stopReason.note, when].filter(Boolean).join(' · ');
}

/**
 * The records behind each step, for every student at once.
 *
 * @param {Array} students lean Student rows with _id and employeeId
 * @returns {Promise<Map<string, object>>} studentId → signals (without the
 *          task-week fields, which the tracker already works out)
 */
async function signalsFor(students, now = new Date()) {
    const StudentDocument = require('../models/new/StudentDocument');
    const StudentTaskProgress = require('../models/new/StudentTaskProgress');
    const DocumentHistory = require('../models/DocumentHistory');
    const Attendance = require('../models/Attendance');
    const Submission = require('../models/Submission');

    const ids = students.map((s) => s._id);
    const empIds = students.map((s) => s.employeeId).filter(Boolean);
    const whose = { $or: [{ studentId: { $in: ids } }, { employeeId: { $in: empIds } }] };
    const isTask = (status) => ({ $eq: ['$status', status] });

    const [docs, letters, atts, tasks, subs] = await Promise.all([
        StudentDocument.find({ studentId: { $in: ids } }).select('studentId uploadStatus offerLetterSentAt rejectionReason').lean(),
        // Offer letters are filed as "offer_letter" by HR and "offer" by the
        // automation; HR's dashboard counts both the same way.
        DocumentHistory.find({ revokedAt: null, $and: [whose, { $or: [{ documentKey: { $in: ['offer_letter', 'offer', 'loc'] } }, { documentType: /offer/i }] }] })
            .select('studentId employeeId documentKey').lean(),
        Attendance.aggregate([
            { $match: { employeeId: { $in: empIds }, status: 'Present' } },
            { $group: { _id: '$employeeId', days: { $sum: 1 } } }
        ]),
        StudentTaskProgress.aggregate([
            { $match: { studentId: { $in: ids } } },
            { $group: {
                _id: '$studentId',
                started: { $sum: { $cond: [{ $or: [{ $in: ['$status', ['in_progress', 'submitted', 'approved', 'rejected']] }, { $gt: ['$videoWatchedPercent', 0] }] }, 1, 0] } },
                locked: { $max: { $cond: [{ $gt: ['$quiz_locked_until', now] }, 1, 0] } },
                rejected: { $sum: { $cond: [isTask('rejected'), 1, 0] } },
                waiting: { $sum: { $cond: [isTask('submitted'), 1, 0] } },
                video: { $sum: { $cond: [{ $and: [isTask('in_progress'), { $lt: ['$videoWatchedPercent', 80] }] }, 1, 0] } },
                quiz: { $sum: { $cond: [{ $and: [{ $gt: ['$quiz_attempts', 0] }, { $ne: ['$status', 'approved'] }] }, 1, 0] } }
            } }
        ]),
        Submission.aggregate([
            { $match: { employeeId: { $in: empIds } } },
            { $sort: { submittedAt: -1 } },
            { $group: { _id: '$employeeId', status: { $first: '$status' } } }
        ])
    ]);

    const docOf = new Map(docs.map((d) => [String(d.studentId), d]));
    const has = { offer: new Set(), loc: new Set() };
    for (const l of letters) {
        const kind = l.documentKey === 'loc' ? 'loc' : 'offer';
        if (l.studentId) has[kind].add(String(l.studentId));
        if (l.employeeId) has[kind].add(l.employeeId);
    }
    const daysOf = new Map(atts.map((a) => [a._id, a.days]));
    const taskOf = new Map(tasks.map((t) => [String(t._id), t]));
    const lastSubOf = new Map(subs.map((s) => [s._id, s.status]));

    const out = new Map();
    for (const s of students) {
        const id = String(s._id);
        const d = docOf.get(id) || {};
        const t = taskOf.get(id) || {};
        const sent = (key) => has[key].has(id) || (!!s.employeeId && has[key].has(s.employeeId));
        out.set(id, {
            signedIn: !!s.lastActiveDate,
            joinerChosen: !!s.joinerTypeSelected,
            docs: d.uploadStatus || 'not_uploaded',
            docsRejectedFor: d.rejectionReason || '',
            offerLetter: !!d.offerLetterSentAt || sent('offer'),
            attendanceDays: daysOf.get(s.employeeId) || 0,
            tasksStarted: (t.started || 0) > 0,
            quizLocked: t.locked === 1,
            tasksRejected: (t.rejected || 0) > 0,
            tasksWaiting: (t.waiting || 0) > 0,
            videoUnfinished: (t.video || 0) > 0,
            quizFailing: (t.quiz || 0) > 0,
            myTaskRejected: lastSubOf.get(s.employeeId) === 'Rejected',
            loc: sent('loc')
        });
    }
    return out;
}

module.exports = { STEPS, STOP_REASONS, progressOf, saidOf, signalsFor };

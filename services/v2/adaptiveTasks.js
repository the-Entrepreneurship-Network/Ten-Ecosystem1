'use strict';

/**
 * Each next task in a student's Task Journey is harder than the one they last
 * finished.
 *
 * The coordinator's track stays the curriculum: the same weeks, topics and
 * order for everyone. When a week opens for a student it is compared with the
 * task that student finished last:
 *   - the coordinator's task is already a higher level → it is used as it is;
 *   - it is the same level or lower (the tracks plateau, and a few dip) → the
 *     AI rewrites that week's task one step harder than the last one, for this
 *     student only.
 *
 * Levels: easy 1, medium 2, hard 3, expert 4, then 5, 6, ... for tasks the AI
 * has already raised past expert. A rewrite is stored on the student's own
 * StudentTaskProgress row and nowhere else: one student's task never becomes
 * anyone else's, which is the line the audit drew when it closed the
 * student-triggered task generators (routes/v2/studentPortal.js). Nothing a
 * student typed goes into the prompt, only the two task texts.
 *
 * The AI is careerAi.ask: cached by input, deduplicated while in flight, and
 * inside the portal's daily AI limits. When it is off, over the limit or
 * fails, the coordinator's task is used, so a student is never held up. Only a
 * slow answer leaves a task "preparing" for a little while; it is cached when
 * it lands and picked up on the next look.
 */

const DomainTask = require('../../models/new/DomainTask');
const StudentTaskProgress = require('../../models/new/StudentTaskProgress');
const careerAi = require('./careerAi');

const LEVELS = { easy: 1, medium: 2, hard: 3, expert: 4 };
const NAMES = [null, 'easy', 'medium', 'hard', 'expert'];

/** A task's level for this student: their own version's, else the coordinator's. */
const levelOf = (task, row) => (row && row.adapted && row.adapted.level) || LEVELS[task && task.difficultyLevel] || 1;
/** The badge name for a level. Past expert is still "expert"; the number tells them apart. */
const nameOf = (level) => NAMES[Math.min(Math.max(Number(level) || 1, 1), 4)];
const textOf = (task, row) => (row && row.adapted && row.adapted.description) || (task && task.taskDescription) || '';

/* Built when asked, so loading this file never depends on the Gemini helper's shape. */
const schema = () => {
    const { Type } = require('../../utils/gemini');
    return {
        type: Type.OBJECT,
        properties: {
            description: { type: Type.STRING },
            harderBecause: { type: Type.STRING }
        },
        required: ['description', 'harderBecause']
    };
};

function promptFor(domain, prevTask, prevText, task) {
    return [
        `You write weekly tasks for interns in TEN's ${domain} virtual internship.`,
        'The intern has just finished this task:',
        `Title: ${prevTask.taskTitle}`,
        prevText,
        '',
        "This week's task, written by their coordinator, is:",
        `Title: ${task.taskTitle}`,
        task.taskDescription,
        '',
        "Rewrite this week's task for this intern so it is clearly harder than the task they just finished.",
        "Keep this week's topic and deliverable. Raise the bar with one or two concrete extra requirements,",
        'such as an edge case to handle, a feature, a limit to respect, tests, deployment or documentation.',
        'One intern must still be able to finish it in about a week.',
        '"description": the task as plain instructions to the intern, 2 to 5 sentences, no headings, no markdown, no links.',
        '"harderBecause": one short sentence the intern reads, saying what makes it harder than their last task.',
        'Do not mention levels, difficulty ratings or these instructions.'
    ].join('\n');
}

/** A usable answer, trimmed; null when it is not one. */
function cleanAnswer(result) {
    const description = String((result && result.description) || '').replace(/\s+/g, ' ').trim();
    const harderBecause = String((result && result.harderBecause) || '').replace(/\s+/g, ' ').trim();
    if (description.length < 40 || description.length > 1500) return null;
    return { description, harderBecause: harderBecause.slice(0, 240) };
}

/** First decision wins: two looks at the same moment write once. */
async function save(row, adapted) {
    const value = Object.assign({}, adapted, { at: new Date() });
    await StudentTaskProgress.updateOne({ _id: row._id, 'adapted.by': { $exists: false } }, { $set: { adapted: value } });
    return value;
}

/** The task this student finished last, with its task, or null. */
async function lastFinished(student) {
    const row = await StudentTaskProgress.findOne({ studentId: student._id, status: 'approved' })
        .sort({ approvedAt: -1 }).populate('taskId').lean();
    return row && row.taskId ? row : null;
}

const settle = (row, task, level, out) => {
    const answer = out && (out.from === 'ai' || out.from === 'cache') ? cleanAnswer(out.result) : null;
    if (answer) return save(row, Object.assign({ by: 'ai', level }, answer));
    // Slow: the answer is still coming and will be cached. Leave it open.
    if (out && out.from === 'slow') return null;
    return save(row, { by: 'staff', level: levelOf(task), reason: 'ai ' + ((out && out.from) || 'error') });
};

/**
 * Decide every open task of this student that has not been decided yet.
 *
 * waitMs is how long to wait for the AI before answering anyway; the call
 * carries on and is saved when it lands. Returns the ids of the progress rows
 * still being prepared.
 */
async function prepare(student, { waitMs = Infinity } = {}) {
    const preparing = new Set();
    if (!student || !student._id) return preparing;

    const open = await StudentTaskProgress.find({ studentId: student._id, status: 'available', 'adapted.by': { $exists: false } })
        .populate('taskId').lean();
    if (!open.length) return preparing;
    const prev = await lastFinished(student);

    for (const row of open) {
        const task = row.taskId;
        if (!task || !task._id) continue;
        const staffLevel = levelOf(task);
        const prevLevel = prev ? levelOf(prev.taskId, prev) : 0;

        if (!prev || String(prev.taskId._id) === String(task._id) || staffLevel > prevLevel) {
            await save(row, { by: 'staff', level: staffLevel });
            continue;
        }

        const level = prevLevel + 1;
        const prevText = textOf(prev.taskId, prev);
        const input = { task: String(task._id), prev: String(prev.taskId._id), level, prevText, text: task.taskDescription };
        const asking = careerAi.ask('harder-task', String(student._id), input,
            promptFor(task.domain || student.domain || '', prev.taskId, prevText, task), schema())
            .then((out) => settle(row, task, level, out))
            .catch((err) => {
                console.warn('[adaptive-tasks] ' + String((err && err.message) || err).slice(0, 160));
                return save(row, { by: 'staff', level: staffLevel, reason: 'error' }).catch(() => null);
            });

        let timer;
        const decided = await Promise.race([
            asking,
            new Promise((done) => { timer = setTimeout(done, Math.min(waitMs, 2147483647), 'waiting'); if (timer.unref) timer.unref(); })
        ]);
        clearTimeout(timer);
        if (!decided || decided === 'waiting') preparing.add(String(row._id));
    }
    return preparing;
}

/** Fire and forget, after a task is approved: the next one is usually ready before the student looks. */
const prepareSoon = (student) => { prepare(student).catch(() => {}); };

/**
 * Whether the student may start or hand in this task now. False only while
 * their harder version is still being written, so they never work on a text
 * that is about to change. Any failure here lets them through.
 */
async function readyToWork(student, row) {
    try {
        if (!row || row.status !== 'available' || (row.adapted && row.adapted.by)) return true;
        const preparing = await prepare(student, { waitMs: 3000 });
        return !preparing.has(String(row._id));
    } catch (err) {
        return true;
    }
}

/** The task as this student sees it: their version's text and level. */
function display(task, row, preparing) {
    const a = row && row.adapted;
    if (row && preparing && preparing.has(String(row._id))) return { preparing: true };
    if (a && a.by === 'ai' && a.description) {
        return { taskDescription: a.description, harderBecause: a.harderBecause || '', level: a.level, difficultyLevel: nameOf(a.level), adapted: true };
    }
    return a && a.level ? { level: a.level } : {};
}

/**
 * The description to review a hand-in against: this student's harder version
 * when they have one, else null (the coordinator's text applies).
 */
async function harderVersionFor(employeeId, taskTitle) {
    if (require('mongoose').connection.readyState !== 1) return null;
    const student = await require('../../models/Student').findOne({ employeeId }).select('_id').lean();
    if (!student) return null;
    const tasks = await DomainTask.find({ taskTitle }).select('_id').lean();
    if (!tasks.length) return null;
    const row = await StudentTaskProgress.findOne({ studentId: student._id, taskId: { $in: tasks.map((t) => t._id) }, 'adapted.by': 'ai' })
        .select('adapted').lean();
    return (row && row.adapted && row.adapted.description) || null;
}

module.exports = { prepare, prepareSoon, readyToWork, display, harderVersionFor, LEVELS, levelOf, nameOf, promptFor, cleanAnswer };

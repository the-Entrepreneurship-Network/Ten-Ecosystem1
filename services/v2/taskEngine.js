// NEW FEATURE: Sequential Task Unlock Engine
"use strict";

const DomainTask           = require("../../models/new/DomainTask");
const StudentTaskProgress  = require("../../models/new/StudentTaskProgress");
const coinService          = require("./coinService");
const adaptive             = require("./adaptiveTasks");

// Tenure parsing is shared — see utils/tenure.js. This was one of six
// independent copies of the mapping, and they disagreed with each other.
const { toDurationType, stepWord } = require("../../utils/tenure");
const { studentDomains }   = require("../../utils/attendanceDomain");

function tenureToDurationType(tenure) {
    return toDurationType(tenure);
}

/**
 * The duration the STUDENT is enrolled on.
 *
 * `v2DurationType` is what they picked in the Task Journey popup, but it was
 * previously written with no cross-check against Student.tenure — so a student
 * on the paid 1-Month track could select "6months" in the popup and be assigned
 * the full six-month task set. The registered tenure wins when the two disagree.
 */
function resolveStudentDuration(student) {
    if (!student) return toDurationType(null);
    const fromTenure = student.tenure ? toDurationType(student.tenure) : null;
    if (fromTenure) return fromTenure;
    return toDurationType(student.v2DurationType);
}

/** The course whose lessons this student has: some domains share another's. */
function courseOf({ domain }) {
    if (domain === "HR") return "HR Management";
    if (domain === "Business Development") return "Business Analyst";
    if (domain === "Space Intern") return "Space Research";
    if (domain === "Artificial Intelligence" || domain === "AI") return "Data Science";
    if (domain === "Finance" || domain === "Finance and Accounts" || domain === "Finance & Accounts") return "Venture Capital";
    return domain;
}

/**
 * What 1 Week and 15 Days were until they got lessons of their own: the first
 * one or two of the 1 Month plan. Students from before that still have these.
 */
const LEGACY_SHORT_WEEKS = { "1week": [1], "15days": [1, 2] };

/** When this student registered. No date, or no student at all, counts as now. */
function registeredAt(student) {
    const { createdAt, _id } = student || {};
    return new Date(createdAt || (_id && _id.getTimestamp && _id.getTimestamp()) || Date.now());
}

/**
 * The lessons among these that are this student's.
 *
 * One added to a plan later (DomainTask.forStudentsFrom) is only for students
 * who registered after that. The completion letter needs every lesson finished,
 * so a plan that grew under a student would take the letter from somebody who
 * had already earned it.
 */
const lessonsFor = (student, lessons) =>
    lessons.filter(t => !t.forStudentsFrom || registeredAt(student) >= t.forStudentsFrom);

/**
 * The lessons of a plan, in order, as this student has them. THE only place
 * that decides this: what is given out, what the Task Journey shows and what
 * the assistant says all ask here.
 *
 * @param {string} domain
 * @param {string} durationType  a key of TENURE_DAYS
 * @param {object} [student]     without one: a student who registers today
 */
async function tasksForTrack(domain, durationType, student) {
    // Ordered after .lean() rather than with .sort() on the query, for callers
    // that mock DomainTask.find as a plain array.
    const byWeek = (a, b) => (a.weekNumber - b.weekNumber)
        || String(a._id).localeCompare(String(b._id));
    const find = async (query) =>
        lessonsFor(student, await DomainTask.find(Object.assign({ domain }, query)).lean()).sort(byWeek);

    const tasks = await find({ durationType });
    if (tasks.length || !LEGACY_SHORT_WEEKS[durationType]) return tasks;
    return find({ durationType: "1month", weekNumber: { $in: LEGACY_SHORT_WEEKS[durationType] } });
}

/**
 * The exact set of tasks a student is entitled to right now.
 *
 * Split out of assignTasksForStudent so resyncTasksForStudent can ask the same
 * question — "what SHOULD this student have?" — without duplicating the domain
 * aliasing and the plan rule, which is precisely the kind of second copy that
 * let the five tenure tables drift apart.
 */
async function resolveTaskScope(student) {
    const domain = courseOf(student);

    const durationType = resolveStudentDuration(student);
    if (!domain || !durationType) return { domain: null, durationType, tasks: [] };

    return { domain, durationType, tasks: await tasksForTrack(domain, durationType, student) };
}

/**
 * Assign all tasks for a student's domain + durationType.
 * Week 1 tasks → available, all other weeks → locked.
 * Idempotent — safe to call multiple times.
 */
async function assignTasksForStudent(student) {
    const { domain, durationType, tasks: allTasks } = await resolveTaskScope(student);
    if (!domain || !durationType) return { assigned: 0 };
    if (!allTasks.length) return { assigned: 0 };

    const ops = allTasks.map(task => ({
        updateOne: {
            filter: { studentId: student._id, taskId: task._id },
            update: {
                $setOnInsert: {
                    studentId:  student._id,
                    taskId:     task._id,
                    status:     task.weekNumber === 1 ? "available" : "locked",
                    coinsAwarded: 0,
                    videoWatchedPercent: 0
                }
            },
            upsert: true
        }
    }));

    const result = await StudentTaskProgress.bulkWrite(ops);

    const week1Tasks = allTasks.filter(t => t.weekNumber === 1).map(t => t._id);
    await StudentTaskProgress.updateMany(
        { studentId: student._id, taskId: { $in: week1Tasks }, status: "locked" },
        { $set: { status: "available" } }
    );

    return { assigned: result.upsertedCount, total: allTasks.length };
}

/**
 * Bring an existing student's task journey back in line with their record.
 *
 * assignTasksForStudent is upsert-only ($setOnInsert), which is right when a
 * student is first enrolled but wrong when HR later edits them. Extending a
 * tenure from 1 Month to 3 Months left the extra weeks unassigned, and
 * shortening it — or moving the student to another domain — left the old
 * weeks in place forever. The Task Journey therefore kept showing the tenure
 * the student *used* to be on, which is the mismatch HR reported.
 *
 * Two rules govern removal, because a resync must never destroy real work:
 *   - a row the student has not touched (still locked/available, nothing
 *     submitted, no coins, no quiz attempt) is safe to drop;
 *   - anything else is kept and reported, so a shortened tenure never deletes
 *     an approved submission or the coins that came with it.
 *
 * Returns { added, removed, preserved, inScope } so the caller can tell the
 * person who made the edit what actually happened.
 */
async function resyncTasksForStudent(student) {
    const empty = { added: 0, removed: 0, preserved: 0, inScope: 0 };
    if (!student || !student._id) return empty;

    const { domain, durationType, tasks } = await resolveTaskScope(student);
    if (!domain || !durationType) return empty;

    // No task catalogue for this domain/duration yet. Removing the student's
    // existing rows here would empty their journey on the strength of missing
    // seed data, so leave everything alone.
    if (!tasks.length) return empty;

    let { assigned } = await assignTasksForStudent(student);
    const inScopeIds = tasks.map(t => String(t._id));

    // A student of two domains switches between them, so the lessons of the
    // other one are theirs too. Those are given out when they first open it.
    for (const name of studentDomains(student).slice(1)) {
        const { _id, createdAt, tenure, v2DurationType } = student;
        const other = { _id, createdAt, tenure, v2DurationType, domain: name };
        if (!(await journeyOf(other)).rows.length) continue;
        assigned += (await assignTasksForStudent(other)).assigned;
        inScopeIds.push(...(await resolveTaskScope(other)).tasks.map(t => String(t._id)));
    }

    const existing = await StudentTaskProgress.find({ studentId: student._id }).lean();
    const outOfScope = existing.filter(p => !inScopeIds.includes(String(p.taskId)));

    const untouched = outOfScope.filter(p =>
        (p.status === "locked" || p.status === "available") &&
        !p.submissionUrl &&
        !p.coinsAwarded &&
        !p.quiz_attempts
    );

    if (untouched.length) {
        await StudentTaskProgress.deleteMany({ _id: { $in: untouched.map(p => p._id) } });
    }

    return {
        added:     assigned || 0,
        removed:   untouched.length,
        preserved: outOfScope.length - untouched.length,
        inScope:   tasks.length
    };
}

/**
 * Unlock the next week's tasks after all of the current week's tasks are approved.
 * Called after a task is marked approved.
 * Returns { unlocked: number }
 */
async function tryUnlockNextWeek(student, approvedTaskId) {
    const approvedTaskDoc = await DomainTask.findById(approvedTaskId).lean();
    if (!approvedTaskDoc) return { unlocked: 0 };

    const { domain, durationType, weekNumber: currentWeek } = approvedTaskDoc;

    // The student's duration comes from the STUDENT. It used to be re-derived
    // from the assigned task's durationType — which is "1month" for a 1week or
    // 15days student, because those values are remapped at assignment time. The
    // two guards below could therefore never fire for exactly the students they
    // exist to cap, and week 3+ unlocked for a 15-days student.
    const studentDuration = resolveStudentDuration(student);
    if (studentDuration !== durationType) {
        // The task belongs to a track this student is not on. Nothing to unlock.
        return { unlocked: 0 };
    }

    // All tasks in the current week for this student
    const currentWeekTasks = await DomainTask.find({ domain, durationType, weekNumber: currentWeek }).lean();
    const currentWeekIds   = currentWeekTasks.map(t => t._id);

    // Check if all tasks in this week are approved for the student
    const approvedCount = await StudentTaskProgress.countDocuments({
        studentId: student._id,
        taskId:    { $in: currentWeekIds },
        status:    "approved"
    });

    if (approvedCount < currentWeekIds.length) return { unlocked: 0 };

    // Unlock next week
    const nextWeekTasks = await DomainTask.find({ domain, durationType, weekNumber: currentWeek + 1 }).lean();
    if (!nextWeekTasks.length) return { unlocked: 0 };

    const nextWeekIds = nextWeekTasks.map(t => t._id);
    const res = await StudentTaskProgress.updateMany(
        { studentId: student._id, taskId: { $in: nextWeekIds }, status: "locked" },
        { $set: { status: "available" } }
    );

    // Award week-completion bonus, and start making the new week's task
    // harder than this one, so it is ready before the student looks.
    if (res.modifiedCount > 0) {
        await coinService.awardCoins(student._id, "WEEK_COMPLETE", currentWeek);
        adaptive.prepareSoon(student);
    }

    return { unlocked: res.modifiedCount, weekCompleted: currentWeek };
}

/**
 * The coin key for a task's approval award: one per student per task, whichever
 * path approves it (this file, or the quiz in services/v2/quizEngine.js).
 */
const taskApprovalRefKey = (taskId) => "task-approved:" + String(taskId);

/**
 * Approve a task: update StudentTaskProgress → approved, award coins, try unlock next week.
 *
 * The coins are paid once per task. Only a row that is approved right now was
 * refused, so a task sent back and approved again paid its coins (and, when it
 * was the only approved one, the first-task bonus) every time.
 */
async function approveTask(student, progressId, coordinatorId, feedback) {
    const progress = await StudentTaskProgress.findById(progressId).populate("taskId");
    if (!progress) return { error: "not_found" };
    if (progress.studentId.toString() !== student._id.toString()) return { error: "forbidden" };
    if (progress.status === "approved") return { error: "already_approved" };

    const task       = progress.taskId;
    const coinReward = task ? task.coinReward || 10 : 10;

    // First check if this is the student's first ever approved task
    const priorApprovals = await StudentTaskProgress.countDocuments({ studentId: student._id, status: "approved" });
    const isFirst        = priorApprovals === 0;

    progress.status      = "approved";
    progress.approvedAt  = new Date();
    progress.approvedBy  = coordinatorId || null;
    progress.coordinatorFeedback = feedback || "";
    progress.coinsAwarded = coinReward;
    await progress.save();

    // Award task coins, once for this task
    const paid = await coinService.awardCoins(student._id, "TASK_APPROVED", coinReward,
        { refKey: taskApprovalRefKey((task && task._id) || progress._id) });

    // First-task bonus, once
    if (isFirst) await coinService.awardCoins(student._id, "TASK_FIRST", undefined, { refKey: "task-first" });

    // Try to unlock next week
    const unlock = await tryUnlockNextWeek(student, progress.taskId._id || progress.taskId);

    return { approved: true, coinsAwarded: (paid && paid.awarded) || 0, unlock };
}

/**
 * Which lessons are on the student's Task Journey: the course of the domain
 * they are in now, the plan, and the rows they have there. Rows left from
 * another domain, or from a plan HR has changed since, are not among them.
 */
async function journeyOf(student) {
    const domain = courseOf(student);

    const domainTasks = await DomainTask.find({ domain }).select("_id durationType").lean();
    const taskIds = domainTasks.map(t => t._id);
    const planOf = new Map(domainTasks.map(t => [String(t._id), t.durationType]));
    const rows = await StudentTaskProgress.find({ studentId: student._id, taskId: { $in: taskIds } }).select("taskId status coordinatorFeedback approvedAt").lean();
    const held = rows.map(p => planOf.get(String(p.taskId)));

    // The student's own plan, unless every lesson they hold is from another one.
    const own = resolveStudentDuration(student);
    const track = !held.length || held.includes(own) ? own : held[0];

    return { domain, taskIds, own, track, rows: rows.filter(p => planOf.get(String(p.taskId)) === track) };
}

/**
 * How many lessons the student has on their Task Journey, and how many are
 * approved. The letters go by this, so it has to be what the student sees.
 */
async function lessonCounts(student) {
    const journey = await journeyOf(student);
    // No course goes by the name on this record: all they have, then.
    const rows = journey.taskIds.length ? journey.rows
        : await StudentTaskProgress.find({ studentId: student._id }).select("status").lean();
    return { total: rows.length, approved: rows.filter(p => p.status === "approved").length };
}

/**
 * Get all tasks for a student, grouped by week, with their status.
 */
async function getStudentTasks(student) {
    const { domain, taskIds, own, track } = await journeyOf(student);
    // 1 Week and 15 Days students from before those plans had lessons of their
    // own: the first of the 1 Month plan are theirs, the rest of it is not.
    const borrowed = track === "1month" && !!LEGACY_SHORT_WEEKS[own];
    const durationType = borrowed ? own : track;

    if (!domain) return { weeks: [], domain, durationType };

    // Each open task harder than the one finished last (adaptiveTasks.js),
    // decided before the rows are read so the student sees their version. A
    // failure there must never cost the student their journey.
    let preparing = new Set();
    try {
        preparing = await adaptive.prepare(student, { waitMs: 1500 });
    } catch (err) {
        console.warn("[adaptive-tasks] " + String((err && err.message) || err).slice(0, 160));
    }

    // Same rule as assignment, from the same function — see tasksForTrack.
    const [planTasks, progressList] = await Promise.all([
        tasksForTrack(domain, track, student),
        StudentTaskProgress.find({ studentId: student._id, taskId: { $in: taskIds } }).lean()
    ]);

    const progressMap = {};
    for (const p of progressList) progressMap[p.taskId.toString()] = p;
    const allTasks = borrowed ? planTasks.filter(t => progressMap[t._id.toString()]) : planTasks;

    const weekMap = {};
    for (const task of allTasks) {
        const w = task.weekNumber;
        if (!weekMap[w]) weekMap[w] = { week: w, tasks: [], allApproved: false };
        const prog = progressMap[task._id.toString()];
        weekMap[w].tasks.push(Object.assign({
            _id:             task._id,
            taskTitle:       task.taskTitle,
            taskDescription: task.taskDescription,
            videoUrl:        task.videoUrl,
            coinReward:      task.coinReward,
            difficultyLevel: task.difficultyLevel,
            progressId:      prog ? prog._id : null,
            status:          prog ? prog.status : "locked",
            submissionUrl:   prog ? prog.submissionUrl : null,
            submissionNotes: prog ? prog.submissionNotes : null,
            coordinatorFeedback: prog ? prog.coordinatorFeedback : null,
            videoWatchedPercent: prog ? prog.videoWatchedPercent : 0,
            coinsAwarded:    prog ? prog.coinsAwarded : 0,
            submittedAt:     prog ? prog.submittedAt : null,
            approvedAt:      prog ? prog.approvedAt : null
        }, adaptive.display(task, prog, preparing)));
    }

    const weeks = Object.values(weekMap).map(w => {
        w.allApproved = w.tasks.every(t => t.status === "approved");
        w.anyAvailable = w.tasks.some(t => ["available","in_progress"].includes(t.status));
        w.completedCount = w.tasks.filter(t => t.status === "approved").length;
        w.totalCount = w.tasks.length;
        return w;
    });

    // Self-heal a stuck journey.
    //
    // Unlocking used to happen only at the moment a task was approved, and the
    // quiz path — how most students actually finish — did not do it. Students
    // were left looking at "Week 1: APPROVED" above "Complete Week 1 to
    // unlock", with no action available to them and no way to report it except
    // a screenshot.
    //
    // Repairing on read fixes everyone already stuck without a migration, and
    // costs one write only in the rare case where a week is finished and the
    // next is still shut.
    weeks.sort((a, b) => a.week - b.week);
    const stuck = [];
    for (let i = 0; i < weeks.length - 1; i++) {
        const next = weeks[i + 1];
        if (weeks[i].allApproved && next.totalCount && !next.anyAvailable && !next.allApproved) {
            stuck.push(next);
        }
    }
    if (stuck.length) {
        const ids = stuck.flatMap(w => w.tasks.filter(t => t.status === "locked").map(t => t._id));
        if (ids.length) {
            await StudentTaskProgress.updateMany(
                { studentId: student._id, taskId: { $in: ids }, status: "locked" },
                { $set: { status: "available" } }
            );
            for (const w of stuck) {
                w.tasks.forEach(t => { if (t.status === "locked") t.status = "available"; });
                w.anyAvailable = true;
            }
            // Decide the opened week's version now, as above, so the student
            // is not shown a text that is about to be replaced.
            try {
                const nowPreparing = await adaptive.prepare(student, { waitMs: 1500 });
                const rows = await StudentTaskProgress.find({ studentId: student._id, taskId: { $in: ids } }).lean();
                for (const w of stuck) {
                    w.tasks.forEach(t => Object.assign(t, adaptive.display(t, rows.find(r => String(r.taskId) === String(t._id)), nowPreparing)));
                }
            } catch (err) {
                console.warn("[adaptive-tasks] " + String((err && err.message) || err).slice(0, 160));
            }
        }
    }

    return { weeks, domain, durationType, step: stepWord(weeks.length, durationType) };
}

/**
 * The student's own lesson that a hand-in names by its title, if it is open to
 * them: never a locked one, and one still to be approved first.
 *
 * Several plans of a course have a lesson with the same title, so the title
 * alone can find another plan's.
 */
async function openLessonNamed(student, title) {
    const named = await DomainTask.find({ domain: courseOf(student), taskTitle: title }).select("_id").lean();
    const rows = await StudentTaskProgress.find({
        studentId: student._id,
        taskId: { $in: named.map(t => t._id) },
        status: { $ne: "locked" }
    });
    return rows.find(p => p.status !== "approved") || rows[0] || null;
}

module.exports = { assignTasksForStudent, resyncTasksForStudent, resolveTaskScope, tasksForTrack, lessonsFor, openLessonNamed, tryUnlockNextWeek, approveTask, taskApprovalRefKey, getStudentTasks, journeyOf, lessonCounts, tenureToDurationType, resolveStudentDuration };

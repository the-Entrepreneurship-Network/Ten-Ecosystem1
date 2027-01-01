"use strict";

/**
 * One place that answers: when a student's record changes, what else has to
 * change with it?
 *
 * A Student document carries several fields that other parts of the product
 * *derive* state from rather than read directly:
 *
 *   tenure               → v2DurationType, internshipEndDate, how many weeks of
 *                          tasks the Task Journey shows, the attendance day
 *                          target, and what the offer letter claims
 *   domain, domains      → which DomainTask set is assigned, which chat room
 *                          the student belongs to, which coordinator sees them,
 *                          and the domain leaderboard. `domains` is the list
 *                          the student's own pages show, `domain` the one of it
 *                          they are in now
 *   joiningDate /
 *   internshipStartDate  → internshipEndDate and every attendance calculation;
 *                          a new internshipStartDate takes joiningDate with it
 *
 *   name, email,
 *   whatsapp             → the same three on their account, their sign-up form
 *                          and their mentor bookings (services/personDetails.js)
 *
 * Before this module, each write path decided for itself how much of that to
 * update. The admin panel did it thoroughly; the HR portal's PUT /students/:id
 * wrote `tenure` alone. So HR extending a student from 1 Month to 3 Months
 * changed the record and nothing else: the Task Journey kept showing four
 * weeks, because task rows are assigned once and never revisited.
 *
 * Every write path now calls propagateStudentChange() after saving. Adding a
 * new field with downstream meaning means adding it here once, rather than
 * remembering to update each caller — see docs/data-propagation.md.
 *
 * Nothing in here is allowed to throw into the caller's response path: a
 * failed notification must not turn a successful save into a 500. Failures are
 * logged and reported in the returned `warnings` array.
 */

const Student   = require("../models/Student");
const Attendance = require("../models/Attendance");
const AuditLog  = require("../models/AuditLog");
const { recomputeAndSaveAttendance } = require("../utils/attendanceUtils");
const taskEngine = require("./v2/taskEngine");
const certFile  = require("./certificateFile");
const { normalizeTenure, getTenureLabel, getInternshipEndDate } = require("../utils/tenure");
const { normalizeDomain } = require("../config/domains");
const { carryFromInternship } = require("./personDetails");

/** Fields whose change has consequences elsewhere in the product. */
const COUPLED_FIELDS = ["tenure", "domain", "domains", "joiningDate", "internshipStartDate"];

function sameValue(a, b) {
  if (a instanceof Date || b instanceof Date) {
    const ta = a ? new Date(a).getTime() : null;
    const tb = b ? new Date(b).getTime() : null;
    return ta === tb;
  }
  return String(a == null ? "" : a) === String(b == null ? "" : b);
}

/**
 * Canonicalise a patch before it is written.
 *
 * Both HR and admin edit the same fields, and both used to accept whatever
 * string was typed. "3 months", "3 Month" and "3 Months" are the same tenure to
 * a human and three different values to `TENURE_DAYS`, which is how a student
 * ends up with a tenure no lookup table recognises. Normalising at the door
 * means the stored value always round-trips.
 *
 * Returns { patch, error } — `error` is a human-readable message when a value
 * cannot be recognised, so the caller can 400 with something useful.
 */
/**
 * The half of normalisation that needs no database.
 *
 * Kept separate so a caller can reject "2 Months" or a misspelled domain
 * before it loads anything — a validation failure should not depend on the
 * database being reachable, and returning 500 for a value we already know is
 * invalid tells the person at the keyboard nothing useful.
 */
function validateCoreValues(patch) {
  const out = { ...patch };

  // One college in two fields: letters and pages print collegeName, the admin
  // portal sends college alone.
  if (out.college !== undefined || out.collegeName !== undefined) {
    out.college = out.collegeName = String(out.collegeName || out.college || "").trim();
  }

  if (out.domain !== undefined) {
    const canonical = normalizeDomain(out.domain);
    if (!canonical) {
      return { values: null, error: `Unknown domain: "${out.domain}". Pick one of the listed domains.` };
    }
    out.domain = canonical;
  }

  // "" is no second domain. HR picks one from the same list, so a name that is
  // not on it can only be the student's own, from an older record: they keep it.
  if (out.secondDomain) out.secondDomain = normalizeDomain(out.secondDomain) || undefined;

  if (out.tenure !== undefined) {
    const durationType = normalizeTenure(out.tenure);
    if (!durationType) {
      return { values: null, error: `Unknown tenure: "${out.tenure}". Use 1 Week, 15 Days, 1 Month, 45 Days, 3 Months or 6 Months.` };
    }
    out.tenure = getTenureLabel(durationType);
    // The Task Journey reads durationType. Writing tenure without it is what
    // let the two drift apart.
    out.v2DurationType = durationType;
  }

  return { values: out, error: null };
}

/**
 * The student's list of domains after an edit, or null when it stays as it is.
 *
 * Their dashboard shows this list. The edit used to move `domain` alone, so a
 * student HR had moved went on seeing the old domain, and a second one could
 * not be taken away.
 *
 * @param {string} domain    the one they are in after the edit
 * @param {string} [second]  their other one, "" for none. Not given (the admin
 *                           portal does not ask): they keep the one they have
 * @param {object} student   as on file
 */
function domainsAfter(domain, second, student) {
  const had = [...((student && student.domains) || [])];
  if (second === undefined && had.length > 1) {
    // Moved to that other one, they keep the one they were in.
    second = had.filter((d) => d !== domain && d !== student.domain).pop() || student.domain;
  }
  const list = [...new Set([domain, second])].filter(Boolean);
  if (list.length === had.length && list.every((d) => had.includes(d))) return null;
  // Without a list (an older account, or one of two linked ones) their pages
  // go by `domain` and `linkedDomains`.
  return had.length || list.length > 1 ? list : null;
}

function normalizeCorePatch(patch, existing) {
  const { values, error } = validateCoreValues(patch);
  if (error) return { patch: null, error };
  const { secondDomain, ...out } = values;

  if (out.domain !== undefined || secondDomain !== undefined) {
    const list = domainsAfter(out.domain || (existing && existing.domain), secondDomain, existing);
    if (list) out.domains = list;
  }

  // Attendance, performance and the day the internship is over count from
  // joiningDate. The admin portal moved internshipStartDate alone, so a student
  // given a fresh start kept every missed day of the old one. joiningDate never
  // goes to before the account: a WhatsApp joiner is credited for those days,
  // and nobody else could have marked them.
  if (out.internshipStartDate) {
    const start = new Date(out.internshipStartDate);
    if (Number.isNaN(start.getTime())) return { patch: null, error: "That start date is not a date." };
    out.internshipStartDate = start;
    if (out.joiningDate === undefined) {
      const made = new Date((existing && existing.createdAt) || 0);
      out.joiningDate = new Date(Math.max(start, made)).toISOString().slice(0, 10);
    }
  }

  // Whenever the tenure or the start date moves, the end date follows.
  const tenureMoved = out.tenure !== undefined;
  const startMoved  = out.joiningDate !== undefined || out.internshipStartDate !== undefined;
  if (tenureMoved || startMoved) {
    const effectiveTenure = out.tenure !== undefined ? out.tenure : (existing && existing.tenure);
    const effectiveStart  = out.internshipStartDate || out.joiningDate
      || (existing && (existing.internshipStartDate || existing.joiningDate || existing.createdAt));
    if (effectiveTenure && effectiveStart) {
      const end = getInternshipEndDate(effectiveStart, effectiveTenure);
      if (end) out.internshipEndDate = end;
    }
  }

  return { patch: out, error: null };
}

/**
 * Apply every downstream consequence of a change that has already been saved.
 *
 * @param {object}  opts
 * @param {object}  opts.student  the student AFTER the write
 * @param {object}  opts.before   a snapshot of the coupled fields BEFORE it
 * @param {string}  opts.actor    who made the change, for the audit trail
 * @param {boolean} opts.notify   send the student a notification (default true)
 */
async function propagateStudentChange({ student, before = {}, actor = "system", notify = true }) {
  const report = {
    changed: [],
    tasks: null,
    offerLetterStale: false,
    notified: false,
    warnings: []
  };

  if (!student) return report;

  for (const field of COUPLED_FIELDS) {
    if (before[field] !== undefined && !sameValue(before[field], student[field])) {
      report.changed.push(field);
    }
  }
  if (!report.changed.length) return report;

  const tenureChanged = report.changed.includes("tenure");
  const domainChanged = report.changed.includes("domain");
  const domainsChanged = report.changed.includes("domains");

  // 1. The Task Journey. This is the one HR reported: the record said 3 Months
  //    and the journey still showed the 1-Month set.
  if (tenureChanged || domainChanged || domainsChanged) {
    try {
      report.tasks = await taskEngine.resyncTasksForStudent(student);
    } catch (err) {
      report.warnings.push(`Task journey could not be resynced: ${err.message}`);
      console.error("[propagation] task resync failed:", err.message);
    }
  }

  // 2. The attendance figure stored on the student, which HR's lists show. It
  //    is counted from the start date, up to the end of the plan.
  if (student.employeeId && report.changed.some((field) => !field.startsWith("domain"))) {
    await recomputeAndSaveAttendance(Student, Attendance, student.employeeId);
  }

  // 3. An already-issued offer letter states the old domain/tenure in its PDF.
  //    Nothing can rewrite a generated PDF in place, so surface it instead of
  //    letting the record and the document quietly disagree.
  if (tenureChanged || domainChanged) {
    report.offerLetterStale = certFile.isIssued(student, 'OFFER');
  }

  // 4. Tell the student. A tenure or domain change alters what they owe and
  //    what they see; finding out by noticing new weeks appear is not good
  //    enough.
  if (notify && student.employeeId) {
    try {
      await notifyStudent(student, report, actor);
      report.notified = true;
    } catch (err) {
      report.warnings.push(`Student notification failed: ${err.message}`);
      console.error("[propagation] notify failed:", err.message);
    }
  }

  return report;
}

async function notifyStudent(student, report, actor) {
  // Required lazily: server.js defines broadcastNotification and requiring it
  // at module load would create a cycle back through server.js.
  const Notification = require("../models/Notification");
  const { broadcastNotification } = require("../utils/sseHub");

  const parts = [];
  if (report.changed.includes("tenure")) parts.push(`your internship duration is now ${student.tenure}`);
  if (report.changed.includes("domain")) parts.push(`your domain is now ${student.domain}`);
  if (report.changed.includes("domains")) {
    const second = student.domains.find((d) => d !== student.domain);
    if (second) parts.push(`your second domain is ${second}`);
    else if (!report.changed.includes("domain")) parts.push(`your only domain is now ${student.domain}`);
  }
  if (report.changed.includes("joiningDate") || report.changed.includes("internshipStartDate")) {
    parts.push("your internship start date was updated");
  }
  if (!parts.length) return;

  let message = `Your internship record was updated — ${parts.join(", ")}.`;
  if (report.tasks && report.tasks.added) {
    message += ` ${report.tasks.added} new task${report.tasks.added === 1 ? "" : "s"} ${report.tasks.added === 1 ? "is" : "are"} now in your Task Journey.`;
  }
  if (report.tasks && report.tasks.removed) {
    message += ` ${report.tasks.removed} task${report.tasks.removed === 1 ? "" : "s"} no longer in your plan ${report.tasks.removed === 1 ? "was" : "were"} removed.`;
  }

  const notif = new Notification({
    title: "Internship details updated",
    message,
    type: "info",
    from: actor || "TEN",
    targetType: "student",
    targetEmployeeId: student.employeeId,
    targetDomain: student.domain
  });
  await notif.save();
  broadcastNotification(student.domain, student.employeeId, notif);
}

/**
 * Convenience wrapper for the common shape: snapshot, write, propagate.
 *
 * Callers that already hold the student document can use the two functions
 * directly; this exists so a route handler does not have to remember the
 * order of operations.
 *
 * `app` is the Express app: it knows the staff's addresses, which an intern
 * cannot be given.
 */
async function updateStudentAndPropagate({ studentId, patch, actor = "system", notify = true, app }) {
  // Validate first, load second. An unrecognised tenure is knowable without
  // the database, and answering it with a 400 rather than whatever the
  // database happened to do keeps the message useful when Mongo is degraded.
  const { error: invalid } = validateCoreValues(patch);
  if (invalid) return { student: null, report: null, error: invalid, notFound: false };

  const existing = await Student.findById(studentId);
  if (!existing) return { student: null, report: null, error: null, notFound: true };

  const { patch: normalized, error } = normalizeCorePatch(patch, existing);
  if (error) return { student: null, report: null, error, notFound: false };

  const person = await carryFromInternship(app, existing, normalized);
  if (person.error) return { student: null, report: null, error: person.error, status: person.status, notFound: false };

  const before = {};
  for (const field of COUPLED_FIELDS) before[field] = existing[field];

  const student = await Student.findByIdAndUpdate(studentId, { $set: person.patch }, { new: true });
  const report  = await propagateStudentChange({ student, before, actor, notify });

  return { student, report, error: null, notFound: false, applied: normalized, before };
}

/**
 * Students HR moved before their list followed the edit still see the old
 * domain. Their list is put right at start-up; there is nobody left after the
 * first time.
 */
async function repairDomainLists() {
  try {
    const listed = await Student.find({ "domains.0": { $exists: true } }).select("domain domains").lean();
    const moved = listed.filter((s) => s.domain && !s.domains.includes(s.domain));
    for (const s of moved) {
      await Student.updateOne({ _id: s._id, domain: s.domain },
        { $set: { domains: domainsAfter(s.domain, undefined, s) } });
    }
    if (moved.length) console.log(`[domains] ${moved.length} student(s) HR had moved still had their old domain on the dashboard: put right.`);
  } catch (err) {
    console.error("[domains] the lists could not be checked:", err.message);
  }
}

/**
 * A college corrected in the admin portal was saved in `college` alone, and
 * letters and pages went on with the old one. What the admin typed is in the
 * history. Put right at start-up; there is nobody left after the first time.
 */
async function repairColleges() {
  try {
    const saves = await AuditLog.find({ actionType: "student_updated", "newState.college": { $nin: [null, ""] } })
      .select("userId oldState.college newState.college").lean();
    const done = [];
    for (const { userId, oldState, newState: { college } } of saves) {
      if (oldState && oldState.college === college) continue;   // saved with the rest, not corrected
      const both = String(college).trim();
      // Nothing when somebody has changed it again since.
      const student = await Student.findOneAndUpdate({ _id: userId, college, collegeName: { $ne: college } },
        { $set: { college: both, collegeName: both } }).select("employeeId").lean();
      if (student) done.push(student.employeeId);
    }
    if (done.length) console.log(`[colleges] ${done.length} student(s) whose college the admin portal had corrected still had the old one on letters and pages: put right (${done.join(", ")}).`);
  } catch (err) {
    console.error("[colleges] the corrected ones could not be checked:", err.message);
  }
}

module.exports = {
  COUPLED_FIELDS,
  validateCoreValues,
  normalizeCorePatch,
  propagateStudentChange,
  updateStudentAndPropagate,
  repairDomainLists,
  repairColleges
};

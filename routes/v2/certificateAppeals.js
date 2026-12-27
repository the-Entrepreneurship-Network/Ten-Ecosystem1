"use strict";

/**
 * Certificate appeals (models/new/CertificateAppeal.js).
 *
 * Student: one appeal per certificate, once the internship is over.
 * HR level 7 and above: each appeal beside the registration data, then approve
 * (the certificate is made again with the correction) or reject with a reason.
 */

const express = require("express");
const fs      = require("fs");
const path    = require("path");
const router  = express.Router();

const Student           = require("../../models/Student");
const StudentProfile    = require("../../models/StudentProfile");
const CertificateAppeal = require("../../models/new/CertificateAppeal");
const Notification      = require("../../models/Notification");
const { requireStudent, requireHR, requireHRLevel } = require("../../middleware/sessionAuth");
const certFile  = require("../../services/certificateFile");
const certDates = require("../../services/certificateDates");
const { LABELS, compare, willPrint, correctionFrom, tenureOver, readAppeal } = require("../../services/certificateAppeal");

const hrOnly = [requireHR, requireHRLevel(7)];
const TYPES  = Object.keys(LABELS);
const MIN_MESSAGE = 20;
const MAX_MESSAGE = 2000;
/** How long an approval may take before another click may try again. */
const CLAIM_MS = 5 * 60 * 1000;

/** One per student and certificate: the _id itself is what stops a second appeal. */
const appealId = (student, type) => `${student._id}-${type}`;
/** The certificate as it was when the student appealed. Under certificates/, which is never served publicly. */
const copyPath = (id) => path.join(certFile.UPLOADS, "certificates", "appeals", `${id}.pdf`);

// The id also names a file, so only the exact shape gets through.
router.param("id", (req, res, next, id) => (/^[a-f0-9]{24}-(OFFER|LOC|LOR|STAR)$/.test(id) ? next()
    : res.status(404).json({ success: false, message: "No such appeal." })));

function failed(res, what, err) {
    console.error(`[cert-appeal] ${what} failed:`, err.message);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
}

/**
 * Put the degree each student gave at sign-up on these copies of their record.
 *
 * It is stored on the sign-up profile only. The letters look for it on the
 * Student record, where there is no such field, so a completion letter prints
 * the words "Course / Degree". One made again from such a copy prints the degree.
 */
async function addDegrees(students) {
    const key = (s) => String(s.email || "").trim().toLowerCase();
    const profiles = await StudentProfile.find({ email: { $in: students.map(key) } }).select("email degree").lean();
    const degrees = new Map(profiles.map((p) => [p.email, p.degree]));
    for (const s of students) s.degreeCourse = degrees.get(key(s)) || "";
    return students;
}

/**
 * Have the AI read one appeal, and store what it found beside the record.
 * Returns whether the AI answered. An answer already stored is never replaced
 * by a failure.
 */
async function runCheck(id) {
    const appeal = await CertificateAppeal.findById(id).lean();
    if (!appeal || appeal.status !== "pending") return false;
    let check;
    try {
        const pdf = fs.existsSync(copyPath(id)) ? fs.readFileSync(copyPath(id)) : null;
        const read = await readAppeal({ type: appeal.certificateType, message: appeal.message, pdf });
        const [student] = await addDegrees([(await Student.findById(appeal.studentId).lean()) || {}]);
        const { items, matchPercent } = compare(read, student, appeal.certificateType);
        check = { status: "done", checkedAt: new Date(), items, matchPercent };
    } catch (err) {
        console.warn("[cert-appeal] the AI could not check an appeal:", err.message);
        if (appeal.check && appeal.check.status === "done") return false;
        check = { status: "failed", checkedAt: new Date(), items: [], matchPercent: 0 };
    }
    await CertificateAppeal.updateOne({ _id: id, status: "pending" }, { $set: { check } });
    return check.status === "done";
}

// ════════════════════════════════════════════════════════════
// STUDENT
// ════════════════════════════════════════════════════════════

/** GET /mine — per certificate: may it be appealed, and how did the appeal go. */
router.get("/mine", requireStudent, async (req, res) => {
    try {
        const rows = await CertificateAppeal.find({ _id: { $in: TYPES.map((t) => appealId(req.student, t)) } }).lean();
        const over = tenureOver(req.student);
        const certificates = {};
        for (const type of TYPES) {
            const a = rows.find((r) => r.certificateType === type);
            certificates[type] = {
                label: LABELS[type],
                canAppeal: over && !a && certFile.isIssued(req.student, type) && !certDates.correctionLocked(req.student, type),
                appeal: a ? { status: a.status, sentAt: a.createdAt, reviewedAt: a.reviewedAt, reviewNote: a.reviewNote } : null
            };
        }
        res.json({ success: true, certificates });
    } catch (err) { failed(res, "loading a student's appeals", err); }
});

/** POST /  { certificateType, message } — the certificate itself is attached here, from the portal's own copy. */
router.post("/", requireStudent, async (req, res) => {
    const student = req.student;
    const type    = String((req.body && req.body.certificateType) || "").toUpperCase();
    const message = String((req.body && req.body.message) || "").trim();
    const refuse  = (status, text) => res.status(status).json({ success: false, message: text });

    if (!TYPES.includes(type)) return refuse(400, "Unknown certificate.");
    const label = LABELS[type];
    if (!certFile.isIssued(student, type)) return refuse(409, `You have not received your ${label} yet.`);
    if (!tenureOver(student)) return refuse(403, "You can appeal once your internship has ended.");
    if (certDates.correctionLocked(student, type)) {
        return refuse(409, `Your ${label} has already been corrected once. If it is still wrong, write to complaints@entrepreneurshipnetwork.net.`);
    }
    if (message.length < MIN_MESSAGE) return refuse(400, "Please write what is wrong and what it should say.");
    if (message.length > MAX_MESSAGE) return refuse(400, `Please keep it under ${MAX_MESSAGE} characters.`);

    const _id = appealId(student, type);
    try {
        await CertificateAppeal.create({
            _id,
            studentId: student._id,
            employeeId: student.employeeId || "",
            studentName: student.name || student.fullName || "",
            domain: student.domain || "",
            certificateType: type,
            message
        });
    } catch (err) {
        if (err.code === 11000) return refuse(409, `You have already appealed your ${label}.`);
        return failed(res, "saving an appeal", err);
    }
    // Only now: a second try stopped above must not replace this copy, which by
    // then could be the corrected certificate.
    try {
        const pdf = certFile.read(student, type);
        if (pdf) {
            fs.mkdirSync(path.dirname(copyPath(_id)), { recursive: true });
            fs.writeFileSync(copyPath(_id), pdf);
        }
    } catch (err) {
        console.error("[cert-appeal] could not keep a copy of the certificate:", err.message);
    }

    res.status(201).json({ success: true, message: "Your appeal is with HR. You will see their answer here." });
    // After the reply: the appeal reaches HR whether or not the AI answers.
    runCheck(_id).catch((err) => console.error("[cert-appeal] check failed:", err.message));
});

// ════════════════════════════════════════════════════════════
// HR, level 7 and above
// ════════════════════════════════════════════════════════════

/** What compare() reads, and nothing else: the list holds up to 200 students. */
const RECORD = "email name fullName collegeName college universityName degreeCourse course domain employeeId gender "
    + "tenure v2DurationType joiningDate internshipStartDate internshipEndDate certificateDates";

/** GET /hr?status=pending|approved|rejected */
router.get("/hr", hrOnly, async (req, res) => {
    try {
        const status = ["approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
        const waiting = status === "pending";
        const rows = await CertificateAppeal.find({ status })
            .sort(waiting ? { createdAt: 1 } : { reviewedAt: -1 }).limit(200).lean();

        // A waiting appeal is compared with the record as it is now, so a
        // detail HR has just fixed on the record shows as matching at once.
        // A decided one shows what HR saw when they decided.
        const students = waiting
            ? await addDegrees(await Student.find({ _id: { $in: rows.map((r) => r.studentId) } }).select(RECORD).lean()) : [];
        const byId = new Map(students.map((s) => [String(s._id), s]));

        res.json({
            success: true,
            status,
            appeals: rows.map((a) => {
                const student = byId.get(String(a.studentId));
                const checked = a.check && a.check.status === "done";
                const now = checked && student ? compare(a.check.items, student, a.certificateType) : null;
                const items = now ? now.items : (a.check && a.check.items) || [];
                const byHand = student && certDates.correctionLocked(student, a.certificateType)
                    ? certDates.overrideFor(student, a.certificateType) : null;
                return {
                    id: a._id, status: a.status, certificateType: a.certificateType, label: LABELS[a.certificateType],
                    studentName: a.studentName, employeeId: (student && student.employeeId) || a.employeeId, domain: a.domain,
                    message: a.message, sentAt: a.createdAt, hasCopy: fs.existsSync(copyPath(a._id)),
                    checked,
                    matchPercent: now ? now.matchPercent : (a.check && a.check.matchPercent) || 0,
                    mismatch: now ? now.mismatch : items.some((i) => i.score < 100),
                    fixes: !!now && now.fixes,
                    items: items.map((i) => ({ ...i, willPrint: willPrint(i, a.certificateType) })),
                    correctedByHand: byHand ? { by: byHand.setBy, at: byHand.at } : null,
                    reviewedBy: a.reviewedBy, reviewedByLevel: a.reviewedByLevel, reviewedAt: a.reviewedAt,
                    reviewNote: a.reviewNote, warningOverridden: a.warningOverridden
                };
            })
        });
    } catch (err) { failed(res, "loading the appeals", err); }
});

/** GET /hr/:id/certificate — the certificate the student appealed about. */
router.get("/hr/:id/certificate", hrOnly, (req, res) => {
    res.type("pdf").sendFile(copyPath(req.params.id), (err) => {
        if (err && !res.headersSent) res.status(404).type("txt").send("This certificate is not on the server.");
    });
});

/** POST /hr/:id/check — ask the AI again. */
router.post("/hr/:id/check", hrOnly, async (req, res) => {
    try {
        if (await runCheck(req.params.id)) return res.json({ success: true, message: "Checked." });
        res.status(503).json({ success: false, message: "The AI did not answer. Try again in a few minutes." });
    } catch (err) { failed(res, "checking an appeal", err); }
});

const decided = (res) => res.status(409).json({ success: false, message: "This appeal is already decided, or someone is approving it right now." });

/** Matches an appeal that is still waiting and that nobody is approving. */
const free = (id) => ({ _id: id, status: "pending", $or: [{ claimedAt: null }, { claimedAt: { $lt: new Date(Date.now() - CLAIM_MS) } }] });

/** Who decided, when, and the comparison they saw. */
function decision(req, appeal, seen) {
    return {
        claimedAt: null,
        reviewedBy: req.hrUser.name || req.hrUser.username || "HR",
        reviewedByLevel: req.hrUser.level || null,
        reviewedAt: new Date(),
        check: { ...appeal.check, ...(seen ? { items: seen.items, matchPercent: seen.matchPercent } : {}) }
    };
}

/**
 * POST /hr/:id/approve  { acknowledged }
 *
 * Makes the certificate again with the AI's correction. When the appeal does
 * not match the registration data HR must confirm it (`acknowledged`), and the
 * record keeps that the warning was overridden.
 */
router.post("/hr/:id/approve", hrOnly, async (req, res) => {
    const id = req.params.id;
    const refuse = (status, message, extra) => res.status(status).json({ success: false, message, ...extra });
    let claimed = false;
    try {
        const appeal = await CertificateAppeal.findById(id).lean();
        if (!appeal) return refuse(404, "No such appeal.");
        if (appeal.status !== "pending") return decided(res);
        const student = await Student.findById(appeal.studentId);
        if (!student) return refuse(404, "This student no longer has an account.");
        await addDegrees([student]);

        const type = appeal.certificateType;
        // Making it again would bring back a certificate an admin has revoked.
        if (!certFile.isIssued(student, type)) {
            return refuse(409, `This student no longer has a ${LABELS[type]}, so there is nothing to correct. Reject the appeal with a reason.`);
        }
        // Somebody already used the one correction (Issue Directly) since the
        // appeal arrived: there is nothing left to print, only to close.
        const byHand = certDates.correctionLocked(student, type);
        let seen = null;
        let row = null;
        if (!byHand) {
            if (!appeal.check || appeal.check.status !== "done") {
                return refuse(409, "The AI has not checked this appeal yet. Press Check again first.");
            }
            seen = compare(appeal.check.items, student, type);
            if (!seen.fixes) {
                return refuse(409, "A new certificate would not put this right. If the student is right, correct their record first. Otherwise reject the appeal with a reason.");
            }
            if (seen.mismatch && (req.body || {}).acknowledged !== true) {
                return refuse(409, "The appeal does not match the registration data.", { requiresConfirmation: true });
            }

            const fix   = correctionFrom(seen.items);
            const name  = certDates.validateName(fix.name);
            const dates = fix.startDate || fix.endDate ? certDates.validateOverride(fix, student, type) : { ok: true };
            if (!name.ok || !dates.ok) return refuse(400, name.message || dates.message);
            const before = certDates.overrideFor(student, type) || {};
            row = {
                start: dates.start || before.start || null,
                end: dates.end || before.end || null,
                name: name.name || before.name || "",
                corrected: true,
                setBy: req.hrUser.name || req.hrUser.username || "HR",
                setByLevel: req.hrUser.level || null,
                at: new Date()
            };
        }

        claimed = !!(await CertificateAppeal.findOneAndUpdate(free(id), { $set: { claimedAt: new Date() } }));
        if (!claimed) return decided(res);

        let emailSent = true;
        if (row) {
            // The certificate is made from this copy of the student. The
            // correction is stored after it exists, so a certificate that
            // could not be made does not use up the one correction.
            if (!student.certificateDates) student.certificateDates = {};
            student.certificateDates.set(type, row);
            const made = await require("./certificates").generateAndSaveCert(student._id, type, student, `${row.setBy} (Appeal)`);
            if (!made || made.success === false) throw new Error((made && made.error) || "the certificate was not made");
            emailSent = made.emailSent;
            await Student.updateOne({ _id: student._id }, { $set: { [`certificateDates.${type}`]: row } });
        }
        await CertificateAppeal.updateOne({ _id: id }, { $set: {
            ...decision(req, appeal, seen), status: "approved", warningOverridden: !!(seen && seen.mismatch),
            reviewNote: byHand ? `Already corrected by ${(certDates.overrideFor(student, type) || {}).setBy || "HR"}.` : ""
        } });

        res.json({ success: true, message: !row ? "Appeal closed. The certificate had already been corrected."
            : `The corrected ${LABELS[type]} is in the student's My Documents${emailSent ? " and email" : ". The email did not go out"}.` });
    } catch (err) {
        if (claimed) await CertificateAppeal.updateOne({ _id: id, status: "pending" }, { $set: { claimedAt: null } }).catch(() => {});
        failed(res, "approving an appeal", err);
    }
});

/** POST /hr/:id/reject  { reason } — the student sees the reason. */
router.post("/hr/:id/reject", hrOnly, async (req, res) => {
    try {
        const id = req.params.id;
        const reason = String((req.body && req.body.reason) || "").trim().slice(0, 500);
        if (reason.length < 5) return res.status(400).json({ success: false, message: "Write a reason. The student will see it." });

        const appeal = await CertificateAppeal.findById(id).lean();
        if (!appeal) return res.status(404).json({ success: false, message: "No such appeal." });
        const student = await Student.findById(appeal.studentId).lean();
        if (student) await addDegrees([student]);
        const seen = student && appeal.check && appeal.check.status === "done" ? compare(appeal.check.items, student, appeal.certificateType) : null;
        const done = await CertificateAppeal.findOneAndUpdate(free(id),
            { $set: { ...decision(req, appeal, seen), status: "rejected", reviewNote: reason } });
        if (!done) return decided(res);

        if (student) {
            await Notification.notifyStudent(student, {
                title: "Certificate appeal not approved",
                message: `HR checked your appeal about your ${LABELS[appeal.certificateType]} and did not approve it. Reason: ${reason}`,
                type: "warning"
            });
        }
        res.json({ success: true, message: "Appeal rejected. The student has been told why." });
    } catch (err) { failed(res, "rejecting an appeal", err); }
});

module.exports = router;

"use strict";

/**
 * Certificate appeals (models/new/CertificateAppeal.js).
 *
 * Student: one appeal per certificate, once the internship is over.
 * HR level 7 and above, two lists:
 *   Appeals: each appeal beside the registration data, then approve (the
 *   certificate is made again with the correction) or reject with a reason.
 *   Student Queries: the appeals and the emails to complaints@ together
 *   (services/certificateQueries.js). Correct makes the certificate exactly as
 *   the student asks. It is shown first, warnings do not stop it, and sending
 *   it replaces the old one.
 *
 * And "Letters to Check": letters the portal gave out by itself that are not
 * earned (services/letterReview.js). HR keeps or withdraws them.
 */

const express = require("express");
const fs      = require("fs");
const router  = express.Router();

const Student           = require("../../models/Student");
const CertificateAppeal = require("../../models/new/CertificateAppeal");
const Notification      = require("../../models/Notification");
const { requireStudent, requireHR, requireHRLevel } = require("../../middleware/sessionAuth");
const certFile  = require("../../services/certificateFile");
const certDates = require("../../services/certificateDates");
const { LABELS, compare, willPrint, correctionFrom, correctionForm, correctionRow, tenureOver } = require("../../services/certificateAppeal");
const { copyPath, keepCopy, runCheck, markAnswered } = require("../../services/certificateQueries");
const letters = require("../../services/letterReview");

const hrOnly = [requireHR, requireHRLevel(7)];
const TYPES  = Object.keys(LABELS);
const MIN_MESSAGE = 20;
const MAX_MESSAGE = 2000;
/** How long an approval may take before another click may try again. */
const CLAIM_MS = 5 * 60 * 1000;

/** One per student and certificate: the _id itself is what stops a second appeal. */
const appealId = (student, type) => `${student._id}-${type}`;

// The id also names a file, so only the exact shape gets through.
router.param("id", (req, res, next, id) => (/^[a-f0-9]{24}-(OFFER|LOC|LOR|STAR)(-[a-f0-9]{24})?$/.test(id) ? next()
    : res.status(404).json({ success: false, message: "No such appeal." })));

function failed(res, what, err) {
    console.error(`[cert-appeal] ${what} failed:`, err.message);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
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
    keepCopy(_id, student, type);

    res.status(201).json({ success: true, message: "Your appeal is with HR. You will see their answer here." });
    // After the reply: the appeal reaches HR whether or not the AI answers.
    runCheck(_id).catch((err) => console.error("[cert-appeal] check failed:", err.message));
});

// ════════════════════════════════════════════════════════════
// HR, level 7 and above
// ════════════════════════════════════════════════════════════

/** What compare() and isIssued() read, and nothing else: the list holds up to 200 students. */
const RECORD = "email name fullName collegeName college universityName degreeCourse course domain employeeId gender "
    + "tenure v2DurationType joiningDate internshipStartDate internshipEndDate certificateDates "
    + "offerLetterStatus locStatus lorStatus starStatus";

const statusOf = (req) => (["approved", "rejected"].includes(req.query.status) ? req.query.status : "pending");
/** Student Queries has one card for a student and a certificate, however often they wrote. */
const cardOf = (row) => `${row.studentId}-${row.certificateType}`;

/** The number on the menu: students waiting for an answer about a certificate, however they asked. */
const waitingCards = async () => new Set((await CertificateAppeal.find({ status: "pending" }).select("studentId certificateType").lean()).map(cardOf)).size;

/** GET /hr?status=pending|approved|rejected */
router.get("/hr", hrOnly, async (req, res) => {
    try {
        const status = statusOf(req);
        const waiting = status === "pending";
        const rows = await CertificateAppeal.find({ status, source: { $ne: "email" } })
            .sort(waiting ? { createdAt: 1 } : { reviewedAt: -1 }).limit(200).lean();

        // A waiting appeal is compared with the record as it is now, so a
        // detail HR has just fixed on the record shows as matching at once.
        // A decided one shows what HR saw when they decided.
        const students = waiting
            ? await certDates.addDegrees(await Student.find({ _id: { $in: rows.map((r) => r.studentId) } }).select(RECORD).lean()) : [];
        const byId = new Map(students.map((s) => [String(s._id), s]));

        res.json({
            success: true,
            status,
            waiting: await waitingCards(),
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

/** GET /hr/:id/certificate — the certificate the student wrote about. */
router.get("/hr/:id/certificate", hrOnly, (req, res) => {
    res.type("pdf").sendFile(copyPath(req.params.id), (err) => {
        if (err && !res.headersSent) res.status(404).type("txt").send("This certificate is not on the server.");
    });
});

/** POST /hr/:id/check — ask the AI again. */
router.post("/hr/:id/check", hrOnly, async (req, res) => {
    try {
        if (await runCheck(req.params.id)) {
            const now = await CertificateAppeal.findById(req.params.id).lean();
            return res.json({ success: true, message: now && now.status === "rejected" ? `${now.reviewNote} It is under Closed now.` : "Checked." });
        }
        res.status(503).json({ success: false, message: "The AI did not answer. Try again in a few minutes." });
    } catch (err) { failed(res, "checking an appeal", err); }
});

const decided = (res) => res.status(409).json({ success: false, message: "This appeal is already decided, or someone is approving it right now." });

/** Matches a row nobody is making a certificate for right now. */
const unclaimed = (id) => ({ _id: id, $or: [{ claimedAt: null }, { claimedAt: { $lt: new Date(Date.now() - CLAIM_MS) } }] });
/** The same, for an appeal that is still waiting. */
const free = (id) => ({ ...unclaimed(id), status: "pending" });
const reviewer = (req) => ({ reviewedBy: req.hrUser.name || req.hrUser.username || "HR", reviewedByLevel: req.hrUser.level || null, reviewedAt: new Date() });
/** The stored override says who made it. */
const signed = (req, row) => ({ ...row, corrected: true, setBy: req.hrUser.name || req.hrUser.username || "HR", setByLevel: req.hrUser.level || null, at: new Date() });

/**
 * Make the certificate again as `row` says and send it. It is made from this
 * copy of the student, and the correction is stored after it exists, so a
 * certificate that could not be made does not use up the one correction.
 * Returns whether the email went out.
 */
async function reissue(student, type, row, why) {
    printAs(student, type, row);
    const made = await require("./certificates").generateAndSaveCert(student._id, type, student, `${row.setBy} (${why})`, { corrected: true });
    if (!made || made.success === false) throw new Error((made && made.error) || "the certificate was not made");
    await Student.updateOne({ _id: student._id }, { $set: { [`certificateDates.${type}`]: row } });
    return made.emailSent;
}

/** On this copy of the student only; nothing is saved. */
function printAs(student, type, row) {
    if (!student.certificateDates) student.certificateDates = {};
    student.certificateDates.set(type, row);
}

/** Who decided, when, and the comparison they saw. */
function decision(req, appeal, seen) {
    return {
        claimedAt: null,
        ...reviewer(req),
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
        await certDates.addDegrees([student]);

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
                return refuse(409, "Approving would not put this right. If the student is right, use Correct in Student Queries. Otherwise reject the appeal with a reason.");
            }
            if (seen.mismatch && (req.body || {}).acknowledged !== true) {
                return refuse(409, "The appeal does not match the registration data.", { requiresConfirmation: true });
            }

            const fix   = correctionFrom(seen.items);
            const name  = certDates.validateName(fix.name);
            const dates = fix.startDate || fix.endDate ? certDates.validateOverride(fix, student, type) : { ok: true };
            if (!name.ok || !dates.ok) return refuse(400, name.message || dates.message);
            const before = certDates.overrideFor(student, type) || {};
            row = signed(req, {
                start: dates.start || before.start || null,
                end: dates.end || before.end || null,
                name: name.name || before.name || ""
            });
        }

        claimed = !!(await CertificateAppeal.findOneAndUpdate(free(id), { $set: { claimedAt: new Date() } }));
        if (!claimed) return decided(res);

        const emailSent = row ? await reissue(student, type, row, "Appeal") : true;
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

/** POST /hr/:id/reject  { reason } — the student sees the reason. An email is only closed: the reason is for HR. */
router.post("/hr/:id/reject", hrOnly, async (req, res) => {
    try {
        const id = req.params.id;
        const reason = String((req.body && req.body.reason) || "").trim().slice(0, 500);
        const appeal = await CertificateAppeal.findById(id).lean();
        if (!appeal) return res.status(404).json({ success: false, message: "No such appeal." });
        const email = appeal.source === "email";
        if (!email && reason.length < 5) return res.status(400).json({ success: false, message: "Write a reason. The student will see it." });
        const student = await Student.findById(appeal.studentId).lean();
        if (student) await certDates.addDegrees([student]);
        const seen = student && appeal.check && appeal.check.status === "done" ? compare(appeal.check.items, student, appeal.certificateType) : null;
        const done = await CertificateAppeal.findOneAndUpdate(free(id),
            { $set: { ...decision(req, appeal, seen), status: "rejected", reviewNote: reason } });
        if (!done) return decided(res);

        if (student && !email) {
            await Notification.notifyStudent(student, {
                title: "Certificate appeal not approved",
                message: `HR checked your appeal about your ${LABELS[appeal.certificateType]} and did not approve it. Reason: ${reason}`,
                type: "warning"
            });
        }
        res.json({ success: true, message: email ? "Closed. The student has not been told anything." : "Appeal rejected. The student has been told why." });
    } catch (err) { failed(res, "rejecting an appeal", err); }
});

// ── Student Queries ─────────────────────────────────────────

/** Everything these messages ask for. The newest that says what a detail should be wins. */
function asksOf(rows) {
    const asks = new Map();
    for (const item of rows.flatMap((r) => (r.check && r.check.items) || [])) {
        const key = item.field === "other" ? `other ${item.asked}` : item.field;
        if (!asks.has(key) || (!asks.get(key).asked && item.asked)) asks.set(key, item);
    }
    return [...asks.values()];
}

const newestFirst = (rows) => [...rows].sort((a, b) => b.createdAt - a.createdAt);
/** Who corrected this certificate before, if anybody. */
const correctedBefore = (student, type) => {
    const o = student && certDates.overrideFor(student, type);
    return o && o.corrected ? { by: o.setBy, at: o.at } : null;
};

/** GET /hr/queries?status=pending|approved|rejected — one card per student and certificate. */
router.get("/hr/queries", hrOnly, async (req, res) => {
    try {
        const status = statusOf(req);
        const rows = await CertificateAppeal.find({ status }).sort(status === "pending" ? { createdAt: 1 } : { reviewedAt: -1 }).limit(200).lean();
        const students = await certDates.addDegrees(await Student.find({ _id: { $in: rows.map((r) => r.studentId) } }).select(RECORD).lean());
        const cards = new Map();
        for (const row of rows) cards.set(cardOf(row), [...(cards.get(cardOf(row)) || []), row]);

        res.json({
            success: true,
            status,
            waiting: await waitingCards(),
            queries: [...cards.values()].map((card) => {
                const written = newestFirst(card);
                const type = card[0].certificateType;
                const student = students.find((s) => String(s._id) === String(card[0].studentId));
                const seen = compare(asksOf(written), student || {}, type);
                // Decided together, or the latest time.
                const { reviewedBy, reviewedByLevel, reviewedAt, reviewNote, warningOverridden, changes } = card[0];
                return {
                    id: written[0]._id, ids: written.map((r) => r._id), status, certificateType: type, label: LABELS[type],
                    studentName: (student && student.name) || card[0].studentName, employeeId: (student && student.employeeId) || card[0].employeeId,
                    domain: (student && student.domain) || card[0].domain,
                    messages: written.map((r) => ({
                        id: r._id, source: r.source || "portal", subject: r.subject || "", text: r.message, from: r.from || "", sentAt: r.createdAt,
                        confirmed: !!r.confirmed, otherAddress: !!r.otherAddress,
                        read: !!r.check && r.check.status === "done", hasCopy: fs.existsSync(copyPath(r._id))
                    })),
                    items: seen.items, matchPercent: seen.matchPercent, mismatch: seen.items.length > 0 && seen.mismatch,
                    canCorrect: !!student && certFile.isIssued(student, type),
                    correctedBefore: correctedBefore(student, type),
                    reviewedBy, reviewedByLevel, reviewedAt, reviewNote, warningOverridden, changes: changes || []
                };
            })
        });
    } catch (err) { failed(res, "loading the student queries", err); }
});

/**
 * What the preview and the correction both start from: the student, everything
 * they asked for, and the form as HR left it. Answers the request itself, and
 * returns null, when there is nothing to correct.
 */
async function openQuery(req, res) {
    const refuse = (status, message) => { res.status(status).json({ success: false, message }); return null; };
    const { certificateType, values } = req.body || {};
    const query = await CertificateAppeal.findById(req.params.id).lean();
    if (!query) return refuse(404, "No such query.");
    const student = await Student.findById(query.studentId);
    if (!student) return refuse(404, "This student no longer has an account.");
    const has = TYPES.filter((t) => certFile.isIssued(student, t));
    // HR may choose another certificate: which one an email is about is a guess.
    const type = TYPES.includes(certificateType) ? certificateType : query.certificateType;
    if (!has.includes(type)) return refuse(409, `This student no longer has a ${LABELS[type]}, so there is nothing to correct.`);

    await certDates.addDegrees([student]);
    const rows = newestFirst(await CertificateAppeal.find({ studentId: query.studentId, certificateType: query.certificateType, status: query.status }).lean());
    const asks = compare(asksOf(rows), student, type).items;
    // One that was corrected already starts from what it says now, which HR may have worded themselves.
    const form = correctionForm(query.status === "approved" ? [] : asks, student, type);
    const fix = correctionRow(form, values, student, type);
    const id = fix.row.employeeId;
    if (id && await Student.findOne({ employeeId: id, _id: { $ne: student._id } }).select("_id").lean()) {
        fix.problem = fix.problem || `${id} is another student's Employee ID.`;
    }
    return { query, student, has, type, rows, asks, form, fix, before: correctedBefore(student, type) };
}

/**
 * POST /hr/:id/preview  { certificateType, values }
 *
 * The certificate as it would be sent, and the form behind it. `values` holds
 * what HR changed; the rest is filled in as the student asks. Nothing is saved
 * or sent.
 */
router.post("/hr/:id/preview", hrOnly, async (req, res) => {
    try {
        const open = await openQuery(req, res);
        if (!open) return;
        const { student, has, type, asks, form, fix, before } = open;
        let pdf = null;
        if (!fix.problem) {
            printAs(student, type, signed(req, fix.row));
            pdf = (await require("./certificates").buildCertPDF(student, type, { preview: true })).pdfBuffer.toString("base64");
        }
        const onForm = (field) => form.some((f) => f.field === (field === "university" ? "college" : field));
        res.json({
            success: true,
            email: student.email || "",
            certificateType: type, certificates: has.map((t) => ({ type: t, label: LABELS[t] })),
            fields: form.map(({ field, registered, was }) => ({ field, registered, was, value: fix.values[field] })),
            alsoAsked: asks.filter((i) => i.asked && !onForm(i.field)).map(({ field, asked }) => ({ field, asked })),
            mismatch: fix.mismatch,
            correctedBefore: before,
            problem: fix.problem,
            pdf
        });
    } catch (err) { failed(res, "previewing a correction", err); }
});

/**
 * POST /hr/:id/correct  { certificateType, values, ids }
 *
 * Sends the certificate the preview showed (`values` holds every detail on it):
 * it replaces the old one in My Documents and goes out in a new email. `ids`
 * are the messages HR had in front of them; one that arrived meanwhile stays
 * waiting.
 */
router.post("/hr/:id/correct", hrOnly, async (req, res) => {
    const id = req.params.id;
    let claimed = false;
    try {
        const open = await openQuery(req, res);
        if (!open) return;
        const { query, student, type, rows, fix } = open;
        if (fix.problem) return res.status(400).json({ success: false, message: fix.problem });

        claimed = !!(await CertificateAppeal.findOneAndUpdate(unclaimed(id), { $set: { claimedAt: new Date() } }));
        if (!claimed) return res.status(409).json({ success: false, message: "Someone is sending this certificate right now." });
        const emailSent = await reissue(student, type, signed(req, fix.row), "Student query");

        const shown = Array.isArray((req.body || {}).ids) ? req.body.ids : [];
        const done = rows.filter((r) => r._id === id || shown.includes(r._id));
        await CertificateAppeal.updateMany({ _id: { $in: done.map((r) => r._id) } }, { $set: {
            claimedAt: null, status: "approved", ...reviewer(req),
            warningOverridden: fix.mismatch.length > 0, changes: fix.changes,
            reviewNote: type === query.certificateType ? "" : `The ${LABELS[type]} was corrected.`
        } });
        res.json({ success: true, emailSent, message: `The corrected ${LABELS[type]} is in the student's My Documents${emailSent ? " and email" : ". The email did not go out"}.` });
        markAnswered(done).catch((err) => console.error("[cert-appeal] labelling failed:", err.message));
    } catch (err) {
        if (claimed) await CertificateAppeal.updateOne({ _id: id }, { $set: { claimedAt: null } }).catch(() => {});
        failed(res, "correcting a certificate", err);
    }
});

// ── Letters to Check ────────────────────────────────────────

/** GET /hr/letters?after=<the last answer's `next`> — the list, a step at a time: checking everybody in one request would time out. */
router.get("/hr/letters", hrOnly, async (req, res) => {
    const after = String(req.query.after || "");
    if (after && !/^[a-f0-9]{24}$/.test(after)) return res.status(400).json({ success: false, message: "Start the list again." });
    try { res.json({ success: true, ...await letters.list(after) }); }
    catch (err) { failed(res, "loading the letters", err); }
});

/** GET /hr/letters/withdrawn */
router.get("/hr/letters/withdrawn", hrOnly, async (req, res) => {
    try { res.json({ success: true, students: await letters.withdrawn() }); }
    catch (err) { failed(res, "loading the withdrawn letters", err); }
});

/**
 * POST /hr/letters/keep and /hr/letters/withdraw  { items: [{ id, types }], reason }
 *
 * Every letter gets its own result, so one that fails does not stop or hide
 * the rest. The screen sends a few students at a time.
 */
for (const action of ["keep", "withdraw"]) {
    router.post(`/hr/letters/${action}`, hrOnly, async (req, res) => {
        const reason = String((req.body && req.body.reason) || "").trim().slice(0, 500);
        const items = (Array.isArray(req.body && req.body.items) ? req.body.items : [])
            .filter((i) => i && /^[a-f0-9]{24}$/.test(i.id) && Array.isArray(i.types)).slice(0, 50);
        if (!items.length) return res.status(400).json({ success: false, message: "Choose at least one letter." });
        if (action === "withdraw" && reason.length < 5) return res.status(400).json({ success: false, message: "Write a reason. The student will see it." });

        const hr = { id: req.hrUser.username || "", name: req.hrUser.name || req.hrUser.username || "HR" };
        const results = [];
        for (const { id, types } of items) {
            const done = [];
            for (const type of Object.keys(letters.LETTERS).filter((t) => types.includes(t))) {
                try {
                    results.push({ id, type, ok: true, message: await letters[action](id, type, hr, reason) });
                    done.push(type);
                } catch (err) {
                    console.error(`[letters] ${action} ${type} for ${id}:`, err.message);
                    results.push({ id, type, ok: false, message: err.message });
                }
            }
            if (done.length && action === "withdraw" && !await letters.tellWithdrawn(id, done, reason).catch(() => null)) {
                results.find((r) => r.id === id && r.ok).message = "The student was not told.";
            }
        }
        res.json({ success: true, results });
    });
}

module.exports = router;

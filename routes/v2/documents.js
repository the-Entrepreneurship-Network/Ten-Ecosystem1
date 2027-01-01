// NEW FEATURE: Document Upload + Offer Letter Routes
// All routes under /api/v2/documents/ and /api/v2/admin/documents/
"use strict";

const express             = require("express");
const router              = express.Router();
const multer              = require("multer");
const path                = require("path");
const fs                  = require("fs");
const nodemailer          = require("nodemailer");
const Student             = require("../../models/Student");
const StudentProfile      = require("../../models/StudentProfile");
const StudentDocument     = require("../../models/new/StudentDocument");
const { lessonCounts }    = require("../../services/v2/taskEngine");
const { generateOfferLetterPDF } = require("../../services/v2/offerLetterService");
const { generateLORPDF } = require("../../services/v2/lorService");
const { overrideFor, datesFor, derivedEnd, nameFor, durationTextFor } = require("../../services/certificateDates");
const DocumentHistory     = require("../../models/DocumentHistory");
const MailHistory         = require("../../models/MailHistory");
const Notification        = require("../../models/Notification");
const { generateDocumentNumber, normalizeDocumentNumber } = require("../../utils/documentNumber");
const { replaceStoredFile } = require("../../utils/replaceStoredFile");
const receiveResume       = require("../../middleware/resumeUpload");
const { exactInsensitiveRegex } = require("../../services/loginIdentity");

// ── Multer storage for documents ──
const uploadsDir = path.join(__dirname, "../../uploads/documents");
try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_) {}

const docStorage = multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
        const studentId = req.student?._id?.toString() || "unknown";
        const ext       = path.extname(file.originalname).toLowerCase();
        const type      = req.docType || "file";
        const name      = `${studentId}_${type}${ext}`;
        // The one sent before is removed, not written into: see certificateFile.save.
        fs.rm(path.join(uploadsDir, name), { force: true }, (err) => cb(err, name));
    }
});

const docUpload = multer({
    storage: docStorage,
    limits:  { fileSize: 25 * 1024 * 1024 }, // 25MB
    fileFilter: (_, file, cb) => {
        const ext = path.extname(file.originalname || "").toLowerCase();
        if (ext === ".pdf" && file.mimetype === "application/pdf") {
            cb(null, true);
        } else {
            cb(new Error("Invalid file format. Only PDF documents (.pdf) are allowed. Unsupported formats (PNG, JPG, JPEG, SVG, etc.) are blocked."));
        }
    }
});

// ── Auth middleware (student) ──
/**
 * Identity comes from the SESSION first. It used to come only from an
 * `x-employee-id` header the page read out of localStorage, and that built a
 * sign-in loop that could not be escaped:
 *
 *   this endpoint 401s  ->  session-guard.js treats a 401 as "signed out" and
 *   DELETES employeeId from localStorage  ->  the header is now missing  ->
 *   this endpoint 401s again, forever, no matter how many times the student
 *   signs in correctly.
 *
 * The guard was clearing the very value this middleware depended on. A browser
 * value can never be the source of truth for who someone is; the session is,
 * and the shared resolver understands every identifier a session carries.
 */
const { findSessionStudent } = require("../../middleware/sessionAuth");

async function requireStudent(req, res, next) {
    try {
        let student = await findSessionStudent(req);

        // Fallback for callers that legitimately pass an id (staff tools).
        // Staff only: a header, body or query field is not proof of who someone is.
        const staff = !!(req.session && (req.session.coordinator || req.session.hr || req.session.adminUser));
        if (!student && staff) {
            const employeeId = req.headers["x-employee-id"] || (req.body && req.body.employeeId) || req.query.employeeId;
            if (employeeId) student = await Student.findOne({ employeeId: String(employeeId).trim() });
        }

        if (!student) {
            // Only a genuine session failure may log anybody out — see
            // sessionExpired() for why this header exists.
            res.set("X-Session-Expired", "1");
            return res.status(401).json({ success: false, message: "Please sign in to continue." });
        }

        req.student = student;
        next();
    } catch (err) {
        res.status(500).json({ success: false, message: "Auth error" });
    }
}

// ── Auth middleware (HR) ── session-derived.
// The previous check was `authorization.startsWith("Bearer hr_")`, which the
// literal string "Bearer hr_" satisfied.
const { requireHR } = require("../../middleware/sessionAuth");

/**
 * Who is generating this document, for the Document History audit line.
 *
 * Falls back to "HR Portal" rather than "System": a person clicking Generate is
 * a manual send, and calling it "System" is what made the history label every
 * hand-made document "Automation".
 */
function hrActor(req) {
    const hr = req && req.session && (req.session.hr || req.session.adminUser);
    if (!hr) return "HR Portal";
    const who = hr.name || hr.username || hr.email || hr.id;
    return who ? `HR Portal (${who})` : "HR Portal";
}

// ── Mailer helper ──
const { createEmailTransporter, EMAIL_FROM, HR_NOTIFY_EMAIL, renderEmail, escapeHtml, PORTAL_URL } = require("../../utils/mailer");
function createTransporter() {
    return createEmailTransporter();
}

// ════════════════════════════════
// STUDENT ROUTES
// ════════════════════════════════

/**
 * The Letter of Completion for a student who has finished every task, sent when
 * they next open the portal. The rest of the rule, the letter and "one per
 * student" are in routes/v2/certificates.js.
 *
 * This looked only at the tasks, which can all be approved on the first day,
 * and made a letter of its own beside the one from the certificate job.
 */
async function tryAutoGenerateLOC(student) {
    try {
        const { total, approved } = await lessonCounts(student);
        if (!total || approved < total) return;
        await require("./certificates").sendCompletionLetter(student);
    } catch (err) {
        console.error("[DOCS] LOC auto-generation error:", err.message);
    }
}

/*
 * The links a student is given for their own issued letters.
 *
 * The record stores where each PDF sits on disk (/uploads/offer-letters/...,
 * /uploads/certificates/..., /uploads/loc/...), but those folders are private:
 * server.js answers 404 for them. my-status handed that stored path to
 * my-documents.html as the "Download Offer Letter" link, so the button opened
 * a 404 for every student with an offer letter. A student gets the signed-in
 * download route instead, the one the My Documents table already uses.
 */
function studentDownloadLinks(doc, student) {
    const dl = (type) => `/api/v2/certificates/download/${type}?employeeId=${encodeURIComponent((student && student.employeeId) || "")}`;
    return {
        offer: doc && doc.offerLetterUrl ? dl("OFFER") : null,
        lor:   doc && doc.lorUrl         ? dl("LOR")   : null,
        loc:   doc && doc.locUrl         ? dl("LOC")   : null
    };
}

/**
 * The record HR opens an intern's resume from: the profile made at sign-up.
 *
 * The two are joined by email, and a later change of email moves only the
 * Student record. So the address before that change counts as well, unless
 * another student has it or had it: then that profile can be theirs.
 */
async function signUpProfile(student) {
    const own = await StudentProfile.findOne({ email: exactInsensitiveRegex(student.email) });
    if (own || !student.previousEmail) return own;
    const email = exactInsensitiveRegex(student.previousEmail);
    const shared = await Student.exists({ _id: { $ne: student._id }, $or: [{ email }, { previousEmail: email }] });
    return shared ? null : StudentProfile.findOne({ email });
}

router.get("/documents/my-status", requireStudent, async (req, res) => {
    try {
        let doc = await StudentDocument.findOne({ studentId: req.student._id });
        if (!doc) {
            doc = await StudentDocument.create({ studentId: req.student._id });
        }

        tryAutoGenerateLOC(req.student).catch(() => {});

        const links = studentDownloadLinks(doc, req.student);
        const profile = await signUpProfile(req.student);
        res.json({
            success:         true,
            hasResume:       profile ? !!profile.resume : null,   // null: no sign-up profile, so nowhere to keep one
            status:          doc.uploadStatus,
            addressProofUrl: doc.addressProofUrl ? `/uploads/documents/${path.basename(doc.addressProofUrl)}` : null,
            marksheetUrl:    doc.marksheetUrl    ? `/uploads/documents/${path.basename(doc.marksheetUrl)}`    : null,
            rejectionReason: doc.rejectionReason,
            offer_letter_url: links.offer,
            offerLetterUrl:   links.offer,
            offerLetterSentAt: doc.offerLetterSentAt || null,
            lor_url:          links.lor,
            lorUrl:           links.lor,
            lorSentAt:        doc.lorSentAt || null,
            lorDocumentNumber: doc.lorDocumentNumber || null,
            loc_url:          links.loc,
            locUrl:           links.loc,
            locSentAt:        doc.locSentAt || null,
            locDocumentNumber: doc.locDocumentNumber || null,
            uploadedAt:       doc.uploadedAt
        });
    } catch (err) {
        console.error("[DOCS] my-status error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

/**
 * Enter the HR review queue as soon as both documents are present.
 *
 * Uploading a file only stored it; `uploadStatus` stayed "not_uploaded" until
 * the student separately pressed Submit. The HR "Pending Documents" list
 * queries `uploadStatus: "pending"`, so a student who uploaded both files and
 * did not notice the extra button never appeared there — HR saw
 * "0 submissions" while the files sat in the collection.
 *
 * my-documents.html already expects this: it checks `d.autoSubmitted ||
 * d.uploadStatus === 'pending'` on the upload response and shows "Documents
 * submitted — HR will review them shortly". Nothing ever sent those fields.
 * The explicit Submit button still works and is now a no-op when this has
 * already run.
 *
 * Returns the resulting status, and never throws — a failed notification must
 * not fail the upload that succeeded.
 */
async function autoSubmitWhenComplete(doc, student) {
    if (!doc.addressProofUrl || !doc.marksheetUrl) return { autoSubmitted: false, uploadStatus: doc.uploadStatus };
    if (["pending", "under_review", "approved"].includes(doc.uploadStatus)) {
        return { autoSubmitted: false, uploadStatus: doc.uploadStatus };
    }

    doc.uploadStatus    = "pending";
    doc.uploadedAt      = new Date();
    doc.rejectionReason = null;
    await doc.save();

    try {
        await Student.findByIdAndUpdate(student._id, {
            offerLetterStatus: "pending",
            documentsSubmittedAt: new Date(),
            documentRejectionReason: null
        });
    } catch (err) {
        console.error("[DOCS] auto-submit student update failed:", err.message);
    }

    try {
        await notifyHROfSubmission(student);
    } catch (err) {
        console.error("[DOCS] auto-submit HR notification failed:", err.message);
    }

    return { autoSubmitted: true, uploadStatus: "pending" };
}

/** Email + MailHistory for a new submission. Shared by auto-submit and Submit. */
async function notifyHROfSubmission(student) {
    const subject = `[TEN] New Document Submission — ${student.name} (${student.employeeId})`;
    const base = {
        recipientEmail: HR_NOTIFY_EMAIL,
        recipientName: "HR",
        studentId: student._id,
        subject,
        mailType: "document_submission",
        sentAt: new Date()
    };
    try {
        const transporter = createTransporter();
        await transporter.sendMail({
            from: EMAIL_FROM,
            to: HR_NOTIFY_EMAIL,
            subject,
            html: `<p>Student <strong>${escapeHtml(student.name)}</strong> (${escapeHtml(student.employeeId)}) has submitted their documents for review.</p><p>Please log in to the HR portal → Generate Documents → Pending to review.</p>`
        });
        await MailHistory.create({ ...base, status: "sent" });
    } catch (err) {
        try {
            await MailHistory.create({ ...base, status: "failed", errorMessage: err && err.message ? String(err.message) : "" });
        } catch (_) {}
    }
}

router.post("/documents/upload-address-proof", requireStudent, (req, res, next) => {
    req.docType = "address_proof";
    next();
}, (req, res, next) => {
    docUpload.single("file")(req, res, (err) => {
        if (err) {
            if (err.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({ success: false, message: "File is too large! Maximum limit is 25MB." });
            }
            return res.status(400).json({ success: false, message: err.message || "File upload error" });
        }
        next();
    });
}, async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });
        let doc = await StudentDocument.findOne({ studentId: req.student._id });
        if (!doc) doc = new StudentDocument({ studentId: req.student._id });
        replaceStoredFile(doc.addressProofUrl, req.file.path);
        doc.addressProofUrl = req.file.path;
        if (doc.uploadStatus === "rejected") doc.uploadStatus = "not_uploaded";
        await doc.save();
        const submitted = await autoSubmitWhenComplete(doc, req.student);
        res.json({
            success: true,
            message: submitted.autoSubmitted
                ? "Address proof uploaded — both documents sent to HR for review"
                : "Address proof uploaded successfully",
            fileUrl: `/uploads/documents/${req.file.filename}`,
            ...submitted
        });
    } catch (err) {
        console.error("[DOCS] upload-address-proof error:", err);
        res.status(500).json({ success: false, message: "Upload failed: " + err.message });
    }
});

router.post("/documents/upload-marksheet", requireStudent, (req, res, next) => {
    req.docType = "marksheet";
    next();
}, (req, res, next) => {
    docUpload.single("file")(req, res, (err) => {
        if (err) {
            if (err.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({ success: false, message: "File is too large! Maximum limit is 25MB." });
            }
            return res.status(400).json({ success: false, message: err.message || "File upload error" });
        }
        next();
    });
}, async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });
        let doc = await StudentDocument.findOne({ studentId: req.student._id });
        if (!doc) doc = new StudentDocument({ studentId: req.student._id });
        replaceStoredFile(doc.marksheetUrl, req.file.path);
        doc.marksheetUrl = req.file.path;
        if (doc.uploadStatus === "rejected") doc.uploadStatus = "not_uploaded";
        await doc.save();
        const submitted = await autoSubmitWhenComplete(doc, req.student);
        res.json({
            success: true,
            message: submitted.autoSubmitted
                ? "Marksheet uploaded — both documents sent to HR for review"
                : "Marksheet uploaded successfully",
            fileUrl: `/uploads/documents/${req.file.filename}`,
            ...submitted
        });
    } catch (err) {
        console.error("[DOCS] upload-marksheet error:", err);
        res.status(500).json({ success: false, message: "Upload failed: " + err.message });
    }
});

/**
 * A new resume in place of the one sent at sign-up. It could be sent only once,
 * on the sign-up form, so an intern who chose the wrong file there had to ask HR,
 * and HR could not change it either.
 */
router.post("/documents/upload-resume", requireStudent, async (req, res, next) => {
    try {
        req.profile = await signUpProfile(req.student);
        if (req.profile) return next();
        res.status(404).json({ success: false, message: "We could not find your sign-up form, so your resume cannot be changed here. Please write to HR." });
    } catch (err) {
        console.error("[DOCS] upload-resume error:", err.message);
        res.status(500).json({ success: false, message: "Your resume could not be saved. Please try again." });
    }
}, receiveResume, async (req, res) => {
    try {
        const { _id, resume: old } = req.profile;
        // The wrong file goes too, when it is one of these uploads and no other
        // profile opens it.
        const remove = /^\/uploads\/documents\/resume-\d+-\d+\.pdf$/.test(old) && !(await StudentProfile.exists({ _id: { $ne: _id }, resume: old }));
        await StudentProfile.updateOne({ _id }, { $set: { resume: req.resumePath } });
        if (remove) fs.rm(path.join(uploadsDir, path.basename(old)), { force: true }, () => {});
        res.json({ success: true, filePath: req.resumePath });
    } catch (err) {
        console.error("[DOCS] upload-resume error:", err.message);
        res.status(500).json({ success: false, message: "Your resume could not be saved. Please try again." });
    }
});

router.post("/documents/submit", requireStudent, async (req, res) => {
    try {
        const doc = await StudentDocument.findOne({ studentId: req.student._id });
        if (!doc || !doc.addressProofUrl || !doc.marksheetUrl) {
            return res.status(400).json({ success: false, message: "Please upload both documents first" });
        }
        if (doc.uploadStatus === "pending" || doc.uploadStatus === "under_review" || doc.uploadStatus === "approved") {
            return res.json({ success: true, status: doc.uploadStatus, message: "Already submitted" });
        }

        // Same path the uploads take, so an explicit Submit and an automatic
        // one cannot drift apart in what they set or who they notify.
        await autoSubmitWhenComplete(doc, req.student);

        res.json({ success: true, status: "pending", message: "Documents submitted for HR review" });
    } catch (err) {
        console.error("[DOCS] submit error:", err.message);
        res.status(500).json({ success: false, message: "Submit failed" });
    }
});

// ════════════════════════════════
// HR ADMIN ROUTES
// ════════════════════════════════

router.get("/admin/documents/pending", requireHR, async (req, res) => {
    try {
        const docs = await StudentDocument.find({
            uploadStatus: "pending",
            addressProofUrl: { $ne: null },
            marksheetUrl: { $ne: null }
        }).sort({ uploadedAt: -1 });

        const result = await Promise.all(docs.map(async (doc) => {
            const student = await Student.findById(doc.studentId).select("name email employeeId domain tenure joiningDate").lean();
            if (!student) return null;
            return {
                studentId:      doc.studentId,
                documentId:     doc._id,
                studentName:    student.name,
                studentEmail:   student.email,
                employeeId:     student.employeeId,
                domain:         student.domain,
                tenure:         student.tenure,
                duration:       student.tenure,
                college:        student.collegeName || student.college || "Not provided",
                joiningDate:    student.joiningDate,
                uploadStatus:   doc.uploadStatus,
                uploadedAt:     doc.uploadedAt,
                addressProofUrl: doc.addressProofUrl ? `/uploads/documents/${path.basename(doc.addressProofUrl)}` : null,
                marksheetUrl:    doc.marksheetUrl    ? `/uploads/documents/${path.basename(doc.marksheetUrl)}`    : null
            };
        }));

        res.json({ success: true, count: result.filter(Boolean).length, documents: result.filter(Boolean) });
    } catch (err) {
        console.error("[DOCS] pending error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

/**
 * Makes the offer letter of a student whose documents are waiting, emails it and
 * records it. HR's Send button and the 24-hour job (services/automationCron.js)
 * both come through here: the letter is the same whoever sends it, and there is one.
 *
 * Null when the student is not waiting for a letter, or it is being made right now.
 *
 * @param {string} [sentBy] the HR user who pressed Send; empty for the 24-hour job
 */
async function sendOfferLetter(student, sentBy = "") {
    const docRec = await StudentDocument.claimOfferLetter(student._id);
    if (!docRec) return null;
    try {
        const docNumber = normalizeDocumentNumber(generateDocumentNumber("offer_letter"));

        const fmt = d => d ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }) : "";

        const offerDir = path.join(__dirname, "../../uploads/offer-letters");
        try { fs.mkdirSync(offerDir, { recursive: true }); } catch (_) {}
        const safeEmpId = String(student.employeeId || student._id).replace(/\//g, "-");
        const pdfPath = path.join(offerDir, `${safeEmpId}_offer_letter.pdf`);
        // Made again, a letter HR has corrected stays corrected.
        const asked = overrideFor(student, "OFFER") || {};
        const { start, end } = datesFor(student, "OFFER");
        await generateOfferLetterPDF({
            studentName:    nameFor(student, "OFFER"),
            collegeName:    student.collegeName || student.college || "",
            employeeId:     student.employeeId,
            domain:         asked.domain || student.domain,
            durationText:   asked.tenure || durationTextFor(student),
            mode:           asked.mode,
            startDate:      fmt(start || new Date()),
            endDate:        fmt(end),
            dateIssued:     fmt(new Date()),
            documentNumber: docNumber
        }, pdfPath);

        docRec.uploadStatus     = "approved";
        if (sentBy) docRec.reviewedAt = new Date();
        docRec.autoGenerated    = !sentBy;
        docRec.offerLetterUrl   = `/uploads/offer-letters/${path.basename(pdfPath)}`;
        docRec.offerLetterSentAt = new Date();
        docRec.offerLetterDocumentNumber = docNumber;
        await docRec.save();

        try {
            await Student.findByIdAndUpdate(student._id, {
                offerLetterStatus: 'approved',
                offerLetterGeneratedAt: new Date(),
                documentRejectionReason: null
            });
            console.log(`[Sync] ✓ Synced Offer Letter (approved) to Student ${student._id}`);
        } catch (syncErr) {
            console.error(`[Sync] ✗ Failed to sync Offer Letter to Student:`, syncErr.message);
        }

        let mailStatus = "sent";
        let mailError = "";
        try {
            const mail = {
                from:    EMAIL_FROM,
                to:      student.email,
                subject: `Your Internship Offer Letter — The Entrepreneurship Network`,
                html:    renderEmail({
                    heading: "📄 Your Internship Offer Letter",
                    name: student.name,
                    bodyHtml: `<p style="margin:0 0 14px;">Congratulations — your Internship Offer Letter is attached to this email.</p>
                               <p style="margin:0;">Welcome to TEN. Sign in to your portal to start your task journey and track your progress.</p>`,
                    cta: { label: "Open my portal", url: PORTAL_URL + "/student-dashboard.html" }
                }),
                attachments: [{ filename: "TEN_Offer_Letter.pdf", path: pdfPath }]
            };
            // Sending the batch again no longer reaches this student, so a dropped connection is tried again here.
            await createTransporter().sendMail(mail).catch(() => createTransporter().sendMail(mail));
        } catch (mailErr) {
            console.log("[DOCS] email simulated/fallback handling for", student.email);
            mailStatus = "failed";
            mailError = mailErr && mailErr.message ? String(mailErr.message) : "";
        }

        const studentName = (student.name || `${student.firstName || ""} ${student.lastName || ""}`.trim() || student.email || "").trim();
        const college = (student.collegeName || student.college || "Not provided").trim();

        // When an HR user pressed Generate, credit them by name so the
        // history says who did it, not just "HR Portal".
        await DocumentHistory.logSend({
            studentId: student._id,
            studentName: asked.name || studentName,
            studentEmail: student.email || "",
            employeeId: student.employeeId || "",
            college,
            domain: asked.domain || student.domain || "",
            documentType: "Offer Letter",
            documentKey: "offer_letter",
            documentNumber: docNumber,
            sentAt: new Date(),
            sentBy,
            sentToEmail: student.email || "",
            emailStatus: mailStatus === "failed" ? "failed" : "sent"
        }, sentBy ? "manual" : "automation");

        try {
            await MailHistory.create({
                recipientEmail: student.email || "",
                recipientName: studentName,
                studentId: student._id,
                subject: "Your Internship Offer Letter — The Entrepreneurship Network",
                mailType: "offer_letter",
                sentAt: new Date(),
                status: mailStatus,
                errorMessage: mailError
            });
        } catch (_) {}
        await Notification.notifyStudent(student, {
            email: false,   // the offer letter was just emailed, attached
            title: "📄 Offer Letter Sent",
            message: `Congratulations ${studentName}! Your Internship Offer Letter (${docNumber}) has been generated and emailed to ${student.email || "your registered email"}. You can also download it from My Documents.`,
            type: "success"
        });

        return { studentName, offerLetterUrl: docRec.offerLetterUrl, documentNumber: docNumber, emailStatus: mailStatus };
    } catch (err) {
        // Free to try again straight away.
        await StudentDocument.updateOne({ _id: docRec._id }, { offerLetterStartedAt: null }).catch(() => {});
        throw err;
    }
}

router.post("/admin/documents/generate-offer-letters", requireHR, async (req, res) => {
    try {
        const { studentIds } = req.body;
        if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
            return res.status(400).json({ success: false, message: "No students selected" });
        }

        const results = [];
        for (const sid of studentIds) {
            try {
                const student = await Student.findById(sid);
                const sent = student && await sendOfferLetter(student, hrActor(req));
                if (sent) {
                    results.push({ studentId: sid, success: true, ...sent });
                    continue;
                }
                const { uploadStatus } = (student && await StudentDocument.findOne({ studentId: sid }).lean()) || {};
                results.push({
                    studentId: sid, success: false, skipped: uploadStatus === "approved",
                    error: uploadStatus === "approved" ? "They already have their letter."
                        : uploadStatus === "pending" ? "Their letter is being made right now. Refresh the list in a minute."
                        : "Their documents are not waiting for review."
                });
            } catch (err) {
                console.error("[DOCS] offer letter not made for", String(sid), "-", err.message);
                results.push({ studentId: sid, success: false, error: "The letter could not be made. Please try again." });
            }
        }

        const succeeded = results.filter(r => r.success).length;
        res.json({ success: true, message: `Generated ${succeeded} of ${studentIds.length} offer letters`, results });
    } catch (err) {
        console.error("[DOCS] generate-offer-letters error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

router.get("/documents/my-certificates", requireStudent, async (req, res) => {
    try {
        const student = req.student;

        const stats = {
            attendance:     student.attendancePercentage   || 0,
            performance:    student.performanceScore       || 0,
            taskSubmission: student.taskSubmissionRate     || 0,
            streak:         student.currentStreak          || 0,
            daysRemaining:  null
        };

        let internshipStatus = "active";
        const endDate = derivedEnd(student);
        if (endDate) {
            const daysLeft = Math.ceil((endDate - Date.now()) / (1000 * 60 * 60 * 24));
            stats.daysRemaining = Math.max(0, daysLeft);
            if (daysLeft <= 0) internshipStatus = "completed";
        }

        const docRecord = await StudentDocument.findOne({ studentId: student._id });
        const offerLetterEarned = !!(docRecord && docRecord.offerLetterUrl);

        // certificateFile knows the real file names (the Employee ID's slashes
        // become dashes). Joining the raw ID made "TEN/SDE/1_loc.pdf" — a path
        // through folders that do not exist — so nothing was ever found.
        const certFile = require("../../services/certificateFile");
        const locEarned  = !!certFile.findFor(student, "LOC");
        const lorEarned  = !!certFile.findFor(student, "LOR");
        const starEarned = !!certFile.findFor(student, "STAR");

        const { getStarGrade } = require("../../services/automationCron");
        let starInfo = { grade: '', label: '' };
        try {
            starInfo = getStarGrade(stats);
        } catch (_) {}

        let journeyStage = "registered";
        if (offerLetterEarned) journeyStage = "offer_received";
        else if (docRecord && (docRecord.addressProofUrl || docRecord.marksheetUrl)) journeyStage = "docs_uploaded";
        if (internshipStatus === "active" && offerLetterEarned) journeyStage = "internship";
        if (locEarned || lorEarned || starEarned) journeyStage = "certified";

        /*
         * The files themselves are private (server.js answers 404 under
         * /uploads/certificates, /uploads/offer-letters and /uploads/loc), so a
         * student is given the signed-in download route, never a file path.
         * A file path here is exactly how My Certificates came to 404.
         */
        const dl = (type) => `/api/v2/certificates/download/${type}?employeeId=${encodeURIComponent(student.employeeId || "")}`;
        res.json({
            success: true,
            internshipStatus,
            stats,
            certificates: {
                offerLetter: {
                    earned:        offerLetterEarned,
                    url:           offerLetterEarned ? dl("OFFER") : null,
                    earnedAt:      docRecord?.offerLetterSentAt || null,
                    autoGenerated: docRecord?.autoGenerated || false
                },
                loc: {
                    earned:   locEarned,
                    url:      locEarned  ? dl("LOC")  : null,
                    earnedAt: null,
                    eligible: stats.attendance >= 75
                },
                lor: {
                    earned:   lorEarned,
                    url:      lorEarned  ? dl("LOR")  : null,
                    earnedAt: null,
                    eligible: stats.attendance >= 75 && stats.performance >= 70
                },
                starPerformance: {
                    earned:     starEarned,
                    url:        starEarned ? dl("STAR") : null,
                    earnedAt:   null,
                    grade:      starInfo.grade,
                    gradeLabel: starInfo.label
                }
            },
            journeyStage
        });
    } catch (err) {
        console.error("[DOCS] my-certificates error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

router.post("/admin/documents/generate-lor/:studentId", requireHR, async (req, res) => {
    try {
        const student = await Student.findById(req.params.studentId);
        if (!student) return res.status(404).json({ success: false, message: "Student not found" });

        const { force } = req.body;

        const { total, approved } = await lessonCounts(student);
        const completionPercent = total > 0 ? Math.round((approved / total) * 100) : 0;
        if (completionPercent < 50 && !force) {
            return res.json({
                success: false,
                warning: true,
                message: `Student has only completed ${completionPercent}% of the internship (LOR requires at least 50% completion). Do you still want to generate and send LOR anyway?`
            });
        }

        const v2Certificates = require("./certificates");
        const certResult = await v2Certificates.generateAndSaveCert(student._id.toString(), 'LOR', student);

        res.json({
            success: true,
            message: `LOR generated and synced to Student portal.`,
            completionPercent
        });
    } catch (err) {
        console.error("[DOCS] generate-lor error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

router.patch("/admin/documents/reject/:studentId", requireHR, async (req, res) => {
    try {
        const { rejectionReason } = req.body;
        const doc = await StudentDocument.findOne({ studentId: req.params.studentId });
        if (!doc) return res.status(404).json({ success: false, message: "Document record not found" });

        doc.uploadStatus    = "rejected";
        doc.rejectionReason = rejectionReason || "Documents did not meet the requirements. Please re-upload.";
        doc.reviewedAt      = new Date();
        await doc.save();

        await Student.findByIdAndUpdate(req.params.studentId, {
            offerLetterStatus: "rejected",
            documentRejectionReason: doc.rejectionReason
        });

        try {
            const student = await Student.findById(req.params.studentId).select("email name");
            if (student) {
                const transporter = createTransporter();
                await transporter.sendMail({
                    from:    EMAIL_FROM,
                    to:      student.email,
                    subject: `[TEN] Document Review Update`,
                    html:    renderEmail({
                        heading: "📋 Your documents need re-submitting",
                        name: student.name,
                        bodyHtml: `<p style="margin:0;">Your submitted documents have been reviewed and need to be uploaded again.</p>`,
                        panel: { label: "REASON", html: escapeHtml(doc.rejectionReason || "No reason given") },
                        cta: { label: "Re-upload my documents", url: PORTAL_URL + "/student-dashboard.html" },
                        note: "Nothing else is affected — your place on the programme is unchanged."
                    })
                });
            }
        } catch (_) {}

        res.json({ success: true, message: "Documents rejected", rejectionReason: doc.rejectionReason });
    } catch (err) {
        console.error("[DOCS] reject error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

module.exports = router;
module.exports.studentDownloadLinks = studentDownloadLinks;
module.exports.sendOfferLetter = sendOfferLetter;

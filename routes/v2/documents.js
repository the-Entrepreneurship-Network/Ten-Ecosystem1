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
const StudentDocument     = require("../../models/new/StudentDocument");
const StudentTaskProgress = require("../../models/new/StudentTaskProgress");
const { generateOfferLetterPDF } = require("../../services/v2/offerLetterService");
const { generateLORPDF } = require("../../services/v2/lorService");
const { generateLOCPDF } = require("../../services/v2/locService");
const { addDegrees, overrideFor } = require("../../services/certificateDates");
const DocumentHistory     = require("../../models/DocumentHistory");
const MailHistory         = require("../../models/MailHistory");
const Notification        = require("../../models/Notification");
const { generateDocumentNumber, normalizeDocumentNumber } = require("../../utils/documentNumber");
const { replaceStoredFile } = require("../../utils/replaceStoredFile");

// ── Multer storage for documents ──
const uploadsDir = path.join(__dirname, "../../uploads/documents");
try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_) {}

const docStorage = multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
        const studentId = req.student?._id?.toString() || "unknown";
        const ext       = path.extname(file.originalname).toLowerCase();
        const type      = req.docType || "file";
        cb(null, `${studentId}_${type}${ext}`);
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

async function tryAutoGenerateLOC(student) {
    try {
        const [totalCount, approvedCount] = await Promise.all([
            StudentTaskProgress.countDocuments({ studentId: student._id }),
            StudentTaskProgress.countDocuments({ studentId: student._id, status: "approved" })
        ]);
        if (!totalCount || approvedCount < totalCount) return;

        let doc = await StudentDocument.findOne({ studentId: student._id });
        if (doc && doc.locUrl) return;

        const locDir = path.join(__dirname, "../../uploads/loc");
        try { fs.mkdirSync(locDir, { recursive: true }); } catch (_) {}

        const docNumber = normalizeDocumentNumber(generateDocumentNumber("loc"));
        const joining   = student.joiningDate ? new Date(student.joiningDate) : new Date();
        const tenureDays = student.tenure === "45 Days" ? 45 : student.tenure === "1 Month" ? 30 : student.tenure === "3 Months" ? 90 : student.tenure === "6 Months" ? 180 : 45;
        const endDate   = new Date(joining.getTime() + tenureDays * 24 * 3600 * 1000);
        const fmt = d => d.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

        const outPath = path.join(locDir, `${student._id}_loc.pdf`);
        await generateLOCPDF({
            studentName:       student.name,
            employeeId:        student.employeeId,
            domain:            student.domain,
            degreeCourse:      (await addDegrees([student]))[0].degreeCourse,
            collegeName:       student.collegeName || student.college,
            gender:            student.gender,
            durationText:      student.tenure,
            startDate:         fmt(joining),
            endDate:           fmt(endDate),
            dateIssued:        fmt(new Date()),
            documentNumber:    docNumber,
            completionPercent: 100
        }, outPath);

        const locUrl = `/uploads/loc/${path.basename(outPath)}`;

        if (!doc) doc = new StudentDocument({ studentId: student._id });
        doc.locUrl           = locUrl;
        doc.locSentAt        = new Date();
        doc.locDocumentNumber = docNumber;
        await doc.save();

        try {
            await Student.findByIdAndUpdate(student._id, {
                locStatus: 'issued',
                locIssuedAt: new Date()
            });
            console.log(`[Sync] ✓ Synced LOC (issued) to Student ${student._id}`);
        } catch (syncErr) {
            console.error(`[Sync] ✗ Failed to sync LOC to Student:`, syncErr.message);
        }

        const studentName = (student.name || student.email || "").trim();
        // This runs off the back of the last task approval, with nobody at a
        // keyboard — automation, and now it says so. It used to log
        // `sentBy: "System"` and no method at all, which the history then
        // classified by matching the word "system".
        await DocumentHistory.logSend({
            studentId:      student._id,
            studentName,
            studentEmail:   student.email || "",
            employeeId:     student.employeeId || "",
            college:        student.collegeName || student.college || "Not provided",
            domain:         student.domain || "",
            documentType:   "Letter of Completion",
            documentKey:    "loc",
            documentNumber: docNumber,
            sentAt:         new Date(),
            sentBy:         "Auto System",
            sentToEmail:    student.email || ""
        }, "automation");

        try {
            const transporter = createTransporter();
            await transporter.sendMail({
                from:        EMAIL_FROM,
                to:          student.email,
                subject:     "Congratulations! Your Letter of Completion — The Entrepreneurship Network",
                html:        renderEmail({
                    heading: "🎓 Your Letter of Completion",
                    name: student.name,
                    bodyHtml: `<p style="margin:0 0 14px;">Congratulations on completing <b style="color:#f5c542;">100%</b> of your internship programme.</p>
                               <p style="margin:0;">Your Letter of Completion is attached to this email, and it is always available in your Student Portal under <b>My Documents</b>.</p>`,
                    cta: { label: "Open My Documents", url: PORTAL_URL + "/student-dashboard.html" },
                    note: "Keep this document — employers can verify it against our records."
                }),
                attachments: [{ filename: "TEN_Letter_of_Completion.pdf", path: outPath }]
            });
        } catch (_) {}
        await Notification.notifyStudent(student, {
            // The mail above IS this message, with the PDF attached. The
            // notification is its in-app mirror, not a second send.
            email: false,
            title: "🎓 Letter of Completion Issued",
            message: `Congratulations ${student.name}! You completed 100% of your internship programme. Your Letter of Completion (${docNumber}) is available under My Documents and has been emailed to you.`,
            type: "success"
        });

        console.log(`[DOCS] LOC auto-generated for student: ${student.name} (${student.employeeId})`);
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

router.get("/documents/my-status", requireStudent, async (req, res) => {
    try {
        let doc = await StudentDocument.findOne({ studentId: req.student._id });
        if (!doc) {
            doc = await StudentDocument.create({ studentId: req.student._id });
        }

        tryAutoGenerateLOC(req.student).catch(() => {});

        const links = studentDownloadLinks(doc, req.student);
        res.json({
            success:         true,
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

router.post("/admin/documents/generate-offer-letters", requireHR, async (req, res) => {
    try {
        const { studentIds } = req.body;
        if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
            return res.status(400).json({ success: false, message: "No students selected" });
        }

        const results = [];
        const offerDir = path.join(__dirname, "../../uploads/offer-letters");
        try { fs.mkdirSync(offerDir, { recursive: true }); } catch (_) {}

        for (const sid of studentIds) {
            let docRec = null;
            try {
                const student = await Student.findById(sid);
                docRec = student && await StudentDocument.claimOfferLetter(sid);
                if (!docRec) {
                    const { uploadStatus } = (student && await StudentDocument.findOne({ studentId: sid }).lean()) || {};
                    results.push({
                        studentId: sid, success: false, skipped: uploadStatus === "approved",
                        error: uploadStatus === "approved" ? "They already have their letter."
                            : uploadStatus === "pending" ? "Their letter is being made right now. Refresh the list in a minute."
                            : "Their documents are not waiting for review."
                    });
                    continue;
                }

                const docNumber = normalizeDocumentNumber(generateDocumentNumber("offer_letter"));

                const joining = student.joiningDate ? new Date(student.joiningDate) : new Date();
                const tenureDays = student.tenure === "45 Days" ? 45 : student.tenure === "1 Month" ? 30 : student.tenure === "3 Months" ? 90 : student.tenure === "6 Months" ? 180 : 45;
                const endDate   = new Date(joining.getTime() + tenureDays * 24 * 3600 * 1000);
                const fmt = d => d.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

                const safeEmpId = String(student.employeeId || sid).replace(/\//g, "-");
                const pdfPath = path.join(offerDir, `${safeEmpId}_offer_letter.pdf`);
                // Made again, a letter HR has corrected stays corrected.
                const asked = overrideFor(student, "OFFER") || {};
                await generateOfferLetterPDF({
                    studentName:    asked.name || student.name,
                    collegeName:    student.collegeName || student.college || "",
                    employeeId:     student.employeeId,
                    domain:         asked.domain || student.domain,
                    durationText:   asked.tenure || student.tenure,
                    mode:           asked.mode,
                    startDate:      fmt(asked.start || joining),
                    endDate:        fmt(asked.end || endDate),
                    dateIssued:     fmt(new Date()),
                    documentNumber: docNumber
                }, pdfPath);

                docRec.uploadStatus     = "approved";
                docRec.reviewedAt       = new Date();
                docRec.offerLetterUrl   = `/uploads/offer-letters/${path.basename(pdfPath)}`;
                docRec.offerLetterSentAt = new Date();
                docRec.offerLetterDocumentNumber = docNumber;
                await docRec.save();

                try {
                    await Student.findByIdAndUpdate(sid, {
                        offerLetterStatus: 'approved',
                        offerLetterGeneratedAt: new Date(),
                        documentRejectionReason: null
                    });
                    console.log(`[Sync] ✓ Synced Offer Letter (approved) to Student ${sid}`);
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

                // An HR user pressed Generate — credit them by name so the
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
                    sentBy: hrActor(req),
                    sentToEmail: student.email || "",
                    emailStatus: mailStatus === "failed" ? "failed" : "sent"
                }, "manual");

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

                results.push({
                    studentId: sid,
                    success: true,
                    studentName,
                    offerLetterUrl: docRec.offerLetterUrl,
                    documentNumber: docNumber,
                    emailStatus: mailStatus
                });
            } catch (err) {
                console.error("[DOCS] offer letter not made for", String(sid), "-", err.message);
                // Free to try again straight away.
                if (docRec) await StudentDocument.updateOne({ _id: docRec._id }, { offerLetterStartedAt: null }).catch(() => {});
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
        if (student.joiningDate) {
            const joining = new Date(student.joiningDate);
            const tenureDays = student.tenure === "45 Days" ? 45 : student.tenure === "1 Month" ? 30 : student.tenure === "3 Months" ? 90 : 180;
            const endDate = student.internshipEndDate || new Date(joining.getTime() + tenureDays * 24 * 3600 * 1000);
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

        const [totalCount, approvedCount] = await Promise.all([
            StudentTaskProgress.countDocuments({ studentId: student._id }),
            StudentTaskProgress.countDocuments({ studentId: student._id, status: "approved" })
        ]);
        const livePercent = totalCount > 0 ? Math.round((approvedCount / totalCount) * 100) : 0;
        /*
         * The better of now and before the track grew.
         *
         * Lengthening the short tracks moved the denominator under students who
         * were already part-way through one: 4 of 4 became 4 of 8. Judging them
         * on the new figure would withdraw an LOR they had already qualified for,
         * for work they had already done. See preExpansionCompletionPercent.
         */
        const completionPercent = Math.max(livePercent, student.preExpansionCompletionPercent || 0);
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

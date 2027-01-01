// NEW FEATURE: Certificate + Psychology Trigger Routes
// All routes under /api/v2/certificates/ and /api/v2/psychology/
"use strict";

const express             = require("express");
const router              = express.Router();
const path                = require("path");
const fs                  = require("fs");
const Student             = require("../../models/Student");
const { findSessionStudent } = require('../../middleware/sessionAuth');
if (!Student.schema.path("starContributionFeedback")) {
  Student.schema.add({ starContributionFeedback: { type: String, default: null } });
}
const StudentCertificate  = require("../../models/new/StudentCertificate");
const DocumentHistory     = require("../../models/DocumentHistory");
const MailHistory         = require("../../models/MailHistory");
const Notification        = require("../../models/Notification");
const PsychologyTrigger   = require("../../models/new/PsychologyTrigger");
const StudentTaskProgress = require("../../models/new/StudentTaskProgress");
const paymentConfig       = require("../../config/payment");
const certFile            = require("../../services/certificateFile");
const letterFines         = require("../../services/letterFines");
const { hasEndedOnRecord } = require("../../utils/internshipStatus");
const { generateCertificateId, generateExpertCertificate, generateNanoCertificate, generateFellowshipCertificate } = require("../../services/v2/certificateService");

/*
 * What a course certificate costs. One flat price per tier, set in
 * config/payment.js — the same figure the checkout charges and the QR encodes.
 * (Tenure-based prices used to live here as a second copy; the second copy is
 * how the card and the bill drift apart.) The tenure argument is kept so the
 * callers need not change.
 */
function getCertificatePrice(type, studentTenure) { // eslint-disable-line no-unused-vars
    return paymentConfig.CERT_PRICES[type] || paymentConfig.CERT_PRICES.expert;
}

// ── HR Auth middleware (for future admin cert routes if needed) ──
// ── Auth middleware ──
// Both guards used to trust the client: requireHR accepted any Authorization
// header starting with "Bearer hr_", and requireStudent read the employeeId
// straight out of a header/body/query. They now come from the shared
// session-derived guards.
const { requireHR, requireStudent, requireStaff, requireSelfOrStaff } = require("../../middleware/sessionAuth");
const { validateOfficialPullRequestUrl } = require("../../config/github");

// ── Compute completion percentage from task progress ──
async function getCompletionPercent(studentId) {
    try {
        const [totalCount, approvedCount] = await Promise.all([
            StudentTaskProgress.countDocuments({ studentId }),
            StudentTaskProgress.countDocuments({ studentId, status: "approved" })
        ]);
        if (!totalCount) return 0;
        return Math.round((approvedCount / totalCount) * 100);
    } catch (_) { return 0; }
}

// ── Compute leaderboard rank (top X% in cohort) ──
//
// One aggregation, not one query per classmate.
//
// This used to load every student in the domain and then fire a separate
// countDocuments for each of them, all concurrently, on EVERY load of the My
// Certificates page. In a domain with 200 students that is 200 simultaneous
// queries to answer one number — slow at best, and a reliable way to exhaust
// the connection pool under load, at which point the whole page fails.
async function getCohortRankPercent(student) {
    try {
        const domainStudents = await Student.find({ domain: student.domain }).select("_id").lean();
        if (!domainStudents.length) return 50;

        const ids = domainStudents.map(s => s._id);
        const counts = await StudentTaskProgress.aggregate([
            { $match: { studentId: { $in: ids }, status: "approved" } },
            { $group: { _id: "$studentId", cnt: { $sum: 1 } } }
        ]);

        // Students with no approvals are absent from the aggregation and must
        // still be ranked — they are the bottom of the cohort, not missing
        // from it.
        const byId = new Map(counts.map(c => [String(c._id), c.cnt]));
        const scores = domainStudents
            .map(s => ({ id: String(s._id), cnt: byId.get(String(s._id)) || 0 }))
            .sort((a, b) => b.cnt - a.cnt);

        const myIdx = scores.findIndex(s => s.id === String(student._id));
        if (myIdx === -1) return 50;
        return Math.round((myIdx / scores.length) * 100); // 0 = top
    } catch (err) {
        console.warn("[My-Certs] cohort rank unavailable:", err.message);
        return 50;
    }
}

// ── Determine unlock state for each cert type ──
async function getCertStatus(student) {
    const completionPct = await getCompletionPercent(student._id);
    const cohortRankPct = await getCohortRankPercent(student);

    // Days since joining
    let daysSinceJoin = 0;
    if (student.joiningDate) {
        const j = new Date(student.joiningDate);
        daysSinceJoin = Math.floor((Date.now() - j.getTime()) / (1000 * 60 * 60 * 24));
    }

    // Check if student has completed coin redemptions for each certificate type
    let redeemedKeys = new Set();
    try {
        const CoinRedemption = require('../../models/new/CoinRedemption');
        const completedRedemptions = await CoinRedemption.find({
            employeeId: student.employeeId,
            itemType: 'certificate',
            status: 'completed'
        }).select('itemKey').lean();
        redeemedKeys = new Set(completedRedemptions.map(r => r.itemKey));
    } catch (_) {}

    const expertUnlocked     = completionPct >= 30 || redeemedKeys.has('cert_expert');
    const nanoDegreeUnlocked = completionPct >= 70 || redeemedKeys.has('cert_nano');
    // Fellowship requires BOTH conditions: top 10% cohort rank AND 70%+ completion, or purchased
    const fellowshipUnlocked = (cohortRankPct <= 10 && completionPct >= 70) || redeemedKeys.has('cert_fellowship');

    return { completionPct, cohortRankPct, daysSinceJoin, expertUnlocked, nanoDegreeUnlocked, fellowshipUnlocked };
}

const CERT_TYPES = ["expert", "nano_degree", "fellowship"];

/*
 * Why this course certificate cannot be released to this student yet, or
 * null when it can. One answer for every route that hands one out — the PDF
 * step had no check at all, so any signed-in student could make any tier's
 * PDF without earning it or paying for it.
 *
 *   earned     completion / cohort rank (getCertStatus)
 *   deferred   a Studio fee they chose to pay at the end
 *   paid       an admin-approved UPI payment, a paid track, or coins
 */
async function releaseBlock(student, type) {
    const status = await getCertStatus(student);
    const unlocked = { expert: status.expertUnlocked, nano_degree: status.nanoDegreeUnlocked,
        fellowship: status.fellowshipUnlocked }[type];
    if (!unlocked) return { code: 403, message: "You have not unlocked this certificate yet." };

    const studio = await require("../../services/studioAccess").getStudioAccess(student);
    if (studio.feeDue) {
        return { code: 402, studioFeeDue: studio.feeDue,
            message: `You chose to pay after completion. Settle ${studio.feeDue.name} `
                + `(₹${studio.feeDue.amount}) and your certificate is released straight away.` };
    }

    const settled = await require("../../services/certificateEntitlement").feeSettled(student, type);
    if (settled.covered) return null;
    return settled.verifying
        ? { code: 402, verifying: true, message: "Your payment is being verified (within 24 hours). You will get an email when it is approved, and the download opens on My Certificates." }
        : { code: 402, price: getCertificatePrice(type), checkoutUrl: `/certificate-checkout.html?type=${type}`,
            message: `This certificate is ₹${getCertificatePrice(type)}. Get it from My Certificates.` };
}

/* Make the student's PDF for this tier, record it, and return where it is. */
async function issueCoursePdf(student, type) {
    let certRecord = await StudentCertificate.findOne({ studentId: student._id, certificateType: type });
    if (!certRecord) {
        certRecord = new StudentCertificate({ studentId: student._id, certificateType: type, domain: student.domain });
    }
    if (!certRecord.certificateId) {
        certRecord.certificateId = generateCertificateId(type);
    }

    const certDir = path.join(__dirname, "../../uploads/certificates");
    try { fs.mkdirSync(certDir, { recursive: true }); } catch (_) {}
    const outPath = path.join(certDir, `${student._id}_${type}.pdf`);

    // The same dates as on the letters. A list of plans here knew neither 1 Week
    // nor 15 Days, and gave both an end date 180 days after the start.
    const { derivedStart, derivedEnd } = require("../../services/certificateDates");
    const fmt = d => d ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }) : "";

    // The certificate states what it took, so it gets the real figures: the
    // share of tasks approved and, for the Fellowship, the cohort rank.
    const status = await getCertStatus(student).catch(() => ({}));
    const data = {
        studentName:   student.name,
        domain:        student.domain,
        tenure:        student.tenure,
        durationText:  student.tenure,
        startDate:     fmt(derivedStart(student)),
        endDate:       fmt(derivedEnd(student)),
        certificateId: certRecord.certificateId,
        completionPct: status.completionPct,
        cohortRankPct: status.cohortRankPct,
        issuedAt:      certRecord.issuedAt || new Date()
    };

    if (type === "expert")           await generateExpertCertificate(data, outPath);
    else if (type === "nano_degree") await generateNanoCertificate(data, outPath);
    else if (type === "fellowship")  await generateFellowshipCertificate(data, outPath);

    // The file is private (server.js turns /uploads/certificates away), so the
    // address a student is given is the signed-in download route, never the
    // file path. The raw path here is what made every Download a 404.
    const pdfUrl = `/api/v2/certificates/course-pdf/${type}`;
    certRecord.pdfUrl          = pdfUrl;
    certRecord.issuedAt        = certRecord.issuedAt || new Date();
    certRecord.claimedAt       = certRecord.claimedAt || new Date();
    certRecord.paymentStatus   = "paid";
    certRecord.verificationUrl = `${process.env.BASE_URL || ""}/cert-verify.html?id=${certRecord.certificateId}`;
    await certRecord.save();

    try {
        const studentName =
            (student.name || `${student.firstName || ""} ${student.lastName || ""}`.trim() || student.email || "").trim();
        const college = (student.collegeName || student.college || "Not provided").trim();
        const docTypeMap = { expert: "Expert Certificate", nano_degree: "Nano Degree", fellowship: "Fellowship" };
        const docKeyMap = { expert: "expert_certificate", nano_degree: "nano_degree", fellowship: "fellowship" };
        await DocumentHistory.logSend({
            studentId: student._id,
            studentName,
            studentEmail: student.email || "",
            employeeId: student.employeeId || "",
            college,
            domain: student.domain || certRecord.domain || "",
            documentType: docTypeMap[type] || "Certificate",
            documentKey: docKeyMap[type] || "certificate",
            documentNumber: certRecord.certificateId,
            sentAt: certRecord.issuedAt || new Date(),
            sentBy: "HR Portal",
            sentToEmail: student.email || ""
        });
    } catch (_) {}

    return { outPath, pdfUrl, certRecord };
}

// ════════════════════════════════
// CERTIFICATE ROUTES
// ════════════════════════════════

// GET /api/v2/certificates/my-certs — smart unified handler
//
// "my-certs" means the signed-in student's certificates. The employeeId used
// to be taken from the query string, the body or an x-employee-id header, so
// anyone could read anyone else's certificate state — including the base64
// PDFs — by naming their employee ID. It now comes from the session, and staff
// may look up another student explicitly.
async function handleMyCerts(req, res) {
  try {
    const session = req.session || {};
    const isStaff = !!(session.coordinator || session.hr || session.adminUser);

    // The student's own identity, resolved the resilient way: a session that
    // names a real account is valid whatever shape its employeeId is in. Doing
    // this by hand is how two other endpoints produced sign-in loops.
    const me = await findSessionStudent(req);
    const sessionEmployeeId = (me && me.employeeId) || (session.student && session.student.employeeId) || "";

    const requestedId = (req.query && req.query.employeeId) || (req.body && req.body.employeeId);

    /*
     * Whose certificates are these?
     *
     * This used to read `isStaff ? requestedId : sessionEmployeeId`, so the
     * moment a browser held a staff session the student half was ignored
     * entirely. One person signed into both the admin console and their own
     * student account — the ordinary case while testing, and for any staff
     * member who is also an intern — opened "My Certificates" and was told to
     * name a student, because `requestedId` was empty and their own session had
     * been discarded on the way past.
     *
     * The page is called MY certificates. So: an explicit lookup wins, but only
     * for staff; otherwise it is always your own, and only a session with
     * neither is asked to name somebody.
     */
    const targetId = (isStaff && requestedId) ? requestedId : (sessionEmployeeId || "");

    if (!isStaff && !sessionEmployeeId) {
      res.set('X-Session-Expired', '1');
      return res.status(401).json({ success: false, message: "Please sign in to continue." });
    }

    if (!targetId) {
      // Reached when a STAFF session opens this page without naming a student.
      // Staff have no certificates of their own, and the previous bare `error`
      // key rendered as the generic "Could not load certificates." — which
      // reads as a broken page rather than the wrong page.
      return res.status(400).json({
        success: false,
        message: "This page shows a student's own certificates. Open it from a student account, or add ?employeeId=... to look one up.",
        error: 'employeeId query parameter or header is required'
      });
    }

    const student = await Student.findOne({ employeeId: String(targetId) });
    if (!student) {
      return res.status(404).json({ success: false, message: 'No student found with that Employee ID.', error: 'Not found' });
    }

    // ── Both shapes, one response ────────────────────────────────────────
    //
    // Two pages read this route and each needs a different half of it:
    //
    //   my-certificates.html  wants  expert / nano_degree / fellowship
    //   my-documents.html     wants  offerLetterStatus / locStatus / lorStatus
    //                                / starStatus + hasLocPdf + document numbers
    //
    // It used to return one or the other, chosen by a branch that turned on
    // whether an employeeId had been passed in the query. After identity moved
    // to the session, a student's own `?employeeId=` was (correctly) ignored —
    // which meant a student ALWAYS took the first branch. So every request from
    // my-documents.html came back holding expert/nano/fellowship, the document
    // table read `data.locStatus` and friends off an object that had none of
    // them, and every row in the OFFICIAL DOCUMENTS table rendered
    // "Not Available / Not yet issued" — including certificates that had
    // genuinely been issued and were sitting in the database.
    //
    // The two payloads share no key names, so there is nothing to choose
    // between: build both and send both. Neither page has to change, and a
    // certificate HR issues is visible the moment it exists.
    const payload = { success: true, employeeId: student.employeeId };

    // ── the course certificates (my-certificates.html) ───────────────────
    try {
      const status = await getCertStatus(student);

      // Already-issued certificate records. These are decoration: whether a
      // certificate is UNLOCKED comes from getCertStatus above, and this only
      // adds the download link for one already issued. An error here used to
      // take the whole page down to "Could not load certificates." — the
      // student could not even see their progress, over a record that in most
      // cases does not exist yet.
      const certMap = {};
      try {
        const certs = await StudentCertificate.find({ studentId: student._id }).lean();
        certs.forEach(c => { certMap[c.certificateType] = c; });
      } catch (certErr) {
        console.error("[My-Certs] could not read issued certificates for " +
          student.employeeId + ":", certErr.message);
      }
      const rec = (k) => certMap[k]
        ? { certificateId: certMap[k].certificateId, pdfUrl: certMap[k].pdfUrl, issuedAt: certMap[k].issuedAt }
        : null;

      payload.expert = {
        unlocked:      status.expertUnlocked,
        completionPct: status.completionPct,
        threshold:     30,
        record:        rec("expert")
      };
      payload.nano_degree = {
        unlocked:      status.nanoDegreeUnlocked,
        completionPct: status.completionPct,
        threshold:     70,
        record:        rec("nano_degree")
      };
      payload.fellowship = {
        visible:       status.fellowshipUnlocked,
        unlocked:      status.fellowshipUnlocked,
        cohortRankPct: status.cohortRankPct,
        completionPct: status.completionPct,
        threshold:     10,
        record:        rec("fellowship")
      };
      payload.paymentEnabled = paymentConfig.PAYMENT_ENABLED;
      payload.prices = {
        expert:      getCertificatePrice("expert", student.tenure),
        nano_degree: getCertificatePrice("nano_degree", student.tenure),
        fellowship:  getCertificatePrice("fellowship", student.tenure)
      };

      // Whose fee is already settled, and how. A paid track waives one of these
      // (services/tenureBenefits.js) and the screen had no way to know, so it
      // went on quoting the full price for a certificate the student had
      // already been given. Never fatal: a lookup failure leaves the cards
      // exactly as they were before this existed.
      try {
        payload.feeSettled = await require("../../services/certificateEntitlement").feeSettledAll(student);
        const premium = require("../../utils/premium").getPremiumStatus(student);
        payload.planName = premium.premium ? premium.plan : "";
        /* "Learn now, pay when you finish" is the offer. The certificate is
           what waits for the money — said here rather than sprung on them at
           the download button. */
        payload.studioFeeDue = (await require("../../services/studioAccess").getStudioAccess(student)).feeDue;
      } catch (feeErr) {
        console.error("[My-Certs] fee entitlement lookup failed for " +
          student.employeeId + ":", feeErr.message);
      }
    } catch (courseErr) {
      // The document half is the half a student is usually here for. A failure
      // computing course progress must not take it down with it.
      console.error("[My-Certs] course certificate status failed for " +
        student.employeeId + ":", courseErr.message);
    }

    // ── the official documents (my-documents.html) ───────────────────────
    const doc = student.toObject ? student.toObject() : student;
    payload.name              = doc.name || doc.fullName || "";
    payload.locStatus         = doc.locStatus;
    payload.locIssuedAt       = doc.locIssuedAt;
    payload.lorStatus         = doc.lorStatus;
    payload.lorIssuedAt       = doc.lorIssuedAt;
    payload.starStatus        = doc.starStatus;
    payload.starIssuedAt      = doc.starIssuedAt;
    payload.starContribution  = doc.starContribution;
    payload.starContributionFeedback = doc.starContributionFeedback;
    payload.offerLetterStatus = doc.offerLetterStatus;
    payload.offerLetterGeneratedAt = doc.offerLetterGeneratedAt;
    payload.documentRejectionReason = doc.documentRejectionReason;
    payload.attendancePercentage = doc.attendancePercentage;
    payload.performanceScore  = doc.performanceScore;
    payload.pendingFines      = await letterFines.openFines(doc);

    // The PDFs themselves never leave the server here — only whether one
    // exists, which is all the page needs to draw a Download button.
    payload.hasLocPdf   = certFile.isIssued(doc, 'LOC');
    payload.hasLorPdf   = certFile.isIssued(doc, 'LOR');
    payload.hasStarPdf  = certFile.isIssued(doc, 'STAR');
    payload.hasOfferPdf = certFile.isIssued(doc, 'OFFER');

    // Certificates issued by HR bypassing the normal checks. The student is
    // told plainly that HR issued it — nothing about the override reason,
    // which is between HR and the admin portal.
    payload.hrIssued = {
      LOC:  !!doc.locIssuedByOverride,
      LOR:  !!doc.lorIssuedByOverride,
      STAR: !!doc.starIssuedByOverride
    };

    try {
      const StudentDocument = require("../../models/new/StudentDocument");
      const docRec = await StudentDocument.findOne({ studentId: student._id }).lean();
      if (docRec) {
        // The printed document numbers, so the portal can offer a "Verify"
        // link — the same check an employer runs, from the student's own page.
        payload.offerDocumentNumber = docRec.offerLetterDocumentNumber || null;
        payload.locDocumentNumber   = docRec.locDocumentNumber || null;
        payload.lorDocumentNumber   = docRec.lorDocumentNumber || null;
        if (!payload.offerLetterStatus || payload.offerLetterStatus === 'not_uploaded' || payload.offerLetterStatus === 'not_eligible') {
          payload.offerLetterStatus = docRec.uploadStatus || 'not_uploaded';
        }
        if (docRec.offerLetterUrl) {
          payload.hasOfferPdf = true;
          payload.offerLetterStatus = 'issued';
          if (docRec.offerLetterSentAt && !payload.offerLetterGeneratedAt) {
            payload.offerLetterGeneratedAt = docRec.offerLetterSentAt;
          }
        }
        if (docRec.locUrl) {
          payload.hasLocPdf = true;
          payload.locStatus = 'issued';
          if (docRec.locSentAt && !payload.locIssuedAt) payload.locIssuedAt = docRec.locSentAt;
        }
        if (docRec.lorUrl) {
          payload.hasLorPdf = true;
          payload.lorStatus = 'issued';
          if (docRec.lorSentAt && !payload.lorIssuedAt) payload.lorIssuedAt = docRec.lorSentAt;
        }
        if (docRec.rejectionReason && !payload.documentRejectionReason) {
          payload.documentRejectionReason = docRec.rejectionReason;
        }
      }
    } catch (fallbackErr) {
      console.error('[My-Certs] StudentDocument fallback error:', fallbackErr.message);
    }

    return res.json(payload);
  } catch(e) {
    // `success` and `message`, not a bare `error`.
    //
    // my-certificates.html checks `d.success` and falls back to the string
    // "Could not load certificates." when there is no `message` — so this
    // handler's real reason never reached anyone, on screen or in a bug
    // report. The page now shows what the server actually said.
    const who = (req.session && req.session.student && req.session.student.employeeId) || 'unknown';
    console.error('[My-Certs] failed for ' + who + ':', e.stack || e.message);
    res.status(500).json({
      success: false,
      message: 'Could not load your certificates: ' + e.message,
      error: e.message
    });
  }
}

router.get("/certificates/my-certs", async (req, res) => {
    return handleMyCerts(req, res);
});

// GET /api/v2/certificates/preview/:type
// Returns cert preview info (blurred until unlocked)
router.get("/certificates/preview/:type", requireStudent, async (req, res) => {
    try {
        const type     = req.params.type;
        const student  = req.student;
        const status   = await getCertStatus(student);

        const unlocked =
            type === "expert"     ? status.expertUnlocked     :
            type === "nano_degree"? status.nanoDegreeUnlocked :
            type === "fellowship" ? status.fellowshipUnlocked : false;

        // Don't reveal fellowship existence to non-top-10%
        if (type === "fellowship" && !status.fellowshipUnlocked) {
            return res.status(404).json({ success: false, message: "Not found" });
        }

        res.json({
            success: true,
            type,
            unlocked,
            completionPct: status.completionPct,
            cohortRankPct: status.cohortRankPct,
            studentName:   unlocked ? student.name : null,
            domain:        unlocked ? student.domain : null,
            price:         getCertificatePrice(type, student.tenure),
            paymentEnabled: paymentConfig.PAYMENT_ENABLED
        });
    } catch (err) {
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// POST /api/v2/certificates/claim/:type
// Triggers claim flow — generates PDF, handles payment gate
router.post("/certificates/claim/:type", requireStudent, async (req, res) => {
    try {
        const type    = req.params.type;
        const student = req.student;
        if (!CERT_TYPES.includes(type)) return res.status(400).json({ success: false, message: "Invalid certificate type" });

        const block = await releaseBlock(student, type);
        if (!block) {
            const settled = await require("../../services/certificateEntitlement").feeSettled(student, type);
            return res.json({
                success: true,
                status: "payment_bypassed",
                via: settled.via,
                message: settled.via === "bundle"
                    ? "Included with your paid track — generating your certificate..."
                    : settled.via === "gift"
                        ? "Free with your New Year gift. Generating your certificate..."
                        : "Payment verified! Generating certificate..."
            });
        }
        if (block.code === 402 && !block.studioFeeDue) {
            // Not paid yet: the answer is the checkout, not an error.
            return res.json({ success: true, status: block.verifying ? "payment_verifying" : "payment_required",
                price: block.price, checkoutUrl: block.checkoutUrl, message: block.message });
        }
        return res.status(block.code).json({ success: false, studioFeeDue: block.studioFeeDue, message: block.message });
    } catch (err) {
        console.error("[CERT] claim error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// POST /api/v2/certificates/generate-pdf/:type
// Generate the actual PDF certificate after payment verification
router.post("/certificates/generate-pdf/:type", requireStudent, async (req, res) => {
    try {
        const type    = req.params.type;
        const student = req.student;
        if (!CERT_TYPES.includes(type)) return res.status(400).json({ success: false, message: "Invalid certificate type" });

        const block = await releaseBlock(student, type);
        if (block) return res.status(block.code).json({ success: false, ...block });

        const { pdfUrl, certRecord } = await issueCoursePdf(student, type);
        res.json({ success: true, pdfUrl, certificateId: certRecord.certificateId, verificationUrl: certRecord.verificationUrl });
    } catch (err) {
        console.error("[CERT] generate-pdf error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// GET /api/v2/certificates/course-pdf/:type
// The student's own Expert / Nano Degree / Fellowship PDF, once it is earned
// and paid for. Made on first download if it does not exist yet.
router.get("/certificates/course-pdf/:type", requireStudent, async (req, res) => {
    try {
        const type    = req.params.type;
        const student = req.student;
        if (!CERT_TYPES.includes(type)) return res.status(400).json({ success: false, message: "Invalid certificate type" });

        const block = await releaseBlock(student, type);
        if (block) return res.status(block.code).json({ success: false, ...block });

        let outPath = path.join(__dirname, "../../uploads/certificates", `${student._id}_${type}.pdf`);
        if (!fs.existsSync(outPath)) outPath = (await issueCoursePdf(student, type)).outPath;

        const label = { expert: "Expert-Certificate", nano_degree: "Nano-Degree", fellowship: "Fellowship" }[type];
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition",
            `inline; filename="TEN-${label}-${String(student.employeeId || "").replace(/[^A-Za-z0-9-]/g, "-")}.pdf"`);
        return res.sendFile(outPath);
    } catch (err) {
        console.error("[CERT] course-pdf error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// GET /api/v2/certificates/verify/:certId
// PUBLIC route — returns certificate verification info
router.get("/certificates/verify/:certId", async (req, res) => {
    try {
        const certId = req.params.certId;
        const cert   = await StudentCertificate.findOne({ certificateId: certId });
        if (!cert) return res.status(404).json({ success: false, valid: false, message: "Certificate not found" });

        const student = await Student.findById(cert.studentId).select("name domain tenure").lean();
        if (!student) return res.status(404).json({ success: false, valid: false, message: "Student not found" });

        res.json({
            success: true,
            valid: true,
            certificateId:   cert.certificateId,
            studentName:     student.name,
            domain:          student.domain || cert.domain,
            certificateType: cert.certificateType,
            issuedAt:        cert.issuedAt,
            verificationUrl: cert.verificationUrl
        });
    } catch (err) {
        console.error("[CERT] verify error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// ════════════════════════════════
// PSYCHOLOGY TRIGGER ROUTES
// ════════════════════════════════

// POST /api/v2/psychology/log-trigger
// Logs that a trigger was shown to student
router.post("/psychology/log-trigger", requireStudent, async (req, res) => {
    try {
        const { triggerName } = req.body;
        if (!triggerName) return res.status(400).json({ success: false, message: "triggerName required" });
        await PsychologyTrigger.create({
            studentId:   req.student._id,
            triggerName: triggerName,
            shownAt:     new Date()
        });
        res.json({ success: true });
    } catch (err) {
        // Ignore duplicate trigger logs gracefully
        res.json({ success: true });
    }
});

// GET /api/v2/psychology/check-triggers
// Returns which triggers should fire for student today
router.get("/psychology/check-triggers", requireStudent, async (req, res) => {
    try {
        const student = req.student;
        const status  = await getCertStatus(student);

        // Get triggers already shown to this student
        const shown = await PsychologyTrigger.find({ studentId: student._id }).select("triggerName shownAt");
        const shownSet = new Set(shown.map(t => t.triggerName));

        // Social proof — max once per day
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const socialToday = shown.find(t => t.triggerName === "SOCIAL_PROOF_NOTIFICATION" && new Date(t.shownAt) >= today);

        const triggers = [];

        // DAY1_BLUR — fires on first dashboard load (always for new students)
        if (!shownSet.has("DAY1_BLUR_SHOWN")) {
            triggers.push({ name: "DAY1_BLUR_SHOWN", data: { completionPct: status.completionPct } });
        }

        // EXPERT_CERT_UNLOCKED — fires based on TIME (tenure threshold) AND completion >= 30%
        if (status.expertUnlocked && !shownSet.has("EXPERT_CERT_UNLOCKED")) {
            const expertThresholds = { "45 Days": 10, "1 Month": 7, "3 Months": 42, "6 Months": 60 };
            const expertDayThreshold = expertThresholds[student.tenure] || 7;
            if (status.daysSinceJoin >= expertDayThreshold) {
                triggers.push({ name: "EXPERT_CERT_UNLOCKED", data: { completionPct: status.completionPct, price: getCertificatePrice("expert", student.tenure), paymentEnabled: paymentConfig.PAYMENT_ENABLED } });
            }
        }

        // NANO_CERT_UNLOCKED — fires based on TIME (tenure threshold) AND completion >= 70%
        if (status.nanoDegreeUnlocked && !shownSet.has("NANO_CERT_UNLOCKED")) {
            const nanoThresholds = { "45 Days": 30, "1 Month": 22, "3 Months": 84, "6 Months": 120 };
            const nanoDayThreshold = nanoThresholds[student.tenure] || 22;
            if (status.daysSinceJoin >= nanoDayThreshold) {
                triggers.push({ name: "NANO_CERT_UNLOCKED", data: { completionPct: status.completionPct, price: getCertificatePrice("nano_degree", student.tenure), paymentEnabled: paymentConfig.PAYMENT_ENABLED } });
            }
        }

        // FELLOWSHIP_WHISPER — ONLY for top 10% cohort AND 70%+ completion (strict double check)
        if (status.fellowshipUnlocked && !shownSet.has("FELLOWSHIP_WHISPER_SHOWN")) {
            triggers.push({ name: "FELLOWSHIP_WHISPER_SHOWN", data: { cohortRankPct: status.cohortRankPct, price: getCertificatePrice("fellowship", student.tenure) } });
        }

        // SOCIAL_PROOF_NOTIFICATION — max once per day
        if (!socialToday && Math.random() < 0.3) { // 30% chance per check
            triggers.push({ name: "SOCIAL_PROOF_NOTIFICATION", data: { message: "Another intern from your cohort just earned their Expert Certificate!" } });
        }

        res.json({ success: true, triggers, completionPct: status.completionPct, cohortRankPct: status.cohortRankPct });
    } catch (err) {
        console.error("[CERT] check-triggers error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// CERTIFICATE AUTOMATION — SECTION 1, 2, 3, 4
// ─────────────────────────────────────────────────────────────────────────────

const nodemailer          = require("nodemailer");
const PDFDocument         = require("pdfkit");
const cron                = require("node-cron");

// Find the existing transporter and make it fault-tolerant
const { createEmailTransporter, mailerReady, isSendableAddress, renderEmail, escapeHtml, PORTAL_URL, EMAIL_FROM } = require("../../utils/mailer");
const transporter = createEmailTransporter();

const CERT_LABELS = { LOC:'Letter of Completion', LOR:'Letter of Recommendation', STAR:'Star Performer Certificate', OFFER:'Offer Letter', LOP:'Letter of Promotion' };

/** `corrected`: it replaces one the student already has. */
const certEmailSubject = (certType, corrected) => (corrected
  ? `✅ Your corrected ${CERT_LABELS[certType] || certType} — TEN Internship Network`
  : `🎓 Your ${certType} — TEN Internship Network`);

async function sendCertificateEmail(toEmail, studentName, certType, pdfBuffer, corrected = false) {
  try {
    // Ask the mailer whether it can send. This used to check EMAIL_USER and
    // EMAIL_PASS directly, which is only one of the four names the mailer
    // accepts — so a server set up with SMTP_USER/SMTP_PASS skipped every
    // certificate email while every other mail on the same box went out.
    if (!mailerReady()) {
      console.warn('[Email] SMTP credentials not set — certificate email skipped for ' + toEmail);
      return { sent: false, reason: 'Email not configured' };
    }
    if (!isSendableAddress(toEmail)) {
      // A bounce counts against the sending domain. A dead row is not worth one.
      console.warn(`[Email] ${certType} has no usable recipient address (${toEmail || 'empty'}) — skipped`);
      return { sent: false, reason: 'No usable recipient address' };
    }
    const mail = {
      // EMAIL_FROM, not EMAIL_USER: on an SMTP_USER-configured server that
      // interpolated to the string "undefined" and the message was refused.
      from:    EMAIL_FROM,
      to:      toEmail,
      subject: certEmailSubject(certType, corrected),
      html:    buildCertEmailHTML(studentName, certType, corrected),
      attachments: [{ 
        filename: `TEN-${certType}-${studentName.replace(/\s/g,'-')}${corrected ? '-corrected' : ''}.pdf`,
        content: pdfBuffer, 
        contentType: 'application/pdf' 
      }],
    };
    // A dropped connection is tried again here, as for the first offer letter (sendOfferLetter in documents.js).
    await transporter.sendMail(mail).catch(() => transporter.sendMail(mail));
    console.log(`[Email] ✓ ${certType} sent to ${toEmail}`);
    return { sent: true };
  } catch(e) {
    // This used to log "Fallback simulation successful" and return sent:true.
    // Nothing was simulated and nothing was sent: the DocumentHistory row was
    // written as "sent", and the student was told their certificate had been
    // emailed to them. A failure is reported as a failure.
    console.error(`[Email] ✗ ${certType} to ${toEmail} failed: ${e.message}`);
    return { sent: false, reason: e.message };
  }
}

function buildCertEmailHTML(name, certType, corrected = false) {
  const label = CERT_LABELS[certType] || certType;
  // An email already sent cannot be changed, so the new one says to use this one.
  if (corrected) return renderEmail({
    heading: `✅ Your corrected ${label}`,
    name,
    bodyHtml: `<p style="margin:0 0 14px;">Your <b style="color:#f5c542;">${escapeHtml(label)}</b> has been corrected.${typeof corrected === 'string' ? ' ' + escapeHtml(corrected) : ''} The new one is attached to this email as a PDF.</p>`
            + `<p style="margin:0 0 14px;">It replaces the one we sent you before. Please use this one, and ignore or delete the earlier email.</p>`
            + `<p style="margin:0;">You can also download it any time from <b>My Documents</b> in your portal.</p>`,
    cta: { label: 'Open My Documents', url: PORTAL_URL + '/student-dashboard.html' },
    note: 'Keep this document — employers can verify it against our records.'
  });
  return renderEmail({
    heading: `🎓 Your ${label}`,
    name,
    bodyHtml: `<p style="margin:0 0 14px;">Congratulations — your <b style="color:#f5c542;">${escapeHtml(label)}</b> has been officially issued by TEN.</p>`
            + `<p style="margin:0;">It is attached to this email as a PDF, and you can download it any time from <b>My Documents</b> in your portal.</p>`,
    cta: { label: 'Open My Documents', url: PORTAL_URL + '/student-dashboard.html' },
    note: 'Keep this document — employers can verify it against our records.'
  });
}

/** `preview`: only to look at. It prints "PREVIEW" where the document number goes. */
async function buildCertPDF(student, certType, { preview = false } = {}) {
  const fs = require("fs");
  const path = require("path");
  const os = require("os");
  const { generateOfferLetterPDF } = require("../../services/v2/offerLetterService");
  const { generateLOCPDF } = require("../../services/v2/locService");
  const { generateLORPDF } = require("../../services/v2/lorService");
  const { generateStarCertificate } = require("../../services/v2/certificateService");
  const { generateLetterOfPromotionPDF } = require("../../services/v2/promotionLetterService");

  const fmtDate = (d) => {
    if (!d) return "";
    const dateObj = new Date(d);
    if (isNaN(dateObj.getTime())) return d;
    return dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  /*
   * The two dates, from one place.
   *
   * This used to read `student.startDate || student.joiningDate` and
   * `student.endDate || student.completionDate || student.internshipEndDate`.
   * Three of those five names are not fields on the Student schema, so the
   * first expression was always joiningDate and the second always
   * internshipEndDate — and joiningDate is when the portal account was made,
   * not when the internship began, which is why correcting a start date in the
   * admin portal never changed the certificate. internshipEndDate is null on
   * many students, and the PDF templates fall back to the literal string "End
   * Date", so those documents printed the words "End Date" where a date
   * belongs. certificateDates derives both and lets HR override either.
   */
  const certDates = require("../../services/certificateDates");
  const dates = certDates.datesFor(student, certType);
  // Printed as the student asked (Certificate Appeals, Student Queries); else from the record.
  const asked = certDates.overrideFor(student, certType) || {};
  const college = asked.college || student.collegeName || student.college || "";

  const mapData = {
    // nameFor, not student.name: a certificate whose name was corrected must
    // print the correction. Reading the record directly here is what made the
    // date override necessary in the first place — see the note above.
    studentName: certDates.nameFor(student, certType) || "Student Name",
    collegeName: college,
    employeeId: asked.employeeId || student.employeeId || "TEN/HR/00000",
    domain: asked.domain || student.domain || student.role || "Intern",
    startDate: fmtDate(dates.start),
    endDate: fmtDate(dates.end),
    gender: asked.gender || student.gender || "Not Provided",
    // The plan on the student's record. This read internshipDuration and
    // duration, which are not fields on the Student schema, so every offer
    // letter issued here said "45 Days", whatever plan the student was on.
    durationText: asked.tenure || certDates.durationTextFor(student),
    mode: asked.mode, // Remote, unless HR corrected it
    // Only the completion letter prints it.
    degreeCourse: certType === "LOC" ? asked.course || (await certDates.addDegrees([student]))[0].degreeCourse : "",
    universityName: asked.college || student.universityName || college,
    department: asked.domain || student.department || student.domain || "Human Resource",
    cohort: student.cohort || (asked.start || student.joiningDate ? (new Date(asked.start || student.joiningDate).toLocaleString('en-US', { month: 'long', year: 'numeric' }) + " Cohort") : "Active Cohort"),
    // Letter of Promotion specific fields
    fullName: student.name || student.fullName || "Student Name",
    institute: student.collegeName || student.college || "",
    oldRole: student.lopOldRole || student.domain || "Intern",
    newRole: student.lopNewRole || "Senior Intern",
    effectiveDate: fmtDate(student.lopEffectiveDate) || fmtDate(new Date())
  };

  // The number printed on the PDF and the number stored for verification must
  // be the same value, generated exactly once. mapData used to carry no
  // documentNumber at all, so the PDF templates fell back to a random
  // "TEN/CT/xxxxx" that was never stored anywhere — while generateAndSaveCert
  // logged a different, derived number to DocumentHistory. An employer typing
  // the number off the paper could never find it. This is the single origin.
  const numberTypeMap = { OFFER: "offer_letter", LOC: "loc", LOR: "lor", STAR: "star", LOP: "lop" };
  const { generateDocumentNumber, normalizeDocumentNumber } = require("../../utils/documentNumber");
  // A preview has no number of its own: one that is never stored would look
  // like a real certificate that cannot be verified.
  const documentNumber = preview ? "PREVIEW" : normalizeDocumentNumber(generateDocumentNumber(numberTypeMap[certType] || "doc"));
  mapData.documentNumber = documentNumber;

  const tempFile = path.join(os.tmpdir(), `cert_${certType}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}.pdf`);

  if (certType === 'OFFER') {
    await generateOfferLetterPDF(mapData, tempFile);
  } else if (certType === 'LOC') {
    await generateLOCPDF(mapData, tempFile);
  } else if (certType === 'LOR') {
    await generateLORPDF(mapData, tempFile);
  } else if (certType === 'STAR') {
    await generateStarCertificate(mapData, tempFile);
  } else if (certType === 'LOP') {
    await generateLetterOfPromotionPDF(mapData, tempFile);
  } else {
    throw new Error(`Unsupported certificate type: ${certType}`);
  }

  const pdfBuffer = fs.readFileSync(tempFile);
  try {
    fs.unlinkSync(tempFile);
  } catch (err) {
    console.error(`[Cert] Temp file cleanup error:`, err.message);
  }

  return { pdfBuffer, documentNumber };
}

/** `corrected`: this one replaces a certificate the student already has, and the email says so. A sentence here tells them what was wrong. */
async function generateAndSaveCert(studentId, certType, studentData = null, sentBy = "System", { corrected = false } = {}) {
  const student = studentData || await Student.findById(studentId);
  if (!student) {
    console.error(`[Cert] Student not found: ${studentId}`);
    return { success: false, error: 'Student not found' };
  }
  const { pdfBuffer, documentNumber } = await buildCertPDF(student, certType);

  const fieldMap = {
    LOC:   { statusField: 'locStatus',   dateField: 'locIssuedAt' },
    LOR:   { statusField: 'lorStatus',   dateField: 'lorIssuedAt' },
    STAR:  { statusField: 'starStatus',  dateField: 'starIssuedAt' },
    OFFER: { statusField: 'offerLetterStatus', dateField: 'offerLetterGeneratedAt' },
    LOP:   { statusField: 'lopStatus',   dateField: 'lopIssuedAt' },
  };
  const fields = fieldMap[certType];

  /*
   * The PDF goes to disk and the status goes to Mongo.
   *
   * It used to go to both: the same bytes as a base64 string on the Student
   * document as well as a file under uploads/. The file was always written,
   * always the same content, and is what the download route serves, so the
   * second copy bought nothing and cost a megabyte or so on every student
   * record. The write is no longer inside a try/catch that swallows the error
   * either — if the only copy cannot be written, saying the certificate was
   * issued is a lie, so the failure has to reach the caller.
   */
  const destPath = certFile.save(student, certType, pdfBuffer);
  if (!destPath) throw new Error(`Could not write ${certType} PDF for student ${studentId}`);
  console.log(`[Cert] PDF written to disk: ${destPath}`);

  await Student.findByIdAndUpdate(studentId, {
    [fields.statusField]: 'issued',
    [fields.dateField]:  new Date(),
  });
  console.log(`[Cert] ✓ ${certType} issued for student ${studentId}`);
  
  const certDates = require("../../services/certificateDates");
  const asked = certDates.overrideFor(student, certType) || {};
  const emailResult = await sendCertificateEmail(student.email, certDates.nameFor(student, certType) || 'Student', certType, pdfBuffer, corrected);
  
  try {
    const StudentDocument = require("../../models/new/StudentDocument");
    const file = student.employeeId ? student.employeeId.replace(/\//g, "-") : studentId;
    const record = {
      OFFER: { uploadStatus: "approved", offerLetterUrl: `/uploads/offer-letters/${file}_offer_letter.pdf`, offerLetterSentAt: new Date(), offerLetterDocumentNumber: documentNumber },
      LOC:   { locUrl: `/uploads/certificates/${file}_loc.pdf`, locSentAt: new Date(), locDocumentNumber: documentNumber },
      LOR:   { lorUrl: `/uploads/certificates/${file}_lor.pdf`, lorSentAt: new Date(), lorDocumentNumber: documentNumber }
    }[certType];
    // In one step. Two letters that finish together each found no record and each
    // made one: the second was refused as a duplicate, and its number was lost.
    // MongoDB before 4.2 can still refuse it. The record is there by then, so the
    // second try only updates it.
    if (record) {
      const write = () => StudentDocument.updateOne({ studentId }, { $set: record }, { upsert: true });
      await write().catch(err => { if (err.code === 11000) return write(); throw err; });
      console.log(`[CertSync] ✓ Synced ${certType} to StudentDocument for student ${studentId}`);
    }
  } catch (docSyncErr) {
    console.error(`[CertSync] ✗ Failed to sync to StudentDocument:`, docSyncErr.message);
  }

  try {
    // What the PDF prints. The verify page shows these, so a corrected
    // certificate has to verify under the corrected details.
    const studentName = certDates.nameFor(student, certType).trim();
    const college = (asked.college || student.collegeName || student.college || "Not provided").trim();
    // The same number buildCertPDF printed on the PDF. This used to derive a
    // different number from the employee ID, so the stored record and the
    // paper could never agree and verification always came back "not found".
    const docNumber = documentNumber;

    // Manual or automation is decided from who triggered this generate, which
    // every caller already passes down as `sentBy`. Going through logSend
    // instead of create() is what applies that rule — a direct create() left
    // the model to guess from the string, and the placeholder "System" read as
    // automation, so HR's own generates were labelled Automation in the
    // history.
    await DocumentHistory.logSend({
      studentId: student._id,
      studentName,
      studentEmail: student.email || "",
      employeeId: asked.employeeId || student.employeeId || "",
      college,
      domain: asked.domain || student.domain || "",
      documentType: CERT_LABELS[certType] || certType,
      documentKey: certType.toLowerCase(),
      documentNumber: docNumber,
      sentAt: new Date(),
      sentBy: sentBy,
      sentToEmail: student.email || ""
    });
    console.log(`[CertHistory] ✓ Logged DocumentHistory for student ${studentId}`);
  } catch (historyErr) {
    console.error(`[CertHistory] Failed to log DocumentHistory for ${studentId}:`, historyErr.message);
  }

  try {
    const studentName = (student.name || student.fullName || "").trim();
    await MailHistory.create({
      recipientEmail: student.email || "",
      recipientName: studentName,
      studentId: student._id,
      subject: certEmailSubject(certType, corrected),
      mailType: certType.toLowerCase(),
      sentAt: new Date(),
      status: emailResult.sent ? "sent" : "failed",
      errorMessage: emailResult.sent ? "" : (emailResult.reason || "SMTP error")
    });
    console.log(`[MailHistory] ✓ Logged MailHistory for student ${studentId}`);
  } catch (mailHistoryErr) {
    console.error(`[MailHistory] Failed to log MailHistory for ${studentId}:`, mailHistoryErr.message);
  }

  {
    const docLabel = CERT_LABELS[certType] || certType;
    await Notification.notifyStudent(student, {
      title: `📄 ${docLabel} ${corrected ? "Corrected" : "Issued"}`,
      message: `Dear ${student.name || student.fullName || "Student"}, your ${docLabel} has been ${corrected ? "corrected" : "generated"}${emailResult.sent ? ` and emailed to ${student.email}` : ""}. ${corrected ? "It replaces the earlier one. " : ""}You can view it in your Student Portal under My Documents.`,
      type: "success",
      // sendCertificateEmail above already mailed the PDF itself. Two emails
      // for one event, the second of them thinner than the first, is worse
      // than one.
      email: false
    });
  }

  return { success: true, emailSent: emailResult.sent };
}

/*
 * At most one run per document.
 *
 * The scheduled jobs below read a student, then generated, mailed and
 * registered, and only the generate itself moved the status to "issued". Two
 * runs at once (a tick that starts while the last is still running, or a
 * second process: these jobs are scheduled when this file loads, in every
 * process) both read the old status and both issued: two numbers, two mails,
 * two fines. The status now moves first, in one conditional update, so one run
 * gets the document and the other finds nothing to do. If generating fails
 * before the issue is recorded, the status is put back for the next tick.
 */
const ISSUE_FIELDS = {
  LOC:   { status: 'locStatus',         date: 'locIssuedAt' },
  LOR:   { status: 'lorStatus',         date: 'lorIssuedAt' },
  STAR:  { status: 'starStatus',        date: 'starIssuedAt' }
};

/** `waiting`: the statuses it may be issued from; null for any but 'issued'. */
async function claimIssue(studentId, certType, waiting) {
  const f = ISSUE_FIELDS[certType];
  const before = await Student.findOneAndUpdate(
    { _id: studentId, [f.status]: waiting ? { $in: waiting } : { $ne: 'issued' } },
    { $set: { [f.status]: 'issued' } }
  ).select(`${f.status} ${f.date}`).lean();
  return before ? { studentId, f, status: before[f.status], date: before[f.date] || null } : null;
}

// generateAndSaveCert records the issue (the status and its date together)
// only once the PDF is written. A date still as it was means it never got
// that far, nothing went out, and the claim can be handed back.
async function releaseIssue(claim) {
  await Student.updateOne(
    { _id: claim.studentId, [claim.f.status]: 'issued', [claim.f.date]: claim.date },
    claim.status === undefined ? { $unset: { [claim.f.status]: 1 } } : { $set: { [claim.f.status]: claim.status } }
  ).catch((e) => console.error('[Cert] could not hand back a claimed document:', e.message));
}

/** False, and nothing made, when the student already has one. */
async function issueOnce(studentId, certType, waiting, student, sentBy) {
  // The certificate job used to email letters of its own ("Auto System") and not
  // mark the student. Its Star awards do not count: it sent those to everyone.
  if (certType !== 'STAR' && await DocumentHistory.exists({
    studentId, documentKey: certType.toLowerCase(), sentBy: 'Auto System', revokedAt: null
  })) return false;
  return issue(studentId, certType, waiting, student, sentBy);
}

/** False, and nothing made, when the student is marked as having one. */
async function issue(studentId, certType, waiting, student, sentBy) {
  const claim = await claimIssue(studentId, certType, waiting);
  if (!claim) return false;
  try {
    await generateAndSaveCert(studentId, certType, student, sentBy);
  } catch (err) {
    await releaseIssue(claim);
    throw err;
  }
  return true;
}

/** The two letters the portal can send by itself, and where each is recorded. */
const LETTERS = {
  LOC: { key: 'loc', url: 'locUrl', declined: 'approveLoC' },
  LOR: { key: 'lor', url: 'lorUrl', declined: 'approveLor' }
};

/**
 * A letter the portal sends by itself. My Documents (the completion letter),
 * both certificate jobs and the end-of-tenure sender all come here, so whichever
 * is first sends it and the others find it done.
 *
 * It goes out when the rule allows it (services/certificateEligibility.js), the
 * internship has ended by dates the student cannot set, HR has not said no to
 * it, and the student has never had one. The history is asked too: the job used
 * to send letters without marking the student. HR issuing by hand does not come
 * here.
 *
 * @returns {Promise<boolean>} true when one went out now
 */
async function sendEarnedLetter(student, type, sentBy = 'System Automation') {
  const studentId = student._id;
  const { key, url, declined } = LETTERS[type];
  if (certFile.isIssued(student, type) || !hasEndedOnRecord(student)) return false;
  if (!(await certEligibility.evaluate(student))[type].eligible) return false;
  if (await DocumentHistory.exists({ studentId, documentKey: key })) return false;
  if (await require("../../models/new/StudentDocument").exists({ studentId, [url]: { $ne: null } })) return false;
  if (await require("../../models/CertificateRequest").exists({ studentId, [declined]: false })) return false;
  if (await require("../../models/new/CertificateApplication").exists({ studentId, certificateType: type, status: 'rejected' })) return false;
  return issueOnce(studentId, type, null, student, sentBy);
}
const sendCompletionLetter = (student, sentBy) => sendEarnedLetter(student, 'LOC', sentBy);
const sendRecommendationLetter = (student, sentBy) => sendEarnedLetter(student, 'LOR', sentBy);

async function checkAndIssueCerts(studentId, sentBy = "System Automation") {
  const student = await Student.findById(studentId).lean();
  if (!student) return;
  const att  = student.attendancePercentage || 0;
  
  const locFinePaid = (student.pendingFines||[]).some(f => f.fineType === 'loc_attendance' && f.paid);
  const lorFinePaid = (student.pendingFines||[]).some(f => f.fineType === 'lor_criteria' && f.paid);

  // The states a letter is issued or fined from. The updates below repeat
  // them as their condition, so a run acting on a stale read changes nothing.
  const WAITING = ['pending_hr', 'approved', 'fine_pending'];

  if (WAITING.includes(student.locStatus) && hasEndedOnRecord(student)) {
    if (locFinePaid) {
      await issue(studentId, 'LOC', WAITING, student, sentBy);
    } else if (!(await sendCompletionLetter(student, sentBy)) && att < 75) {
      // One fine, however many runs: it is added only while there is none.
      await Student.updateOne(
        { _id: studentId, locStatus: { $in: WAITING }, 'pendingFines.fineType': { $ne: 'loc_attendance' } },
        {
          $set: { locStatus: 'fine_pending' },
          $push: { pendingFines: {
            fineType: 'loc_attendance',
            amount: 100,
            reason: `Your attendance is ${att}% (minimum required: 75%). Pay ₹100 to unlock your LOC.`,
          }}
        }
      );
    }
  }
  
  if (WAITING.includes(student.lorStatus) && hasEndedOnRecord(student)) {
    if (lorFinePaid) {
      await issue(studentId, 'LOR', WAITING, student, sentBy);
    } else if (!(await sendRecommendationLetter(student, sentBy))) {
      const perf = (await certEligibility.evaluate(student)).measured.performanceScore;
      const need = certEligibility.THRESHOLDS.LOR_MIN_PERFORMANCE;
      const short = [
        att < 75 && `Attendance ${att}% is below 75%.`,
        perf <= need && `Performance ${perf}% is not above ${need}%.`
      ].filter(Boolean);
      if (short.length) await Student.updateOne(
        { _id: studentId, lorStatus: { $in: WAITING }, 'pendingFines.fineType': { $ne: 'lor_criteria' } },
        {
          $set: { lorStatus: 'fine_pending' },
          $push: { pendingFines: {
            fineType: 'lor_criteria',
            amount: 50,
            reason: `${short.join(' ')} Pay ₹50 to unlock your LOR.`,
          }}
        }
      );
    }
  }
  
  if (student.starStatus === 'approved') {
    await issueOnce(studentId, 'STAR', ['approved'], student, sentBy);
  }
}

/* ═════════════════════════════════════════════════════════════════════════
   HR direct issue — the bypass, and the record it leaves behind
   ═════════════════════════════════════════════════════════════════════════

   A large number of interns did their whole internship over WhatsApp. They
   registered on the portal only to collect the certificate they had already
   earned, so:

     · there is no certificate application, because there was no portal to
       apply through while they were interning;
     · attendance reads 0%, because nobody marked a register that did not
       exist;
     · the task journey is untouched, so completion is 0%.

   Every check the portal runs therefore refuses them, and the refusals are
   correct about the data and wrong about the student. HR needs to issue the
   certificate directly, and this is that path: it skips the application, the
   75% attendance rule, the performance rule and the coordinator approval, and
   it does not look at any of them before generating.

   What it does NOT skip is the record. `precheck` tells HR exactly what the
   student fails so the portal can show one warning before the fact, and every
   issue — warned or not — writes a CertificateOverride row that the admin
   portal lists. A bypass nobody can audit is not a bypass, it is a hole.
   ═══════════════════════════════════════════════════════════════════════ */

const CertificateOverride = require("../../models/CertificateOverride");
const certEligibility     = require("../../services/certificateEligibility");

const OVERRIDE_FIELDS = {
    LOC:   { flag: "locIssuedByOverride",   label: "Letter of Completion" },
    LOR:   { flag: "lorIssuedByOverride",   label: "Letter of Recommendation" },
    STAR:  { flag: "starIssuedByOverride",  label: "Star Performer Certificate" },
    OFFER: { flag: "offerIssuedByOverride", label: "Offer Letter" },
    LOP:   { flag: "lopIssuedByOverride",   label: "Letter of Promotion" }
};

/** Who is issuing, from the session. Never from the request body. */
function issuerFrom(session) {
    const s = session || {};
    if (s.hr) return { name: s.hr.name || s.hr.username || s.hr.email || "HR", role: "hr" };
    if (s.adminUser) return { name: s.adminUser.username || "Admin", role: "admin" };
    if (s.coordinator) return { name: s.coordinator.username || "Coordinator", role: "coordinator" };
    return { name: "Unknown", role: "unknown" };
}

/**
 * What this student fails, in the words the warning will use.
 * Read-only — it decides nothing, it only describes.
 */
async function describeShortfall(student, certType) {
    const type = String(certType || "").toUpperCase();
    const failed = [];

    let measured = {};
    try {
        const verdict = await certEligibility.evaluate(student);
        measured = verdict.measured || {};
        const one = verdict[type];
        if (one && !one.eligible && one.reason) failed.push(one.reason);
    } catch (err) {
        console.error("[HR-Issue] eligibility check failed:", err.message);
        failed.push("Eligibility could not be evaluated: " + err.message);
    }

    let hadApplication = false;
    try {
        const CertificateApplication = require("../../models/new/CertificateApplication");
        hadApplication = !!(await CertificateApplication.findOne({
            studentId: student._id, certificateType: type
        }).lean());
    } catch (_) { /* the collection may not exist yet */ }
    if (!hadApplication && ["LOC", "LOR", "STAR"].includes(type)) {
        failed.push("The student never applied for this certificate through the portal.");
    }

    if (!student.internshipCompleted && !student.internshipCompletedAt) {
        failed.push("The internship is not marked complete on the student's record.");
    }

    const snapshot = {
        attendancePercentage: Number(measured.attendancePercentage) || 0,
        performanceScore:     Number(measured.performanceScore) || 0,
        taskCompletionPct:    Number(measured.taskCompletionPercent) || 0,
        internshipCompleted:  !!measured.internshipCompleted,
        hadApplication
    };

    return { failed, snapshot, metRequirements: failed.length === 0 };
}

/**
 * Make, email and record a certificate a person in HR decided on. "Letters to
 * Check" (services/letterReview.js) keeps a letter through here as well.
 * `how` goes beside their name in the document history.
 */
async function issueByHand(student, type, issuer, { how = "Direct issue", reason = "", shortfall } = {}) {
    const { failed, snapshot, metRequirements } = shortfall || await describeShortfall(student, type);

    // Generate. generateAndSaveCert writes the PDF, sets the status to
    // 'issued', writes the file, emails it and updates StudentDocument —
    // which is what puts it in the student's My Documents.
    const result = await generateAndSaveCert(student._id, type, student, `${issuer.name} (${how})`);
    if (!result || result.success === false) throw new Error((result && result.error) || "Certificate generation failed.");

    await Student.findByIdAndUpdate(student._id, { [OVERRIDE_FIELDS[type].flag]: true });

    const record = await CertificateOverride.create({
        studentId:   student._id,
        employeeId:  student.employeeId,
        studentName: student.name || student.fullName || "",
        domain:      student.domain || "",
        certificateType: type,
        issuedBy:     issuer.name,
        issuedByRole: issuer.role,
        metRequirements,
        failedChecks: failed,
        snapshot,
        reason: String(reason).slice(0, 1000)
    });

    console.log(`[HR-Issue] ${type} issued to ${student.employeeId} by ${issuer.name} ` +
        `(met requirements: ${metRequirements})`);
    return { record, emailSent: result.emailSent };
}

// GET /api/v2/certificates/hr-issue/precheck?employeeId=…&certType=LOC
//
// The one warning. HR calls this before issuing; if `metRequirements` is false
// the portal shows the popup listing `failedChecks` and asks for a reason.
router.get("/hr-issue/precheck", requireHR, async (req, res) => {
    try {
        const { employeeId, certType } = req.query || {};
        const type = String(certType || "").toUpperCase();
        if (!OVERRIDE_FIELDS[type]) {
            return res.status(400).json({ success: false, message: "Unknown certificate type: " + certType });
        }
        const student = await Student.findOne({ employeeId: String(employeeId || "") }).lean();
        if (!student) return res.status(404).json({ success: false, message: "No student with that Employee ID." });

        const { failed, snapshot, metRequirements } = await describeShortfall(student, type);
        res.json({
            success: true,
            employeeId: student.employeeId,
            studentName: student.name || student.fullName || "",
            domain: student.domain || "",
            certificateType: type,
            certificateLabel: OVERRIDE_FIELDS[type].label,
            metRequirements,
            failedChecks: failed,
            snapshot,
            alreadyIssued: certFile.isIssued(student, type),
            /*
             * The dates that will actually print, so HR sees them before the
             * document exists rather than after. `iso` for the date inputs,
             * `source` so a derived end date is visibly not a stored one.
             */
            dates: (() => {
                const certDates = require("../../services/certificateDates");
                const d = certDates.datesFor(student, type);
                const iso = (v) => (v ? new Date(v).toISOString().slice(0, 10) : "");
                const statusField = { LOC: 'locStatus', LOR: 'lorStatus', STAR: 'starStatus',
                                      OFFER: 'offerLetterStatus', LOP: 'lopStatus' }[type];
                const issued = statusField && student[statusField] === 'issued';
                const corrected = certDates.correctionLocked(student, type);
                return {
                    start: iso(d.start),
                    end: iso(d.end),
                    source: d.source,
                    overriddenBy: d.override ? d.override.setBy : "",
                    // What the certificate will actually print, so the field
                    // shows the correction rather than the account name.
                    printedName: certDates.nameFor(student, type),
                    nameOverridden: !!(d.override && d.override.name),
                    // An issued document that has had its one correction is
                    // locked. Flagged here so the form can say so before HR
                    // types a change the server is going to refuse.
                    corrected: !!(issued && corrected),
                    editable: certDates.mayEditDates(req.session) && !(issued && corrected),
                    minLevel: certDates.DATE_EDIT_MIN_LEVEL
                };
            })()
        });
    } catch (e) {
        console.error("[HR-Issue precheck]", e.message);
        res.status(500).json({ success: false, message: e.message });
    }
});

// POST /api/v2/certificates/hr-issue
// { employeeId, certType, acknowledged, reason, startDate?, endDate? }
//
// Generates the certificate outright. No eligibility call gates this — that is
// the point of it. `acknowledged` is required only when the student falls
// short, so the warning cannot be skipped by a script that never asked for it.
// HR or admin only: this skips the application, attendance and approval checks,
// and a coordinator could use it for any student in any domain.
router.post("/hr-issue", requireHR, async (req, res) => {
    try {
        const { employeeId, certType, acknowledged, reason, startDate, endDate, studentName } = req.body || {};
        const type = String(certType || "").toUpperCase();
        if (!OVERRIDE_FIELDS[type]) {
            return res.status(400).json({ success: false, message: "Unknown certificate type: " + certType });
        }

        const student = await Student.findOne({ employeeId: String(employeeId || "") });
        if (!student) return res.status(404).json({ success: false, message: "No student with that Employee ID." });

        const { failed, snapshot, metRequirements } = await describeShortfall(student, type);

        if (!metRequirements && !acknowledged) {
            // 409, not 400: the request is well-formed, it just has not been
            // confirmed yet. The portal turns this into the warning popup.
            return res.status(409).json({
                success: false,
                requiresConfirmation: true,
                message: "This student has not met the requirements for this certificate.",
                failedChecks: failed,
                snapshot
            });
        }

        const issuer = issuerFrom(req.session);

        /*
         * The one thing on a generated document HR may retype.
         *
         * Stored before generation, because buildCertPDF reads it: a document
         * that printed one pair of dates while the record held another would be
         * unverifiable, which is the whole point of storing the document.
         * Per certificate type — a Letter of Completion and an Offer Letter
         * describe different spans.
         */
        const certDates = require("../../services/certificateDates");
        let dateNote = "";
        if (startDate || endDate || studentName) {
            if (!certDates.mayEditDates(req.session)) {
                return res.status(403).json({
                    success: false,
                    message: `Editing a document needs HR level ${certDates.DATE_EDIT_MIN_LEVEL} or above.`
                });
            }

            /*
             * Correcting a document already in the student's hands, once.
             *
             * Overrides on a document that has not been issued are HR filling
             * in what the record could not derive. Once it is issued the
             * student holds a PDF and has had it by email, so a change is a
             * correction — it replaces the copy they were sent. One is a
             * fixed typo; an unlimited number is a document that proves
             * nothing, so the second is refused here rather than hidden in
             * the UI, where a stale page or a direct POST would walk past it.
             */
            const statusField = { LOC: 'locStatus', LOR: 'lorStatus', STAR: 'starStatus',
                                  OFFER: 'offerLetterStatus', LOP: 'lopStatus' }[type];
            const alreadyIssued = statusField && student[statusField] === 'issued';

            if (alreadyIssued && certDates.correctionLocked(student, type)) {
                const prev = certDates.overrideFor(student, type) || {};
                return res.status(409).json({
                    success: false,
                    alreadyCorrected: true,
                    message: `This ${type} has already been corrected once`
                        + (prev.setBy ? `, by ${prev.setBy}` : '')
                        + (prev.at ? ` on ${new Date(prev.at).toLocaleDateString('en-GB')}` : '')
                        + '. A document can be corrected once; raise it with an administrator if it is still wrong.'
                });
            }

            const check = certDates.validateOverride({ startDate, endDate }, student, type);
            // validateOverride refuses "nothing to change", which is the right
            // answer for a date-only edit and the wrong one when the dates are
            // untouched because only the name is being corrected.
            if ((startDate || endDate) && !check.ok) {
                return res.status(400).json({ success: false, message: check.message });
            }

            const nameCheck = certDates.validateName(studentName);
            if (!nameCheck.ok) return res.status(400).json({ success: false, message: nameCheck.message });

            const existing = certDates.overrideFor(student, type) || {};
            const row = {
                start: check.start || existing.start || null,
                end: check.end || existing.end || null,
                name: nameCheck.name || existing.name || '',
                // Set only once the document exists: the first issue is not a
                // correction of anything.
                corrected: alreadyIssued ? true : !!existing.corrected,
                setBy: issuer.name,
                setByLevel: (req.session && req.session.hr && req.session.hr.level) || null,
                at: new Date()
            };
            await Student.updateOne({ _id: student._id }, { $set: { [`certificateDates.${type}`]: row } });

            // The in-memory copy is what generateAndSaveCert hands to
            // buildCertPDF, so it has to carry the override too.
            student.certificateDates = student.certificateDates || {};
            if (typeof student.certificateDates.set === 'function') student.certificateDates.set(type, row);
            else student.certificateDates[type] = row;

            // What was changed, in the audit record and the override log. A
            // name correction that left no trace would be the one edit nobody
            // could account for afterwards.
            const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '—');
            const parts = [];
            if (startDate || endDate) parts.push(`dates ${fmt(row.start)} to ${fmt(row.end)}`);
            if (nameCheck.name) parts.push(`name printed as "${row.name}"`);
            if (parts.length) {
                dateNote = ` Set by hand: ${parts.join('; ')}.`
                    + (alreadyIssued ? ' Correction to an already-issued document.' : '');
            }
        }

        // The date change belongs in the audit trail beside the reason: a
        // document whose dates were retyped is exactly the one somebody
        // will later want to ask about.
        const { record } = await issueByHand(student, type, issuer, {
            reason: String(reason || "") + dateNote, shortfall: { failed, snapshot, metRequirements }
        });

        res.json({
            success: true,
            message: `${OVERRIDE_FIELDS[type].label} issued to ${student.employeeId}. It is now in their My Documents.`
                + dateNote,
            overrideId: record._id,
            metRequirements,
            failedChecks: failed
        });
    } catch (e) {
        console.error("[HR-Issue]", e.stack || e.message);
        res.status(500).json({ success: false, message: e.message });
    }
});

/*
 * Five routes were deleted from here: hr-approve, pay-fine,
 * coordinator-approve, issue-lop and pending-hr.
 *
 * None of them had any authentication, all five took the student's identity
 * straight from the request body, and this router is mounted twice — at
 * /api/v2 and at /api/v2/certificates — so each was reachable at two URLs.
 * Together they were a complete, anonymous certificate factory: POST
 * hr-approve with `force: true` to generate an LOC, LOR and STAR for any
 * student id, POST issue-lop to mint a Letter of Promotion naming any role you
 * liked, POST pay-fine to clear somebody's outstanding fine, POST
 * coordinator-approve to mark an internship complete, and GET pending-hr to
 * read out every student's name, employee id, attendance and performance
 * score. No sign-in at any step.
 *
 * They are deleted rather than guarded because nothing called them. The HR
 * portal's Approve button posts to /students/:id/hr-approve in server.js, and
 * the coordinator dashboard posts to /students/:id/coordinator-approve — the
 * real, guarded implementations. These five were an abandoned parallel copy;
 * a grep across every page, script and built bundle finds no caller for any of
 * them. Deleting beats adding a guard: a route nobody calls cannot be gated
 * wrongly later.
 *
 * If a screen ever needs one of these, take the server.js version, which
 * already checks the session.
 */
  
// POST /api/v2/certificates/star-submit — Student submits star contribution
//
// The submitted value is rendered back into the HR review queue, so it is
// validated here rather than only in the browser. Previously this route had no
// authentication, no schema and no URL check — the only gate was a client-side
// `startsWith('https://github.com/')` that was trivially skipped by posting
// directly, and the stored string was then interpolated raw into innerHTML in
// the HR portal.
router.post('/star-submit', requireStudent, async (req, res) => {
  try {
    const raw = req.body && req.body.contribution;

    // The contribution is either a plain description (non-tech track) or a
    // JSON blob carrying a githubPR URL (tech track).
    let payload = raw;
    let parsed = null;
    if (typeof raw === 'string') {
      try { parsed = JSON.parse(raw); } catch (_) { parsed = null; }
    } else if (raw && typeof raw === 'object') {
      parsed = raw;
    }

    if (parsed && typeof parsed === 'object') {
      if (parsed.githubPR !== undefined) {
        const verdict = validateOfficialPullRequestUrl(parsed.githubPR);
        if (!verdict.ok) {
          return res.status(400).json({ success: false, message: verdict.message });
        }
        parsed.githubPR = verdict.url;
      }
      if (parsed.description !== undefined) {
        parsed.description = String(parsed.description).slice(0, 4000);
      }
      if (parsed.githubUsername !== undefined) {
        parsed.githubUsername = String(parsed.githubUsername).slice(0, 100);
      }
      payload = JSON.stringify(parsed);
    } else {
      if (typeof payload !== 'string' || !payload.trim()) {
        return res.status(400).json({ success: false, message: 'Please describe your contribution.' });
      }
      payload = payload.slice(0, 4000);
    }

    // Act on the signed-in student — not on an employeeId the caller supplied.
    await Student.findByIdAndUpdate(req.student._id, {
      starStatus: 'pending_review',
      starContribution: payload
    });
    res.json({ success: true });
  } catch(e) {
    console.error('[Star-Submit] Error:', e.message);
    res.status(500).json({ success: false, message: 'Could not save your submission.' });
  }
});

// GET /api/v2/certificates/star-pending — HR retrieves pending star performance submissions
router.get('/star-pending', requireHR, async (req, res) => {
  try {
    const students = await Student.find({
      starStatus: 'pending_review'
    }, 'name fullName employeeId domain attendancePercentage performanceScore locStatus lorStatus starStatus starContribution').lean();
    res.json({ success: true, students });
  } catch(e) {
    console.error('[Star-Pending] Error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// POST /api/v2/certificates/star-review — HR approves or rejects a star performer submission
router.post('/star-review', requireHR, async (req, res) => {
  try {
    const { studentId, approved, feedback } = req.body;
    const update = {};
    if (approved) {
      update.starStatus = 'approved';
      update.starContributionFeedback = feedback || 'Your contribution is approved!';
    } else {
      update.starStatus = 'rejected';
      update.starContributionFeedback = feedback || 'Your contribution was reviewed but did not meet our criteria.';
    }
    const student = await Student.findByIdAndUpdate(studentId, update, { new: true });
    
    if (approved && student) {
      await generateAndSaveCert(studentId, 'STAR', student, "HR Portal");
    }
    res.json({ success: true });
  } catch(e) {
    console.error('[Star-Review] Error:', e.message);
    res.status(500).json({ error: e.message });
  }
});
  
// GET /api/v2/certificates/my-certs
router.get('/my-certs', async (req, res) => {
    return handleMyCerts(req, res);
});
  
// GET /api/v2/certificates/download/:type
/*
 * This served any student's certificate PDF to anybody who named an employee
 * id — no session required. The ids are sequential and printed on every
 * document, so walking them handed out other people's LOC, LOR, STAR, offer
 * letter and promotion letter, each carrying their full name and dates.
 *
 * requireSelfOrStaff answers the only question that matters: is this your own
 * record, or are you staff? Everything else about the route is unchanged, so
 * the download link on my-documents.html — the one caller — still works.
 */
router.get('/download/:type', requireSelfOrStaff((req) => req.query && req.query.employeeId), async (req, res) => {
  try {
    const { employeeId } = req.query || {};
    const type = (req.params && req.params.type || "").toUpperCase();
    /*
     * Mongoose strips an undefined value out of a query, so a missing
     * employeeId turned findOne({ employeeId: undefined }) into findOne({}) —
     * the first student in the collection, whoever that happens to be.
     */
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });
    const student = await Student.findOne({ employeeId }).lean();
    if (!student) return res.status(404).json({ error: 'Not found' });
  
    /*
     * The file is the copy that counts. The base64 column behind it is only
     * for records the backfill (scripts/migrate-cert-pdfs.js) has not reached
     * yet, so a download keeps working whichever side of that run it lands on,
     * and this route needs no second deploy once the column is gone.
     *
     * The StudentDocument lookup that used to be the fallback is gone with it:
     * it covered three of the five types, stored a path that had to be kept in
     * step with the file, and pointed at the same uploads/ directories that
     * certificateFile derives directly from the employee ID.
     */
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="TEN-${type}-${employeeId}.pdf"`);

    const onDisk = certFile.findFor(student, type);
    if (onDisk) return res.sendFile(onDisk);

    const b64 = student[certFile.LEGACY_B64[type] || ''];
    if (b64) return res.send(Buffer.from(b64, 'base64'));

    res.removeHeader('Content-Disposition');
    return res.status(404).json({ error: 'Certificate not yet generated' });
  } catch(e) {
    console.error('[Download] Error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// CRON JOBS — SECTION 4
// ─────────────────────────────────────────────────────────────────────────────

cron.schedule('0 * * * *', async () => {
  try {
    const cutoff = new Date(Date.now() - 24*60*60*1000);
    const list = await Student.find({
      internshipCompleted: true,
      coordinatorApprovalStatus: 'pending',
      internshipCompletedAt: { $lt: cutoff },
    });
    for (const s of list) {
      await Student.findByIdAndUpdate(s._id, {
        coordinatorApprovalStatus: 'escalated_to_hr',
        locStatus: 'pending_hr',
        lorStatus: 'pending_hr',
      });
      console.log(`[CertCron-1] Escalated ${s.employeeId} → HR (coordinator 24h timeout)`);
    }
  } catch (e) {
    console.error('[CertCron-1] Error:', e.message);
  }
});
  
cron.schedule('20 * * * *', async () => {
  try {
    const cutoff = new Date(Date.now() - 24*60*60*1000);
    const list = await Student.find({
      $or: [{ locStatus:'pending_hr' }, { lorStatus:'pending_hr' }],
      coordinatorApprovedAt: { $lt: cutoff },
    });
    /*
     * One student per try. Issuing now throws when the PDF cannot be written —
     * the file is the only copy, so a silent failure would mark a certificate
     * issued with nothing behind it. Caught per student rather than per batch,
     * because the outer catch would otherwise let one bad record stop everyone
     * behind it in the queue from being issued at all.
     */
    for (const s of list) {
      try {
        console.log(`[CertCron-2] Auto-issuing certs for ${s.employeeId}`);
        await checkAndIssueCerts(s._id.toString());
      } catch (one) {
        console.error(`[CertCron-2] ${s.employeeId} failed:`, one.message);
      }
    }
  } catch (e) {
    console.error('[CertCron-2] Error:', e.message);
  }
});
  
// Offer letters HR has not sent within 24 hours: services/automationCron.js.

router.generateAndSaveCert = generateAndSaveCert;
router.buildCertPDF = buildCertPDF;
router.checkAndIssueCerts = checkAndIssueCerts;
router.issueOnce = issueOnce;
router.issueByHand = issueByHand;
router.sendCompletionLetter = sendCompletionLetter;
router.sendRecommendationLetter = sendRecommendationLetter;

module.exports = router;
// The certificate rules, for the payment routes: a certificate fee can be
// started only by a student who has earned that certificate and not yet paid,
// at its price.
module.exports.releaseBlock = releaseBlock;
module.exports.getCertificatePrice = getCertificatePrice;

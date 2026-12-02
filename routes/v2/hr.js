"use strict";

const express = require("express");
const router = express.Router();

const { validate, hrApproveCertificatesSchema } = require("../../middleware/validationSchemas");

const Student = require("../../models/Student");
const Coordinator = require("../../models/Coordinator");
const StudentDocument = require("../../models/new/StudentDocument");
const StudentCertificate = require("../../models/new/StudentCertificate");
const StudentTaskProgress = require("../../models/new/StudentTaskProgress");
const DomainTask = require("../../models/new/DomainTask");
const StudentCoin = require("../../models/new/StudentCoin");
const CoordinatorCoin = require("../../models/new/CoordinatorCoin");
const DocumentHistory = require("../../models/DocumentHistory");
const internFunnel = require("../../services/internFunnel");
const MailHistory = require("../../models/MailHistory");
const taskEngine = require("../../services/v2/taskEngine");
const { generateDocumentNumber, normalizeDocumentNumber } = require("../../utils/documentNumber");

// Session-derived HR guard. The previous check was
// `authorization.startsWith("Bearer hr_")` — any string with that prefix passed.
const { requireHR } = require("../../middleware/sessionAuth");

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

router.get("/dashboard-stats", requireHR, async (_req, res) => {
  try {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalStudents,
      activeStudents,
      pendingDocuments,
      offerLettersSent,
      certificatesIssued,
      expertIssued,
      nanoIssued,
      fellowshipIssued,
      totalCoordinators,
      documentsToday
    ] = await Promise.all([
      Student.countDocuments(),
      Student.countDocuments({ lastActiveDate: { $gte: sevenDaysAgo } }),
      StudentDocument.countDocuments({ uploadStatus: "pending" }),
      DocumentHistory.countDocuments({ $or: [{ documentKey: "offer_letter" }, { documentType: /offer/i }] }),
      StudentCertificate.countDocuments({ issuedAt: { $ne: null } }),
      StudentCertificate.countDocuments({ certificateType: "expert", issuedAt: { $ne: null } }),
      StudentCertificate.countDocuments({ certificateType: "nano_degree", issuedAt: { $ne: null } }),
      StudentCertificate.countDocuments({ certificateType: "fellowship", issuedAt: { $ne: null } }),
      Coordinator.countDocuments(),
      DocumentHistory.countDocuments({ sentAt: { $gte: startOfToday() } })
    ]);

    res.json({
      success: true,
      total_students: totalStudents,
      active_students: activeStudents,
      pending_documents: pendingDocuments,
      offer_letters_sent: offerLettersSent,
      certificates_issued: certificatesIssued,
      total_coordinators: totalCoordinators,
      documents_today: documentsToday,
      certificates: { expert: expertIssued, nano_degree: nanoIssued, fellowship: fellowshipIssued }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error" });
  }
});

router.get("/internship-tracker", requireHR, async (_req, res) => {
  try {
    const students = await Student.find()
      .select("firstName lastName name email employeeId domain tenure joiningDate createdAt lastActiveDate v2DurationType joinerTypeSelected stopReason")
      .lean();
    // Where each intern stopped and the likely reason (services/internFunnel.js).
    const signals = await internFunnel.signalsFor(students);
    // Interns with notifications on: a push subscription under their Employee
    // ID (routes/push.js stores students under it). Deleted students' rows are
    // not counted.
    const subscribed = new Set(await require("../../models/PushSubscription").distinct("userId", { role: "student" }));
    const notificationsOn = students.filter((s) => s.employeeId && subscribed.has(s.employeeId)).length;

    const taskGroups = await DomainTask.aggregate([
      { $group: { _id: { domain: "$domain", durationType: "$durationType" }, total: { $sum: 1 }, maxWeek: { $max: "$weekNumber" } } }
    ]);
    const taskCountMap = new Map(
      taskGroups.map((g) => [`${g._id.domain}|||${g._id.durationType}`, { total: g.total, maxWeek: g.maxWeek }])
    );

    const progressAgg = await StudentTaskProgress.aggregate([
      {
        $group: {
          _id: "$studentId",
          total: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
          maxApprovedAt: { $max: "$approvedAt" },
          maxUpdatedAt: { $max: "$updatedAt" }
        }
      }
    ]);
    const progressMap = new Map(progressAgg.map((p) => [p._id.toString(), p]));

    const approvedWeekAgg = await StudentTaskProgress.aggregate([
      { $match: { status: "approved" } },
      {
        $lookup: {
          from: "domaintasks",
          localField: "taskId",
          foreignField: "_id",
          as: "task"
        }
      },
      { $unwind: "$task" },
      { $group: { _id: "$studentId", maxWeekApproved: { $max: "$task.weekNumber" } } }
    ]);
    const weekMap = new Map(approvedWeekAgg.map((w) => [w._id.toString(), w.maxWeekApproved || 0]));

    const coins = await StudentCoin.find({ studentId: { $in: students.map((s) => s._id) } })
      .select("studentId totalCoins")
      .lean();
    const coinMap = new Map(coins.map((c) => [c.studentId.toString(), c.totalCoins || 0]));

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const rows = students.map((s) => {
      const studentName =
        (s.name || `${s.firstName || ""} ${s.lastName || ""}`.trim() || s.email || "").trim();
      const employeeId = s.employeeId || "";
      const domain = s.domain || "";
      const durationType = s.v2DurationType || taskEngine.tenureToDurationType(s.tenure);
      const taskKey = `${domain}|||${durationType}`;
      const taskMeta = taskCountMap.get(taskKey) || { total: 0, maxWeek: 0 };

      const p = progressMap.get(s._id.toString()) || { total: 0, approved: 0, maxApprovedAt: null, maxUpdatedAt: null };
      const approvedCount = p.approved || 0;
      const totalTasks = taskMeta.total || p.total || 0;
      const progressPercent = totalTasks ? Math.round((approvedCount / totalTasks) * 100) : 0;
      const maxWeekApproved = weekMap.get(s._id.toString()) || 0;
      const currentWeek = Math.min((maxWeekApproved || 0) + 1, taskMeta.maxWeek || (maxWeekApproved || 0) + 1);

      const lastActivity = p.maxApprovedAt || p.maxUpdatedAt || s.lastActiveDate || null;
      const completed = totalTasks > 0 && approvedCount >= totalTasks;
      let status = "at_risk";
      if (completed) status = "completed";
      else if (lastActivity && new Date(lastActivity) >= sevenDaysAgo && approvedCount > 0) status = "active";
      else if (lastActivity && new Date(lastActivity) >= fourteenDaysAgo) status = "active";

      const joinDate = s.joiningDate ? new Date(s.joiningDate) : s.createdAt ? new Date(s.createdAt) : null;
      const seen = [p.maxApprovedAt, p.maxUpdatedAt, s.lastActiveDate].filter(Boolean).map((d) => new Date(d).getTime());
      const where = internFunnel.progressOf({
        ...(signals.get(s._id.toString()) || {}),
        weekDone: maxWeekApproved >= 1,
        halfDone: progressPercent >= 50,
        allDone: completed,
        noTasks: !totalTasks,
        lastActivity: seen.length ? new Date(Math.max(...seen)) : null
      }, now);

      return {
        student_id: s._id,
        student_name: studentName,
        employee_id: employeeId,
        domain,
        duration: s.tenure || "",
        duration_type: durationType,
        current_week: currentWeek,
        tasks_completed: approvedCount,
        total_tasks: totalTasks,
        progress_percent: progressPercent,
        coins: coinMap.get(s._id.toString()) || 0,
        join_date: joinDate,
        status,
        steps: where.steps,
        stuck_at: where.stuckAt,
        reason: where.reason,
        said: internFunnel.saidOf(s.stopReason),
        // So the tracker can list who has them on and who has not.
        notifications_on: !!employeeId && subscribed.has(employeeId)
      };
    });

    res.json({ success: true, students: rows, funnel_steps: internFunnel.STEPS, notifications_on: notificationsOn });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error" });
  }
});

router.get("/certificates", requireHR, async (_req, res) => {
  try {
    const certs = await StudentCertificate.find({ issuedAt: { $ne: null } }).sort({ issuedAt: -1 }).lean();
    const studentIds = [...new Set(certs.map((c) => c.studentId.toString()))];
    const students = await Student.find({ _id: { $in: studentIds } })
      .select("firstName lastName name employeeId email domain collegeName college tenure")
      .lean();
    const studentMap = new Map(students.map((s) => [s._id.toString(), s]));

    res.json({
      success: true,
      certificates: certs.map((c) => {
        const s = studentMap.get(c.studentId.toString());
        const studentName =
          (s?.name || `${s?.firstName || ""} ${s?.lastName || ""}`.trim() || s?.email || "").trim();
        return {
          student_id: c.studentId,
          student_name: studentName,
          employee_id: s?.employeeId || "",
          certificate_type: c.certificateType,
          domain: c.domain || s?.domain || "",
          document_number: c.certificateId || "",
          issue_date: c.issuedAt,
          payment_status: c.paymentStatus || "pending",
          pdf_url: c.pdfUrl,
          verification_url: c.verificationUrl
        };
      })
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error" });
  }
});

router.get("/mail-history", requireHR, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || "1", 10) || 1);
    const limit = 50;
    const skip = (page - 1) * limit;
    const total = await MailHistory.countDocuments();
    const records = await MailHistory.find().sort({ sentAt: -1 }).skip(skip).limit(limit).lean();
    res.json({ success: true, records, total, page });
  } catch (_) {
    res.status(500).json({ success: false, records: [], total: 0, page: 1 });
  }
});

router.get("/coordinators", requireHR, async (_req, res) => {
  try {
    const coordinators = await Coordinator.find().select("name email username domain createdAt").lean();

    const studentCounts = await Student.aggregate([{ $group: { _id: "$domain", count: { $sum: 1 } } }]);
    const studentsByDomain = new Map(studentCounts.map((d) => [d._id || "", d.count || 0]));

    const pendingByDomainAgg = await StudentTaskProgress.aggregate([
      { $match: { status: "submitted" } },
      { $lookup: { from: "domaintasks", localField: "taskId", foreignField: "_id", as: "task" } },
      { $unwind: "$task" },
      { $group: { _id: "$task.domain", pending: { $sum: 1 } } }
    ]);
    const pendingByDomain = new Map(pendingByDomainAgg.map((d) => [d._id || "", d.pending || 0]));

    const coins = await CoordinatorCoin.find().lean();
    const coinByCoordinatorId = new Map(coins.map((c) => [String(c.coordinatorId), c]));

    res.json({
      success: true,
      coordinators: coordinators.map((c) => {
        const key = String(c.email || c.username || c._id);
        const coin = coinByCoordinatorId.get(key);
        return {
          coordinator_id: c._id,
          coordinator_name: c.name || "",
          email: c.email || "",
          domain: c.domain || "",
          assigned_students: studentsByDomain.get(c.domain || "") || 0,
          pending_reviews: pendingByDomain.get(c.domain || "") || 0,
          performance_score: coin ? coin.performanceScore || 0 : 0,
          avg_review_time_hours: coin ? coin.avgReviewTimeHours || 0 : 0,
          status: "active"
        };
      })
    });
  } catch (_) {
    res.status(500).json({ success: false, coordinators: [] });
  }
});

router.post("/document-history/log", requireHR, async (req, res) => {
  try {
    const payload = req.body || {};
    const studentId = payload.studentId || payload.student_id || null;
    let student = studentId ? await Student.findById(studentId).select("firstName lastName name email employeeId domain collegeName college").lean() : null;
    if (!student) {
      const employeeId = String(payload.employee_id || payload.employeeId || "").trim();
      if (employeeId) {
        student = await Student.findOne({ employeeId }).select("firstName lastName name email employeeId domain collegeName college").lean();
      }
    }
    const studentName =
      (payload.student_name || payload.studentName || student?.name || `${student?.firstName || ""} ${student?.lastName || ""}`.trim() || student?.email || "").trim();

    const documentKey = String(payload.document_key || payload.documentKey || payload.document_type || payload.documentType || "").trim();
    const documentType = String(payload.document_type_label || payload.documentType || payload.documentTypeLabel || "").trim() || documentKey;
    const documentNumber = normalizeDocumentNumber(payload.document_number || payload.documentNumber || payload.documentNo || generateDocumentNumber(documentKey || "doc"));

    await DocumentHistory.logSend({
      studentId: student?._id || studentId || null,
      studentName,
      studentEmail: payload.student_email || payload.studentEmail || student?.email || "",
      employeeId: payload.employee_id || payload.employeeId || student?.employeeId || "",
      college: payload.college || student?.collegeName || student?.college || "Not provided",
      domain: payload.domain || student?.domain || "",
      documentType,
      documentKey,
      documentNumber,
      sentBy: payload.sent_by || payload.sentBy || "HR Portal",
      sentToEmail: payload.sent_to_email || payload.sentToEmail || "",
      emailStatus: payload.email_status || payload.emailStatus || "sent"
    }, "manual");

    res.json({ success: true, documentNumber });
  } catch (_) {
    res.status(500).json({ success: false, message: "Server error" });
  }
});

const CertificateRequest = require("../../models/CertificateRequest");
const { autoGenerateCertificates } = require("../../services/automationCron");

router.get("/admin/certificates/pending", requireHR, async (req, res) => {
    try {
        const pending = await CertificateRequest.find({ status: "awaiting_hr" })
            .populate("studentId", "name employeeId domain college collegeName joiningDate tenure attendancePercentage performanceScore taskSubmissionRate currentStreak")
            .sort({ hrDeadline: 1 })
            .lean();

        const result = pending.map(p => {
            const s      = p.studentId || {};
            const stats  = {
                attendance:     s.attendancePercentage  || 0,
                performance:    s.performanceScore      || 0,
                taskSubmission: s.taskSubmissionRate    || 0,
                streak:         s.currentStreak         || 0
            };
            return {
                requestId:           p._id,
                student: {
                    _id:        s._id,
                    name:       s.name,
                    employeeId: s.employeeId,
                    domain:     s.domain,
                    college:    s.collegeName || s.college,
                    joiningDate: s.joiningDate,
                    tenure:     s.tenure
                },
                stats,
                eligibility: {
                    loc:  stats.attendance >= 75,
                    lor:  stats.attendance >= 75 && stats.performance >= 70
                },
                hrDeadline:              p.hrDeadline,
                daysSinceCoordApproval:  p.coordinatorApprovedAt ? Math.floor((Date.now() - new Date(p.coordinatorApprovedAt)) / (1000 * 60 * 60 * 24)) : null,
                coordinatorAutoApproved: p.coordinatorAutoApproved
            };
        });

        res.json({ success: true, count: result.length, requests: result });
    } catch (err) {
        console.error("[HR] admin/certificates/pending error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

router.post("/admin/certificates/approve", requireHR, validate(hrApproveCertificatesSchema), async (req, res) => {
    try {
        const { studentId, approveLoC, approveLor, approveStarPerformance, notes } = req.body;
        if (!studentId) return res.status(400).json({ success: false, message: "studentId is required" });

        // The decision lands in one conditional update, on a request still
        // waiting for HR. Read-then-save let a second click, or the 24-hour
        // fallback that takes the request at the same moment, act on it as
        // well. Once the fallback has taken it there is nothing pending.
        const certReq = await CertificateRequest.findOneAndUpdate(
            { studentId, status: "awaiting_hr" },
            { $set: {
                hrApproved:             true,
                hrApprovedAt:           new Date(),
                hrNotes:                notes || "",
                approveLoC:             approveLoC       !== false,
                approveLor:             approveLor       !== false,
                approveStarPerformance: approveStarPerformance !== false,
                status:                 "generating"
            } },
            { new: true }
        );
        if (!certReq) return res.status(404).json({ success: false, message: "No pending HR certificate request found" });

        await Student.findByIdAndUpdate(studentId, { certificateStatus: "awaiting_hr" });

        setImmediate(() => autoGenerateCertificates(certReq));

        res.json({ success: true, message: "Certificate generation started", requestId: certReq._id });
    } catch (err) {
        console.error("[HR] admin/certificates/approve error:", err.message);
        res.status(500).json({ success: false, message: "Server error" });
    }
});

router.get("/document-history", requireHR, async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page || "1", 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || "100", 10) || 100));
    const skip  = (page - 1) * limit;

    // Only rows that represent a document that was actually produced.
    //
    // A DocumentHistory row is written at the moment a PDF is generated and
    // carries its document number — the same number printed on the paper and
    // looked up by /verify. Rows without one are not sends: they are aborted
    // or half-written attempts, and listing them made the section read as a
    // log of things that did not happen. Nothing real is hidden by this — a
    // generated document always has a number.
    const realSends = {
      documentNumber: { $exists: true, $nin: [null, "", "—"] },
      documentType:   { $exists: true, $nin: [null, ""] }
    };

    const [total, rawRecords, skipped] = await Promise.all([
      DocumentHistory.countDocuments(realSends),
      DocumentHistory.find(realSends).sort({ sentAt: -1, sentOn: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      DocumentHistory.countDocuments({ $nor: [realSends] })
    ]);

    const records = (rawRecords || []).map((r) => {
      const studentName    = (r.studentName || r.student_name || "").trim() || "—";
      const employeeId     = (r.employeeId || r.employee_id || "").trim() || "—";
      const college        = ((r.college || "").trim() && r.college !== "—") ? r.college.trim() : "Not provided";
      const documentNumber = normalizeDocumentNumber(r.documentNumber || r.document_number || "") || "—";
      return {
        ...r,
        studentName,
        employeeId,
        college,
        documentNumber,
        documentType: r.documentType || r.documentKey || "—",
        sentAt:       r.sentAt || r.sentOn || r.createdAt,
        sentBy:       r.sentBy || "System",
        // Manual unless the record says otherwise. The page used to re-derive
        // this from sentBy with /auto|system|cron/, which turned the
        // placeholder "System" — written by four different generate paths —
        // into "Automation", so every hand-made document was mislabelled.
        method:       DocumentHistory.resolveMethod(r.method, r.sentBy),
        emailStatus:  r.emailStatus || "sent"
      };
    });

    // `skipped` is reported rather than silently dropped, so an unexpected
    // number of incomplete rows is visible instead of looking like a gap.
    res.json({ success: true, data: records, records, total, page, skippedIncomplete: skipped });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message, data: [], records: [], total: 0, page: 1 });
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   Contributors — the "Built with" strip on the home page

   Level 5 (HR Associate Director) and above. HR types an Employee ID, the
   student's own record fills in the name, domain and photo, HR adds one line
   about what they did and presses Post.

   The row is a COPY, not a join — see models/Contributor.js for why. HR may
   edit any field before posting, which is also how somebody who is not a TEN
   student gets on the strip: leave the ID blank and type the three fields.
   ═══════════════════════════════════════════════════════════════════════════ */
const Contributor = require("../../models/Contributor");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const contribDir = path.join(__dirname, "../../uploads/contributors");
try { fs.mkdirSync(contribDir, { recursive: true }); } catch (_) {}

/* Same shape as the document upload in routes/v2/documents.js, with an image
   whitelist instead of a PDF one. Extension AND mimetype must both agree —
   either alone is trivially lied about. */
const photoUpload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, contribDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      cb(null, "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8) + ext);
    }
  }),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const okExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext);
    const okMime = /^image\/(jpeg|png|webp)$/.test(file.mimetype || "");
    if (okExt && okMime) cb(null, true);
    else cb(new Error("Only JPG, PNG or WEBP images are allowed."));
  }
});

const clearCache = (req) => {
  const fn = req.app && req.app.get("clearContributorCache");
  if (typeof fn === "function") fn();
};

const trim = (v, max) => String(v == null ? "" : v).trim().slice(0, max);

/** Look a student up so HR does not retype what the portal already knows. */
router.get("/contributors/lookup/:employeeId", requireHR, async (req, res) => {
  try {
    const s = await Student.findOne({ employeeId: String(req.params.employeeId) },
      "name fullName employeeId domain profilePhoto photoUrl").lean();
    if (!s) return res.status(404).json({ success: false, message: "No student with that Employee ID." });
    res.json({
      success: true,
      student: {
        employeeId: s.employeeId,
        studentId: s._id,
        name: s.name || s.fullName || "",
        domain: s.domain || "",
        photoUrl: s.profilePhoto || s.photoUrl || ""
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get("/contributors", requireHR, async (req, res) => {
  try {
    const rows = await Contributor.find({}).sort({ order: 1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, contributors: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message, contributors: [] });
  }
});

// Level 5 (HR Associate Director) and up, as the HR portal shows it: these
// go straight onto the public home page.
const CONTRIBUTORS_MIN_LEVEL = 5;
router.post("/contributors", requireHR, requireHRLevel(CONTRIBUTORS_MIN_LEVEL), photoUpload.single("photo"), async (req, res) => {
  try {
    const b = req.body || {};
    const name = trim(b.name, 120);
    if (!name) return res.status(400).json({ success: false, message: "A contributor needs a name." });

    const who = (req.hrUser && (req.hrUser.name || req.hrUser.username)) || "HR";
    const row = await Contributor.create({
      employeeId: trim(b.employeeId, 60),
      studentId: b.studentId || null,
      name,
      domain: trim(b.domain, 120),
      contribution: trim(b.contribution, 240),
      // An uploaded file wins; otherwise whatever the lookup filled in.
      photoUrl: req.file ? "/uploads/contributors/" + req.file.filename : trim(b.photoUrl, 400),
      published: String(b.published) === "true",
      order: Number(b.order) || 0,
      postedBy: who
    });
    clearCache(req);
    res.json({ success: true, contributor: row });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.put("/contributors/:id", requireHR, requireHRLevel(CONTRIBUTORS_MIN_LEVEL), photoUpload.single("photo"), async (req, res) => {
  try {
    const b = req.body || {};
    const set = {};
    if (b.name !== undefined) set.name = trim(b.name, 120);
    if (b.domain !== undefined) set.domain = trim(b.domain, 120);
    if (b.contribution !== undefined) set.contribution = trim(b.contribution, 240);
    if (b.order !== undefined) set.order = Number(b.order) || 0;
    if (b.published !== undefined) set.published = String(b.published) === "true";
    if (req.file) set.photoUrl = "/uploads/contributors/" + req.file.filename;
    else if (b.photoUrl !== undefined) set.photoUrl = trim(b.photoUrl, 400);

    if (set.name === "") return res.status(400).json({ success: false, message: "A contributor needs a name." });

    const row = await Contributor.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }).lean();
    if (!row) return res.status(404).json({ success: false, message: "Not found." });
    clearCache(req);
    res.json({ success: true, contributor: row });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.delete("/contributors/:id", requireHR, requireHRLevel(CONTRIBUTORS_MIN_LEVEL), async (req, res) => {
  try {
    const row = await Contributor.findByIdAndDelete(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: "Not found." });
    clearCache(req);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ── the joiner wizard, undone ────────────────────────────────────────────
 *
 * The wizard asks "new joiner or WhatsApp joiner?" and shows once. The WhatsApp
 * answer back-dates the internship and credits every day before the student had
 * a portal account as attended — so a mistaken tap hands out attendance nobody
 * earned, and the student has no way back. This is the way back.
 *
 * Level 3 and up: Jr HR Manager and above, per the HR_ROSTER hierarchy. The
 * associates below that see the students; they do not rewrite their start
 * dates.
 */
const RESET_MIN_LEVEL = 3;

function requireHRLevel(min) {
  return (req, res, next) => {
    // An admin is above the hierarchy, not inside it.
    if (req.hrUser && req.hrUser.role === "admin") return next();
    if (req.session && req.session.adminUser) return next();
    const level = Number((req.hrUser && req.hrUser.level) || 0);
    if (level >= min) return next();
    return res.status(403).json({
      success: false,
      yourLevel: level || null,
      message: `This needs HR level ${min} or above. Your account is level ${level || "unknown"}.`
    });
  };
}

/*
 * The employee id travels as a QUERY value, never as a path segment.
 * They look like TEN/DEVOPS/1003 — three slashes — and an id in the path means
 * relying on %2F surviving every proxy in front of this app. nginx normalises
 * it by default, which would turn this route into a 404 in production and work
 * perfectly on a laptop.
 */
function wantedEmployeeId(req) {
  return String((req.query && req.query.employeeId) || (req.body && req.body.employeeId) || "").trim();
}

/**
 * GET /api/v2/hr/onboarding?employeeId=…
 * What the student answered, and every time it has been reset. Readable by any
 * HR — seeing the answer is not changing it.
 */
router.get("/onboarding", requireHR, async (req, res) => {
  try {
    const employeeId = wantedEmployeeId(req);
    if (!employeeId) return res.status(400).json({ success: false, message: "Which student?" });
    const student = await Student.findOne({ employeeId })
      .select("name employeeId domain joinerType joinerTypeSelected onboardingPopupSeen "
             + "internshipStartDate joiningDate calculatedAttendance onboardingResets createdAt "
             + "tenure v2DurationType preportalAbsentDays "
             + "preportalCreditNeedsReview preportalCreditConfirmedAt preportalCreditConfirmedBy")
      .lean();
    if (!student) return res.status(404).json({ success: false, message: "No student with that employee ID." });

    res.json({
      success: true,
      canReset: Number((req.hrUser && req.hrUser.level) || 0) >= RESET_MIN_LEVEL
                || !!(req.session && req.session.adminUser),
      minLevel: RESET_MIN_LEVEL,
      student: {
        name: student.name, employeeId: student.employeeId, domain: student.domain,
        joinerType: student.joinerType,
        answered: !!student.joinerTypeSelected || !!student.onboardingPopupSeen,
        internshipStartDate: student.internshipStartDate,
        portalRegistered: student.joiningDate || student.createdAt,
        calculatedAttendance: student.calculatedAttendance,
        resets: (student.onboardingResets || []).slice(-10).reverse(),
        /*
         * The pre-portal claim, if there is one worth looking at.
         *
         * A WhatsApp joiner is credited for the working days between the start
         * date they typed and the day their account existed. Nobody can check
         * those days — there is no record of them, which is the whole reason
         * they are credited. When the claim is large enough to satisfy the 75%
         * requirement on its own, the student needs to attend nothing at all,
         * so it waits here instead of counting itself.
         */
        preportalClaim: preportalClaim(student)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/** What the student claimed for the days before their account existed. */
function preportalClaim(student) {
  const {
    getPreportalCreditedDays, getAccountAnchorDate, claimNeedsReview
  } = require("../../utils/attendanceUtils");

  if (!student || student.joinerType !== "whatsapp") return null;
  const anchor = getAccountAnchorDate(student);
  if (!anchor || !student.internshipStartDate) return null;

  const held = !!student.preportalCreditNeedsReview && !student.preportalCreditConfirmedAt;
  // What it is worth if confirmed, which is the number HR is deciding about.
  const asConfirmed = getPreportalCreditedDays(
    Object.assign({}, student.toObject ? student.toObject() : student,
                  { preportalCreditNeedsReview: false })
  );

  return {
    claimedStart: student.internshipStartDate,
    accountExistedFrom: anchor,
    days: asConfirmed,
    absentAdjustment: Number(student.preportalAbsentDays) || 0,
    needsReview: claimNeedsReview(student.internshipStartDate, student),
    held,
    confirmedAt: student.preportalCreditConfirmedAt || null,
    confirmedBy: student.preportalCreditConfirmedBy || ""
  };
}

/**
 * POST /api/v2/hr/onboarding/preportal   { employeeId, action, absentDays }
 *
 * Confirm, decline or correct a held pre-portal claim.
 *
 * The same level that can reopen the joiner questions: both decide how many
 * days a student is credited for without a record of them.
 */
router.post("/onboarding/preportal", requireHR, requireHRLevel(RESET_MIN_LEVEL), async (req, res) => {
  try {
    const employeeId = wantedEmployeeId(req);
    if (!employeeId) return res.status(400).json({ success: false, message: "Which student?" });

    const action = String((req.body && req.body.action) || "");
    if (!["confirm", "decline", "adjust"].includes(action)) {
      return res.status(400).json({ success: false, message: "Unknown action." });
    }

    const student = await Student.findOne({ employeeId });
    if (!student) return res.status(404).json({ success: false, message: "No student with that employee ID." });
    if (student.joinerType !== "whatsapp") {
      return res.status(400).json({ success: false, message: "This student made no pre-portal claim." });
    }

    const who = (req.hrUser && (req.hrUser.name || req.hrUser.email || req.hrUser.username))
             || (req.session && req.session.adminUser && req.session.adminUser.username)
             || "HR";
    const updates = {};

    if (action === "confirm") {
      updates.preportalCreditConfirmedAt = new Date();
      updates.preportalCreditConfirmedBy = String(who).slice(0, 120);
    } else if (action === "decline") {
      // Held for good: the claim stays on the record, worth nothing.
      updates.preportalCreditNeedsReview = true;
      updates.preportalCreditConfirmedAt = null;
      updates.preportalCreditConfirmedBy = "";
    } else {
      // Part of it is real. Confirm it, and subtract the days that are not.
      const absent = Number(req.body && req.body.absentDays);
      if (!Number.isFinite(absent) || absent < 0) {
        return res.status(400).json({ success: false, message: "How many of those days were they absent?" });
      }
      updates.preportalAbsentDays = Math.round(absent);
      updates.preportalCreditConfirmedAt = new Date();
      updates.preportalCreditConfirmedBy = String(who).slice(0, 120);
    }

    const updated = await Student.findOneAndUpdate({ _id: student._id }, { $set: updates }, { new: true });

    // The figure on their dashboard has just changed; recompute it now rather
    // than leaving it stale until something else happens to touch the record.
    try {
      const Attendance = require("../../models/Attendance");
      const { getAttendanceSummary } = require("../../utils/attendanceUtils");
      const rows = await Attendance.find({ employeeId: updated.employeeId });
      const summary = getAttendanceSummary(rows, updated);
      await Student.updateOne({ _id: updated._id }, {
        $set: {
          calculatedAttendance: summary.daysPresent,
          calculatedAttendancePercentage: summary.percentage,
          attendancePercentage: summary.percentage,
          attendanceLastCalculated: new Date()
        }
      });
      return res.json({ success: true, claim: preportalClaim(updated), attendance: summary.percentage });
    } catch (err) {
      console.error("[hr] preportal recount failed:", err.message);
      return res.json({ success: true, claim: preportalClaim(updated) });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/v2/hr/onboarding/reset   { employeeId, reason }
 *
 * Only the joiner section goes back. Tasks, submissions, coins, certificates,
 * documents and the attendance records themselves are untouched — a student who
 * has done a month of work keeps every bit of it.
 */
router.post("/onboarding/reset", requireHR, requireHRLevel(RESET_MIN_LEVEL), async (req, res) => {
  try {
    const employeeId = wantedEmployeeId(req);
    if (!employeeId) return res.status(400).json({ success: false, message: "Which student?" });
    const student = await Student.findOne({ employeeId });
    if (!student) return res.status(404).json({ success: false, message: "No student with that employee ID." });

    const hr = req.hrUser || {};
    const result = await require("../../services/onboardingReset").resetOnboarding(student, {
      by: hr.name || hr.email || hr.username || "HR",
      byLevel: hr.level || null,
      reason: (req.body && req.body.reason) || ""
    });
    if (!result.ok) return res.status(400).json({ success: false, message: result.message });

    /* Tell them. A student who is silently sent back to a wizard they finished
       last week has no idea why it reappeared. */
    try {
      const EcosystemNotification = require("../../models/EcosystemNotification");
      await EcosystemNotification.create({
        userId: student._id,
        type: "system_announcement",
        title: "Your joining details need re-confirming",
        message: "HR has reopened the joining questions on your portal. Open it and answer them once more — "
               + "your tasks, submissions and marked attendance are all exactly as you left them.",
        link: "/student-dashboard.html"
      });
    } catch (err) { console.error("[hr] onboarding reset notice failed:", err.message); }

    res.json({
      success: true,
      message: `${student.name || student.employeeId} will see the joining questions again on their next visit.`,
      previous: result.previous,
      student: {
        employeeId: result.student.employeeId,
        joinerType: result.student.joinerType,
        internshipStartDate: result.student.internshipStartDate,
        calculatedAttendance: result.student.calculatedAttendance,
        resets: (result.student.onboardingResets || []).length
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

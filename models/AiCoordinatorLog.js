const mongoose = require("mongoose");

/*
 * What the AI Coordinator did: each chat answer, each hand-over to a human
 * coordinator, each submission pre-check, each reminder and each daily summary.
 *
 * The daily summary reads it ("what the AI answered", "hand-overs"), the daily
 * report to the team inbox counts it, and the reminders use `key` to go out
 * once: a key is written before the reminder is sent, so a second run, a
 * restart or a second process finds it and skips.
 */
const aiCoordinatorLogSchema = new mongoose.Schema({
    kind:       { type: String, enum: ["answer", "handover", "precheck", "review", "certificate", "meeting", "reminder", "summary"], required: true },
    // Set only for things that must happen once, e.g. "inactive:TEN/WEB/1005:2026-11-24".
    key:        { type: String },
    employeeId: { type: String, default: "" },
    studentId:  { type: mongoose.Schema.Types.ObjectId, default: null },
    domain:     { type: String, default: "" },
    question:   { type: String, default: "" },
    reply:      { type: String, default: "" },
    // answer: saved | ai | unavailable | limit | image; handover: the reason;
    // precheck: approve | changes (question: the task, reply: the problems
    // found, reason: ai | rules, who wrote the draft); review: approve |
    // changes (the AI's own decision; reply: the feedback sent); certificate:
    // approve (question: the criteria met); meeting (the AI Meeting Room):
    // ask | ask-ai | handover | interview; reminder: inactive | week | weekly.
    source:     { type: String, default: "" },
    reason:     { type: String, default: "" },
    // precheck: the AI that answered (gemini | claude; failed when one was
    // asked and did not answer; empty when none was asked). Today's AI
    // pre-checks are counted from it against the daily limits
    // (services/submissionPrecheck.js); Claude's monthly limit has its own count.
    engine:     { type: String, default: "" },
    // precheck: made for a student's hand-in or resubmission, which have their
    // own share of the day's AI pre-checks.
    handIn:     { type: Boolean, default: false },
    createdAt:  { type: Date, default: Date.now }
});

// From 2027: reminders logged before that repeat their key, and MongoDB does
// not accept a rule that stored records break. Those lines stay as they are.
aiCoordinatorLogSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { key: { $exists: true }, createdAt: { $gte: new Date("2027-01-01") } } });
aiCoordinatorLogSchema.index({ kind: 1, createdAt: -1 });
aiCoordinatorLogSchema.index({ domain: 1, kind: 1, createdAt: -1 });
aiCoordinatorLogSchema.index({ employeeId: 1, createdAt: -1 });
// Kept four months: long enough for any summary or dispute, short enough that
// students' questions are not kept for ever.
aiCoordinatorLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 120 * 24 * 3600 });

module.exports = mongoose.models.AiCoordinatorLog || mongoose.model("AiCoordinatorLog", aiCoordinatorLogSchema);

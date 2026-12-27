"use strict";

/**
 * A student says a certificate they received has a mistake: with the Appeal
 * button in the portal, or in an email to complaints@ (`source`).
 *
 * The student writes what is wrong. The AI reads that and the certificate, and
 * lists what they want changed; services/certificateAppeal.js compares each
 * item with the registration data. HR level 7 and above decides
 * (routes/v2/certificateAppeals.js).
 *
 * The certificate they wrote about is kept beside the record, at
 * uploads/certificates/appeals/<_id>.pdf: re-issuing overwrites the live file.
 */

const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema({
    field:        { type: String, required: true },    // name, startDate, … or "other"
    printed:      { type: String, default: "" },       // what the certificate says now
    asked:        { type: String, default: "" },       // what the student wants; dates as YYYY-MM-DD
    asRegistered: { type: Boolean, default: false },   // "same as my registration", with no value given
    registered:   { type: String, default: "" },       // what the student's record says
    score:        { type: Number, default: 0 }         // how closely asked and registered agree, 0–100
}, { _id: false });

const certificateAppealSchema = new mongoose.Schema({
    // "<student's _id>-<certificate>", set by the route. A certificate can be
    // corrected once, so it can be appealed once, and MongoDB never stores the
    // same _id twice. A unique index would not do it here: server.js turns
    // bufferCommands off, and a model loaded after that gets no indexes.
    // For an email it ends in "-<_id of its SupportTicket>" as well: a student
    // may write more than once, but one email is never listed twice.
    _id:         { type: String, required: true },
    source:      { type: String, enum: ["portal", "email"], default: "portal" },
    studentId:   { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    employeeId:  { type: String, default: "" },
    studentName: { type: String, default: "" },
    domain:      { type: String, default: "" },

    certificateType: { type: String, enum: ["OFFER", "LOC", "LOR", "STAR"], required: true },
    message:         { type: String, required: true, maxlength: 2000 },
    // Emails only.
    subject:         { type: String, default: "" },
    from:            { type: String, default: "" },
    threadId:        { type: String, default: "" },
    confirmed:       { type: Boolean, default: false },   // Gmail proved the sender owns that address
    otherAddress:    { type: Boolean, default: false },   // it is not the address on the account

    check: {
        // "failed" is an AI that did not answer. The appeal still reaches HR.
        status:       { type: String, enum: ["pending", "done", "failed"], default: "pending" },
        checkedAt:    { type: Date, default: null },
        items:        { type: [itemSchema], default: [] },
        matchPercent: { type: Number, default: 0 }
    },

    status:            { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    // Held while an approval makes the new certificate, so two clicks cannot
    // issue it twice. A hold left behind by a restart runs out by itself.
    claimedAt:         { type: Date, default: null },
    reviewedBy:        { type: String, default: "" },
    reviewedByLevel:   { type: Number, default: null },
    reviewedAt:        { type: Date, default: null },
    reviewNote:        { type: String, default: "" },
    // HR approved although the registration data did not match.
    warningOverridden: { type: Boolean, default: false },
    // What the Correct button changed on the certificate; dates as YYYY-MM-DD.
    changes:           { type: [{ _id: false, field: String, from: String, to: String }], default: [] }
}, { timestamps: true });

module.exports = mongoose.model("CertificateAppeal", certificateAppealSchema);

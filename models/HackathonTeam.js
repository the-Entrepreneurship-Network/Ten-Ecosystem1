const mongoose = require("mongoose");

/**
 * A UPI reference in the one form references are compared in: no spaces, upper
 * case. "abc 123 456" and "ABC123456" are the same bank transaction.
 */
function normalizePaymentRef(ref) {
    return String(ref == null ? "" : ref).replace(/\s+/g, "").toUpperCase();
}

/** The payment states in which a team's reference is spoken for. */
const LIVE_PAYMENT = ["pending", "confirmed"];

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function paymentRefInUse() {
    const err = new Error("This UPI reference (UTR) is already used for another team's entry.");
    err.code = "PAYMENT_REF_IN_USE";
    return err;
}

/**
 * A team registered for a hackathon or ideathon — including a team of one.
 *
 * The portal promised two things this has to support: "REGISTER MY TEAM" for
 * people who arrive with one, and "Solo entry is fine. We pair you by stack and
 * timezone so nobody spends Saturday hunting for a backend." A solo entrant is
 * a team with `lookingForMembers` set, which is what makes the FIND MY TEAM
 * listing possible without a second collection.
 */
const teamMemberSchema = new mongoose.Schema({
    studentId:  { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },
    employeeId: { type: String, default: "" },
    name:       { type: String, required: true, trim: true, maxlength: 200 },
    // Optional: a teammate who joins through the invite link gives a name and
    // nothing else. Only the lead, who registered and paid, has an email.
    email:      { type: String, default: "", lowercase: true, trim: true, maxlength: 320 },
    role:       { type: String, default: "", maxlength: 100 },
    skills:     { type: [String], default: [] },
    isLead:     { type: Boolean, default: false }
}, { _id: false });

const hackathonTeamSchema = new mongoose.Schema({
    hackathonId: { type: mongoose.Schema.Types.ObjectId, ref: "Hackathon", required: true, index: true },
    eventTitle:  { type: String, default: "" },

    name:    { type: String, required: true, trim: true, maxlength: 120 },
    track:   { type: String, default: "", maxlength: 120 },
    pitch:   { type: String, default: "", maxlength: 2000 },

    members: { type: [teamMemberSchema], default: [] },

    // Set by the lead when the team has room. Drives the FIND MY TEAM board.
    lookingForMembers: { type: Boolean, default: false, index: true },
    wantedSkills:      { type: [String], default: [] },
    timezone:          { type: String, default: "IST", maxlength: 60 },

    // The team's own key. It is the invite link teammates open, and the only
    // way anyone signs back in — there is no email and no password in this
    // portal, so a shareable unguessable code is the whole auth story.
    // No default: an unset field is absent from the document, which is what
    // lets the sparse unique index below ignore legacy teams. A default of ""
    // would make every one of them collide on the same empty string.
    code: { type: String, uppercase: true, trim: true, maxlength: 12, index: true },

    leadEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    // A phone number, for the public (no-login) entrants who have no account.
    // The hackathon portal is deliberately separate from the student login, so a
    // team's only contact handle is what the lead typed on the form.
    leadPhone: { type: String, default: "", trim: true, maxlength: 20 },

    status: {
        type: String,
        enum: ["registered", "confirmed", "withdrawn", "disqualified"],
        default: "registered",
        index: true
    },

    // Payment lives on the team, not in the student Payment collection, so the
    // hackathon stays self-contained and an entrant needs no student account.
    // An admin (not HR) verifies the UPI reference before a team is confirmed.
    //   unpaid   — a team registered signed-in before that route charged the fee
    //   pending  — entrant paid by UPI and is waiting on admin approval
    //   confirmed— admin verified the reference; the team is in
    //   rejected — admin could not find the payment; the entrant may retry
    paymentStatus: {
        type: String,
        enum: ["unpaid", "pending", "confirmed", "rejected"],
        default: "unpaid",
        index: true
    },
    paymentRef:    { type: String, default: "", trim: true, maxlength: 60, set: normalizePaymentRef },  // the UTR
    // The same reference, present only while it backs a live entry (pending or
    // confirmed). Its unique index is what keeps one bank transaction to one
    // team even when two registrations race; a rejected team drops it, so the
    // real payer can still use their reference. Maintained by the hook below.
    paymentRefKey: { type: String },
    paymentAmount: { type: Number, default: 0 },                              // set server-side from entryFee
    paidAt:        { type: Date,   default: null },
    verifiedBy:    { type: String, default: "" },
    verifiedAt:    { type: Date,   default: null },
    rejectionReason: { type: String, default: "", maxlength: 500 },

    // Filled in during the event, not at registration.
    submissionUrl:  { type: String, default: "", maxlength: 2000 },
    submittedAt:    { type: Date,   default: null },

    registeredAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

// One team name per event, and one registration per lead per event.
hackathonTeamSchema.index({ hackathonId: 1, name: 1 },      { unique: true });
hackathonTeamSchema.index({ hackathonId: 1, leadEmail: 1 }, { unique: true });
hackathonTeamSchema.index({ hackathonId: 1, lookingForMembers: 1 });
hackathonTeamSchema.index({ code: 1 }, { unique: true, sparse: true });
hackathonTeamSchema.index({ paymentRefKey: 1 }, { unique: true, sparse: true });

/**
 * One bank transaction pays for one team. Every save that creates a team or
 * changes its payment comes through here — the public form, the signed-in
 * route and the admin's approval alike — so a reference already pending or
 * confirmed on one team cannot be put on another.
 */
hackathonTeamSchema.pre("validate", async function claimPaymentRef() {
    if (!this.isNew && !this.isModified("paymentRef") && !this.isModified("paymentStatus")) return;
    const key = LIVE_PAYMENT.includes(this.paymentStatus) ? normalizePaymentRef(this.paymentRef) : "";
    if (!key) {
        if (this.paymentRefKey != null) this.paymentRefKey = undefined;   // released
        return;
    }
    this.paymentRefKey = key;
    // Teams saved before this rule carry no key, so their reference itself is
    // matched too — stored as it was typed, so compared without case.
    const taken = await this.constructor.exists({
        _id: { $ne: this._id },
        paymentStatus: { $in: LIVE_PAYMENT },
        $or: [{ paymentRefKey: key }, { paymentRef: new RegExp("^" + escapeRegExp(key) + "$", "i") }]
    });
    if (taken) throw paymentRefInUse();
});

// Two registrations racing with one reference can both pass the check above;
// the unique index stops the second, and it is reported the same way.
hackathonTeamSchema.post("save", function (err, doc, next) {
    const onKey = err && err.code === 11000
        && ((err.keyPattern && "paymentRefKey" in err.keyPattern) || /paymentRefKey/.test(String(err.message || "")));
    next(onKey ? paymentRefInUse() : err);
});

hackathonTeamSchema.statics.normalizePaymentRef = normalizePaymentRef;
hackathonTeamSchema.statics.isPaymentRefInUse = (err) => !!err && err.code === "PAYMENT_REF_IN_USE";

const HackathonTeam = mongoose.model("HackathonTeam", hackathonTeamSchema);

/*
 * Mongoose builds a model's indexes when the model is compiled, but server.js
 * turns command buffering off and compiles the models before the database is
 * connected, so that build fails quietly and a fresh database gets none of the
 * indexes above. The payment-reference rule needs its index to settle a race,
 * so that one is built here once the connection is open (a no-op if it exists).
 */
function ensurePaymentRefIndex() {
    try {
        return HackathonTeam.collection
            .createIndex({ paymentRefKey: 1 }, { unique: true, sparse: true, background: true })
            .catch((err) => console.error("[HackathonTeam] payment reference index:", err.message));
    } catch (err) {
        console.error("[HackathonTeam] payment reference index:", err.message);
        return Promise.resolve();
    }
}
if (mongoose.connection.readyState === 1) ensurePaymentRefIndex();
mongoose.connection.on("open", ensurePaymentRefIndex);
HackathonTeam.ensurePaymentRefIndex = ensurePaymentRefIndex;

module.exports = HackathonTeam;

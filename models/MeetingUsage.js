const mongoose = require("mongoose");

/*
 * What the Interview Room (services/aiMeeting.js) has taken from its limits,
 * one row per limit:
 *
 *   turns:<studentId>:<IST day>      AI turns (TURNS_PER_DAY)
 *   voice:<studentId>:<IST day>      lines voiced by Amazon Polly (VOICES_PER_DAY)
 *   claude:<IST month>               interviews run on Claude (the admin portal's monthly cap)
 *   start:<studentId>                an interview being set up: one at a time
 *   answer:<sessionId>:<question>    an answer being marked: one per question
 *
 * A unit is taken BEFORE the paid call, by one conditional update that raises
 * `used` only while it is under the cap, and given back if the call fails.
 * Reading a count first and paying after let requests sent together all pass.
 * Each row removes itself at expireAt.
 */
const meetingUsageSchema = new mongoose.Schema({
    _id:      { type: String },
    used:     { type: Number, default: 0 },
    expireAt: { type: Date, required: true }
}, { versionKey: false });

meetingUsageSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.MeetingUsage || mongoose.model("MeetingUsage", meetingUsageSchema);

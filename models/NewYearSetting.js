const mongoose = require("mongoose");

/**
 * What an admin sets for the New Year offer (/ten-admin, New Year offer): one
 * document. Until `joinText` holds the meeting link, no box can be opened.
 */
const newYearSettingSchema = new mongoose.Schema({
    _id:       { type: String, default: "newyear-2027" },
    joinText:  { type: String, default: "" },        // the invitation as Google Meet gives it: link, phone, PIN
    time:      { type: String, default: "18:00" },   // India time, every Saturday
    updatedBy: { type: String, default: "" }
}, { timestamps: true });

module.exports = mongoose.models.NewYearSetting || mongoose.model("NewYearSetting", newYearSettingSchema);

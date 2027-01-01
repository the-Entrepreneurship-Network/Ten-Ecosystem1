const mongoose = require("mongoose");

/**
 * One student's New Year 2027 gift box. services/newYearOffer.js writes these.
 *
 *   place  1 to 50: the student holds one of the free mentorships.
 *   slot   "2027-01-02#3": the third of the five seats that Saturday.
 *   phone  the last ten digits of their number.
 *
 * All three are unique, so a 51st winner, a sixth student in a meeting and a
 * second box for the same phone number are impossible, however many students
 * tap at the same moment.
 */
const newYearGiftSchema = new mongoose.Schema({
    studentId:     { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, unique: true },
    phone:         { type: String, unique: true, sparse: true },
    openedAt:      { type: Date, default: Date.now },

    // The free mentorship.
    place:         { type: Number, unique: true, sparse: true },
    bookBy:        { type: Date, default: null },     // not booked by then: someone else gets the place
    lostAt:        { type: Date, default: null },
    slot:          { type: String, unique: true, sparse: true },
    bookedAt:      { type: Date, default: null },
    moves:         { type: Number, default: 0 },      // times they picked another Saturday
    toldAt:        { type: Date, default: null },     // "you won, pick your Saturday" mail
    mailedAt:      { type: Date, default: null },     // the booking mail with the meeting link
    teamToldAt:    { type: Date },                    // the note to growth@: null from the booking until it is sent
    remindedAt:    { type: Date, default: null },     // the Friday reminder

    // No mentorship: from here, five days in which a friend who joins brings 20%.
    referFrom:     { type: Date, default: null },
    // The free Expert Certificate, once a friend who joined has paid.
    certificateAt: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.models.NewYearGift || mongoose.model("NewYearGift", newYearGiftSchema);

const mongoose = require('mongoose');

/**
 * Who leads a TEN venture project. Kept here, not in config/ventures.js,
 * because that file is in a public repository and these are students' names.
 * Set on the server with scripts/venture-leader.js. `student` is the leader's
 * own account when one matched: that is what lets them see their team.
 */
const ventureLeaderSchema = new mongoose.Schema({
    venture: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null }
}, { timestamps: true });

module.exports = mongoose.model('VentureLeader', ventureLeaderSchema);

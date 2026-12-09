const mongoose = require('mongoose');

/**
 * An intern who joined a TEN venture project (routes/ventures.js, config/ventures.js).
 * One record per intern and venture; leaving sets `left`, joining again clears it.
 * `links[i]` is the intern's work for milestone i (a URL they submitted).
 */
const ventureMemberSchema = new mongoose.Schema({
    venture: { type: String, required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    employeeId: { type: String, default: '' },
    domain: { type: String, default: '' },
    left: { type: Boolean, default: false },
    links: [{
        _id: false,
        milestone: { type: Number, required: true },
        url: { type: String, required: true },
        at: { type: Date, default: Date.now }
    }]
}, { timestamps: true });

ventureMemberSchema.index({ venture: 1, student: 1 }, { unique: true });

module.exports = mongoose.model('VentureMember', ventureMemberSchema);

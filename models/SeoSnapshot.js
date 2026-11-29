const mongoose = require("mongoose");

/**
 * One week of Google's numbers for the SEO agent (services/seoSnapshot.js),
 * read through GET /api/growth/seo-weekly.
 *
 * `problems` and not `errors`: `errors` is a name Mongoose keeps for itself.
 * Each source also keeps its own error, so a week without Search Console
 * still has its page speeds.
 */
const seoSnapshotSchema = new mongoose.Schema({
    takenAt:       { type: Date, default: Date.now, index: true },
    range:         { start: String, end: String },
    searchConsole: { type: mongoose.Schema.Types.Mixed, default: null },
    pageSpeed:     { type: mongoose.Schema.Types.Mixed, default: [] },
    problems:      { type: [String], default: [] }
}, { minimize: false });

module.exports = mongoose.model("SeoSnapshot", seoSnapshotSchema);

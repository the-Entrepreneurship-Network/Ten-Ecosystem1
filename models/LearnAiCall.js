'use strict';

const mongoose = require('mongoose');

/**
 * One model call the LLM portal's examiner made for a learner: an exam paper
 * written, or a paper marked.
 *
 * Every row is one call, and the daily allowance in services/learnExam.js
 * counts today's rows, the way the Career Studio counts its own
 * (models/CareerAiCall.js). Gemini's quota is shared by the whole portal, so
 * no one learner may spend it. Rows expire after 30 days.
 */
const schema = new mongoose.Schema({
    learner: { type: String, required: true },                         // EcosystemUser id
    kind: { type: String, enum: ['paper', 'marking'], required: true },
    createdAt: { type: Date, default: Date.now, expires: 30 * 86400 },
}, { versionKey: false });

schema.index({ learner: 1, kind: 1, createdAt: -1 });

module.exports = mongoose.models.LearnAiCall || mongoose.model('LearnAiCall', schema);

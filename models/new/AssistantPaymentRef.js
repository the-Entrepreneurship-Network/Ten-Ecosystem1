// TEN Assistant: every UPI reference that has paid for a tier.
const mongoose = require('mongoose');

/*
 * One payment pays for one plan, once. Each approved reference is written
 * here, and the reference itself is the _id: MongoDB keeps _id unique on its
 * own, so a second approval of the same reference fails in the database,
 * even when two approvals run at the same moment, without depending on an
 * index having been built.
 *
 * AssistantUsage cannot hold this: it keeps only a student's latest claim,
 * and the next payment overwrites it.
 */
const assistantPaymentRefSchema = new mongoose.Schema({
  _id:        { type: String },              // the reference, upper-cased
  userId:     { type: String, required: true },
  claimId:    { type: String, required: true },
  tier:       { type: String, default: null },
  amount:     { type: Number, default: null },
  reviewedBy: { type: String, default: null },
  verifiedAt: { type: Date,   default: Date.now },
}, { versionKey: false });

module.exports = mongoose.model('AssistantPaymentRef', assistantPaymentRefSchema);

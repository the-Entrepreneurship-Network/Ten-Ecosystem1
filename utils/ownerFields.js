'use strict';

/**
 * Fields a profile's owner may never set: who owns it, and what a verifier
 * decided about it. The profile saves copied the whole request body onto the
 * record, so a partner HR had rejected could write `verificationStatus:
 * "approved"` and sign in again, and anyone could mark a talent profile
 * verified or move it onto another account.
 */
const PROTECTED = ['_id', '__v', 'userId', 'createdAt', 'updatedAt',
    'verificationStatus', 'verifiedBy', 'verifiedAt', 'rejectionReason', 'grandfathered', 'isVerified',
    // a mentor's reviews are written by the people they mentor
    'rating', 'reviewCount', 'testimonials'];

/** A copy of `body` without the protected fields. */
function ownerEditable(body) {
    const out = { ...(body && typeof body === 'object' ? body : {}) };
    for (const f of PROTECTED) delete out[f];
    return out;
}

module.exports = { ownerEditable, PROTECTED };

'use strict';

/**
 * What of a Student record never leaves the server.
 *
 * STUDENT_PRIVATE_FIELDS are withheld from every API response, whoever asks:
 * server.js sanitizeStudent applies them to a student's own sign-in, and
 * staffStudentView applies them to the admin and HR views of a student.
 *
 * `plainPassword` is no longer in the schema, but rows written before it was
 * dropped may still hold a cleartext password there, and Mongoose serializes
 * stored paths the schema does not know. So it is named here explicitly.
 * The PDF blobs are megabytes each and have their own routes.
 */
const STUDENT_PRIVATE_FIELDS = [
    'password', 'plainPassword',
    'passwordResetToken', 'passwordResetExpiry',
    'locPdfBase64', 'lorPdfBase64', 'starPdfBase64', 'offerPdfBase64', 'lopPdfBase64'
];

/**
 * A student's record as staff may see it: the private fields above and the
 * student's live session token (a sign-in for that student) left out.
 */
function staffStudentView(student) {
    if (!student) return student;
    // toJSON, as res.json() would have called on the document (Maps included).
    const view = typeof student.toJSON === 'function' ? student.toJSON() : { ...student };
    for (const field of STUDENT_PRIVATE_FIELDS) delete view[field];
    delete view.activeSessionToken;
    return view;
}

module.exports = { STUDENT_PRIVATE_FIELDS, staffStudentView };

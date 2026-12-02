'use strict';

/**
 * What a coordinator may act on when a request names a student or a student's
 * record rather than a domain.
 *
 * HR and admins act on every domain; a coordinator runs one domain's
 * internship and acts on that domain only. server.js applies the rule to
 * routes that name a domain (requireStaffForDomain / staffMayUseDomain). The
 * coordinator routes that act on a student, a submission or an attendance row
 * checked only that some staff session existed, so any coordinator could
 * review, mark or read another domain's students by id. These apply the same
 * rule, the same way, to those routes and to the v2 routers, which cannot
 * reach server.js's helpers.
 *
 * Identity comes from req.session only. Domain names are compared the way
 * attendance compares them (utils/attendanceDomain.js): case and spacing do not
 * matter, and a student on two domains is enrolled in both.
 */

const { domainKey, holdsDomain, recordMatchesDomain } = require('./attendanceDomain');

function sessionOf(req) {
  return (req && req.session) || {};
}

/** HR or an admin: every domain. */
function actsForEveryDomain(req) {
  const s = sessionOf(req);
  return !!(s.hr || s.adminUser);
}

/** The signed-in coordinator's domain, or "" for anyone else. */
function coordinatorDomain(req) {
  const c = sessionOf(req).coordinator;
  return c && domainKey(c.domain) ? c.domain.trim() : '';
}

/** May this staff session act on this student: one enrolled in the coordinator's domain? */
function mayActOnStudent(req, student) {
  if (actsForEveryDomain(req)) return true;
  const mine = coordinatorDomain(req);
  return !!(mine && student) && holdsDomain(student, mine);
}

/**
 * May this staff session act on one of a student's records filed under a
 * domain: a submission, an attendance row?
 *
 * The student must be enrolled in the coordinator's domain and the record must
 * belong to it. A student on two domains is doing two internships, and each
 * domain's coordinator reviews and marks only their own; for a student on one
 * domain every record is theirs, whatever label it carries (see
 * attendanceDomain.recordMatchesDomain).
 */
function mayActOnStudentRecord(req, record, student) {
  if (actsForEveryDomain(req)) return true;
  const mine = coordinatorDomain(req);
  return !!(mine && record && student) && holdsDomain(student, mine) && recordMatchesDomain(record, mine, student);
}

/** The domain a staff list is for: HR and admins name it; a coordinator gets their own, whatever was asked. */
function domainForStaff(req, asked) {
  if (actsForEveryDomain(req)) return typeof asked === 'string' ? asked.trim() : '';
  return coordinatorDomain(req);
}

/**
 * May this staff session act on a record filed under this domain, such as a
 * mentorship booking? server.js's staffMayUseDomain, for the v2 routers.
 */
function mayUseDomain(req, domain) {
  if (actsForEveryDomain(req)) return true;
  const mine = domainKey(coordinatorDomain(req));
  return !!mine && mine === domainKey(domain);
}

module.exports = {
  actsForEveryDomain,
  coordinatorDomain,
  mayActOnStudent,
  mayActOnStudentRecord,
  domainForStaff,
  mayUseDomain
};

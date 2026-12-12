'use strict';

/**
 * Task submissions are written only by someone signed in to write them.
 *
 * Submitting took the student from the Employee ID in the form, and approving
 * or rejecting checked nothing at all. Students no longer delete submissions:
 * deleting one asked for changes skipped the task, so it is resubmitted
 * instead. The routes live inline in server.js, so this reads their source,
 * as attendanceSignIn.test.js does.
 */
const fs = require('fs');
const path = require('path');

const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const routeOf = (head) => {
  const start = server.indexOf(head);
  return start < 0 ? '' : server.slice(start, server.indexOf('\n});', start));
};
const fromSession = /const (student|me) = await findSessionStudent\(req\);\s*if\(!\1\) return sessionExpired\(res\);/;

test('a student submits only their own task, and a signed-out upload is refused before it is stored', () => {
  const route = routeOf('app.post("/submit-task"');
  expect(route.split('\n')[0]).toMatch(/requireStudentSession, \(req, res, next\)/);
  expect(route).toMatch(fromSession);
  expect(route).toMatch(/const employeeId = student\.employeeId;/);
  expect(route).not.toMatch(/const \{ employeeId[^}]*\} = req\.body/);
  expect(route).toMatch(/asked !== student\.employeeId\)\s*return res\.status\(403\)/);
});

test('a student resubmits work asked for changes, and cannot delete it', () => {
  expect(server).not.toContain('app.delete("/submissions/:id"');
  expect(server).not.toContain('app.post("/submissions/bulk-delete"');
  // The submission's own Rejected status decides: a bulk reject, or an overruled
  // approval, left its assignment at Submitted or Approved, and the second
  // attempt was dropped as a duplicate while the student was told it went in.
  const route = routeOf('app.post("/submit-task"');
  expect(route).toMatch(/const resubmission = !!\(existingSubmission && existingSubmission\.status === "Rejected"\);/);
  expect(route).toMatch(/if \(targetAssignment && targetAssignment\.status !== "Pending" && !resubmission\) \{/);
});

test.each([
  'app.post("/update-status",',
  'app.post("/submissions/bulk-status",'
])('%s (approve or reject) needs a coordinator, HR or admin sign-in', (head) => {
  expect(routeOf(head).split('\n')[0]).toMatch(/requireStaffSession, async/);
});

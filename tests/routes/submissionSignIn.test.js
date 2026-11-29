'use strict';

/**
 * Task submissions are written only by someone signed in to write them.
 *
 * Submitting took the student from the Employee ID in the form, deleting took
 * an Employee ID in the body or query as proof of ownership, and approving or
 * rejecting checked nothing at all. The routes live inline in server.js, so
 * this reads their source, as attendanceSignIn.test.js does.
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

test.each([
  'app.delete("/submissions/:id"',
  'app.post("/submissions/bulk-delete"'
])('%s deletes only the signed-in student\'s own submissions', (head) => {
  const route = routeOf(head);
  expect(route).toMatch(fromSession);
  expect(route).not.toMatch(/req\.(body|query)\)? *&& *req\.(body|query)\.employeeId|const \{ ids, employeeId \}/);
});

test.each([
  'app.post("/update-status",',
  'app.post("/submissions/bulk-status",'
])('%s (approve or reject) needs a coordinator, HR or admin sign-in', (head) => {
  expect(routeOf(head).split('\n')[0]).toMatch(/requireStaffSession, async/);
});

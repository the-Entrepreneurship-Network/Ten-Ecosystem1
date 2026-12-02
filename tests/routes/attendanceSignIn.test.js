'use strict';

/**
 * Attendance is written only by someone signed in to write it.
 *
 * POST /attendance/self took the student from the Employee ID in the request
 * body, and the three coordinator attendance routes checked nothing, so anyone
 * could mark any student present, or absent, for any day. The routes live
 * inline in server.js, so this reads their source, as qrAttendance.test.js does.
 */
const fs = require('fs');
const path = require('path');

const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const routeOf = (head) => {
  const start = server.indexOf(head);
  return start < 0 ? '' : server.slice(start, server.indexOf('\n});', start));
};

test('a student marks only their own attendance, found from the session', () => {
  const route = routeOf('app.post("/attendance/self"');
  expect(route).toMatch(/const student = await findSessionStudent\(req\);\s*if\(!student\) return sessionExpired\(res\);/);
  expect(route).not.toMatch(/Student\.findOne\(\{\s*employeeId\s*\}\)/);
  // The page names someone else (another account signed in on this browser): refused, not marked.
  expect(route).toMatch(/asked !== student\.employeeId\)\s*return res\.status\(403\)/);
});

test.each([
  'app.post("/attendance/coordinator",',
  'app.put("/attendance/:id",',
  'app.post("/attendance/coordinator/bulk",'
])('%s needs a coordinator, HR or admin sign-in', (head) => {
  // The bulk route names a domain, so its guard also holds a coordinator to their own
  // (requireStaffForDomain); the other two check the student's domain in the handler.
  expect(routeOf(head).split('\n')[0]).toMatch(/(requireStaffSession|requireStaffForDomain\(bodyDomain\)), async/);
});

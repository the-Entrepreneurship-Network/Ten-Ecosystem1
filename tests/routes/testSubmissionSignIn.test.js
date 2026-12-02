'use strict';

/**
 * The domain MCQ test is written only by someone signed in to write it.
 *
 * Submitting took the student's Employee ID and name from the request body,
 * so anyone could overwrite any student's score. Saving a domain's questions
 * (which deletes the old ones first) and reading a PDF of questions checked
 * nothing at all. The routes live inline in server.js, so this reads their
 * source, as attendanceSignIn.test.js does.
 */
const fs = require('fs');
const path = require('path');

const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const routeOf = (head) => {
  const start = server.indexOf(head);
  return start < 0 ? '' : server.slice(start, server.indexOf('\n});', start));
};

test('a student submits only their own test, found from the session', () => {
  const route = routeOf('app.post("/submit-test"');
  expect(route).toMatch(/const student = await findSessionStudent\(req\);\s*if\(!student\) return sessionExpired\(res\);/);
  expect(route).toMatch(/const employeeId = student\.employeeId;/);
  expect(route).not.toMatch(/const \{ employeeId[^}]*\} = req\.body/);
  expect(route).toMatch(/asked !== student\.employeeId\)\s*return res\.status\(403\)/);
});

test('saving a domain\'s questions needs a coordinator, HR or admin sign-in', () => {
  // ...and a coordinator saves only their own domain's (requireStaffForDomain).
  expect(routeOf('app.post("/save-test-questions",').split('\n')[0]).toMatch(/requireStaffForDomain\(bodyDomain\), async/);
});

test.each([
  ['/coordinator/test/upload-pdf', 'pdfFile'],
  ['/coordinator/test/upload-pdf-alt', 'pdf']
])('%s checks the sign-in before the PDF is stored', (url, field) => {
  expect(server).toContain(`app.post("${url}", requireStaffSession, upload.single("${field}"), handlePdfUpload);`);
});

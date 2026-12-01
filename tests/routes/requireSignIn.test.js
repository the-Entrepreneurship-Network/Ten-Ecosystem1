'use strict';

/**
 * Routes that answered anyone now need the right sign-in:
 *   - a student's records: that student (either domain) or staff;
 *   - a domain's staff pages: HR/admin, or the coordinator of that domain;
 *   - who a student is comes from the session, never a header or body field.
 * The routes live inline in server.js, so this reads the source, like the
 * other server.js route tests. The sandbox run in the PR exercises them live.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const server = read('server.js');

test.each([
    ['app.get("/student-submissions/:employeeId", requireSelfOrStaff,'],
    ['app.get("/attendance/student/:employeeId", requireSelfOrStaff,'],
    ['app.get("/my-tasks/:employeeId", requireSelfOrStaff,'],
    ['app.get("/student/coding-submissions/:employeeId", requireStudentSession, requireSelfOrStaff,'],
    ['app.get("/api/v2/student/my-bookings", requireSelfOrStaff,'],
    ['app.get("/all-submissions/:domain", requireStaffForDomain(paramDomain),'],
    ['app.get("/notice-events/:domain", requireStaffForDomain(paramDomain),'],
    ['app.post("/update-notice", requireStaffForDomain(bodyDomain),'],
    ['app.get("/notifications/coordinator/:domain", requireStaffForDomain(paramDomain),'],
    ['app.post("/coordinator/tasks", requireStaffForDomain(bodyDomain),'],
    ['app.post("/coordinator/tasks/upload-file", requireStaffSession, upload.single("taskFile"),'],
    ['app.post("/coordinator/tasks/remove-file", requireStaffForDomain(bodyDomain),'],
    ['app.get("/coordinator/student-overview/:domain", requireStaffForDomain(paramDomain),'],
    ['app.get("/coordinator/attendance/:domain", requireStaffForDomain(paramDomain),'],
    ['app.post("/hr/send-notification", requireHROrAdminAPI,'],
    ['app.post("/student/switch-domain", requireStudentSession,'],
    ['app.get("/api/v2/coordinator/mentorship-bookings", requireStaffSession,'],
    ['app.post("/api/v2/coordinator/verify-payment", requireStaffSession,'],
    ['app.post("/api/v2/coordinator/assign-mentor", requireStaffSession,']
])('%s', (signature) => {
    expect(server).toContain(signature);
});

test('unused routes that wrote or read attendance and notifications without a sign-in are gone', () => {
    for (const r of ['"/give-attendance"', '"/mark-attendance"', '"/attendance-stats/:employeeId"',
        '"/coordinator-mark-attendance"', '"/notifications/student/:employeeId"']) {
        expect(server).not.toContain('app.get(' + r);
        expect(server).not.toContain('app.post(' + r);
    }
    const marketplace = read('routes/v2/marketplace.js');
    expect(marketplace).not.toMatch(/router\.(get|post)\('\/coordinator\//);
});

test('a coordinator upload for another domain is refused and its file removed', () => {
    const start = server.indexOf('app.post("/coordinator/tasks/upload-file"');
    const body = server.slice(start, server.indexOf('\napp.', start + 10));
    expect(body).toMatch(/if\(!staffMayUseDomain\(req, domain\)\)\{\s*if\(req\.file\) fs\.unlink\(req\.file\.path/);
});

test('notifications are marked read for the signed-in reader, not a body field', () => {
    const start = server.indexOf('app.post("/notifications/mark-read"');
    const body = server.slice(start, server.indexOf('\napp.', start + 10));
    expect(body).not.toMatch(/const \{[^}]*readerId[^}]*\} = req\.body/);
    expect(body).toMatch(/sessionEmployeeId\(req\)/);
});

test('switching domain resolves the signed-in student, not the body or a phone number', () => {
    const start = server.indexOf('app.post("/student/switch-domain"');
    const body = server.slice(start, server.indexOf('\napp.', start + 10));
    expect(body).toMatch(/findSessionStudent\(req\)/);
    expect(body).not.toMatch(/req\.body[^\n]*email/);
    expect(body).not.toMatch(/whatsapp/i);
});

test('student identity never comes from an x-employee-id header', () => {
    // documents.js and quiz.js keep the header only for a staff session.
    for (const f of ['routes/v2/documents.js', 'routes/v2/quiz.js']) {
        expect(read(f)).toMatch(/if \(!student && staff\) \{\s*const employeeId = req\.headers\["x-employee-id"\]/);
    }
    for (const f of ['server.js', 'routes/v2/payment.js', 'routes/v2/studio.js']) {
        const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
        expect(code).not.toMatch(/req\.headers\[['"]x-employee-id['"]\]/);
    }
});

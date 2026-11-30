'use strict';

/**
 * Coordinator self-registration must not grant the coordinator role.
 * Registering creates a pending application; only a coordinator reviewer
 * (HR level 2+ or admin) can list or decide applications; there is no
 * self-approve route; the HR panel escapes what applicants typed.
 * The routes live inline in server.js, so this reads the source, like the
 * other server.js route tests.
 */
const fs = require('fs');
const path = require('path');

const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
const hr = fs.readFileSync(path.join(__dirname, '../../public/hr-portal.html'), 'utf8');

const handler = (src, signature) => {
    const start = src.indexOf(signature);
    expect(start).toBeGreaterThan(-1);
    const next = src.indexOf('\napp.', start + signature.length);
    return src.slice(start, next === -1 ? undefined : next);
};

test('registering creates a pending application, never an approved coordinator', () => {
    const register = handler(server, 'app.post("/api/v2/coordinator/register"');
    const created = register.slice(register.indexOf('new Coordinator({'), register.indexOf('});', register.indexOf('new Coordinator({')));
    expect(created).toMatch(/verificationStatus: "pending"/);
    expect(created).not.toMatch(/"approved"/);
    expect(register).toMatch(/typeof v === "string"/);
    expect(register).toMatch(/\/\^\\\/uploads\\\/documents\\\/\[\\w\.-\]\+\$\/\.test\(resumePdf/);
});

test('there is no self-approve route', () => {
    expect(server).not.toMatch(/\/api\/v2\/coordinator\/auto-approve/);
});

test('listing and deciding applications need a coordinator reviewer', () => {
    expect(server).toMatch(/app\.get\("\/api\/v2\/coordinator\/pending", requireCoordinatorReviewer,/);
    expect(server).toMatch(/app\.post\("\/api\/v2\/coordinator\/approve", requireCoordinatorReviewer,/);
});

test('the pending list returns only what the HR panel shows', () => {
    const pending = handler(server, 'app.get("/api/v2/coordinator/pending"');
    const fields = (pending.match(/\.select\("([^"]+)"\)/) || [])[1];
    expect(fields).toBe('username name domain experience resumePdf createdAt');
});

test('the HR panel escapes applicant text and only links stored resumes', () => {
    const fn = handler(hr, 'async function loadPendingCoordinatorsList');
    const body = fn.slice(0, fn.indexOf('async function judgeCoordinatorOnboarding'));
    expect(body).not.toMatch(/\$\{c\.(name|username|domain|experience)/);
    expect(body).toMatch(/\$\{e\(c\.name\)\}/);
    expect(body).toMatch(/\/\^\[a-f0-9\]\{24\}\$\/i\.test\(c\._id\)/);
    expect(body).toMatch(/\/\^\\\/uploads\\\/documents\\\/\[\\w\.-\]\+\$\/\.test\(c\.resumePdf/);
});

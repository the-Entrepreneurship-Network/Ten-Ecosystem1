'use strict';

/**
 * A revoked certificate must stop verifying, and certificate decisions belong
 * to the right people: HR for the direct-issue bypass and star review, a
 * coordinator for their own domain's students only. The sandbox run in the
 * PR exercises each of these live.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const server = read('server.js');
const admin = read('routes/adminPortal.js');
const certs = read('routes/v2/certificates.js');

test('the document record can carry a revocation', () => {
    const DocumentHistory = require('../../models/DocumentHistory');
    expect(DocumentHistory.schema.paths.revokedAt).toBeDefined();
});

test('revoking marks the verifier record and clears My Documents', () => {
    const at = admin.indexOf("router.post('/certificate-overrides/:id/revoke'");
    const route = admin.slice(at, admin.indexOf('\nrouter.', at + 10));
    expect(route).toMatch(/DocumentHistory\.updateMany\([\s\S]{0,200}\$set: \{ revokedAt: new Date\(\) \}/);
    expect(route).toMatch(/LOC:\s+\{ locUrl: null, locSentAt: null, locDocumentNumber: null \}/);
});

test('both public verifiers answer "revoked", not "verified"', () => {
    const byNumber = server.slice(server.indexOf('async function verifyByDocumentNumber'));
    expect(byNumber.slice(0, 1200)).toMatch(/if \(record\.revokedAt\) \{\s*return \{ verified: false, revoked: true/);
    const byId = server.slice(server.indexOf("app.get('/api/verify-document/:id'"));
    expect(byId.slice(0, 1200)).toMatch(/if \(record && record\.revokedAt\) \{\s*return res\.json\(\{ verified: false, revoked: true/);
});

test('direct issue and star review are HR or admin only', () => {
    for (const r of ['router.get("/hr-issue/precheck", requireHR', 'router.post("/hr-issue", requireHR',
        "router.get('/star-pending', requireHR", "router.post('/star-review', requireHR"]) {
        expect(certs).toContain(r);
    }
});

test("a coordinator approves or revokes only their own domain's students", () => {
    for (const sig of ['app.post("/students/:id/coordinator-approve"', 'app.post("/students/:id/coordinator-revoke"']) {
        const at = server.indexOf(sig);
        const route = server.slice(at, server.indexOf('\napp.', at + 10));
        expect(route).toMatch(/holdsDomain\(student, [sc]\.(coordinator\.)?domain\)\)\{\s*return res\.status\(403\)/);
    }
});

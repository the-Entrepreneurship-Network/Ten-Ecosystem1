'use strict';

/**
 * Account rows hold a password hash, a live reset token and a session token.
 * Any one of them is a way into that account, so no response may carry them.
 * These routes live inline in server.js, so this reads the source, like the
 * other server.js route tests.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const marketplace = fs.readFileSync(path.join(root, 'routes/v2/marketplace.js'), 'utf8');

const handler = (src, signature) => {
    const start = src.indexOf(signature);
    expect(start).toBeGreaterThan(-1);
    const next = src.indexOf('\napp.', start + signature.length);
    return src.slice(start, next === -1 ? undefined : next);
};

test('the unauthenticated marketplace mentor profile is gone', () => {
    expect(marketplace).not.toMatch(/router\.get\('\/mentor\/profile'/);
});

test('the mentor profile returns named fields only', () => {
    const route = handler(server, 'app.get("/api/v2/mentor/profile"');
    const fields = (route.match(/\.select\('([^']+)'\)/) || [])[1] || '';
    expect(fields).toBeTruthy();
    expect(fields).not.toMatch(/password|Token/);
});

test('the HR partner list leaves out passwords and tokens', () => {
    const route = handler(server, 'app.get("/api/ecosystem/users"');
    const fields = (route.match(/EcosystemUser\.find\(\)\s*\.select\('([^']+)'\)/) || [])[1] || '';
    for (const f of ['-password', '-passwordResetToken', '-activeSessionToken']) {
        expect(fields.split(/\s+/)).toContain(f);
    }
});

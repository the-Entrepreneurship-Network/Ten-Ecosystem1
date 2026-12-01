'use strict';

/**
 * Three ways private data left the server:
 *   1. /uploads checked the raw path, so /uploads/%64ocuments/... got past the
 *      private-folder check and express.static then served the document.
 *   2. Forgot-password wrote the working reset link into the app log, and in
 *      production built it from the request's Host header.
 *   3. A failed deploy printed the app log into the public job log, and the
 *      uploads backup put deleted documents back on every deploy.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const deploy = fs.readFileSync(path.join(root, '.github/workflows/deploy-production.yml'), 'utf8');

describe('private uploads', () => {
    const PRIVATE = new RegExp(server.match(/const UPLOADS_PRIVATE = \/(.+)\/i;/)[1], 'i');
    const guard = server.slice(server.indexOf("app.use('/uploads', (req, res, next) => {"));
    const blocked = (raw) => PRIVATE.test(decodeURIComponent(raw));

    it('checks the decoded path, the one express.static serves', () => {
        expect(guard.slice(0, 400)).toMatch(/decodeURIComponent\(req\.path\)/);
        expect(guard.slice(0, 400)).toMatch(/UPLOADS_PRIVATE\.test\(p\)/);
    });

    it.each([
        '/%64ocuments/a.pdf', '/%63ertificates/TEN-WEB-1_loc.pdf', '/%6Coc/x.pdf',
        '/offer%2Dletters/x.pdf', '/documents/a.pdf', '/local_db/db.json'
    ])('refuses %s', (raw) => {
        expect(blocked(raw)).toBe(true);
    });

    it('still serves public uploads', () => {
        expect(blocked('/task-files/brief.pdf')).toBe(false);
    });
});

describe('password reset links', () => {
    const start = server.indexOf('const resetUrl = `${host}/reset-password.html');
    const around = server.slice(start - 600, start + 600);

    it('are never written to the log', () => {
        expect(around).not.toMatch(/console\.[a-z]+\([^)]*resetUrl/);
        expect(around).not.toMatch(/console\.[a-z]+\([^)]*\btoken\b/);
    });

    it('use the configured address in production, not the Host header', () => {
        expect(around).toMatch(/process\.env\.NODE_ENV === "production"\s*\?\s*require\("\.\/utils\/mailer"\)\.PORTAL_URL/);
    });
});

describe('production deploy', () => {
    it('does not print the app log into the public job log', () => {
        expect(deploy).not.toMatch(/pm2 logs[^\n]*--nostream/);
    });

    it('takes a fresh uploads copy, so deleted documents stay deleted', () => {
        expect(deploy).toMatch(/rm -rf \.\.\/ten-uploads-backup\s+mkdir -p \.\.\/ten-uploads-backup\s+cp -a uploads\/\. \.\.\/ten-uploads-backup\//);
    });
});

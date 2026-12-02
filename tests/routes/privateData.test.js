'use strict';

/**
 * Three ways private data left the server:
 *   1. /uploads checked the raw path, so /uploads/%64ocuments/... got past the
 *      private-folder check and express.static then served the document.
 *   2. Forgot-password wrote the working reset link into the app log, built it
 *      from the request's Host header, and mailed it to the address as typed
 *      rather than the one saved on the account.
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

    // Not only in production: outside it, the link was still built from the
    // Host and X-Forwarded-Proto headers, whatever the sender typed.
    // tests/utils/mailLinkBase.test.js covers linkBase itself.
    it('use the configured address, never the request Host or X-Forwarded-Proto', () => {
        const from = server.indexOf('app.post("/auth/forgot-password"');
        const handler = server.slice(from, server.indexOf('app.post(', from + 10))
            .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        expect(handler).toMatch(/const host = require\("\.\/utils\/mailer"\)\.linkBase\(req\);/);
        expect(handler).not.toMatch(/req\.get\(\s*["'](host|x-forwarded-[a-z]+)["']|req\.headers\s*(\.host|\[\s*["'](host|x-forwarded-[a-z]+)["'])|req\.(protocol|hostname)\b|process\.env\.NODE_ENV/);
    });

    // The lookup ignores case, so a look-alike spelling matches the account;
    // the mail must still go to the account's own address.
    it('go to the address saved on the account, not the text typed in', () => {
        const from = server.indexOf('app.post("/auth/forgot-password"');
        const handler = server.slice(from, server.indexOf('app.post(', from + 10));
        expect(handler).toMatch(/const to = String\(user\.email \|\| ""\)\.trim\(\)\.toLowerCase\(\);/);
        expect(handler).toMatch(/^\s+to,$/m);
        expect(handler).not.toMatch(/to: cleanEmail|recipientEmail: cleanEmail/);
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

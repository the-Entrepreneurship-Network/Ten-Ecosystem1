'use strict';

/**
 * Server ops mails the app's log to the team inbox, which the bug agent also
 * reads. A working reset link or key in a log line must not reach it.
 */
jest.mock('../../services/supportDesk/gmail', () => ({ configured: () => false }));
const { redact } = require('../../scripts/server/mail-team');

describe('ops mail redaction', () => {
    const token = 'ab'.repeat(32);

    it('removes link tokens, bearer keys and long hex secrets', () => {
        const out = redact([
            `GET /reset-password.html?token=${token}&role=student 200`,
            'authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
            `session ${token}`,
            '/verify?code=123456&next=/home'
        ].join('\n'));
        expect(out).not.toContain(token);
        expect(out).not.toContain('eyJhbGciOiJIUzI1NiJ9');
        expect(out).not.toContain('123456');
        expect(out).toContain('token=[removed]&role=student');
        expect(out).toContain('next=/home');
    });

    it('keeps ordinary log lines as they are', () => {
        const line = '[mailer] sent to student@example.test (TEN/WEB/1001) in 412 ms; commit 4dba301c0ffee1234567890abcdef1234567890a';
        expect(redact(line)).toBe(line);
    });
});

/*
 * Each value below is made the way the app makes it, and written the way a log
 * line, a logged object or an error would carry it.
 */
describe('ops mail redaction, in the formats this app issues', () => {
    const crypto = require('crypto');
    const util = require('util');

    // Ids, addresses and errors that are not secrets: each test below keeps them as they are.
    const ordinary = [
        '[Sync] ✓ Synced Offer Letter (approved) to Student 64f0c1a2b3c4d5e6f7a8b9c0',
        '[help desk] Gmail POST /messages/send: 400 ERR_ADDRESS_UNREACHABLE',
        'request 550e8400-e29b-41d4-a716-446655440000 for asha.rao@gmail.com (TEN/WEB/2026/0001)',
        '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
        '[auth] requireHR rejected GET /api/support-desk/status: request carried no cookie header'
    ];
    const keepsOrdinary = (out) => { for (const line of ordinary) expect(out).toContain(line); };

    it('the session cookie: raw headers, logged objects, JSON, and its signed value', () => {
        // express-session's own format: "s:" + uid-safe(24) + "." + HMAC, URL-encoded in the cookie.
        const sid = require('uid-safe').sync(24);
        const signed = 's:' + require('cookie-signature').sign(sid, 'session-secret');
        const setCookie = require('cookie').serialize('ten.sid', signed, { path: '/', httpOnly: true, secure: true, sameSite: 'none', maxAge: 1800 });
        const pair = setCookie.split(';')[0];
        const out = redact([
            `Cookie: ${pair}; theme=dark`,
            `Set-Cookie: ${setCookie}`,
            util.inspect({ cookie: pair, 'user-agent': 'Mozilla/5.0' }),
            util.inspect({ 'set-cookie': [setCookie] }),
            JSON.stringify({ cookie: pair }),
            `[session] could not load ${signed}`,
            `${pair} sent from 127.0.0.1`,
            util.inspect({ sessionID: sid }),
            ...ordinary
        ].join('\n'));
        expect(out).not.toContain(sid);
        expect(out).not.toContain(signed.split('.')[1]);
        expect(out).toContain('Mozilla/5.0');
        keepsOrdinary(out);
    });

    it('the single-session token kept on the account and in the session', () => {
        const token = 'ten_sess_' + crypto.randomBytes(24).toString('hex'); // the sign-in handlers
        const out = redact([
            util.inspect({ email: 'student@example.test', activeSessionToken: token }),
            `[auth] session ${token} superseded`
        ].join('\n'));
        expect(out).not.toContain(token.slice(9));
        expect(out).toContain('student@example.test');
    });

    it('secrets in links and paths: a reset link inside another link, tracking links, hackathon team codes', () => {
        const token = crypto.randomBytes(32).toString('hex'); // POST /auth/forgot-password
        const next = encodeURIComponent(`/reset-password.html?token=${token}&role=hr`);
        const before = process.env.SESSION_SECRET;
        process.env.SESSION_SECRET = 'session-secret';
        const unsubscribe = require('../../services/growthTracking').unsubscribeUrl('64f0c1a2b3c4d5e6f7a8b9c0');
        if (before === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = before;
        const sig = unsubscribe.split('/').pop();
        // routes/v2/hackathons.js newTeamCode(): eight characters, and the code alone signs a team in.
        const code = [...crypto.randomBytes(8)].map((b) => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 32]).join('');
        const out = redact([
            `[auth] requireHR rejected GET /hr-portal.html?next=${next}: request carried no cookie header`,
            `GET ${unsubscribe.replace(/^https?:\/\/[^/]+/, '')} 302`,
            `[security] PATCH /api/v2/hackathons/team/${code} from https://evil.example: handled without the session`,
            ...ordinary
        ].join('\n'));
        expect(sig).toMatch(/^[0-9a-f]{16}$/);
        for (const secret of [token, sig, code]) expect(out).not.toContain(secret);
        expect(out).toContain('/api/v2/hackathons/team/[removed] from https://evil.example');
        keepsOrdinary(out);
    });

    it('keys, a password in an address or a logged object, and JWTs', () => {
        const key = 'AIzaSyD3fQ9vX2mLp7RtY0aBcDeFgHiJkLmNo1P'; // the shape of a Google API key
        const jwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl';
        const hash = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
        const out = redact([
            `[gemini] 400 {"error":{"message":"API key not valid","details":[{"key":"${key}"}]}}`,
            'MongoServerSelectionError: connect ECONNREFUSED mongodb+srv://ten:S3cretPass@cluster0.example.mongodb.net/ten',
            util.inspect({ username: 'hr_one', password: hash }),
            `"credential":"${jwt}"`,
            ...ordinary
        ].join('\n'));
        for (const secret of [key, 'S3cretPass', hash, jwt]) expect(out).not.toContain(secret);
        expect(out).toContain('cluster0.example.mongodb.net/ten');
        expect(out).toContain('hr_one');
        keepsOrdinary(out);
    });
});

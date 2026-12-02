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

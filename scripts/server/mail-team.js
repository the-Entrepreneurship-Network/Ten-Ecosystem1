'use strict';
/**
 * Emails what arrives on stdin to the team inbox (SUPPORT_COPY_TO, growth@),
 * from the help desk's mailbox. scripts/server/ops.sh sends the app's logs
 * this way: they hold students' data and must not appear in the public log of
 * a GitHub workflow.
 *
 * Usage: some-command | node scripts/server/mail-team.js "<subject>"
 */

/*
 * The team inbox is also where the bug agent reads these logs. Whatever a log
 * line carries, a working link, key or session must not reach it: values that
 * look like one are replaced before the mail is sent. The formats are the ones
 * this app issues; tests/scripts/mailTeam.test.js has an example of each.
 */
const R = '[removed]';
function redact(text) {
    return String(text)
        // A link's or form's token, code, key, password or session, also inside an encoded link.
        .replace(/((?:[?&#]|%3F|%26)[\w.-]*(?:token|secret|password|passwd|pass|pwd|sid|session|code|key|sig|signature|auth|otp)(?:=|%3D))(?:%(?!26)[0-9a-f]{2}|[^&#\s"'<>%])+/gi, '$1' + R)
        .replace(/\b((?:Bearer|Basic|Token)\s+)[A-Za-z0-9._~+/-]+=*/g, '$1' + R)
        // Quoted values of such fields, as JSON or a logged object prints them.
        .replace(/(\b[\w-]*(?:password|passwd|pwd|secret|token|api_?key|sid|sessionid)["']?\s*[:=]\s*["'])[^"'\r\n]+/gi, '$1' + R)
        // Cookies: the Cookie and Set-Cookie headers, the session cookie (ten.sid) and its
        // signed value (s:<id>.<signature>), and the sign-in token kept with it (ten_sess_...).
        .replace(/((?:set-)?cookie["']?\s*[:=]\s*\[?\s*["']?)[^"'\r\n]+/gi, '$1' + R)
        .replace(/\b((?:ten|connect)\.sid=)[^;,\s"'<>]+/gi, '$1' + R)
        .replace(/\bs(?::|%3A)[\w-]{16,}\.[\w+/%-]{16,}=*/gi, R)
        .replace(/\bten_sess_[A-Za-z0-9]+/g, 'ten_sess_' + R)
        // Secrets in a path: signed tracking links, and hackathon team codes (a code signs a team in).
        .replace(/(\/g\/(?:o|c|u|cu)\/)[^\s?#"'<>]+/g, '$1' + R)
        .replace(/(\/hackathons\/team\/)[^/\s?#"'<>]+/gi, '$1' + R)
        // A password inside an address: scheme://user:password@host.
        .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:)[^\s@/]+@/gi, '$1' + R + '@')
        // JWTs, long hex, and long base64url with upper case, lower case and digits: keys and ids.
        .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, R)
        .replace(/(?<![a-f0-9])[a-f0-9]{48,}(?![a-f0-9])/gi, R)
        .replace(/(?<![\w-])(?=[\w-]*[A-Z])(?=[\w-]*[a-z])(?=[\w-]*\d)[\w-]{32,}(?![\w-])/g, R);
}
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const MailComposer = require('nodemailer/lib/mail-composer');
const gmail = require('../../services/supportDesk/gmail');

async function main() {
    const to = String(process.env.SUPPORT_COPY_TO || '').trim();
    if (!to || !gmail.configured()) throw new Error('This server has no SUPPORT_COPY_TO or help desk mailbox.');
    const text = redact(require('fs').readFileSync(0, 'utf8').slice(-200000)) || '(nothing)';
    const from = (await gmail.profile()).emailAddress;
    const raw = await new MailComposer({ from, to, subject: process.argv[2] || '[server] output', text }).compile().build();
    await gmail.send(raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
}

module.exports = { redact };

if (require.main === module) {
    main().then(() => console.log('Emailed to the team inbox.'), (err) => {
        console.error('Could not email it:', String((err && err.message) || err).slice(0, 200));
        process.exit(1);
    });
}

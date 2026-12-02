'use strict';

/**
 * The mail somebody gets when they drop their address into the Career Studio.
 *
 * The box on that page did nothing at all: the submit handler set a flag that
 * changed the wording to "You're on the list", and no request was made, no
 * record was written and no mail was sent. Every person who typed their
 * address in was told they had joined something that did not exist.
 *
 * What they get now is one mail that says what is actually on the other side
 * of the link, and the link goes back to the page they were already on — the
 * Studio is the front door to all of it.
 */

const {
    createEmailTransporter, mailerReady, isSendableAddress,
    renderEmail, escapeHtml, PORTAL_URL, EMAIL_FROM
} = require('../utils/mailer');

/* The mail's one link. It lands on the overview page — the full walkthrough of
 * what each part does for an intern — because the mail is a sign-up
 * confirmation, and the page after a sign-up should explain, not re-sell. */
const OVERVIEW_URL = PORTAL_URL.replace(/\/+$/, '') + '/overview';

/** What the Studio actually contains, in the order it is worth reading. */
const WHAT_YOU_GET = [
    ['Learn',        'A six-week curriculum in your domain — videos, quizzes, assignments and a project that gets reviewed.'],
    ['Intern',       'A real internship with a coordinator, weekly tasks and attendance that counts towards your certificate.'],
    ['Get hired',    'An agent that hunts live openings across the web and applies on your behalf.'],
    ['Be ready',     'A resume rebuilt to pass an ATS, then checked line by line against the job you actually want.'],
    ['Compete',      'Hackathons and ideathons — 48 hours, one repo, a demo that has to run.'],
    ['Be guided',    'Mentor sessions with people who have already done the thing you are trying to do.']
];

function eligibilityHtml() {
    const rows = WHAT_YOU_GET.map(([title, line]) =>
        `<tr><td style="padding:0 0 13px;">
           <span style="color:#f5c542;font-weight:700;">${escapeHtml(title)}</span>
           <span style="color:#8b8578;"> — </span>
           <span style="color:#e8e5dd;">${escapeHtml(line)}</span>
         </td></tr>`).join('');
    return `<table width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;line-height:1.6;">${rows}</table>`;
}

/*
 * What this mail may spend.
 *
 * The box is public and the mail is marketing: anybody can ask for one, at any
 * address, as fast as the API rate limit lets them. Nothing counted it —
 * services/growthQuota.js counts MailHistory rows of a marketing type and this
 * wrote none — so each one came out of the provider allowance kept for
 * certificates and offer letters. Now each one is
 *   - recorded in MailHistory as MAIL_TYPE, one of the MARKETING_TYPES in
 *     config/growthQuota.js, so it is on the Growth OS meter and inside the
 *     marketing ceiling, never in the portal's reserve;
 *   - sent only while that marketing allowance has room;
 *   - sent at most LEAD_MAILS_PER_DAY times in any 24 hours, so a burst of
 *     invented addresses costs one day's share, not the month's campaigns.
 * Certificates and other portal mail are not counted here and never wait.
 */
const MAIL_TYPE = 'studio-lead';
const LEAD_MAILS_PER_DAY = 200;
const SUBJECT = "You're eligible — learning, an internship, and the job at the end of it";

/*
 * Can the counts answer right now? Inside the server they always can: it turns
 * Mongoose's buffering off, so with the database away a query fails at once and
 * the file fallback in server.js answers it. Outside it (a script, a unit test)
 * there is nothing to count against, and a query would wait ten seconds before
 * failing — the mail then goes as it did before it was counted.
 */
function countable() {
    try {
        const mongoose = require('mongoose');
        return mongoose.connection.readyState === 1 || mongoose.get('bufferCommands') === false;
    } catch (_) {
        return false;
    }
}

/** '' when one more mail fits, otherwise why not. Never throws. */
async function noRoomReason(now = new Date()) {
    if (!countable()) return '';
    try {
        const MailHistory = require('../models/MailHistory');
        const lastDay = await MailHistory.countDocuments({
            mailType: MAIL_TYPE,
            sentAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) }
        });
        if (lastDay >= LEAD_MAILS_PER_DAY) return 'daily limit for this mail reached';
        const { allowed } = await require('./growthQuota').canSend(1, now);
        return allowed ? '' : 'marketing allowance for this period is used up';
    } catch (err) {
        // A count that cannot be read is no room: an uncounted mail is exactly
        // what used to eat the reserve.
        console.error('[Studio] could not check the sending allowance:', err.message);
        return 'sending allowance could not be checked';
    }
}

/** The MailHistory row growthQuota counts — one per attempt. Never throws. */
async function recordSend(email, status, error) {
    if (!countable()) return;
    try {
        await require('../models/MailHistory').create({
            recipientEmail: email,
            subject: SUBJECT,
            mailType: MAIL_TYPE,
            sentAt: new Date(),
            status,
            errorMessage: String(error || '').slice(0, 400)
        });
    } catch (err) {
        console.error('[Studio] could not record the eligibility mail:', err.message);
    }
}

/**
 * Send it. Never throws — a marketing mail that fails must not turn into a
 * 500 on a form somebody just filled in.
 *
 * @returns {Promise<{status: 'sent'|'failed'|'skipped', error: string}>}
 */
async function sendEligibilityMail(email) {
    if (!mailerReady()) return { status: 'skipped', error: 'mail not configured' };
    if (!isSendableAddress(email)) return { status: 'skipped', error: 'not a sendable address' };

    const noRoom = await noRoomReason();
    if (noRoom) return { status: 'skipped', error: noRoom };

    const html = renderEmail({
        heading: "You're eligible",
        bodyHtml:
            `<p style="margin:0 0 14px;">Your sign-up for the TEN Academic Portal is in. Here is the whole of
             what opens up — and the button below walks you through every piece,
             then takes you to your registration.</p>`,
        panel: { label: 'WHAT IS INSIDE', html: eligibilityHtml() },
        cta: { label: 'See your full journey →', url: OVERVIEW_URL },
        note: 'One place, one login. Nothing here needs a different account.',
        // They have no account — the default line would be a lie to a stranger.
        footerWhy: 'You are receiving this because you asked about the TEN Career Studio.'
    });

    try {
        await createEmailTransporter().sendMail({
            from: EMAIL_FROM,
            to: email,
            subject: SUBJECT,
            html
        });
        console.log('[Studio] ✓ eligibility mail sent to', email);
        await recordSend(email, 'sent', '');
        return { status: 'sent', error: '' };
    } catch (err) {
        const message = (err && err.message) || String(err);
        console.error('[Studio] eligibility mail failed for', email, '—', message);
        // Counted all the same: the provider may have accepted it first.
        await recordSend(email, 'failed', message);
        return { status: 'failed', error: message };
    }
}

/**
 * Take an address from the Studio page: record it, and mail them once.
 *
 * The reply is deliberately the same whether this address is new, already on
 * the list, or refused by the mailer. This endpoint is public and unauthenticated,
 * so an answer that differed would turn it into a way to ask "is this person
 * signed up?" about anybody.
 *
 * @returns {Promise<{ok: boolean, fresh: boolean, mail: string}>}
 */
async function captureLead(rawEmail, meta = {}) {
    const email = String(rawEmail || '').trim().toLowerCase();
    // Shape only. Deciding whether a real mailbox exists is the mailer's job.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        return { ok: false, fresh: false, mail: 'invalid' };
    }

    const StudioLead = require('../models/StudioLead');

    let existing = null;
    try {
        existing = await StudioLead.findOne({ email }).select('_id').lean();
    } catch (err) {
        // A database that cannot be read must not stop the mail. The worst case
        // is a second copy, which is better than the silence this replaces.
        console.error('[Studio] lead lookup failed:', err.message);
    }
    if (existing) return { ok: true, fresh: false, mail: 'already' };

    const result = await sendEligibilityMail(email);

    try {
        await StudioLead.create({
            email,
            source: meta.source || 'student-portal',
            referrer: String(meta.referrer || '').slice(0, 300),
            mailStatus: result.status,
            mailError: result.error.slice(0, 300),
            mailedAt: new Date()
        });
    } catch (err) {
        // A duplicate key here means two requests raced. Both are fine; the
        // index is what stopped the second mail from ever being a third.
        if (!/duplicate key/i.test(err.message || '')) {
            console.error('[Studio] could not record lead:', err.message);
        }
    }

    return { ok: true, fresh: true, mail: result.status };
}

module.exports = { captureLead, sendEligibilityMail, WHAT_YOU_GET, OVERVIEW_URL, MAIL_TYPE, LEAD_MAILS_PER_DAY };

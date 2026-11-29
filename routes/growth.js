'use strict';

/**
 * The Growth OS API.
 *
 * Two routers, because they have opposite access rules:
 *
 *   api      — everything behind the Growth OS sign-in
 *   tracking — /g/* open, click and unsubscribe, which arrive from a mail
 *              client with no session and must stay public
 */

const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');

const { requireGrowthAPI, verifyGrowthCredentials, GROWTH_USERNAME } = require('../middleware/growthAuth');
const quota = require('../services/growthQuota');
const segments = require('../services/growthSegments');
const sender = require('../services/growthSender');
const tracking = require('../services/growthTracking');
const GrowthCampaign = require('../models/GrowthCampaign');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const CollegeContact = require('../models/CollegeContact');
const collegeDiscovery = require('../services/collegeDiscovery');
const collegeOutreach = require('../services/collegeOutreach');
const { SEED_COLLEGES } = require('../config/collegeSeeds');
const templates = require('../config/growthTemplates');
const growthCopy = require('../services/growthCopy');
const { greetingNameFor } = require('../utils/studentName');

const api = express.Router();
const trackingRouter = express.Router();

/** A payment this long after a click still counts as that campaign's. */
const ATTRIBUTION_DAYS = parseInt(process.env.GROWTH_ATTRIBUTION_DAYS, 10) || 30;

// Brute-force guard, keyed by IP. One account, so there is no per-account key
// to add and nobody else to lock out from a shared address.
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many login attempts. Try again in 15 minutes.' }
});

// ─── auth ────────────────────────────────────────────────────────────────────

api.post('/login', loginLimiter, async (req, res) => {
    try {
        const { username, password } = req.body || {};
        if (!(await verifyGrowthCredentials(username, password))) {
            console.warn('[Growth] authentication rejected.');
            return res.status(401).json({ success: false, error: 'Invalid username or password' });
        }
        /*
         * Regenerate the session id (that is what defeats fixation) but carry
         * the other roles across. One browser holds one cookie for the whole
         * product, so a bare regenerate() would sign the same person out of
         * the student, HR and admin portals they had open — the exact bug
         * routes/adminPortal.js documents at its own login.
         */
        const carried = {};
        for (const role of ['student', 'hr', 'coordinator', 'adminUser']) {
            if (req.session && req.session[role]) carried[role] = req.session[role];
        }
        for (const key of ['ecosystemUserId', 'ecosystemUserRole', 'ecosystemUserEmail', 'ecosystemUserName']) {
            if (req.session && req.session[key]) carried[key] = req.session[key];
        }
        const grant = () => {
            Object.assign(req.session, carried);
            req.session.growthUser = { username: GROWTH_USERNAME, lastActivity: Date.now() };
            res.json({ success: true });
        };
        if (req.session && typeof req.session.regenerate === 'function') {
            return req.session.regenerate((err) => {
                if (err) {
                    console.error('[Growth] session regeneration failed:', err.message);
                    return res.status(500).json({ success: false, error: 'Login failed' });
                }
                grant();
            });
        }
        return grant();
    } catch (err) {
        console.error('[Growth] login error:', err.message);
        res.status(500).json({ success: false, error: 'Login failed' });
    }
});

api.post('/logout', requireGrowthAPI, (req, res) => {
    if (req.session) req.session.growthUser = null;
    res.json({ success: true });
});

api.get('/session-check', requireGrowthAPI, (req, res) => {
    res.json({ success: true, username: req.session.growthUser.username });
});

// ─── quota ───────────────────────────────────────────────────────────────────

api.get('/quota', requireGrowthAPI, async (req, res) => {
    try {
        res.json({ success: true, quota: await quota.usage() });
    } catch (err) {
        console.error('[Growth] quota read failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not read the quota' });
    }
});

api.post('/quota/extend', requireGrowthAPI, async (req, res) => {
    try {
        const result = await quota.grantExtension({
            amount: (req.body || {}).amount,
            grantedBy: req.session.growthUser.username,
            reason: (req.body || {}).reason || ''
        });
        if (!result.ok) return res.status(400).json({ success: false, error: result.error });
        console.log(`[Growth] ${req.session.growthUser.username} unlocked ${req.body.amount} extra emails.`);
        res.json({ success: true, quota: result.usage });
    } catch (err) {
        console.error('[Growth] extension failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not unlock more' });
    }
});

// ─── segments ────────────────────────────────────────────────────────────────

api.get('/segments', requireGrowthAPI, async (req, res) => {
    try {
        res.json({ success: true, segments: await segments.listWithCounts() });
    } catch (err) {
        console.error('[Growth] segment counts failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not count the segments' });
    }
});

// ─── campaigns ───────────────────────────────────────────────────────────────

/**
 * What a campaign earned.
 *
 * A join at read time rather than a counter written at click time: nothing to
 * keep in sync, and it stays correct for payments that land days later.
 */
async function revenueFor(campaign) {
    const ids = campaign.clickedStudentIds || [];
    if (!ids.length || !campaign.sentAt) return { count: 0, rupees: 0 };
    const until = new Date(campaign.sentAt.getTime() + ATTRIBUTION_DAYS * 864e5);
    const rows = await Payment.find({
        studentId: { $in: ids },
        status: 'success',
        createdAt: { $gte: campaign.sentAt, $lte: until }
    }).select('amount amountRupees').lean();
    const rupees = rows.reduce((sum, p) => sum + (Number(p.amountRupees) || Number(p.amount) || 0), 0);
    return { count: rows.length, rupees };
}

function publicCampaign(c, revenue) {
    return {
        _id: c._id, name: c.name, subject: c.subject, segment: c.segment,
        status: c.status,
        recipientCount: c.recipientCount, sentCount: c.sentCount,
        failedCount: c.failedCount, skippedCount: c.skippedCount,
        opened: (c.openedStudentIds || []).length,
        clicked: (c.clickedStudentIds || []).length,
        revenue: revenue || { count: 0, rupees: 0 },
        createdBy: c.createdBy, createdAt: c.createdAt, sentAt: c.sentAt, error: c.error,
        isTemplate: !!c.isTemplate
    };
}

api.get('/campaigns', requireGrowthAPI, async (req, res) => {
    try {
        const rows = await GrowthCampaign.find().sort({ createdAt: -1 }).limit(50);
        const out = await Promise.all(rows.map(async (c) => publicCampaign(c, await revenueFor(c))));
        res.json({ success: true, campaigns: out });
    } catch (err) {
        console.error('[Growth] campaign list failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not list campaigns' });
    }
});

api.get('/campaigns/:id', requireGrowthAPI, async (req, res) => {
    try {
        const c = await GrowthCampaign.findById(req.params.id);
        if (!c) return res.status(404).json({ success: false, error: 'Not found' });
        res.json({ success: true, campaign: publicCampaign(c, await revenueFor(c)) });
    } catch (err) {
        res.status(400).json({ success: false, error: 'Bad campaign id' });
    }
});

api.post('/campaigns', requireGrowthAPI, async (req, res) => {
    try {
        const { name, subject, heading, bodyText, ctaLabel, ctaUrl, segment, studentIds } = req.body || {};
        if (!name || !subject || !bodyText) {
            return res.status(400).json({ success: false, error: 'Name, subject and body are all required.' });
        }
        const picked = segment === segments.PICKED;
        if (!picked && !segments.isSegment(segment)) {
            return res.status(400).json({ success: false, error: 'Pick a segment.' });
        }
        // A hand-picked campaign with an empty list would otherwise save as a
        // draft that reaches nobody and reports success.
        const ids = picked ? [...new Set((studentIds || []).map(String).filter(Boolean))] : [];
        if (picked && !ids.length) {
            return res.status(400).json({ success: false, error: 'Tick at least one student.' });
        }
        const c = await GrowthCampaign.create({
            name: String(name).slice(0, 200),
            subject: String(subject).slice(0, 300),
            heading: String(heading || '').slice(0, 200),
            bodyText: String(bodyText).slice(0, 20000),
            ctaLabel: String(ctaLabel || '').slice(0, 80),
            ctaUrl: String(ctaUrl || '').slice(0, 500),
            segment,
            studentIds: ids,
            createdBy: req.session.growthUser.username
        });
        res.json({ success: true, campaign: publicCampaign(c) });
    } catch (err) {
        console.error('[Growth] campaign create failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not save the campaign' });
    }
});

/**
 * The pre-flight check: how many this would reach, and whether the quota covers
 * it. The dashboard calls this before showing the confirm dialog, so nobody
 * starts a send that cannot finish.
 */
api.get('/campaigns/:id/preflight', requireGrowthAPI, async (req, res) => {
    try {
        const c = await GrowthCampaign.findById(req.params.id);
        if (!c) return res.status(404).json({ success: false, error: 'Not found' });
        // countFor would throw on 'picked' — it is not a query. Resolving the
        // real rows is also more honest here: it re-applies the opt-out filter,
        // so the number shown is who would ACTUALLY be mailed right now.
        const recipients = c.segment === segments.PICKED
            ? (await segments.recipientsByIds(c.studentIds)).length
            : await segments.countFor(c.segment);
        const u = await quota.usage();
        res.json({
            success: true,
            recipients,
            quota: u,
            enough: u.remaining >= recipients,
            shortfall: Math.max(0, recipients - u.remaining)
        });
    } catch (err) {
        console.error('[Growth] preflight failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not run the check' });
    }
});

api.post('/campaigns/:id/send', requireGrowthAPI, async (req, res) => {
    try {
        const c = await GrowthCampaign.findById(req.params.id);
        if (!c) return res.status(404).json({ success: false, error: 'Not found' });
        if (c.status !== 'draft') {
            return res.status(409).json({ success: false, error: `This campaign is already ${c.status}.` });
        }
        const u = await quota.usage();
        if (u.remaining < 1) {
            return res.status(409).json({ success: false, error: 'No marketing quota left this period.', quota: u });
        }
        // Not awaited: the loop throttles between messages and takes far longer
        // than any request may. Progress lives on the campaign document.
        sender.run(c._id).catch((err) => {
            console.error('[Growth] campaign run failed:', err.message);
            GrowthCampaign.findByIdAndUpdate(c._id, { status: 'failed', error: String(err.message).slice(0, 400) }).catch(() => {});
        });
        res.json({ success: true, started: true });
    } catch (err) {
        console.error('[Growth] send failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not start the send' });
    }
});

// ─── templates, preview, hand-picking ────────────────────────────────────────

/**
 * A campaign saved as a template, in the shape the picker already reads.
 *
 * The key is prefixed so it can never collide with a built-in key. A campaign
 * sent to a hand-picked list suggests no segment: the picked ids are not part
 * of the copy, and "picked" is not a segment the picker can select.
 */
function templateFromCampaign(c) {
    const when = c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : '';
    return {
        key: 'saved:' + String(c._id),
        label: c.name,
        description: 'Saved from your own campaign' + (when ? ' of ' + when : '') + '.',
        suggestedSegment: c.segment === segments.PICKED ? '' : c.segment,
        subject: c.subject, heading: c.heading || '', bodyText: c.bodyText || '',
        ctaLabel: c.ctaLabel || '', ctaUrl: c.ctaUrl || '',
        saved: true
    };
}

/*
 * ponytail: the newest 50 saved templates, in one dropdown. Past that the
 * picker is a scroll, not a choice; add search or folders if it gets there.
 */
const SAVED_TEMPLATE_LIMIT = 50;

/* Relative paths become absolute here, so a template never hard-codes a
   domain that later moves. */
api.get('/templates', requireGrowthAPI, async (req, res) => {
    const base = String(tracking.BASE || '').replace(/\/+$/, '');
    const builtIn = templates.TEMPLATES.map((t) => ({
        key: t.key, label: t.label, description: t.description,
        suggestedSegment: t.suggestedSegment,
        subject: t.subject, heading: t.heading, bodyText: t.bodyText,
        ctaLabel: t.ctaLabel, ctaUrl: base + t.ctaPath
    }));
    // The built-ins are code and cannot fail. A database hiccup costs the
    // saved ones for that page load, never the whole picker.
    let saved = [];
    try {
        const rows = await GrowthCampaign.find({ isTemplate: true })
            .sort({ createdAt: -1 }).limit(SAVED_TEMPLATE_LIMIT).lean();
        saved = rows.map(templateFromCampaign);
    } catch (err) {
        console.error('[Growth] saved templates unavailable:', err.message);
    }
    res.json({ success: true, templates: builtIn.concat(saved) });
});

/**
 * Save a campaign as a template, or stop offering it as one.
 *
 * The id is checked before the query, so a malformed one is a 400 and a
 * genuine database failure is a 500 — the older routes above answer both with
 * "Bad campaign id", which reports an outage as the caller's typo.
 */
async function setTemplate(req, res, on) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, error: 'Bad campaign id' });
    }
    try {
        const c = await GrowthCampaign.findByIdAndUpdate(
            req.params.id, { isTemplate: on }, { new: true });
        if (!c) return res.status(404).json({ success: false, error: 'Not found' });
        // No revenueFor here: it is a second query after the write has already
        // succeeded, and if it threw, this would answer "could not update" for
        // an update that happened. The page reloads the list for the numbers.
        res.json({ success: true, campaign: publicCampaign(c) });
    } catch (err) {
        console.error('[Growth] template toggle failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not update the template' });
    }
}
api.post('/campaigns/:id/template', requireGrowthAPI, (req, res) => setTemplate(req, res, true));
api.delete('/campaigns/:id/template', requireGrowthAPI, (req, res) => setTemplate(req, res, false));

/**
 * Draft the whole form from one line.
 *
 * The six campaign fields are the slowest part of sending anything, so this
 * hands a brief to services/growthCopy and returns a draft in the exact shape
 * the form holds. It writes nothing and sends nothing — the human edits it,
 * previews it, and saves it, same as a hand-typed campaign.
 *
 * A missing key or an empty brief is the caller's to fix, so it comes back 400
 * with the reason to show them; an actual model failure is a 502 with a plain
 * retry message and the detail in the log.
 */
api.post('/copy/draft', requireGrowthAPI, async (req, res) => {
    try {
        const draft = await growthCopy.draft((req.body || {}).brief);
        res.json({ success: true, draft });
    } catch (err) {
        const userFacing = /AI key|sentence first/.test(err.message || '');
        if (!userFacing) console.error('[Growth] copy draft failed:', err.message);
        res.status(userFacing ? 400 : 502).json({
            success: false,
            error: userFacing ? err.message
                : 'The AI could not draft this — try again, or write it by hand.'
        });
    }
});

/**
 * What the mail will look like, before it exists as a campaign.
 *
 * Takes the draft straight from the form rather than an id, because the whole
 * point is to look at it BEFORE saving. It renders through the same
 * `renderEmail` the sender uses, with the same paragraph splitting, so the
 * preview cannot drift from what is actually delivered.
 *
 * Nothing is written and nothing is sent.
 *
 * The sampled student lends their NAME and nothing else. Their real id never
 * reaches buildHtml, because buildHtml signs the unsubscribe and click links
 * with whatever id it is given — handing it a real one would put a working,
 * correctly-signed unsubscribe link for that student inside a preview, one
 * mis-click away from removing somebody who never asked to be removed.
 */
api.post('/preview', requireGrowthAPI, async (req, res) => {
    try {
        const { heading, bodyText, ctaLabel, ctaUrl, segment, studentIds } = req.body || {};
        if (!bodyText || !String(bodyText).trim()) {
            return res.status(400).json({ success: false, error: 'Write the body first.' });
        }

        /* A real recipient makes the preview honest about the greeting — it is
           the one part that differs per person. Falls back to a stand-in when
           the audience is empty or the database is unreachable. */
        let sample = null;
        try {
            const rows = segment === segments.PICKED
                ? await segments.recipientsByIds(studentIds, 1)
                : await segments.recipientsFor(segments.isSegment(segment) ? segment : 'all', 1);
            sample = rows[0] || null;
        } catch (_) { /* preview must still render without a database */ }

        const real = sample || { name: 'Anita Rao', email: 'anita.rao@example.com' };
        /* Name and address are real so the greeting is honest; the id is not,
           so every signed link in the preview points at nobody. */
        const student = { _id: 'preview', name: real.name, firstName: real.firstName,
                          lastName: real.lastName, email: real.email };
        const html = sender.buildHtml({
            _id: 'preview',
            heading: String(heading || '').slice(0, 200),
            subject: String(heading || 'Preview').slice(0, 300),
            bodyText: String(bodyText).slice(0, 20000),
            ctaLabel: String(ctaLabel || '').slice(0, 80),
            ctaUrl: String(ctaUrl || '').slice(0, 500)
        }, student);

        res.json({
            success: true,
            html,
            sampleEmail: real.email || '',
            greeting: greetingNameFor(real),
            usedRealStudent: !!sample
        });
    } catch (err) {
        console.error('[Growth] preview failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not render the preview' });
    }
});

/* The hand-pick list. Opted-out students are absent, not merely unselectable. */
api.get('/students', requireGrowthAPI, async (req, res) => {
    try {
        const rows = await segments.searchStudents(req.query.q, parseInt(req.query.limit, 10) || 40);
        res.json({
            success: true,
            count: rows.length,
            students: rows.map((r) => ({
                id: String(r._id),
                name: greetingNameFor(r) || String(r.email || '').split('@')[0],
                email: r.email,
                employeeId: r.employeeId || '',
                domain: r.domain || ''
            }))
        });
    } catch (err) {
        console.error('[Growth] student search failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not search students' });
    }
});

// ─── colleges ────────────────────────────────────────────────────────────────
//
// Institutional outreach. These are placement offices, not students, so they
// live in their own collection and never touch a segment — but they spend the
// same monthly allowance, which is why `collegeOutreach` checks the same quota.

/* Discovery makes outbound requests to somebody else's site, so it is metered
   harder than the rest of the dashboard. */
const discoverLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many lookups. Wait a minute and try again.' }
});

/**
 * Run the agent.
 *
 * Visits every college it knows about and stores the contact each one
 * publishes. Not awaited — a run is minutes long, so the request returns at
 * once and the dashboard polls `/colleges/agent/status`.
 *
 * The roster is the honest limit: it is a starting set of real institutions,
 * not every college in India. Importing the AICTE dataset is how the list
 * grows past it, and that needs no crawling at all.
 */
/**
 * POST /colleges/agent/run — work through the next batch of UNVISITED colleges.
 *
 * This used to be `runBulk(SEED_COLLEGES)`: the same 371 hard-coded sites,
 * every single run. The first run collected what they publish and every run
 * after it re-read the same pages to find nothing — "Visiting 238 of 371 —
 * found 0". Passing no list makes the agent take the next unvisited colleges
 * from its own queue, and the queue grows as it crawls.
 */
api.post('/colleges/agent/run', requireGrowthAPI, async (req, res) => {
    const status = collegeDiscovery.runStatus();
    if (status.running) {
        return res.status(409).json({ success: false, error: 'The agent is already running.', status });
    }

    const queue = await collegeDiscovery.queueDepth();
    // A queue that has never been filled is seeded on the first run, so the
    // count to report is the seed list rather than zero.
    const waiting = queue.total ? queue.waiting : SEED_COLLEGES.length;
    if (!waiting) {
        return res.status(409).json({ success: false, queue,
            error: 'Every college the agent knows has been visited. It finds new ones as it crawls, so run it again after the next batch.' });
    }

    collegeDiscovery.runBulk().catch((err) => {
        console.error('[Growth] agent run failed:', err.message);
    });
    res.json({ success: true, started: true,
               total: Math.min(waiting, collegeDiscovery.BATCH), queue });
});

/** GET /colleges/agent/queue — how many colleges are waiting, visited, dead. */
api.get('/colleges/agent/queue', requireGrowthAPI, async (req, res) => {
    res.json({ success: true, queue: await collegeDiscovery.queueDepth() });
});

api.get('/colleges/agent/status', requireGrowthAPI, (req, res) => {
    res.json({ success: true, status: collegeDiscovery.runStatus() });
});

/**
 * The mail the colleges will get, rendered for review.
 *
 * Read-only and sends nothing. It renders through `collegeOutreach.buildHtml`,
 * the same function the send loop calls, so what is reviewed here cannot
 * differ from what goes out.
 *
 * The id handed to buildHtml is a placeholder, for the reason the campaign
 * preview uses one: buildHtml signs an unsubscribe link with whatever id it is
 * given, and a real one would put a working "remove me" link for that college
 * inside the review pane.
 */
/**
 * POST /colleges/preview — the exact mail, for the colleges actually selected.
 *
 * The version this replaces did:
 *
 *     CollegeContact.findOne({ status: 'new', optOut: { $ne: true } })
 *
 * — one row, picked by the database, with no reference to what was ticked. So
 * the review step showed an email addressed to a college that was not in the
 * send, and whoever approved it had reviewed somebody else's letter. Checking
 * before a bulk send is the entire purpose of the step; showing the wrong
 * recipient makes it theatre.
 *
 * Now it renders recipient `index` OF THE SELECTION, reports the total so the
 * pane can page through them, and counts what will be skipped using
 * `partitionByDeliverability` — the same function the sender uses, so the
 * number promised here is the number that goes out.
 */
api.post('/colleges/preview', requireGrowthAPI, async (req, res) => {
    try {
        const ids = [...new Set(((req.body && req.body.ids) || []).map(String).filter(Boolean))];
        const index = Math.max(0, parseInt((req.body && req.body.index), 10) || 0);

        /* The selection narrows the query; it never replaces it. Ticking a
           college that has opted out or has already been written to must not
           preview a mail the sender would refuse to send. */
        const filter = { status: 'new', optOut: { $ne: true } };
        if (ids.length) filter._id = { $in: ids };

        let rows = [];
        let pickedButUnavailable = 0;
        try {
            rows = await CollegeContact.find(filter)
                .sort({ createdAt: -1 })
                .limit(collegeOutreach.DEFAULT_BATCH)
                .lean();
            if (ids.length) pickedButUnavailable = ids.length - rows.length;
        } catch (_) { /* the preview still renders without a database */ }

        const { sendable, unroutable } = rows.length
            ? await collegeOutreach.partitionByDeliverability(rows)
            : { sendable: [], unroutable: [] };

        /* With nothing selected and nothing in the database, the pane still has
           to show the letter — somebody writing the copy needs to read it. */
        const sample = sendable[Math.min(index, Math.max(0, sendable.length - 1))] || null;
        const recipient = sample || {
            college: 'your college', contactName: '', contactRole: '', email: ''
        };

        const html = collegeOutreach.buildHtml({
            /* Never the real id: buildHtml signs an unsubscribe link with
               whatever it is handed, and a working "remove me" link for a real
               college has no business sitting in an admin's preview pane. */
            _id: 'preview',
            college: recipient.college || 'your college',
            contactName: recipient.contactName || '',
            email: recipient.email || ''
        });

        res.json({
            success: true,
            subject: collegeOutreach.SUBJECT,
            html,
            index: sample ? Math.min(index, sendable.length - 1) : 0,
            total: sendable.length,
            recipient: {
                email: recipient.email || '',
                college: recipient.college || '',
                contactName: recipient.contactName || '',
                contactRole: recipient.contactRole || ''
            },
            skipped: {
                noMx: unroutable.filter((u) => u.reason === 'no-mx').length,
                malformed: unroutable.filter((u) => u.reason === 'malformed').length,
                /* Ticked, but opted out or already mailed — the gap between
                   what was selected and what the sender's own filter returns. */
                unavailable: Math.max(0, pickedButUnavailable)
            },
            usedRealCollege: !!sample
        });
    } catch (err) {
        console.error('[Growth] college preview failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not render the preview' });
    }
});

/**
 * GET /colleges/send/status — what the send in progress is doing.
 *
 * The dashboard used to say "Sending to 187 — one every 2 seconds" and then
 * nothing at all, so a batch that stopped halfway looked exactly like a batch
 * that finished. This is the same poll the agent's Run button already uses.
 */
api.get('/colleges/send/status', requireGrowthAPI, (req, res) => {
    res.json({ success: true, send: collegeOutreach.sendStatus() });
});

api.get('/colleges', requireGrowthAPI, async (req, res) => {
    try {
        const [rows, counts] = await Promise.all([
            CollegeContact.find({}).sort({ createdAt: -1 }).limit(200).lean(),
            CollegeContact.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
        ]);
        const byStatus = counts.reduce((a, c) => { a[c._id || 'new'] = c.n; return a; }, {});
        res.json({
            success: true,
            byStatus,
            total: Object.values(byStatus).reduce((a, b) => a + b, 0),
            colleges: rows.map((r) => ({
                id: String(r._id), email: r.email, college: r.college, state: r.state,
                contactName: r.contactName, contactRole: r.contactRole,
                sourceUrl: r.sourceUrl, via: r.via, status: r.status,
                optOut: !!r.optOut, mailCount: r.mailCount || 0, lastMailedAt: r.lastMailedAt
            }))
        });
    } catch (err) {
        console.error('[Growth] college list failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not load colleges' });
    }
});

api.post('/colleges/discover', requireGrowthAPI, discoverLimiter, async (req, res) => {
    const { website, college, state } = req.body || {};
    if (!website || !String(website).trim()) {
        return res.status(400).json({ success: false, error: 'A college website is required.' });
    }
    try {
        const rows = await collegeDiscovery.discoverFromSite(website, {
            college: String(college || '').trim(),
            state: String(state || '').trim()
        });
        if (!rows.length) {
            return res.json({
                success: true, added: 0, skipped: 0, found: 0,
                message: 'No published contact address found on that site. Try the placement page URL directly.'
            });
        }
        const { added, skipped } = await collegeDiscovery.saveContacts(rows);
        res.json({ success: true, found: rows.length, added, skipped, contacts: rows });
    } catch (err) {
        console.error('[Growth] college discovery failed:', err.message);
        res.status(500).json({ success: false, error: 'Lookup failed' });
    }
});

api.post('/colleges/send', requireGrowthAPI, async (req, res) => {
    try {
        const u = await quota.usage();
        if (u.remaining < 1) {
            return res.status(409).json({ success: false, error: 'No marketing quota left this period.', quota: u });
        }
        const ids = [...new Set(((req.body && req.body.ids) || []).map(String).filter(Boolean))];
        const limit = ids.length
            ? Math.min(500, ids.length)
            : Math.max(1, Math.min(500, parseInt(req.body && req.body.limit, 10) || collegeOutreach.DEFAULT_BATCH));

        /* Counted through the same filter the sender uses, so the number the
           dashboard reports is who would actually be mailed — a ticked college
           that has already been written to is not queued twice. */
        const pendingFilter = { status: 'new', optOut: { $ne: true } };
        if (ids.length) pendingFilter._id = { $in: ids };
        const pending = await CollegeContact.countDocuments(pendingFilter);
        if (!pending) {
            return res.status(409).json({ success: false, error: ids.length
                ? 'Those are all mailed already, or have opted out.'
                : 'No colleges are waiting to be mailed.' });
        }

        // Not awaited, for the same reason a campaign is not: the loop
        // throttles between messages and outlives any request.
        collegeOutreach.run({ limit, ids }).catch((err) => {
            console.error('[Growth] college outreach failed:', err.message);
        });
        res.json({ success: true, started: true, queued: Math.min(pending, limit) });
    } catch (err) {
        console.error('[Growth] college send failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not start the send' });
    }
});

/* The confirmation page both unsubscribe routes render. */
const unsubPage = (title, body) => `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;background:#0c1220;color:#f0eee8;font-family:Segoe UI,Arial,sans-serif;
display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px;">
<div style="max-width:440px;"><div style="font-size:12px;letter-spacing:5px;color:#f5c542;font-weight:700;">
THE ENTREPRENEURSHIP NETWORK</div><h1 style="font-size:22px;margin:16px 0 12px;">${title}</h1>
<p style="color:#b9b4a8;line-height:1.6;font-size:15px;">${body}</p></div></body></html>`;

// ─── public tracking ─────────────────────────────────────────────────────────
//
// No session — these arrive from a mail client. Every one verifies the HMAC in
// the URL before touching the database, and each answers the same way whether
// the signature was good or bad, so nothing here can be used to probe which
// student ids exist.

/*
 * The last segment is `<sig>.gif`, taken as one param and split here rather
 * than written as `:sig.gif` in the path. Express 5 uses path-to-regexp v8,
 * where a suffix after a parameter no longer parses the way it did in v4 —
 * and a tracking pixel that 404s is a feature that silently reports nothing.
 */
trackingRouter.get('/o/:campaignId/:uid/:file', async (req, res) => {
    const { campaignId, uid } = req.params;
    const sig = String(req.params.file || '').replace(/\.gif$/i, '');
    res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, private', 'Content-Length': tracking.PIXEL.length });
    res.end(tracking.PIXEL);
    if (!tracking.verify(sig, 'o', campaignId, uid)) return;
    try {
        await GrowthCampaign.findByIdAndUpdate(campaignId, { $addToSet: { openedStudentIds: uid } });
    } catch (_) { /* a tracking miss must never surface to the reader */ }
});

trackingRouter.get('/c/:campaignId/:uid/:sig', async (req, res) => {
    const { campaignId, uid, sig } = req.params;
    let target = tracking.BASE + '/student-dashboard.html';
    if (tracking.verify(sig, 'c', campaignId, uid)) {
        try {
            const c = await GrowthCampaign.findByIdAndUpdate(
                campaignId, { $addToSet: { clickedStudentIds: uid } }, { new: true }
            );
            // The destination comes off the campaign, never off the request.
            // A `?url=` parameter here would be an open redirect on a domain
            // students are being told to trust.
            if (c && c.ctaUrl) target = c.ctaUrl;
        } catch (_) {}
    }
    res.redirect(302, target);
});

trackingRouter.get('/u/:uid/:sig', async (req, res) => {
    const { uid, sig } = req.params;
    const page = unsubPage;

    if (!tracking.verify(sig, 'u', uid)) {
        return res.status(400).send(page('That link is not valid',
            'Please use the unsubscribe link from a recent email, or contact us and we will remove you.'));
    }
    try {
        await Student.updateMany({ _id: uid }, { $set: { emailOptOut: true, emailOptOutAt: new Date() } });
        /*
         * One person can hold several Student rows — one per domain — under a
         * single address. Unsubscribing only the row whose id was in the link
         * would leave the others mailing them, which reads as ignoring the
         * request. So the address is opted out everywhere it appears.
         */
        const me = await Student.findById(uid).select('email').lean();
        if (me && me.email) {
            await Student.updateMany({ email: me.email }, { $set: { emailOptOut: true, emailOptOutAt: new Date() } });
        }
    } catch (err) {
        console.error('[Growth] unsubscribe failed:', err.message);
        return res.status(500).send(page('Something went wrong',
            'We could not process that just now. Please try again, or reply to any of our emails and we will remove you by hand.'));
    }
    res.send(page('You have been unsubscribed',
        'You will not receive any more campaign emails from us.<br><br>'
        + 'Your certificates, offer letters and password resets are not affected — those still arrive as normal.'));
});

/*
 * A college asking not to be written to again.
 *
 * Deliberately a separate route from /u/ rather than a branch inside it. The
 * student one writes to the Student collection; if a college id ever reached
 * it, `updateMany({_id})` would match nothing and the page would still say
 * "you have been unsubscribed" — a silent lie to somebody who asked to be left
 * alone. Different collection, different signature kind, different route.
 */
trackingRouter.get('/cu/:id/:sig', async (req, res) => {
    const { id, sig } = req.params;
    if (!tracking.verify(sig, 'cu', id)) {
        return res.status(400).send(unsubPage('That link is not valid',
            'Please use the link from a recent email, or reply to it and we will remove you by hand.'));
    }
    try {
        const me = await CollegeContact.findById(id).select('email').lean();
        await CollegeContact.updateMany({ _id: id }, { $set: { optOut: true, optOutAt: new Date() } });
        // The same office can be listed for more than one campus, so the
        // address is removed everywhere it appears, not just on the row linked.
        if (me && me.email) {
            await CollegeContact.updateMany({ email: me.email }, { $set: { optOut: true, optOutAt: new Date() } });
        }
    } catch (err) {
        console.error('[Growth] college unsubscribe failed:', err.message);
        return res.status(500).send(unsubPage('Something went wrong',
            'We could not process that just now. Please reply to the email and we will remove you by hand.'));
    }
    res.send(unsubPage('Removed',
        'We will not write to this address again.<br><br>'
        + 'If a colleague would be the right contact instead, just reply to the original email and tell us who.'));
});

// ─── sign-ups by source ──────────────────────────────────────────────────────

/*
 * The marketing and SEO agents read the two routes below with
 * SIGNUP_SOURCES_KEY, sent as "Authorization: Bearer <key>". The key opens
 * these two read-only routes and nothing else in Growth OS. With no key set,
 * or one shorter than 24 characters, only a Growth OS session can read them.
 */
function sourcesKeyOr(signedIn) {
    return (req, res, next) => {
        const key = Buffer.from(process.env.SIGNUP_SOURCES_KEY || '');
        const sent = Buffer.from(String(req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
        if (key.length >= 24 && sent.length === key.length && crypto.timingSafeEqual(sent, key)) return next();
        return signedIn(req, res, next);
    };
}

/**
 * GET /api/growth/signup-sources?days=30
 *
 * How many students signed up through each ?ref= label (utils/signupRef.js) in
 * the last `days` days, most first. `signups` counts everyone, with or without
 * a label. Students' own Refer & Earn links (stu-<code>) are one row, "stu-*".
 */
api.get('/signup-sources', sourcesKeyOr(requireGrowthAPI), async (req, res) => {
    const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 30));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    try {
        const rows = await Student.find({ createdAt: { $gte: since } }).select('signupRef').lean();
        const counts = new Map();
        for (const r of rows) {
            if (!r.signupRef) continue;
            // Each student's Refer & Earn link is stu-<their code>: one row for
            // all of them, or the report drowns in one row per student.
            const ref = r.signupRef.startsWith('stu-') ? 'stu-*' : r.signupRef;
            counts.set(ref, (counts.get(ref) || 0) + 1);
        }
        const sources = [...counts]
            .map(([ref, signups]) => ({ ref, signups }))
            .sort((a, b) => b.signups - a.signups || a.ref.localeCompare(b.ref));
        res.json({ success: true, days, since, signups: rows.length, sources });
    } catch (err) {
        console.error('[Growth] signup-sources failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not count sign-ups just now.' });
    }
});

/**
 * GET /api/growth/seo-weekly?weeks=1
 *
 * The newest weekly snapshots of Google's numbers (services/seoSnapshot.js),
 * newest first, at most 12: Search Console totals, top queries and pages, and
 * each sitemap page's speed on a phone. What a snapshot could not collect is
 * in its `problems`.
 */
api.get('/seo-weekly', sourcesKeyOr(requireGrowthAPI), async (req, res) => {
    const weeks = Math.min(12, Math.max(1, parseInt(req.query.weeks, 10) || 1));
    try {
        const snapshots = await require('../models/SeoSnapshot').find().sort({ takenAt: -1 }).limit(weeks).lean();
        res.json({ success: true, weeks, snapshots });
    } catch (err) {
        console.error('[Growth] seo-weekly failed:', err.message);
        res.status(500).json({ success: false, error: 'Could not read the SEO numbers just now.' });
    }
});

module.exports = { api, tracking: trackingRouter, revenueFor, ATTRIBUTION_DAYS, templateFromCampaign };

'use strict';

/**
 * The LLM portal — TEN's learning portal. One module per domain, a hard
 * sequence inside each: read the module → watch its video → sit its exam.
 * Camera-proctored exams, AI-set and AI-marked papers, an HR hold after three
 * proctor warnings, a two-hour final, an optional big project, a certificate.
 *
 * Accounts here are EcosystemUser rows with role "learner" — the portal was
 * asked for with its own sign-up, and a learner is not an intern: no employee
 * id, no tenure, no attendance. Payment rides the existing Studio pipeline
 * (config/studioPricing "course" product), so the pay screen, the UPI QR, the
 * admin approval queue and pay-after-completion all come for free.
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();

const curriculum = require('../../config/learnCurriculum');
const { SELECTABLE_DOMAIN_NAMES } = require('../../config/domains');
const learnExam = require('../../services/learnExam');
const studioAccess = require('../../services/studioAccess');
// A new session id at sign-in; the session ends when the account is suspended
// or its password changes (checked for every request in server.js).
const { rotateSession, passwordTag } = require('../../middleware/sessionRevalidate');

const WARN_LIMIT = 3;

// ── who is asking ───────────────────────────────────────────────────────────

function sessionLearner(req) {
    return (req.session && req.session.learner) || null;
}

function requireLearner(handler) {
    return async (req, res) => {
        try {
            const who = sessionLearner(req);
            if (!who) return res.status(401).json({ success: false, message: 'Please sign in to the LLM portal.' });
            return await handler(req, res, who);
        } catch (err) {
            console.error('[learn] ' + req.path + ':', err.message);
            return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
        }
    };
}

function requireHR(handler) {
    return async (req, res) => {
        try {
            if (!req.session || (!req.session.hr && !req.session.adminUser)) {
                return res.status(401).json({ success: false, message: 'HR sign-in required.' });
            }
            return await handler(req, res);
        } catch (err) {
            console.error('[learn:hr] ' + req.path + ':', err.message);
            return res.status(500).json({ success: false, message: 'Something went wrong.' });
        }
    };
}

/** The shape studioAccess expects. A learner has no tenure and no employeeId,
 *  which correctly makes them "not premium" — they pay, or defer. */
function accessSubject(who) {
    return { _id: who.id, employeeId: null, tenure: null, email: who.email, name: who.name };
}

/**
 * Course access for whoever is signed in — checked against BOTH identities the
 * same person can hold. The matching lives in the access service so that the
 * middleware in front of the Resume and Job portals answers it the same way.
 */
async function courseAccessFor(who) {
    return studioAccess.getStudioAccessForEither(accessSubject(who), 'course');
}

// ── accounts ────────────────────────────────────────────────────────────────

router.post('/signup', async (req, res) => {
    try {
        const name = String((req.body && req.body.name) || '').trim();
        const email = String((req.body && req.body.email) || '').trim().toLowerCase();
        const password = String((req.body && req.body.password) || '');
        if (name.length < 2) return res.status(400).json({ success: false, message: 'Please give your name.' });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            return res.status(400).json({ success: false, message: 'That does not look like an email address.' });
        }
        if (password.length < 8) {
            return res.status(400).json({ success: false, message: 'Use a password of at least 8 characters.' });
        }

        const EcosystemUser = require('../../models/EcosystemUser');
        const existing = await EcosystemUser.findOne({ email }).select('_id role').lean();
        // A staff address is never a learner's: chat would read this account as them.
        if (existing || await require('../../utils/staffEmail').isStaffEmail(req.app, email)) {
            return res.status(409).json({
                success: false,
                message: 'An account already exists for this address — sign in instead.'
            });
        }

        /*
         * An internship account already uses this address: only its owner may
         * open a learner account on it. Nothing here proves an address belongs
         * to whoever types it, and the Studio, sign-in and chat then treat the
         * learner as that intern — their paid access included. The intern's
         * own password is the proof.
         */
        const Student = require('../../models/Student');
        const sameAddress = new RegExp('^\\s*' + email.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\s*$', 'i');
        const interns = await Student.find({ email: sameAddress }).select('password').lean();
        if (interns.length) {
            let owner = false;
            for (const s of interns) {
                try { if (await bcrypt.compare(password, s.password || '')) { owner = true; break; } } catch (_) { /* not a hash */ }
            }
            if (!owner) {
                return res.status(409).json({
                    success: false,
                    message: 'This address belongs to an internship account. Use the same password as on the internship portal.'
                });
            }
        }

        const user = await EcosystemUser.create({
            role: 'learner',
            fullName: name,
            email,
            password: await bcrypt.hash(password, 10),
            isVerified: true,
            isActive: true
        });

        await rotateSession(req);
        req.session.learner = { id: String(user._id), name, email, pv: passwordTag(user.password) };
        return res.status(201).json({ success: true, name, email });
    } catch (err) {
        console.error('[learn] signup:', err.message);
        return res.status(500).json({ success: false, message: 'Could not create the account. Please try again.' });
    }
});

router.post('/login', async (req, res) => {
    try {
        const email = String((req.body && req.body.email) || '').trim().toLowerCase();
        const password = String((req.body && req.body.password) || '');
        const EcosystemUser = require('../../models/EcosystemUser');
        const user = await EcosystemUser.findOne({ email });
        // One answer for a missing account and a wrong password: this endpoint
        // must not confirm which addresses have accounts.
        const BAD = { success: false, message: 'Email or password is incorrect.' };
        if (!user || !user.isActive) return res.status(401).json(BAD);
        const ok = await bcrypt.compare(password, user.password || '');
        if (!ok) return res.status(401).json(BAD);

        await rotateSession(req);
        req.session.learner = { id: String(user._id), name: user.fullName, email: user.email, pv: passwordTag(user.password) };
        return res.json({ success: true, name: user.fullName, email: user.email });
    } catch (err) {
        console.error('[learn] login:', err.message);
        return res.status(500).json({ success: false, message: 'Could not sign you in. Please try again.' });
    }
});

router.post('/logout', (req, res) => {
    if (req.session) delete req.session.learner;
    res.json({ success: true });
});

router.get('/me', requireLearner(async (req, res, who) => {
    const access = await courseAccessFor(who);
    res.json({
        success: true, name: who.name, email: who.email,
        courseOpen: access.portals.course.granted,
        via: access.portals.course.via,
        feeDue: access.feeDue,
        domain: await chosenDomain(who)
    });
}));

// ── the curriculum ──────────────────────────────────────────────────────────

const LearnProgress = () => require('../../models/LearnProgress');

async function progressFor(who, slug) {
    return LearnProgress().findOneAndUpdate(
        { userId: who.id, domainSlug: slug },
        { $setOnInsert: { topics: [] } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );
}

function topicState(progress, n) {
    return progress.topics.find((t) => t.n === n) || null;
}

/** A topic is open when every earlier one is settled — passed, or closed by an
 *  HR rejection, which by the spec moves the learner along. */
function firstUnsettled(mod, progress) {
    for (const t of mod.topics) {
        const st = topicState(progress, t.n);
        if (!st || (!st.passedAt && !st.closedByHRAt)) return t.n;
    }
    return mod.topics.length + 1;   // everything settled → the final is open
}

/**
 * The one domain this learner is taking.
 *
 * Stored on their account, not inferred from progress rows: a row exists the
 * moment a module screen is opened, so progress cannot tell "mine" from
 * "looked at". Empty string means they have not chosen yet.
 */
async function chosenDomain(who) {
    const EcosystemUser = require('../../models/EcosystemUser');
    const u = await EcosystemUser.findById(who.id).select('learnDomain').lean();
    const slug = (u && u.learnDomain) || '';
    // A domain whose module was withdrawn must not lock them out of the portal.
    return slug && curriculum.getModule(slug) ? slug : '';
}

/**
 * A module a learner can choose: its domain is open to new sign-ups
 * (config/domains.js). A learner who already chose a closed one keeps it, with
 * its exams and certificate, but nobody new starts one.
 */
function offered(mod) {
    return !!mod && SELECTABLE_DOMAIN_NAMES.includes(mod.name);
}

/** The intern's own domain, if this learner is also a Student and it is still
 *  offered. Suggested on the chooser, never forced — the course they bought may
 *  not be their job. */
async function suggestedDomain(who) {
    try {
        const Student = require('../../models/Student');
        const twin = await Student.findOne({ email: String(who.email || '').toLowerCase() })
            .select('domain').lean();
        if (!twin || !twin.domain) return '';
        const slug = curriculum.slugify(twin.domain);
        return offered(curriculum.getModule(slug)) ? slug : '';
    } catch (err) {
        console.error('[learn] suggested domain lookup failed:', err.message);
        return '';
    }
}

/** How much of this module is already behind them. */
function settledCount(p) {
    return p ? p.topics.filter((t) => t.passedAt || t.closedByHRAt).length : 0;
}

/**
 * POST /api/v2/learn/domain  { slug }
 *
 * Choosing, and re-choosing while nothing has been earned yet. Once a topic is
 * passed the choice is fixed: the certificate names a domain, and a portal
 * that let you carry progress into a different one would be issuing it for a
 * course nobody sat.
 */
router.post('/domain', requireLearner(async (req, res, who) => {
    const slug = String((req.body && req.body.slug) || '').trim();
    const mod = curriculum.getModule(slug);
    if (!mod || !mod.ready) return res.status(400).json({ success: false, message: 'Pick a domain from the list.' });

    const current = await chosenDomain(who);
    if (!offered(mod) && mod.slug !== current) {
        return res.status(400).json({ success: false,
            message: mod.name + ' is not open to new learners. Pick a domain from the list.' });
    }
    if (current && current !== slug) {
        const p = await LearnProgress().findOne({ userId: who.id, domainSlug: current }).lean();
        if (settledCount(p) > 0 || (p && p.finalExam && p.finalExam.passedAt)) {
            return res.status(409).json({ success: false,
                message: 'You have already started this domain. Ask HR if you need to switch.' });
        }
    }

    const EcosystemUser = require('../../models/EcosystemUser');
    await EcosystemUser.updateOne({ _id: who.id }, { $set: { learnDomain: slug } });
    res.json({ success: true, slug, name: mod.name });
}));

router.get('/curriculum', requireLearner(async (req, res, who) => {
    const access = await courseAccessFor(who);
    const chosen = await chosenDomain(who);

    const card = async (m) => {
        const p = await LearnProgress().findOne({ userId: who.id, domainSlug: m.slug }).lean();
        return {
            slug: m.slug, name: m.name, shortCode: m.shortCode,
            ready: m.ready, topicCount: m.topics.length,
            settled: settledCount(p),
            finalPassed: !!(p && p.finalExam && p.finalExam.passedAt),
            certificateId: (p && p.certificateId) || null
        };
    };

    /* Chosen: the portal IS that module. The other fourteen are not "locked",
       they are simply not this person's course.
       ?choose=1 asks for the full list again — the "change domain" link — and is
       refused once anything has been earned, same rule as POST /domain. */
    if (chosen && !(req.query && req.query.choose === '1')) {
        const mine = await card(curriculum.getModule(chosen));
        return res.json({
            success: true,
            courseOpen: access.portals.course.granted,
            via: access.portals.course.via,
            feeDue: access.feeDue,
            chosen,
            // Still switchable while nothing has been earned.
            canSwitch: mine.settled === 0 && !mine.finalPassed,
            modules: [mine]
        });
    }

    if (chosen) {
        const p = await LearnProgress().findOne({ userId: who.id, domainSlug: chosen }).lean();
        if (settledCount(p) > 0 || (p && p.finalExam && p.finalExam.passedAt)) {
            return res.status(409).json({ success: false, chosen,
                message: 'You have already started this domain. Ask HR if you need to switch.' });
        }
    }

    res.json({
        success: true,
        courseOpen: access.portals.course.granted,
        via: access.portals.course.via,
        feeDue: access.feeDue,
        chosen: '',
        canSwitch: true,
        // What they are on now, so the chooser opens on it rather than at one end.
        suggested: (offered(curriculum.getModule(chosen)) ? chosen : '') || await suggestedDomain(who),
        // Only the domains open to new sign-ups. A closed one stays with whoever already chose it.
        modules: curriculum.getModules().filter(offered).map((m) => ({
            slug: m.slug, name: m.name, shortCode: m.shortCode,
            ready: m.ready, topicCount: m.topics.length,
            settled: 0, finalPassed: false, certificateId: null
        }))
    });
}));

/**
 * Their module, or nothing. Without this the domain choice would be a filter on
 * a screen — every other module still one typed URL away, which is not what
 * "only their domain" means.
 */
async function requireOwnDomain(who, slug, res) {
    const chosen = await chosenDomain(who);
    if (!chosen) {
        res.status(409).json({ success: false, chooseDomain: true,
            message: 'Choose your domain first.' });
        return false;
    }
    if (chosen !== slug) {
        res.status(403).json({ success: false, chosen,
            message: 'That is not the domain you are enrolled in.' });
        return false;
    }
    return true;
}

router.get('/module/:slug', requireLearner(async (req, res, who) => {
    const mod = curriculum.getModule(req.params.slug);
    if (!mod || !mod.ready) return res.status(404).json({ success: false, message: 'No such module.' });
    if (!await requireOwnDomain(who, mod.slug, res)) return;

    const access = await courseAccessFor(who);
    if (!access.portals.course.granted) {
        return res.status(402).json({ success: false, payRequired: true,
            message: 'The course is not unlocked yet.' });
    }

    const progress = await progressFor(who, mod.slug);
    const open = firstUnsettled(mod, progress);
    const ProctorIncident = require('../../models/ProctorIncident');
    const hold = await ProctorIncident.findOne({ userId: who.id, domainSlug: mod.slug, status: 'pending' })
        .select('topicN createdAt').lean();

    // The final is open: write its paper now, so "Start the final" does not wait on the model.
    if (open > mod.topics.length && !progress.finalExam.passedAt && !progress.finalExam.closedByHRAt
        && !hold && learnExam.ready()) {
        learnExam.preparePaper(paperKey(who, mod.slug, 0), mod, 0, who.id);
    }

    res.json({
        success: true,
        slug: mod.slug, name: mod.name,
        // Titles and states only — module text is fetched per topic, once it is open.
        topics: mod.topics.map((t) => {
            const st = topicState(progress, t.n);
            return {
                n: t.n, title: t.title, difficulty: t.difficulty,
                open: t.n <= open,
                readAt: st && st.readAt, videoDoneAt: st && st.videoDoneAt,
                passedAt: st && st.passedAt, closedByHR: !!(st && st.closedByHRAt),
                attempts: (st && st.attempts) || 0
            };
        }),
        finalOpen: open > mod.topics.length,
        finalPassed: !!progress.finalExam.passedAt,
        finalClosedByHR: !!progress.finalExam.closedByHRAt,
        project: progress.project,
        certificateId: progress.certificateId,
        proctorHold: hold ? { topicN: hold.topicN, since: hold.createdAt } : null
    });
}));

router.get('/module/:slug/topic/:n', requireLearner(async (req, res, who) => {
    const mod = curriculum.getModule(req.params.slug);
    const n = parseInt(req.params.n, 10);
    const topic = mod && mod.topics[n - 1];
    if (!topic) return res.status(404).json({ success: false, message: 'No such topic.' });
    if (!await requireOwnDomain(who, mod.slug, res)) return;

    const access = await courseAccessFor(who);
    if (!access.portals.course.granted) {
        return res.status(402).json({ success: false, payRequired: true, message: 'The course is not unlocked yet.' });
    }
    const progress = await progressFor(who, mod.slug);
    if (n > firstUnsettled(mod, progress)) {
        return res.status(403).json({ success: false, message: 'Finish the earlier topics first — the order is the course.' });
    }

    // Opening the topic IS reading it having begun.
    await LearnProgress().updateOne(
        { _id: progress._id, 'topics.n': { $ne: n } },
        { $push: { topics: { n, readAt: new Date() } } }
    );
    await LearnProgress().updateOne(
        { _id: progress._id, topics: { $elemMatch: { n, readAt: null } } },
        { $set: { 'topics.$.readAt': new Date() } }
    );

    const st = topicState(await progressFor(who, mod.slug), n);
    // The exam is unlocked: write its paper now, so "Start the exam" does not wait on the model.
    if (st && st.videoDoneAt && !st.passedAt && !st.closedByHRAt && learnExam.ready()) {
        learnExam.preparePaper(paperKey(who, mod.slug, n), mod, n, who.id);
    }
    res.json({
        success: true,
        // So the way back can say the module's name rather than its url slug.
        moduleName: mod.name,
        topic: {
            n, title: topic.title, difficulty: topic.difficulty,
            technical: topic.technical, simple: topic.simple,
            // Embed urls only: the page shows the player and nothing that
            // says where the video lives. See curriculum.isAllowedEmbed.
            videos: curriculum.videosFor(mod.slug, n)
        },
        videoDoneAt: st && st.videoDoneAt,
        passedAt: st && st.passedAt,
        closedByHR: !!(st && st.closedByHRAt)
    });
}));

/*
 * The browser attests the video was watched to the end. The server cannot see
 * a screen; what it CAN hold is the claim, the seconds actually played, and
 * the rule that the exam stays shut until this arrives.
 * ponytail: client attestation is the ceiling of web video-watch enforcement —
 * tighten by comparing playedSeconds against the video's real duration if it
 * ever matters enough to store durations.
 */
router.post('/module/:slug/topic/:n/video-done', requireLearner(async (req, res, who) => {
    const mod = curriculum.getModule(req.params.slug);
    const n = parseInt(req.params.n, 10);
    if (!mod || !mod.topics[n - 1]) return res.status(404).json({ success: false });
    if (!await requireOwnDomain(who, mod.slug, res)) return;
    const playedSeconds = Number((req.body && req.body.playedSeconds) || 0);
    if (playedSeconds < 60) {
        return res.status(400).json({ success: false, message: 'Watch the video through before moving on.' });
    }
    const progress = await progressFor(who, mod.slug);
    await LearnProgress().updateOne(
        { _id: progress._id, 'topics.n': n },
        { $set: { 'topics.$.videoDoneAt': new Date() } }
    );
    res.json({ success: true });
}));

// ── exams ───────────────────────────────────────────────────────────────────

const Attempt = () => require('../../models/LearnExamAttempt');

/** The one live attempt for (user, domain, topic), if any. */
async function liveAttempt(who, slug, topicN) {
    return Attempt().findOne({
        userId: who.id, domainSlug: slug, topicN,
        submittedAt: null, voidedAt: null,
        deadlineAt: { $gt: new Date() }
    });
}

/** Whose paper, for which exam. topicN 0 is the final. */
const paperKey = (who, slug, topicN) => String(who.id) + ':' + slug + ':' + topicN;

function clientQuestions(attempt) {
    return attempt.questions.map((q, i) => ({
        i, kind: q.kind, prompt: q.prompt,
        options: q.kind === 'mcq' ? q.options : undefined
    }));
}

/**
 * Today's papers, or today's markings, are used up (the examiner's daily
 * allowance, services/learnExam.js). Nothing is wrong and nothing is lost:
 * the learner is told so, and when it opens again.
 */
function refuseForToday(res, err) {
    return res.status(429).json({ success: false, reason: 'daily-limit', resetsAt: err.resetsAt,
        message: err.limit === 'paper'
            ? `That is all the exam papers one learner can be set in a day (${err.allowance}). Nothing is lost: your progress is saved, and you can sit the exam again tomorrow, from midnight India time.`
            : `That is all the marking one learner can have in a day (${err.allowance} papers), so this paper cannot be marked now. It is not counted as a fail: sit the exam again tomorrow, from midnight India time.` });
}

router.post('/exam/start', requireLearner(async (req, res, who) => {
    const slug = String((req.body && req.body.slug) || '');
    const topicN = parseInt((req.body && req.body.topicN), 10);
    const mod = curriculum.getModule(slug);
    if (!mod || Number.isNaN(topicN) || topicN < 0 || topicN > mod.topics.length) {
        return res.status(400).json({ success: false, message: 'Unknown exam.' });
    }
    if (!await requireOwnDomain(who, mod.slug, res)) return;
    const isFinal = topicN === 0;

    const access = await courseAccessFor(who);
    if (!access.portals.course.granted) {
        return res.status(402).json({ success: false, payRequired: true, message: 'The course is not unlocked yet.' });
    }

    const progress = await progressFor(who, slug);

    // The gate for THIS exam.
    if (isFinal) {
        if (firstUnsettled(mod, progress) <= mod.topics.length) {
            return res.status(403).json({ success: false, message: 'The final opens when every topic is settled.' });
        }
        if (progress.finalExam.passedAt) return res.status(409).json({ success: false, message: 'Already passed.' });
        if (progress.finalExam.closedByHRAt) return res.status(403).json({ success: false, message: 'This exam was closed by HR.' });
    } else {
        const st = topicState(progress, topicN);
        if (!st || !st.videoDoneAt) {
            return res.status(403).json({ success: false, message: 'The exam opens after the video.' });
        }
        if (st.passedAt) return res.status(409).json({ success: false, message: 'Already passed.' });
        if (st.closedByHRAt) return res.status(403).json({ success: false, message: 'This topic\'s exam was closed by HR. Carry on to the next topic.' });
    }

    // A pending proctor incident locks every exam in the domain until HR decides.
    const ProctorIncident = require('../../models/ProctorIncident');
    const hold = await ProctorIncident.findOne({ userId: who.id, domainSlug: slug, status: 'pending' }).lean();
    if (hold) {
        return res.status(423).json({ success: false, proctorHold: true,
            message: 'Your exams are on hold while HR reviews the proctoring warnings.' });
    }

    // Resume the live attempt rather than burning a fresh paper on a reload.
    const existing = await liveAttempt(who, slug, topicN);
    if (existing) {
        return res.json({ success: true, attemptId: String(existing._id),
            deadlineAt: existing.deadlineAt, warningCount: existing.warningCount,
            questions: clientQuestions(existing), resumed: true });
    }

    if (!learnExam.ready()) {
        // The learner gets a sentence; the log gets the reason, which names an
        // environment variable and is nobody else's business.
        console.error('[learn] examiner unavailable:', learnExam.diagnose().detail);
        return res.status(503).json({ success: false, reason: 'examiner-offline',
            message: 'The examiner is offline just now. Try again in a few minutes.' });
    }

    // Usually written already, while the learner was on the topic page; see
    // preparePaper in services/learnExam.js. Either way it is used once, and
    // a paper written for this learner counts against their day.
    let paper = null;
    try {
        paper = await learnExam.takePaper(paperKey(who, mod.slug, topicN), mod, topicN, who.id);
    } catch (err) {
        if (err.limit) return refuseForToday(res, err);
        console.error('[learn] paper generation failed:', err.message);
    }
    if (!paper) {
        return res.status(503).json({ success: false, reason: 'paper-failed',
            message: 'Could not set the paper just now. Please try again in a minute — nothing has been counted against you.' });
    }

    const minutes = isFinal ? learnExam.FINAL_MINUTES : learnExam.TOPIC_MINUTES;
    const attempt = await Attempt().create({
        userId: who.id, domainSlug: slug, topicN,
        questions: paper,
        deadlineAt: new Date(Date.now() + minutes * 60 * 1000)
    });

    const bump = isFinal
        ? { $inc: { 'finalExam.attempts': 1 } }
        : { $inc: { 'topics.$[t].attempts': 1 } };
    await LearnProgress().updateOne({ _id: progress._id }, bump,
        isFinal ? {} : { arrayFilters: [{ 't.n': topicN }] });

    res.status(201).json({ success: true, attemptId: String(attempt._id),
        deadlineAt: attempt.deadlineAt, warningCount: 0,
        minutes, questions: clientQuestions(attempt) });
}));

/*
 * The proctor saw something — no face, a second face, the tab hidden. Three of
 * these void the attempt and put the learner's exams in this domain on hold
 * until an HR decision, with the notice going to HR the moment it happens.
 */
router.post('/exam/:id/warning', requireLearner(async (req, res, who) => {
    const attempt = await Attempt().findById(req.params.id);
    if (!attempt || String(attempt.userId) !== String(who.id)) {
        return res.status(404).json({ success: false });
    }
    if (attempt.submittedAt || attempt.voidedAt) return res.json({ success: true, over: true });

    const reason = String((req.body && req.body.reason) || 'proctor event').slice(0, 140);
    attempt.warningCount += 1;
    const crossed = attempt.warningCount >= WARN_LIMIT;
    if (crossed) attempt.voidedAt = new Date();
    await attempt.save();

    if (!crossed) {
        return res.json({ success: true, warningCount: attempt.warningCount,
            remaining: WARN_LIMIT - attempt.warningCount });
    }

    const ProctorIncident = require('../../models/ProctorIncident');
    const incident = await ProctorIncident.create({
        userId: who.id, learnerName: who.name, learnerEmail: who.email,
        domainSlug: attempt.domainSlug, topicN: attempt.topicN, attemptId: attempt._id,
        warnings: [{ at: new Date(), reason }]
    });

    // Tell HR, in the portal and by mail — the same way the fee-deferral queue
    // does, through the one helper that owns both halves and swallows neither.
    // bodyHtml is HTML as given, and the name is whatever the learner typed at
    // sign-up, so every value in it is escaped.
    const { escapeHtml } = require('../../utils/escapeHtml');
    await require('../../services/hrAlert').alertHR({
        title: 'Proctoring limit crossed — decision needed',
        message: `${who.name} (${who.email}) crossed ${WARN_LIMIT} camera warnings in the ${attempt.domainSlug} exam. Approve a retake or close the topic.`,
        link: '/hr-proctor.html',
        data: { incidentId: String(incident._id) },
        subject: `[TEN] Proctoring review needed — ${who.name}`,
        bodyHtml: `<p>${escapeHtml(who.name)} (${escapeHtml(who.email)}) crossed ${WARN_LIMIT} camera warnings during the <b>${escapeHtml(attempt.domainSlug)}</b> exam (topic ${escapeHtml(attempt.topicN || 'final')}). Their exams are on hold until a decision.</p>`,
        ctaLabel: 'Open the review queue'
    });

    res.json({ success: true, warningCount: attempt.warningCount, voided: true,
        message: 'Three warnings — this attempt is void and HR has been asked to review.' });
}));

/** Their marked paper: what the first submit returns, and any repeat of it. */
function resultBody(attempt) {
    const written = attempt.questions.filter((q) => q.kind === 'written');
    const mcq = attempt.questions.filter((q) => q.kind === 'mcq');
    return {
        success: true, passed: attempt.passed,
        writtenScore: attempt.writtenScore, writtenTotal: written.length,
        mcqScore: attempt.mcqScore, mcqTotal: mcq.length,
        // Their paper back, marked — feedback per written answer, right answers NOT
        // revealed for MCQs, because the retake draws from the same well.
        review: attempt.questions.map((q) => ({
            kind: q.kind, prompt: q.prompt, given: q.givenAnswer,
            correct: q.correct, feedback: q.feedback || undefined
        }))
    };
}

/** Grade, save, and open the next step. Resolves to the result body. */
async function markAttempt(attempt, answers, who) {
    const mod = curriculum.getModule(attempt.domainSlug);

    const writtenIdx = [], writtenPairs = [];
    attempt.questions.forEach((q, i) => {
        q.givenAnswer = answers[i] === undefined ? null : answers[i];
        if (q.kind === 'mcq') {
            q.correct = Number(q.givenAnswer) === q.answerIndex;
        } else {
            writtenIdx.push(i);
            writtenPairs.push({ prompt: q.prompt, answer: q.givenAnswer });
        }
    });

    const verdicts = await learnExam.gradeWritten(mod, attempt.topicN, writtenPairs, who.id);
    verdicts.forEach((v, k) => {
        const q = attempt.questions[writtenIdx[k]];
        q.correct = v.correct;
        q.feedback = v.feedback;
    });

    const written = attempt.questions.filter((q) => q.kind === 'written');
    const mcq = attempt.questions.filter((q) => q.kind === 'mcq');
    attempt.writtenScore = written.filter((q) => q.correct).length;
    attempt.mcqScore = mcq.filter((q) => q.correct).length;
    attempt.passed = attempt.writtenScore >= written.length * learnExam.PASS_WRITTEN
                  && attempt.mcqScore >= mcq.length * learnExam.PASS_MCQ;
    attempt.submittedAt = new Date();
    await attempt.save();

    if (attempt.passed) {
        const progress = await progressFor(who, attempt.domainSlug);
        if (attempt.topicN === 0) {
            await LearnProgress().updateOne({ _id: progress._id },
                { $set: { 'finalExam.passedAt': new Date() } });
        } else {
            await LearnProgress().updateOne({ _id: progress._id, 'topics.n': attempt.topicN },
                { $set: { 'topics.$.passedAt': new Date() } });
        }
    }
    return resultBody(attempt);
}

/*
 * Marking in progress, by attempt id. Marking waits on the model, which under
 * load can outlast the proxy in front of this server; the learner then sees an
 * error while the marking carries on here. Their second press of Submit joins
 * that marking instead of starting another, and once it is saved a repeat
 * submit returns the same result rather than "Already submitted".
 * ponytail: in-process, like the prepared papers; pm2 runs one instance.
 */
const marking = new Map();

router.post('/exam/:id/submit', requireLearner(async (req, res, who) => {
    const attempt = await Attempt().findById(req.params.id);
    if (!attempt || String(attempt.userId) !== String(who.id)) {
        return res.status(404).json({ success: false });
    }
    if (attempt.voidedAt) return res.status(423).json({ success: false, message: 'This attempt was voided by proctoring.' });
    if (attempt.submittedAt) return res.json(resultBody(attempt));

    const id = String(attempt._id);
    if (!marking.has(id)) {
        // The server's clock decides, with one minute of grace for the wire.
        if (Date.now() > attempt.deadlineAt.getTime() + 60 * 1000) {
            return res.status(410).json({ success: false, message: 'Time was up before this arrived.' });
        }
        const job = markAttempt(attempt, (req.body && req.body.answers) || {}, who);
        marking.set(id, job);
        job.catch(() => {}).then(() => marking.delete(id));
    }

    let result;
    try {
        result = await marking.get(id);
    } catch (err) {
        if (err.limit) return refuseForToday(res, err);
        console.error('[learn] grading failed:', err.message);
        // The paper is kept, nothing is lost, and the learner is not failed by
        // an outage — they are told to submit again in a moment.
        return res.status(503).json({ success: false, retryable: true,
            message: 'The marker is busy — your answers are safe, submit again in a moment.' });
    }
    res.json(result);
}));

/**
 * GET /api/v2/learn/hr/examiner
 *
 * Is the examiner actually working? "The exam is broken" and "no key on this
 * box" look identical from the outside, and the only way anybody found out was
 * a learner reporting it. This makes one real call and says which it is.
 */
router.get('/hr/examiner', requireHR(async (req, res) => {
    const live = String((req.query && req.query.live) || '') === '1';
    const result = live ? await learnExam.selfTest() : learnExam.diagnose();
    res.json({ success: true, ...result });
}));

// ── the HR review queue ─────────────────────────────────────────────────────

router.get('/hr/incidents', requireHR(async (req, res) => {
    const ProctorIncident = require('../../models/ProctorIncident');
    const incidents = await ProctorIncident.find({}).sort({ status: 1, createdAt: -1 }).limit(200).lean();
    res.json({ success: true, incidents });
}));

router.post('/hr/incidents/:id/decide', requireHR(async (req, res) => {
    const action = String((req.body && req.body.action) || '');
    const note = String((req.body && req.body.note) || '').slice(0, 2000);
    const mailStudent = !!(req.body && req.body.mailStudent);
    if (action !== 'approve' && action !== 'reject') {
        return res.status(400).json({ success: false, message: 'approve or reject.' });
    }

    const ProctorIncident = require('../../models/ProctorIncident');
    const incident = await ProctorIncident.findById(req.params.id);
    if (!incident) return res.status(404).json({ success: false });
    if (incident.status !== 'pending') {
        return res.status(409).json({ success: false, message: 'Already decided.' });
    }

    incident.status = action === 'approve' ? 'approved' : 'rejected';
    incident.hrNote = note;
    incident.decidedBy = (req.session.hr && (req.session.hr.name || req.session.hr.username))
        || (req.session.adminUser && req.session.adminUser.username) || 'HR';
    incident.decidedAt = new Date();
    await incident.save();

    // Reject: that exam is closed for good, and the learner moves on — the
    // sequence gate treats a closed topic as settled.
    if (action === 'reject') {
        const progress = await LearnProgress().findOne({ userId: incident.userId, domainSlug: incident.domainSlug });
        if (progress) {
            if (incident.topicN === 0) {
                await LearnProgress().updateOne({ _id: progress._id },
                    { $set: { 'finalExam.closedByHRAt': new Date() } });
            } else {
                await LearnProgress().updateOne({ _id: progress._id, 'topics.n': incident.topicN },
                    { $set: { 'topics.$.closedByHRAt': new Date() } });
            }
        }
    }

    if (mailStudent && incident.learnerEmail) {
        try {
            const { createEmailTransporter, mailerReady, renderEmail, EMAIL_FROM, PORTAL_URL } = require('../../utils/mailer');
            const { escapeHtml } = require('../../utils/escapeHtml');
            if (mailerReady()) {
                await createEmailTransporter().sendMail({
                    from: EMAIL_FROM, to: incident.learnerEmail,
                    subject: action === 'approve'
                        ? 'Your TEN exam is unlocked again'
                        : 'About your TEN exam proctoring review',
                    html: renderEmail({
                        heading: action === 'approve' ? 'You can sit the exam again' : 'Proctoring review decision',
                        name: incident.learnerName,
                        bodyHtml: `<p>${action === 'approve'
                            ? 'HR reviewed the camera warnings from your exam and has unlocked a retake. Set up in a quiet spot, keep your face in frame, and take it again when ready.'
                            : 'HR reviewed the camera warnings from your exam and has closed that topic\'s exam. Your course continues from the next topic.'}</p>`
                            + (note ? `<p style="margin-top:10px;"><b>From HR:</b> ${escapeHtml(note)}</p>` : ''),
                        cta: { label: 'Back to my course', url: PORTAL_URL + '/learn' },
                        footerWhy: 'You are receiving this about your TEN LLM portal exam.'
                    })
                });
            }
        } catch (err) { console.error('[learn] decision mail failed:', err.message); }
    }

    res.json({ success: true, status: incident.status });
}));

// ── the project and the certificate ─────────────────────────────────────────

router.post('/module/:slug/project', requireLearner(async (req, res, who) => {
    const url = String((req.body && req.body.url) || '').trim();
    const note = String((req.body && req.body.note) || '').slice(0, 2000);
    const skip = !!(req.body && req.body.skip);
    if (!skip && !/^https?:\/\/.+\..+/.test(url)) {
        return res.status(400).json({ success: false, message: 'Give a link to the project, or choose to skip it.' });
    }
    if (!await requireOwnDomain(who, String(req.params.slug), res)) return;
    const progress = await progressFor(who, req.params.slug);
    await LearnProgress().updateOne({ _id: progress._id }, {
        $set: skip ? { 'project.skippedAt': new Date() }
                   : { 'project.url': url, 'project.note': note, 'project.doneAt': new Date(), 'project.skippedAt': null }
    });
    res.json({ success: true, skipped: skip });
}));

/**
 * The certificate. Earning it needs every topic settled, the final passed and
 * the project done or skipped. RELEASING it additionally needs the fee to not
 * be outstanding: a pay-after-completion learner has reached exactly the
 * moment they promised to pay.
 */
router.get('/module/:slug/certificate', requireLearner(async (req, res, who) => {
    const mod = curriculum.getModule(req.params.slug);
    if (!mod) return res.status(404).json({ success: false });
    if (!await requireOwnDomain(who, mod.slug, res)) return;
    const progress = await progressFor(who, mod.slug);

    const allSettled = firstUnsettled(mod, progress) > mod.topics.length;
    const projectDone = !!(progress.project.doneAt || progress.project.skippedAt);
    if (!allSettled || !progress.finalExam.passedAt || !projectDone) {
        return res.status(403).json({ success: false,
            message: 'The certificate opens when every topic is settled, the final is passed and the project is done or skipped.' });
    }

    const access = await courseAccessFor(who);
    if (access.feeDue) {
        return res.status(402).json({ success: false, feeDue: access.feeDue,
            message: `You chose to pay after completion — this is completion. Settle ₹${access.feeDue.amount} and the certificate downloads immediately.` });
    }
    if (!access.portals.course.granted) {
        return res.status(402).json({ success: false, payRequired: true, message: 'The course fee is not settled.' });
    }

    if (!progress.certificateId) {
        progress.certificateId = 'TEN-LLM-' + mod.shortCode + '-' + String(progress._id).slice(-6).toUpperCase()
            + '-' + Date.now().toString(36).toUpperCase();
        progress.certIssuedAt = new Date();
        await progress.save();
    }

    // One page, one certificate, straight to the response, in the design all
    // TEN certificates share (services/v2/certificateDesign.js): what was
    // studied and passed, and a QR code to the public verify route below.
    const PDFDocument = require('pdfkit');
    const design = require('../../services/v2/certificateDesign');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="TEN-${mod.shortCode}-certificate.pdf"`);
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
    try { require('../../services/v2/pdfHelpers').registerFonts(doc); } catch (_) { /* standard fonts */ }
    doc.pipe(res);
    const base = (process.env.PORTAL_URL || 'https://virtualinternships.entrepreneurshipnetwork.net').replace(/\/$/, '');
    await design.drawCourseCertificate(doc, { name: who.name, course: mod, certificateId: progress.certificateId,
        issuedAt: progress.certIssuedAt, verifyUrl: `${base}/api/v2/learn/verify/${progress.certificateId}` });
    doc.end();
}));

/** Public: anyone holding a certificate id can check it is real. */
router.get('/verify/:certId', async (req, res) => {
    try {
        const progress = await LearnProgress().findOne({ certificateId: req.params.certId })
            .populate('userId', 'fullName email').lean();
        if (!progress) return res.status(404).json({ success: false, valid: false });
        const mod = curriculum.getModule(progress.domainSlug);
        res.json({ success: true, valid: true,
            name: progress.userId && progress.userId.fullName,
            course: mod ? mod.name : progress.domainSlug,
            issuedAt: progress.certIssuedAt });
    } catch (err) {
        res.status(500).json({ success: false });
    }
});

module.exports = router;

'use strict';

/**
 * The AI pre-check of a task submission.
 *
 * Before a coordinator opens a submission, the portal checks:
 *   - that the link opens for someone who is not signed in;
 *   - for a GitHub link, that the repository is public (and not empty);
 *   - that the screenshot is attached;
 *   - and, with Gemini (free tier), whether the work matches the task,
 *     with a draft of the feedback.
 * The result is stored on the submission as `aiCheck`. The coordinator sees it
 * on the card, with the draft already in the feedback box, so approving is one
 * click. Nothing here approves or rejects: that is the coordinator, or for the
 * clear cases the AI Coordinator's review in services/aiCoordinatorJobs.js,
 * both through the same path, because certificates depend on it.
 *
 * This replaces the old step that wrote Gemini's text straight into `feedback`,
 * where the student saw it as "COORDINATOR FEEDBACK" before any coordinator had
 * looked, and which never opened the link.
 */

const net = require('net');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const gemini = require('../utils/gemini');
const { httpFetch } = require('./v2/httpFetch');
const { istDateKey } = require('../utils/dateKey');

const ROOT = path.join(__dirname, '..');
const UA = 'Mozilla/5.0 (compatible; TEN-portal-link-check)';

// ── Opening a link safely ────────────────────────────────────────────────

// isPublicAddress and guardedLookup: see utils/publicAddress.js (shared with the job agent).
const { isPublicAddress, guardedLookup } = require('../utils/publicAddress');

/** Each one is read after "The link does not open: it …". */
const WHY = {
    EBLOCKED: 'points inside a private network',
    ENOTFOUND: 'points to an address that does not exist',
    EAI_AGAIN: 'points to an address that does not exist',
    ECONNREFUSED: 'was refused by the site',
    ECONNRESET: 'was cut off by the site',
    ETIMEDOUT: 'got no answer from the site in time',
    CERT_HAS_EXPIRED: 'is on a site whose certificate has expired'
};

/**
 * One request: the status and the redirect target, never the body.
 * `lookup` and `anyPort` exist for the tests, which run a server on localhost.
 */
function requestOnce(url, { timeoutMs = 8000, lookup = guardedLookup, anyPort = false } = {}) {
    return new Promise((resolve) => {
        let u;
        try { u = new URL(url); } catch (_) { return resolve({ error: 'is not a web address' }); }
        if (!/^https?:$/.test(u.protocol)) return resolve({ error: 'is not a web address' });
        if (!anyPort && u.port && u.port !== '80' && u.port !== '443') return resolve({ error: 'uses an unusual port' });
        const host = u.hostname.replace(/^\[|\]$/g, '');
        if (net.isIP(host) && !isPublicAddress(host)) return resolve({ error: WHY.EBLOCKED });

        let settled = false;
        const done = (r) => { if (!settled) { settled = true; resolve(r); } };
        const req = (u.protocol === 'https:' ? https : http).request(u, {
            method: 'GET', lookup, timeout: timeoutMs,
            headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*' }
        }, (res) => {
            done({ status: res.statusCode, location: res.headers.location || '' });
            res.destroy();   // only the status matters; do not download the page
        });
        req.on('timeout', () => req.destroy(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })));
        req.on('error', (err) => done({ error: WHY[err.code] || 'could not be opened (' + (err.code || err.message) + ')', code: err.code }));
        req.end();
    });
}

/** "github.com/me/repo" is how people type it: give it a scheme. */
function normalizeUrl(raw) {
    const s = String(raw || '').trim().split(/\s+/)[0] || '';
    if (!s) return '';
    return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s;
}

/** The first web address in some text, or a bare "mysite.netlify.app". */
function firstUrl(...texts) {
    for (const t of texts) {
        const m = String(t || '').match(/\b(?:https?:\/\/|www\.|github\.com\/|drive\.google\.com\/)[^\s<>"')]+/i);
        if (m) return normalizeUrl(m[0].replace(/[.,;:!?]+$/, ''));
    }
    const bare = String(texts[0] || '').trim();
    return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(bare) ? normalizeUrl(bare) : '';
}

/**
 * Does the link open for someone who is not signed in?
 * verdict: opens | login | broken | down | unknown | missing
 */
/** A sign-in page: where a link that is not shared publicly sends a visitor. */
function isSignIn(url) {
    try {
        const u = new URL(url);
        return /(^|\.)accounts\.google\.com$/i.test(u.hostname) || /\/(ServiceLogin|signin|login)\b/i.test(u.pathname);
    } catch (_) {
        return false;
    }
}

async function checkLink(raw, opts = {}) {
    let url = normalizeUrl(raw);
    if (!url) return { verdict: 'missing' };
    for (let hop = 0; hop < 5; hop += 1) {
        const r = await requestOnce(url, opts);
        if (r.error) return { url, verdict: r.code === 'ETIMEDOUT' ? 'unknown' : 'broken', error: r.error };
        if (r.status >= 300 && r.status < 400 && r.location) {
            try { url = new URL(r.location, url).toString(); } catch (_) { return { url, verdict: 'broken', error: 'redirects to a bad address' }; }
            // No need to open the sign-in page itself: being sent there is the answer.
            if (isSignIn(url)) return { url, verdict: 'login', status: r.status };
            continue;
        }
        if (isSignIn(url)) return { url, verdict: 'login', status: r.status };
        if (r.status >= 200 && r.status < 300) return { url, verdict: 'opens', status: r.status };
        if (r.status === 401 || r.status === 403) return { url, verdict: 'login', status: r.status };
        if (r.status === 404 || r.status === 410) return { url, verdict: 'broken', status: r.status, error: 'is not there (' + r.status + ')' };
        if (r.status >= 500) return { url, verdict: 'down', status: r.status };
        return { url, verdict: 'unknown', status: r.status };   // 429, LinkedIn's 999 and the like
    }
    return { url, verdict: 'broken', error: 'redirects too many times' };
}

// ── GitHub ───────────────────────────────────────────────────────────────

function parseGitHub(url) {
    try {
        const u = new URL(normalizeUrl(url));
        if (!/^(www\.)?github\.com$/i.test(u.hostname)) return null;
        const [owner, repo, kind, , ...rest] = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        if (!owner) return null;
        if (!repo) return { owner };
        const out = { owner, repo: repo.replace(/\.git$/i, '') };
        // ".../tree/main/task-3": one folder of a repository that holds every task.
        if ((kind === 'tree' || kind === 'blob') && rest.length) out.path = rest.join('/');
        return out;
    } catch (_) {
        return null;
    }
}

let tokenRefused = false;
/** A GITHUB_TOKEN GitHub accepts: 5,000 lookups an hour instead of 60. */
const githubTokenWorks = () => !!process.env.GITHUB_TOKEN && !tokenRefused;
const githubHeaders = () => Object.assign(
    { 'User-Agent': 'TEN-portal', Accept: 'application/vnd.github+json' },
    process.env.GITHUB_TOKEN && !tokenRefused ? { Authorization: 'Bearer ' + process.env.GITHUB_TOKEN } : {}
);

/**
 * What git itself says about a repository, the way `git clone` asks. This is
 * not GitHub's API, so its hourly limit does not apply: it is how a
 * repository is still checked when the API refuses.
 *   { public: true, empty, branch }  anyone can clone it
 *   { public: false }                GitHub asked for a sign-in: private, or not there
 *   null                             no clear answer
 */
async function gitRefs({ owner, repo }) {
    try {
        const r = await httpFetch(`https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}.git/info/refs?service=git-upload-pack`,
            { headers: { 'User-Agent': 'git/2.40.0' }, timeoutMs: 8000 });
        if (r.status === 401 || r.status === 404) return { public: false };
        if (!r.ok) return null;
        const body = String(await r.text());
        const branch = (body.match(/symref=HEAD:refs\/heads\/([^\s\0]+)/) || [])[1] || 'main';
        // A repository with no commits lists no branch: only "capabilities^{}".
        return { public: true, empty: !/refs\/heads\//.test(body.replace(/symref=HEAD:refs\/heads\/\S+/, '')), branch };
    } catch (_) {
        return null;
    }
}

/** When the API could not answer: git's answer, or "not checked". */
async function withoutApi(gh, why) {
    const g = await gitRefs(gh);
    if (!g) return { unknown: why };
    if (!g.public) return { public: false };
    return { public: true, fullName: `${gh.owner}/${gh.repo}`, description: '', language: '', branch: g.branch, pushedAt: null,
        empty: g.empty, files: [], readme: '', ...(g.empty ? {} : { filesUnread: true }) };
}

/**
 * The repository as an anonymous visitor sees it. With a GITHUB_TOKEN GitHub
 * accepts, its API allows 5,000 lookups an hour; without one, 60 (two per
 * check). When the API refuses or fails, git itself is asked (gitRefs), so a
 * public repository is never reported as private, empty or unopened because
 * of a limit.
 */
async function githubRepo(gh) {
    const { owner, repo } = gh;
    const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    try {
        let res = await httpFetch(base, { headers: githubHeaders(), timeoutMs: 8000 });
        // An expired or wrong GITHUB_TOKEN makes GitHub refuse everything (401),
        // public repositories included. Asking anonymously still works.
        if (res.status === 401 && process.env.GITHUB_TOKEN && !tokenRefused) {
            tokenRefused = true;
            console.warn('[pre-check] GitHub refused GITHUB_TOKEN; checking repositories without it. Replace GITHUB_TOKEN in .env.');
            res = await httpFetch(base, { headers: githubHeaders(), timeoutMs: 8000 });
        }
        // A 404 from the API is checked with git before anyone is told "private".
        if (res.status === 404) return withoutApi(gh, 'GitHub did not say whether the repository is public');
        if (res.status === 403 || res.status === 429) return withoutApi(gh, 'GitHub\'s hourly limit was reached');
        if (!res.ok) return withoutApi(gh, 'GitHub answered ' + res.status);
        const j = await res.json();
        // The server's token can read repositories a visitor cannot. One that is
        // not public is answered as a missing one is: nothing of it is kept,
        // not even its name, which the student read back on their own
        // submission (a renamed repository's new name, too) and which told a
        // private repository from one that does not exist.
        if (j.private !== false || (j.visibility && j.visibility !== 'public')) return { public: false, description: '', language: '', files: [], readme: '' };
        const out = {
            public: !j.private, fullName: j.full_name || `${owner}/${repo}`, description: String(j.description || '').slice(0, 300),
            language: j.language || '', branch: j.default_branch || 'main', pushedAt: j.pushed_at || null,
            empty: false, files: [], readme: ''
        };
        // Every file, not only the top folder: work is often in a subfolder
        // ("task-3/index.html"), and a top folder of folders is not "no code".
        // GitHub's `size` is worked out some time after a push, so it is not
        // used. A tree GitHub answers 404 or 409 for is a repository with no
        // commits; a tree that could not be read (the hourly limit, a timeout)
        // says nothing about the work, and is never read as "no files".
        const [tree, readme] = await Promise.all([
            httpFetch(`${base}/git/trees/${encodeURIComponent(out.branch)}?recursive=1`, { headers: githubHeaders(), timeoutMs: 8000 })
                .then(async (r) => (r.ok ? r.json() : { status: r.status })).catch(() => ({ status: 0 })),
            httpFetch(`https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(out.branch)}/README.md`,
                { headers: { 'User-Agent': 'TEN-portal' }, timeoutMs: 8000 })
                .then((r) => (r.ok ? r.text() : '')).catch(() => '')
        ]);
        if (tree && Array.isArray(tree.tree)) {
            const files = tree.tree.filter((f) => f.type === 'blob').map((f) => f.path);
            out.empty = files.length === 0;
            // The folder the link points at first, then the rest.
            const inFolder = gh.path ? files.filter((f) => f === gh.path || f.startsWith(gh.path + '/')) : [];
            out.files = [...inFolder, ...files.filter((f) => !inFolder.includes(f))].slice(0, 60);
            if (gh.path) out.folder = gh.path;
        } else if (tree && (tree.status === 404 || tree.status === 409)) {
            out.empty = true;
        } else {
            out.filesUnread = true;
        }
        out.readme = String(readme || '').slice(0, 2500);
        return out;
    } catch (err) {
        return withoutApi(gh, 'GitHub could not be reached');
    }
}

// ── Putting it together ──────────────────────────────────────────────────

const scrub = (s) => require('./aiCoordinator').scrub(s);

const SCHEMA = {
    type: gemini.Type.OBJECT,
    properties: {
        match: { type: gemini.Type.STRING },
        reason: { type: gemini.Type.STRING },
        draft: { type: gemini.Type.STRING },
        decision: { type: gemini.Type.STRING }
    },
    required: ['match', 'draft', 'decision']
};
/** The same answer in the JSON Schema form Claude's structured output takes. */
const CLAUDE_SCHEMA = {
    type: 'object',
    properties: {
        match: { type: 'string', enum: ['yes', 'partly', 'no', 'unclear'] },
        reason: { type: 'string' },
        draft: { type: 'string' },
        decision: { type: 'string', enum: ['approve', 'changes'] }
    },
    required: ['match', 'reason', 'draft', 'decision'],
    additionalProperties: false
};

function linkLine(link) {
    return ({
        opens: 'opens for anyone',
        login: 'asks the reader to sign in, so it is not shared publicly',
        broken: 'does not open: it ' + (link.error || 'failed'),
        down: 'the site was not working when checked',
        unknown: 'could not be checked automatically',
        missing: 'no link was given'
    })[link.verdict] || 'not checked';
}

/** What a coordinator must not miss, in plain words. Also what the student is told. */
function problemsOf({ link, github, repo, screenshot }) {
    const out = [];
    if (link.verdict === 'missing') out.push('There is no link to the work.');
    if (link.verdict === 'broken') out.push(`The link does not open: it ${link.error || 'failed'}.`);
    if (link.verdict === 'login') out.push('The link asks for a sign-in, so reviewers cannot open it. Share it with "Anyone with the link".');
    if (github && !github.repo) out.push('The GitHub link is a profile, not a repository. Link the repository itself.');
    if (repo && repo.public === false) out.push('The GitHub repository is private or does not exist. Make it public.');
    if (repo && repo.empty) out.push('The GitHub repository is empty.');
    if (screenshot.expected && !screenshot.present) out.push('No screenshot is attached.');
    return out;
}

function draftWithoutAi(task, problems) {
    return problems.length
        ? `Thanks for submitting "${task}". Before it can be approved: ${problems.join(' ')} Please fix this and submit it again.`
        : `Thanks for submitting "${task}". The link opens and everything needed is attached.`;
}

/*
 * The AI's text goes to the intern as the review itself, and nothing follows
 * it. A model that writes as a coordinator promises the next step a person
 * would take ("I'll go through your GitHub link and message you"); interns
 * then waited for a message that never came. The prompt forbids it, and any
 * sentence that still promises a later check or message is removed here.
 */
const LATER = new RegExp([
    // I'll / we will / I am going to … check, review, get back, message …
    "\\b(?:i|we)\\s*(?:'ll|’ll| will| shall|'m going to|’m going to| am going to|'re going to|’re going to| are going to)\\s+(?:\\w+\\s+){0,3}?" +
        '(?:check|review|look|verify|test|go through|get back|message|reach out|contact|let you know|update|notify|inform|follow up|send|confirm|share)\\b',
    // I'm checking / we are reviewing it now
    "\\b(?:i|we)\\s*(?:'m|’m| am| are|'re|’re)\\s+(?:now\\s+)?(?:checking|reviewing|looking|going through|verifying)\\b",
    '\\bfrom (?:my|our) (?:side|end)\\b',
    '\\bget back to you\\b',
    '\\b(?:stay tuned|keep you (?:posted|updated))\\b',
    '\\b(?:will|shall) be (?:reviewed|checked|verified|looked at|evaluated|notified)\\b',
    "\\byou(?:'ll|’ll| will) (?:hear|receive|get) (?:from|a message|an update|an email|feedback)\\b"
].join('|'), 'i');

/** The draft without its promises; '' when nothing else is left. A sentence ends at . ! or ? before a space, so index.html stays whole. */
function withoutPromises(text) {
    const sentences = String(text || '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?]["')\]]*) /);
    return sentences.filter((s) => s && !LATER.test(s)).join(' ');
}

/**
 * Check a submission and store the result. Never throws.
 * @param {string} id the Submission _id
 * @param {{screenshotExpected?: boolean, notify?: boolean, review?: boolean}} [opts]
 *        notify: tell the student about a problem (the first check only, not a
 *        coordinator's re-check); review: a student's hand-in or resubmission,
 *        which the AI Coordinator then decides right away when it is a clear case
 *        (services/aiCoordinatorJobs.js), so the status follows the student's fix
 * @returns {Promise<object|null>} the aiCheck stored, or null
 */
async function run(id, { screenshotExpected = true, notify = true, review = false } = {}) {
    let release = null;
    try {
        if (/^(off|false|0|no)$/i.test(String(process.env.AI_COORDINATOR || 'on').trim())) return null;
        const Submission = mongoose.model('Submission');
        const sub = await Submission.findById(id).lean();
        if (!sub || sub.reviewedOnce) return null;

        const url = firstUrl(sub.githubLink, sub.note);
        const github = url ? parseGitHub(url) : null;
        // Through module.exports, so a test can stand in for the network.
        // A GitHub repository is checked through GitHub itself (githubRepo), not by
        // opening its page: GitHub turns away page requests from servers (429),
        // which said "the link does not open" about repositories that open fine.
        const repo = github && github.repo ? await module.exports.githubRepo(github) : null;
        const link = repo ? {
            url,
            verdict: repo.public ? 'opens' : 'unknown',
            ...(repo.public === false ? { error: 'is a private or missing repository' } : {})
        } : await module.exports.checkLink(url);
        const screenshot = {
            expected: !!screenshotExpected,
            present: !!sub.image && fs.existsSync(path.join(ROOT, String(sub.image).replace(/^\/+/, '')))
        };
        const problems = problemsOf({ link, github, repo, screenshot });
        const task = String(sub.task || 'the task').slice(0, 200);

        const check = {
            at: new Date(),
            link: { url: link.url || url, verdict: link.verdict, status: link.status || null, error: link.error || '' },
            repo: repo ? {
                public: repo.public, fullName: repo.fullName || '', language: repo.language || '',
                pushedAt: repo.pushedAt || null, empty: !!repo.empty, filesUnread: !!repo.filesUnread, unknown: repo.unknown || ''
            } : null,
            screenshot,
            problems,
            match: 'unclear',
            reason: '',
            draft: draftWithoutAi(task, problems),
            decision: problems.length ? 'changes' : 'approve',
            by: 'rules'
        };

        const ai = require('./aiCoordinator');
        // An AI that was asked and gave no answer still made its requests (up to
        // six while Gemini is busy): it counts against today's limits all the same.
        let failed = false;
        if (ai.reviewerReady() && (release = await reserveAiCheck(sub.employeeId, { handIn: review }))) {
            try {
                const DomainTask = require('../models/new/DomainTask');
                const def = await DomainTask.findOne({ taskTitle: sub.task }).select('taskDescription').lean().catch(() => null);
                // The harder version this intern was given, when they have one
                // (services/v2/adaptiveTasks.js): that is what the work answers.
                // Loaded inside the promise, so even a failure to load it only
                // costs the harder text, never the review.
                const mine = await (async () => require('./v2/adaptiveTasks').harderVersionFor(sub.employeeId, sub.task))()
                    .catch(() => null);
                const description = mine || (def && def.taskDescription);
                const prompt = [
                    `You review an intern's task submission for the coordinator team of TEN's ${sub.domain || ''} virtual internship.`,
                    `Task: "${task}"`,
                    description ? `Task description: ${String(description).slice(0, 1200)}` : '',
                    `The intern's note: "${scrub(String(sub.note || '')).slice(0, 600)}"`,
                    'What was checked:',
                    `- The link ${linkLine(link)}.`,
                    repo ? (repo.unknown ? `- GitHub: ${repo.unknown}, so the repository was not checked.`
                        : `- GitHub repository ${repo.fullName || ''}: ${repo.public ? 'public' : 'private or missing'}` +
                          `${repo.empty ? ', empty' : ''}${repo.language ? ', mostly ' + repo.language : ''}` +
                          `${repo.description ? ', described as "' + repo.description + '"' : ''}.`) : '',
                    repo && repo.files && repo.files.length ? `- Files in the repository${repo.folder ? ' (the link points at the folder "' + repo.folder + '", listed first)' : ''}: ${repo.files.join(', ')}` : '',
                    repo && repo.filesUnread ? '- The repository\'s file list could not be read just now. This says nothing about the work: do not call it empty.' : '',
                    screenshot.expected ? `- Screenshot: ${screenshot.present ? 'attached' : 'missing'}.` : '',
                    repo && repo.readme ? `README (start):\n${repo.readme}` : '',
                    '',
                    'Say whether the work matches the task: "yes", "partly", "no", or "unclear" when there is too little to tell. ' +
                    'Give the reason in one short sentence.',
                    'Then write "draft": the feedback the intern receives with the decision. It is sent as it is, and no other message follows it, so:',
                    '- write to the intern as "you", the way a good coordinator who opened the work would: warm, plain and specific;',
                    '- name one or two real things from the work (a file, the README, what the page shows), so it is clear it was read;',
                    '- if something must change, say exactly what and how, and ask them to submit it again; ' +
                    'if it is good, say what works and give one concrete tip for the next task;',
                    '- never promise a later step ("I will check", "I\'ll review it", "I\'ll get back to you", "from my side", "you will hear from us"): ' +
                    'this is the review, and nothing comes after it;',
                    '- no greeting by name and no sign-off; do not mention checks, tools or AI, and never claim to be a person or give a name;',
                    '- 2 to 4 sentences, under 90 words.',
                    '"decision": "approve" when the checks pass and the work is for this task, even if it could be better ' +
                    '(the draft then says what works and gives tips, without asking for a resubmission); "changes" when the work ' +
                    'is not for this task or a main part of what the task asks for is missing (the draft then says what to add). ' +
                    'The intern\'s status follows this decision, so the draft must agree with it.',
                    'Answer with JSON: "match", "reason", "draft", "decision".'
                ].filter(Boolean).join('\n');
                const asked = await ai.askReviewer(prompt, SCHEMA, CLAUDE_SCHEMA).catch((err) => { failed = true; throw err; });
                const out = asked && asked.out;
                // Which AI answered: a Claude review counts towards the month's limit.
                if (asked) check.engine = asked.engine;
                // The model's answer is untrusted text, read exactly: "disapprove",
                // "do not approve" or "No." used to pass as approvals or as
                // "unclear". Anything but the four words and the two decisions
                // is no answer, and the hand-in waits for a person.
                const word = (v) => String(v || '').trim().toLowerCase().replace(/[^a-z]/g, '');
                const m = word(out && out.match);
                const dec = word(out && out.decision);
                const wouldApprove = dec === 'approve';
                const known = ['yes', 'partly', 'no', 'unclear'].includes(m) && ['approve', 'changes'].includes(dec);
                const draft = withoutPromises(out && out.draft);
                // "Not this task" with praise for it is no answer: it waits for a person.
                if (draft && known && !(m === 'no' && wouldApprove)) {
                    check.match = m;
                    check.reason = String((out && out.reason) || '').trim().slice(0, 300);
                    check.draft = draft.replace(/[<>]/g, '').slice(0, 1200);
                    // A failed check is never "approve", whatever the model says,
                    // and a model that would approve it wrote praise: the checks'
                    // own draft, which says what to fix, goes in the box instead.
                    check.decision = !problems.length && wouldApprove ? 'approve' : 'changes';
                    if (problems.length && wouldApprove) check.draft = draftWithoutAi(task, problems);
                    check.by = 'ai';
                }
            } catch (err) {
                console.warn('[pre-check] the AI did not answer:', err.message);
            }
        }
        // Nor can it say work matches the task when nobody could open the work.
        if (link.verdict !== 'opens' && !(repo && repo.public)) {
            check.match = 'unclear';
            check.reason = 'The work could not be opened, so it was not compared with the task.';
        }

        const saved = await Submission.updateOne({ _id: sub._id, reviewedOnce: { $ne: true } }, { $set: { aiCheck: check } });
        const stored = !!(saved && (saved.modifiedCount || saved.nModified));
        // An AI that was asked is logged even when the check was not stored
        // (reviewed meanwhile): the log is what today's limits count.
        if (stored || check.engine || failed) await logCheck(sub, task, check, { failed, handIn: review });
        // Decided now, the student hears the decision itself, not the pre-check.
        let decided = false;
        if (stored && review) {
            decided = await require('./aiCoordinatorJobs').reviewOne(sub._id, check)
                .catch((err) => { console.error('[pre-check] review failed:', err.message); return false; });
        }
        if (notify && problems.length && stored && !decided) await tellStudent(sub, task, problems);
        return check;
    } catch (err) {
        console.error('[pre-check] failed:', err.message);
        return null;
    } finally {
        if (release) release();   // logged by now, so the count has it
    }
}

/**
 * Gemini's free daily quota is shared with exam marking, the help desk and
 * chat. AI pre-checks have one daily limit, whoever asks (a hand-in, the
 * backlog, a coordinator's "check again"), and one student's work a smaller
 * one: past either, the check is the rules' and the work waits for a person.
 * Students' hand-ins have their own share of the day, so however many arrive,
 * the backlog keeps the rest for the work already waiting. Every AI request
 * counts, answered or not.
 */
const PRECHECKS_PER_DAY = 150;
const HANDIN_PRECHECKS_PER_DAY = 100;
const PRECHECKS_PER_STUDENT_DAY = 10;
/** The log's `engine` when an AI was asked: the one that answered, or "failed" when none did. */
const AI_ASKED = ['gemini', 'claude', 'failed'];

/** AI pre-checks made today (IST): all of them, one student's, or (handIn) those for hand-ins. */
function aiChecksToday(employeeId, { handIn = false } = {}) {
    const q = { kind: 'precheck', engine: { $in: AI_ASKED }, createdAt: { $gte: new Date(`${istDateKey()}T00:00:00+05:30`) } };
    if (employeeId !== undefined) q.employeeId = String(employeeId || '');
    if (handIn) q.handIn = true;
    return require('../models/AiCoordinatorLog').countDocuments(q);
}

// ponytail: checks still being made are counted in this process: one, as
// ecosystem.config.js and the rate limiters have it. A shared counter if it ever runs more.
const asking = [];
/**
 * A place within today's limits, held until the check is logged, so a burst of
 * hand-ins cannot all pass a count none of them is in yet. Returns its release,
 * or null at a limit or when the count fails. `handIn`: a student's hand-in or
 * resubmission, which also needs a place in the hand-ins' share.
 */
async function reserveAiCheck(employeeId, { handIn = false } = {}) {
    try {
        const id = String(employeeId || '');
        const [all, mine, handIns] = await Promise.all([aiChecksToday(), aiChecksToday(id), handIn ? aiChecksToday(undefined, { handIn: true }) : 0]);
        const held = (f) => asking.filter(f).length;
        if (all + asking.length >= PRECHECKS_PER_DAY || mine + held((x) => x.id === id) >= PRECHECKS_PER_STUDENT_DAY
            || (handIn && handIns + held((x) => x.handIn) >= HANDIN_PRECHECKS_PER_DAY)) return null;
        const place = { id, handIn: !!handIn };
        asking.push(place);
        let on = true;
        return () => { if (on) { on = false; asking.splice(asking.indexOf(place), 1); } };
    } catch (_) {
        return null;
    }
}

/** For the daily report and the daily limits. A log that fails changes nothing else. */
function logCheck(sub, task, check, { failed = false, handIn = false } = {}) {
    try {
        return require('../models/AiCoordinatorLog').create({
            kind: 'precheck', employeeId: sub.employeeId || '', domain: sub.domain || '',
            question: task, reply: check.problems.join(' ').slice(0, 1000), source: check.decision, reason: check.by,
            engine: check.engine || (failed ? 'failed' : ''), handIn: !!handIn
        }).catch((err) => console.error('[pre-check] log failed:', err.message));
    } catch (err) {
        console.error('[pre-check] log failed:', err.message);
    }
}

/** A problem the student can fix now: in the portal and on their phone, not by email. It promises nothing. */
async function tellStudent(sub, task, problems) {
    try {
        const Notification = require('../models/Notification');
        const note = new Notification({
            title: `Please check your submission: ${task}`.slice(0, 140),
            message: `${problems.join(' ')} If you can fix it now, for example by making the repository public, please do: ` +
                'the link is opened again when it is reviewed.',
            type: 'warning',
            from: require('./aiCoordinator').SENDER,
            targetType: 'student',
            targetEmployeeId: sub.employeeId,
            targetDomain: sub.domain || ''
        });
        note.$locals.skipEmail = true;
        await note.save();
    } catch (err) {
        console.error('[pre-check] student notice failed:', err.message);
    }
}

module.exports = {
    PRECHECKS_PER_DAY, HANDIN_PRECHECKS_PER_DAY, PRECHECKS_PER_STUDENT_DAY, aiChecksToday, reserveAiCheck,
    run, checkLink, parseGitHub, githubRepo, gitRefs, githubTokenWorks, firstUrl, isPublicAddress,
    _internal: { requestOnce, guardedLookup, problemsOf, draftWithoutAi, normalizeUrl, withoutPromises }
};

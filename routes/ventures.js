'use strict';

/**
 * /ventures: real projects on TEN's own ventures (config/ventures.js) that
 * interns in the matching domains may choose to join, on top of their
 * internship. Joining changes none of their internship tasks or attendance.
 *
 * One public page per venture, so Google can list it. A signed-in intern sees
 * more on the same page: the leader's name (kept in the database, never in
 * this public repository: models/VentureLeader.js), a Join button when their
 * domain fits, and once joined, a box per milestone to hand in a link to their
 * work. The project's leader, the domain's coordinators, HR and admins see the
 * team and its links. Nothing here is a job or placement offer, and the pages
 * say so.
 *
 * The forms post under /api/ventures/, so the portal's single-session check
 * (server.js, verifySingleSession) runs on them as on every student API.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const { VENTURES } = require('../config/ventures');
const { SELECTABLE_DOMAIN_NAMES } = require('../config/domains');
const VentureMember = require('../models/VentureMember');
const VentureLeader = require('../models/VentureLeader');
const { findSessionStudent } = require('../middleware/sessionAuth');
const { domainKey, studentDomains } = require('../utils/attendanceDomain');
const seo = require('../utils/seo');
const blog = require('./blog');
const { esc } = require('./internships');

const MAX_URL = 500;
const dbUp = () => mongoose.connection.readyState === 1;
const ventureOf = (slug) => VENTURES.find((v) => v.slug === slug);
const urlOf = (v) => `${seo.SITE}/ventures/${v.slug}`;
const listOf = (names) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const weeks = (i) => `Weeks ${2 * i + 1}–${2 * i + 2}`;
/** The venture's domain a new intern can still sign up for (its lead domain first), or '' when all of them are closed. */
const openDomainOf = (v) => [v.leadDomain, ...v.domains].find((d) => SELECTABLE_DOMAIN_NAMES.includes(d)) || '';
const applyHref = (v) => {
    const d = openDomainOf(v);
    return `/register.html?role=student${d ? `&amp;domain=${encodeURIComponent(d)}` : ''}&amp;ref=venture-${v.slug}`;
};
const signInHref = (v) => `/login.html?next=${encodeURIComponent(`/ventures/${v.slug}`)}`;

/** True when `domain` is one of the venture's domains, or an older spelling of one. */
function takes(v, domain) {
    const key = domainKey(domain);
    return !!key && [...v.domains, ...v.alsoAccepts].some((d) => domainKey(d) === key);
}

/** The student's domain under which they may join, or '' when none fits. */
const fitFor = (v, student) => studentDomains(student).find((d) => takes(v, d)) || '';

/** An https link of at most MAX_URL characters, or ''. */
function httpsUrl(raw) {
    try {
        const u = new URL(String(raw || '').trim());
        return u.protocol === 'https:' && u.href.length <= MAX_URL ? u.href : '';
    } catch (_) {
        return '';
    }
}

/** Who is looking: { student } for a signed-in intern, { staff, coordinatorDomain } for staff, {} for anyone else. */
async function viewerOf(req) {
    const s = req.session || {};
    if (s.adminUser || s.hr) return { staff: true, coordinatorDomain: '' };
    if (s.coordinator) return { staff: true, coordinatorDomain: s.coordinator.domain || '' };
    if (s.student && dbUp()) {
        const student = await findSessionStudent(req).catch(() => null);
        if (student) return { student };
    }
    return {};
}

const STYLE = `
.wrap section{padding:36px 0;border-top:1px solid var(--line);}
.wrap section h2{font-family:'Outfit',sans-serif;font-weight:900;font-size:clamp(22px,3vw,28px);letter-spacing:-.02em;text-wrap:balance;}
.wrap section>p{max-width:700px;margin-top:10px;font-size:16px;color:var(--soft);}
.wrap section>p a,.you a{color:var(--gold);}
.ventures{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px;padding-bottom:28px;}
.ventures a{display:block;height:100%;text-decoration:none;border:1px solid var(--line);border-radius:16px;padding:20px 22px;background:var(--card);}
.ventures a:hover{border-color:var(--gold);}
.ventures h2{font-family:'Outfit',sans-serif;font-weight:800;font-size:22px;letter-spacing:-.01em;}
.ventures p{margin-top:8px;font-size:14.5px;color:var(--soft);}
.chips{list-style:none;display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;}
.chips li{font-size:12px;border:1px solid var(--line-2);border-radius:999px;padding:3px 10px;color:var(--soft);}
.chips a{color:var(--soft);text-decoration:none;}
.chips a:hover{color:var(--ink);}
.lead{margin-top:12px;font-size:13px;color:var(--muted);}
.note{max-width:700px;font-size:14px;color:var(--muted);padding-bottom:56px;}
.steps{list-style:none;display:grid;gap:12px;margin-top:20px;max-width:720px;}
.steps li{border:1px solid var(--line);border-radius:14px;padding:16px 18px;background:var(--card);}
.steps b{display:block;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--gold);}
.steps h3{font-size:16px;font-weight:800;margin-top:4px;}
.steps p{font-size:14px;color:var(--soft);margin-top:4px;}
.steps .done{word-break:break-all;}
.steps .done a{color:var(--gold);}
.steps form{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;}
.steps input{flex:1 1 220px;min-width:0;background:#000;color:var(--ink);border:1px solid var(--line-2);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;}
.btn{background:var(--ink);color:#000;border:0;border-radius:999px;padding:11px 20px;font:inherit;font-weight:800;font-size:14px;cursor:pointer;}
.btn:hover{background:var(--gold);}
.btn.quiet{background:transparent;color:var(--soft);border:1px solid var(--line-2);}
.btn:focus-visible,.steps input:focus-visible{outline:2px solid var(--gold);outline-offset:2px;}
.you{max-width:720px;border:1px solid rgba(245,197,66,.45);border-radius:18px;padding:22px 24px;background:var(--card);margin-top:18px;}
.you p{font-size:15px;color:var(--soft);}
.you form{margin-top:14px;}
.tablewrap{overflow-x:auto;margin-top:16px;}
.team{width:100%;max-width:900px;border-collapse:collapse;font-size:14px;}
.team th,.team td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top;}
.team th{font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);}
.team td span{color:var(--muted);font-size:12px;}
.team a{color:var(--gold);margin-right:8px;}
.team .no{color:var(--muted);margin-right:8px;}
`;

/** Who leads, in words the viewer may see: a name only for signed-in people. */
function leaderLine(v, leader, signedIn) {
    if (!leader) return 'Leader to be announced';
    return signedIn ? `Leader: ${esc(leader.name)}` : `Led by TEN's ${esc(v.leadDomain)} leader`;
}

function renderList(leaders, signedIn) {
    const cards = VENTURES.map((v) => `<li><a href="/ventures/${v.slug}"><h2>${esc(v.name)}</h2><p>${esc(v.summary)}</p>`
        + `<ul class="chips">${v.domains.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>`
        + `<p class="lead">${leaderLine(v, leaders.get(v.slug), signedIn)}</p></a></li>`).join('\n');
    return blog.page({
        title: 'TEN venture projects for interns | TEN',
        description: 'Work on a real TEN product during your internship: venture projects in AI, Python, web development and finance. Free to join.',
        url: `${seo.SITE}/ventures`,
        type: 'website',
        back: ['/', 'Home'],
        apply: '/register.html?role=student&amp;ref=ventures',
        style: STYLE,
        main: `<header class="hero">
  <p class="eyebrow mono">TEN ventures</p>
  <h1>Work on a real <em>TEN product</em></h1>
  <p class="lede">TEN runs ventures of its own. Interns can join a project on one of them alongside their internship: eight weeks of real work, with a leader.</p>
</header>
<main class="wrap">
<ul class="ventures">
${cards}
</ul>
<p class="note">These are TEN's own ventures, not outside companies. Joining is free, does not replace your internship tasks, and is not a job or placement offer.</p>
</main>`
    });
}

/** The box that tells this viewer what they can do: apply, sign in, join, hand in, or just look. */
function renderYou(v, ctx) {
    const { viewer, member, isLeader, fit } = ctx;
    if (isLeader) return '<div class="you"><p>You lead this project. Your team and the work they have handed in are below.</p></div>';
    if (viewer.staff) return '<div class="you"><p>Interns join from this page once they have signed in. The team is below.</p></div>';
    if (!viewer.student) {
        const open = openDomainOf(v);
        // Joining needs one of the venture's domains, so a newcomer is not sent to sign up for one they cannot get.
        if (!open) {
            return `<div class="you"><p>This project is for interns already in ${esc(listOf(v.domains))}. ${v.domains.length > 1 ? 'Those internships are' : 'That internship is'} closed to new sign-ups, so it takes no new interns.</p>
  <div class="ctas"><a class="go" href="/domains?ref=venture-${v.slug}">See the internships open now &rarr;</a>
  <a class="alt" href="${signInHref(v)}">Already an intern? Sign in to join</a></div></div>`;
        }
        return `<div class="you"><p>Not an intern yet? Apply for the internship first, then come back here to join.</p>
  <div class="ctas"><a class="go" href="${applyHref(v)}">Apply for the ${esc(open)} internship &rarr;</a>
  <a class="alt" href="${signInHref(v)}">Already an intern? Sign in to join</a></div></div>`;
    }
    if (member) {
        return `<div class="you"><p>You joined on ${day(member.createdAt)}. When a milestone is ready, hand in a link to it above: a GitHub repository, a Google Drive file or a live demo.</p>
  <form method="post" action="/api/ventures/${v.slug}/leave"><button class="btn quiet" type="submit">Leave this project</button></form></div>`;
    }
    if (!fit) {
        const mine = studentDomains(viewer.student)[0];
        return `<div class="you"><p>This project is for interns in ${esc(listOf(v.domains))}${mine ? `, and your internship is in ${esc(mine)}` : ''}. Have a look at the other ventures below.</p></div>`;
    }
    return `<div class="you"><p>Free, and you can leave at any time. Your internship tasks and attendance carry on as usual; your leader sees you in the team once you join.</p>
  <form method="post" action="/api/ventures/${v.slug}/join"><button class="btn" type="submit">Join this project</button></form></div>`;
}

function renderMilestones(v, member) {
    return v.milestones.map((m, i) => {
        const link = member && member.links.find((l) => l.milestone === i);
        const handIn = member ? `${link ? `<p class="done">Handed in ${day(link.at)}: <a href="${esc(link.url)}" rel="nofollow noopener">${esc(link.url)}</a></p>` : ''}
  <form method="post" action="/api/ventures/${v.slug}/milestones/${i}"><input type="url" name="url" required maxlength="${MAX_URL}" pattern="https://.*" placeholder="https://github.com/..." aria-label="Link to your work for ${esc(m.title)}"><button class="btn" type="submit">${link ? 'Update link' : 'Hand in'}</button></form>` : '';
        return `<li id="m${i + 1}"><b>${weeks(i)}</b><h3>${esc(m.title)}</h3><p>${esc(m.about)}</p>${handIn}</li>`;
    }).join('\n');
}

function renderTeam(v, team) {
    if (!team.length) return '<section id="team"><h2>The team</h2><p>No one has joined yet.</p></section>';
    const rows = team.map((t) => {
        const s = t.student || {};
        const who = s.name || s.firstName || t.employeeId || 'Intern';
        const links = v.milestones.map((m, i) => {
            const link = t.links.find((l) => l.milestone === i);
            return link ? `<a href="${esc(link.url)}" rel="nofollow noopener" title="${esc(m.title)}">${i + 1}</a>` : `<span class="no">${i + 1}</span>`;
        }).join('');
        return `<tr><td>${esc(who)}<br><span>${esc(t.employeeId || '')}</span></td><td>${esc(t.domain)}</td><td>${day(t.createdAt)}</td>`
            + `<td>${links}<br><span>${t.links.length} of ${v.milestones.length} handed in</span></td></tr>`;
    }).join('\n');
    return `<section id="team"><h2>The team (${team.length})</h2>
<div class="tablewrap"><table class="team"><thead><tr><th>Intern</th><th>Domain</th><th>Joined</th><th>Milestones</th></tr></thead>
<tbody>
${rows}
</tbody></table></div></section>`;
}

function renderVenture(v, ctx) {
    const signedIn = !!(ctx.viewer.student || ctx.viewer.staff);
    const others = VENTURES.filter((o) => o !== v).map((o) => `<li><a href="/ventures/${o.slug}">${esc(o.name)}</a></li>`).join('');
    return blog.page({
        title: `${v.name} project for interns | TEN`,
        description: v.tagline,
        url: urlOf(v),
        type: 'website',
        back: ['/ventures', 'All ventures'],
        apply: applyHref(v),
        style: STYLE,
        main: `<header class="hero">
  <p class="eyebrow mono">TEN venture project · ${v.domains.map(esc).join(' · ')}</p>
  <h1>${esc(v.name)}</h1>
  <p class="lede">${esc(v.about)}</p>
</header>
<main class="wrap">
<section><h2>The project</h2><p>${esc(v.project)}</p><ul class="chips">${v.skills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>
<section><h2>What you will do</h2><ol class="steps">
${renderMilestones(v, ctx.member)}
</ol></section>
<section><h2>Who can join</h2><p>Interns in ${esc(listOf(v.domains))}. It is free, it runs alongside your internship, and it is a TEN venture, not an outside company: not a job or placement offer.</p><p>${leaderLine(v, ctx.leader, signedIn)}.</p></section>
<section id="you"><h2>${ctx.isLeader ? 'Your project' : ctx.viewer.staff ? 'How interns join' : ctx.member ? 'You are in' : 'Join the project'}</h2>
${renderYou(v, ctx)}
</section>
${ctx.team ? renderTeam(v, ctx.team) : ''}
<section><h2>Other TEN ventures</h2><ul class="chips">${others}</ul></section>
</main>`
    });
}

const router = express.Router();

router.get('/ventures', async (req, res) => {
    const viewer = await viewerOf(req);
    const signedIn = !!(viewer.student || viewer.staff);
    let leaders = new Map();
    if (dbUp()) {
        try {
            leaders = new Map((await VentureLeader.find({}).select('venture name').maxTimeMS(3000).lean()).map((l) => [l.venture, l]));
        } catch (err) {
            console.error('[ventures] leaders not read:', err.message);
        }
    }
    res.set('Cache-Control', 'private, no-cache').type('html').send(renderList(leaders, signedIn));
});

router.get('/ventures/:slug', async (req, res, next) => {
    const v = ventureOf(req.params.slug);
    if (!v) return next();
    const viewer = await viewerOf(req);
    const ctx = { viewer, leader: null, member: null, isLeader: false, fit: '', team: null };
    if (dbUp()) {
        try {
            ctx.leader = await VentureLeader.findOne({ venture: v.slug }).maxTimeMS(3000).lean();
            if (viewer.student) {
                ctx.fit = fitFor(v, viewer.student);
                ctx.isLeader = !!(ctx.leader && ctx.leader.student && String(ctx.leader.student) === String(viewer.student._id));
                const m = await VentureMember.findOne({ venture: v.slug, student: viewer.student._id }).maxTimeMS(3000).lean();
                ctx.member = m && !m.left ? m : null;
            }
            // The team, its names and its work, for the leader and for staff who look after these domains.
            if (ctx.isLeader || (viewer.staff && (!viewer.coordinatorDomain || takes(v, viewer.coordinatorDomain)))) {
                ctx.team = await VentureMember.find({ venture: v.slug, left: false }).sort({ createdAt: 1 })
                    .populate('student', 'name firstName').maxTimeMS(3000).lean();
            }
        } catch (err) {
            console.error('[ventures] page data not read:', err.message);
        }
    }
    res.set('Cache-Control', 'private, no-cache').type('html').send(renderVenture(v, ctx));
});

// ─── the forms ───────────────────────────────────────────────────────────────

const form = express.urlencoded({ extended: false, limit: '10kb' });

/**
 * In production the session cookie is SameSite=None, so another site's form
 * could post here with it. A browser names the page a form came from in
 * Origin: only this site's own pages may post.
 */
function fromThisSite(req, res, next) {
    const origin = req.get('origin');
    if (!origin) return next();
    let host = '';
    try { host = new URL(origin).host; } catch (_) { /* refused below */ }
    if (host && (host === req.get('host') || host === new URL(seo.SITE).host)) return next();
    return res.status(403).type('text').send('This form can only be sent from the TEN portal.');
}

/** The venture, the signed-in intern, or a redirect to sign in. */
async function formContext(req, res) {
    const v = ventureOf(req.params.slug);
    if (!v) return null;
    const student = req.session && req.session.student && dbUp() ? await findSessionStudent(req).catch(() => null) : null;
    if (!student) {
        res.redirect(303, signInHref(v).replace(/&amp;/g, '&'));
        return null;
    }
    return { v, student, back: `/ventures/${v.slug}` };
}

const failed = (res, what, err) => {
    console.error(`[ventures] ${what} failed:`, err.message);
    res.status(500).type('text').send('That did not save. Please go back and try again.');
};

router.post('/api/ventures/:slug/join', form, fromThisSite, async (req, res, next) => {
    if (!ventureOf(req.params.slug)) return next();
    const c = await formContext(req, res);
    if (!c) return;
    const domain = fitFor(c.v, c.student);
    if (!domain) return res.status(403).type('text').send(`${c.v.name} is for interns in ${listOf(c.v.domains)}.`);
    try {
        await VentureMember.updateOne(
            { venture: c.v.slug, student: c.student._id },
            { $set: { left: false, domain, employeeId: c.student.employeeId || '' } },
            { upsert: true });
        res.redirect(303, `${c.back}#you`);
    } catch (err) {
        failed(res, 'join', err);
    }
});

router.post('/api/ventures/:slug/leave', form, fromThisSite, async (req, res, next) => {
    if (!ventureOf(req.params.slug)) return next();
    const c = await formContext(req, res);
    if (!c) return;
    try {
        await VentureMember.updateOne({ venture: c.v.slug, student: c.student._id }, { $set: { left: true } });
        res.redirect(303, `${c.back}#you`);
    } catch (err) {
        failed(res, 'leave', err);
    }
});

router.post('/api/ventures/:slug/milestones/:n', form, fromThisSite, async (req, res, next) => {
    const v = ventureOf(req.params.slug);
    const n = Number(req.params.n);
    if (!v || !Number.isInteger(n) || n < 0 || n >= v.milestones.length) return next();
    const c = await formContext(req, res);
    if (!c) return;
    const url = httpsUrl(req.body && req.body.url);
    if (!url) return res.status(400).type('text').send(`Paste a link that starts with https:// (at most ${MAX_URL} characters).`);
    try {
        const member = await VentureMember.findOne({ venture: v.slug, student: c.student._id, left: false });
        if (!member) return res.status(403).type('text').send('Join the project before handing in work.');
        member.links = member.links.filter((l) => l.milestone !== n).concat({ milestone: n, url, at: new Date() });
        await member.save();
        res.redirect(303, `${c.back}#m${n + 1}`);
    } catch (err) {
        failed(res, 'hand-in', err);
    }
});

/** For /sitemap.xml: the list and every venture's page, dated by the files they are built from. */
router.pages = () => {
    const lastmod = new Date(Math.max(...[__filename, '../config/ventures.js']
        .map((f) => fs.statSync(path.resolve(__dirname, f)).mtimeMs)));
    return [{ url: `${seo.SITE}/ventures`, lastmod }, ...VENTURES.map((v) => ({ url: urlOf(v), lastmod }))];
};
Object.assign(router, { renderList, renderVenture, fitFor, takes, httpsUrl });

module.exports = router;

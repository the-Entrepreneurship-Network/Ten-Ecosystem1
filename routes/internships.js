'use strict';

/**
 * /internships/<slug>: one public page per internship domain offered to new
 * interns (the selectable domains in config/domains.js).
 *
 * Rendered here rather than kept as files, so a domain added to the config has
 * its page, its sitemap entry and its course label from the next deploy. Only
 * ABOUT below is written by hand; everything else comes from the portal:
 *   - the tasks: the 3-month ladder a new intern is given (taskEngine);
 *   - the tenures and fees: the registration form's own <select>;
 *   - the certificate terms: what the home page already states.
 * The Apply button opens the registration form with the domain ticked; the
 * visitor's source (?ref=, or google) travels with them as everywhere else.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const { DOMAINS } = require('../config/domains');
const { VENTURES } = require('../config/ventures');
const seo = require('../utils/seo');

/** What the intern works on, in a sentence. Each one is a summary of that domain's task ladder. */
const ABOUT = {
    'DevOps with AWS': 'Learn to ship software the way teams run it in production: Linux, shell scripting and Git, then CI/CD pipelines, Docker, AWS, Kubernetes and Terraform.',
    'Python Development': 'Go from Python basics to working back-end code: data structures, files and object-oriented programming, then databases, web scraping, Flask and REST APIs.',
    'Java Development': 'Learn Java from the ground up: object-oriented programming, collections, files and JDBC, then Spring Boot services with CRUD, authentication and tests.',
    'Web Development': 'Build real websites: HTML, CSS and JavaScript, responsive design and deployment, then React with hooks, routing and APIs, ending in a project of your own.',
    'MERN Stack Development': 'Build full-stack apps with MongoDB, Express, React and Node: APIs, authentication, state management, file uploads, real-time features and testing.',
    'Artificial Intelligence': 'Build machine-learning models in Python: prepare and explore data, train and evaluate classifiers, engineer features and work with text through NLP.',
    'Data Science': 'Work with data in Python: cleaning, exploratory analysis, visualisation and statistics, then machine-learning models and how to evaluate them.',
    'Cyber Security': 'Learn to defend systems by understanding attacks: networking and Linux, the OWASP Top 10, cryptography, ethical hacking, malware analysis and incident response.',
    'Software Engineering': 'Learn how software is designed and built in teams: requirements, system design, design patterns, clean code, testing, and database and API design.',
    'Flutter Development': 'Build mobile apps with Flutter: widgets, layouts and navigation, state management, APIs and Firebase, animations, local storage and push notifications.',
    'Business Development': 'Analyse a real business: stakeholders, market and competitor research, Excel analysis and dashboards, revenue and financial models, ending in a strategy presentation.',
    'HR': 'Run the people side of a company: recruitment, job descriptions, interviews and onboarding, engagement and performance, HR analytics, labour law and policy writing.',
    'Space Intern': 'Study how space missions work: orbital mechanics, spacecraft systems, remote sensing and satellite data, astrophysics and mission planning, ending in a research proposal.',
    'Venture Capital': 'See how investors back startups: deal sourcing, market sizing, valuation, due diligence, term sheets and portfolio strategy, ending in a mock investment committee.',
    'Finance': 'Learn startup finance from the investor\'s side: business models, market sizing, valuation methods, due diligence, term sheets and exit strategies.'
};

/**
 * A title in the words students search with, where they differ from the
 * domain's name (Search Console: "ai internship", "ai internship for
 * students"). It still contains the full name, ends in TEN and stays within
 * 60 characters; every other domain keeps the standard title.
 */
const TITLE = {
    'Artificial Intelligence': 'AI Internship Online (Artificial Intelligence) | TEN'
};

const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const offered = () => DOMAINS.filter((d) => d.selectable);
const urlOf = (d) => `${seo.SITE}/internships/${slugOf(d.name)}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The tenures and fees, read from the registration form, so this page cannot quote a fee the form has changed. */
let _tenures = null;
function tenures() {
    if (_tenures) return _tenures;
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'register.html'), 'utf8');
    const at = html.indexOf('id="stu_tenure"');
    const select = at < 0 ? '' : html.slice(at, html.indexOf('</select>', at));
    _tenures = [...select.matchAll(/<option value="([^"]+)">[^<—]*—\s*([^<]+)<\/option>/g)]
        .map((m) => ({ name: m[1], cost: m[2].trim() }));
    return _tenures;
}

/** The 3-month ladder a new intern in this domain is given; [] without a database. */
const TASKS_TTL_MS = 10 * 60 * 1000;
const _tasks = new Map();
async function tasksFor(domain) {
    const hit = _tasks.get(domain);
    if (hit && Date.now() - hit.at < TASKS_TTL_MS) return hit.tasks;
    try {
        if (require('mongoose').connection.readyState !== 1) return [];
        const scope = await require('../services/v2/taskEngine').resolveTaskScope({ domain, tenure: '3 Months' });
        const tasks = (scope.tasks || []).map((t) => ({ title: t.taskTitle, about: t.taskDescription }));
        if (tasks.length) _tasks.set(domain, { at: Date.now(), tasks });
        return tasks;
    } catch (err) {
        console.error('[internships] tasks for', domain, 'skipped:', err.message);
        return [];
    }
}

function renderPage(d, tasks, lengths) {
    const name = esc(d.name);
    const url = urlOf(d);
    const apply = `/register.html?role=student&amp;domain=${encodeURIComponent(d.name)}`;
    const course = `/academic-register?domain=${encodeURIComponent(d.name)}`;
    const span = lengths.length ? `${lengths[0].name} to ${lengths[lengths.length - 1].name}`.toLowerCase() : '';
    const title = TITLE[d.name] || `${d.name} Internship with Certificate | TEN`;
    const description = `Remote ${d.name} internship for students at TEN: real tasks reviewed by a coordinator,`
        + `${span ? ` ${span},` : ''} and a verifiable certificate.`;
    const others = offered().filter((o) => o.name !== d.name)
        .map((o) => `<li><a href="/internships/${slugOf(o.name)}">${esc(o.name)}</a></li>`).join('');
    const taskList = tasks.length
        ? `<ol class="tasks">${tasks.map((t, i) => `<li><b>${String(i + 1).padStart(2, '0')}</b><div><h3>${esc(t.title)}</h3>`
            + `${t.about ? `<p>${esc(t.about)}</p>` : ''}</div></li>`).join('')}</ol>`
        : '<p class="sub">The task-by-task plan is published when you start.</p>';
    const lengthList = lengths.map((l) => `<li${/free/i.test(l.cost) ? ' class="free"' : ''}><b>${esc(l.name)}</b>`
        + `<span>${esc(l.cost)}</span></li>`).join('');
    // A project on one of TEN's own ventures that this domain's interns may join (routes/ventures.js).
    const ventures = VENTURES.filter((v) => v.domains.includes(d.name)).map((v) => `
  <section>
    <h2>Work on a real TEN product</h2>
    <p>${name} interns can also join a project on <a href="/ventures/${v.slug}">${esc(v.name)}</a>, one of TEN's own ventures: ${esc(v.summary.charAt(0).toLowerCase() + v.summary.slice(1))} It is free and runs alongside your internship.</p>
  </section>`).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TEN — The Entrepreneurship Network">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${seo.SITE}/og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The TEN logo">
<meta name="twitter:card" content="summary_large_image">
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@700;800;900&family=Plus+Jakarta+Sans:wght@400;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#000000">
<link rel="apple-touch-icon" href="/icons/icon-192.png">
<style>
/* The /domains page's language: black, one gold accent, mono labels. */
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box;}
:root{--bg:#000;--card:#0d0d0d;--line:#1e1e1e;--line-2:#2a2a2a;--ink:#fff;--muted:#8f8f8f;--soft:#c9c9c9;--gold:#f5c542;}
body{background:var(--bg);color:var(--ink);font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;line-height:1.6;}
a{color:inherit;}
a:focus-visible{outline:2px solid var(--gold);outline-offset:3px;border-radius:6px;}
.mono{font-family:'IBM Plex Mono',monospace;letter-spacing:.2em;text-transform:uppercase;}
.bar{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:14px;padding:14px 20px;background:rgba(0,0,0,.85);backdrop-filter:blur(14px);border-bottom:1px solid var(--line);}
.bar .back{font-size:13px;font-weight:700;text-decoration:none;color:var(--muted);}
.bar .back:hover{color:var(--ink);}
.bar .spacer{flex:1;}
.bar .join{background:var(--ink);color:#000;text-decoration:none;font-weight:900;font-size:13px;border-radius:999px;padding:9px 20px;}
.hero,.wrap,footer{max-width:1040px;margin:0 auto;padding-left:20px;padding-right:20px;}
.hero{padding-top:64px;padding-bottom:28px;}
.eyebrow{font-size:11px;color:var(--muted);margin-bottom:16px;}
h1{font-family:'Outfit',sans-serif;font-weight:900;line-height:.98;letter-spacing:-.03em;font-size:clamp(36px,7.4vw,80px);text-wrap:balance;}
h1 em{font-style:normal;color:var(--gold);}
.lede{max-width:640px;margin-top:20px;font-size:16px;color:var(--soft);}
.facts{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:30px;}
.facts li{border:1px solid var(--line);border-radius:14px;padding:14px 16px;background:var(--card);}
.facts b{display:block;font-family:'Outfit',sans-serif;font-size:18px;}
.facts span{font-size:12.5px;color:var(--muted);}
.ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:30px;}
.go{display:inline-block;background:var(--ink);color:#000;text-decoration:none;font-weight:900;font-size:15px;border-radius:999px;padding:15px 30px;}
.go:hover{background:var(--gold);}
.alt{font-size:14px;font-weight:700;color:var(--soft);text-underline-offset:4px;}
.wrap section{padding:44px 0;border-top:1px solid var(--line);}
h2{font-family:'Outfit',sans-serif;font-weight:900;font-size:clamp(24px,3.6vw,34px);letter-spacing:-.02em;text-wrap:balance;}
.sub,.wrap section>p{max-width:640px;margin-top:10px;font-size:15px;color:var(--soft);}
.wrap section>p a{color:var(--gold);}
.tasks{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;margin-top:24px;}
.tasks li{display:flex;gap:14px;border:1px solid var(--line);border-radius:14px;padding:16px;background:var(--card);}
.tasks li>b{flex:0 0 auto;font-family:'IBM Plex Mono',monospace;font-size:11px;color:var(--gold);border:1px solid rgba(245,197,66,.35);border-radius:6px;padding:2px 7px;height:fit-content;font-variant-numeric:tabular-nums;}
.tasks h3{font-size:15px;font-weight:800;}
.tasks p{font-size:13.5px;color:var(--muted);margin-top:4px;}
.lengths{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:24px;}
.lengths li{border:1px solid var(--line-2);border-radius:14px;padding:14px 16px;}
.lengths li.free{border-color:rgba(245,197,66,.45);}
.lengths b{display:block;font-family:'Outfit',sans-serif;font-size:18px;}
.lengths span{font-size:12.5px;color:var(--muted);}
.lengths li.free span{color:var(--gold);}
.steps{list-style:none;counter-reset:s;display:grid;gap:12px;margin-top:22px;max-width:680px;}
.steps li{counter-increment:s;position:relative;padding-left:44px;font-size:15px;color:var(--soft);}
.steps li::before{content:counter(s);position:absolute;left:0;top:0;width:28px;height:28px;border-radius:50%;border:1px solid var(--line-2);display:grid;place-items:center;font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--gold);}
.steps b{color:var(--ink);}
.band{text-align:center;}
.band .go{margin-top:22px;}
.others ul{list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin-top:18px;}
.others a{display:inline-block;border:1px solid var(--line-2);border-radius:999px;padding:8px 14px;font-size:13px;text-decoration:none;color:var(--soft);}
.others a:hover{border-color:var(--gold);color:var(--ink);}
footer{padding-top:30px;padding-bottom:60px;border-top:1px solid var(--line);font-size:13px;color:var(--muted);display:flex;flex-wrap:wrap;gap:8px 18px;}
footer a{text-decoration:none;}
footer a:hover{color:var(--ink);}
</style>
<script src="/ref.js" defer></script>
</head>
<body>
<nav class="bar">
  <a class="back" href="/domains">&larr; All domains</a>
  <span class="spacer"></span>
  <a class="join" href="${apply}">Apply</a>
</nav>
<header class="hero">
  <p class="eyebrow mono">Remote internship · ${esc(d.shortCode)}</p>
  <h1>${name} <em>internship</em></h1>
  <p class="lede">${esc(ABOUT[d.name] || '')}</p>
  <ul class="facts">
    <li><b>Remote</b><span>From anywhere, in the TEN portal</span></li>
    ${tasks.length ? `<li><b>${tasks.length} real tasks</b><span>in the 3-month internship</span></li>` : ''}
    ${span ? `<li><b>${esc(span[0].toUpperCase() + span.slice(1))}</b><span>You choose the length</span></li>` : ''}
    <li><b>Verifiable</b><span>Documents anyone can check</span></li>
  </ul>
  <div class="ctas">
    <a class="go" href="${apply}">Apply for this internship &rarr;</a>
    <a class="alt" href="${course}">Or learn it first in TEN Career Studio</a>
  </div>
</header>
<main class="wrap">
  <section>
    <h2>What you will work on</h2>
    <p class="sub">The 3-month internship, task by task. Each task opens in turn; you submit it in the portal and a coordinator reviews it.</p>
    ${taskList}
  </section>${ventures}
  <section>
    <h2>How long, and what it costs</h2>
    <p class="sub">You pick the length when you register. Shorter internships cover fewer tasks; longer ones go further.</p>
    <ul class="lengths">${lengthList}</ul>
  </section>
  <section>
    <h2>Your certificate</h2>
    <p>Mark attendance daily and keep 75% or better, finish your tasks, and you receive verifiable documents. Each carries a document number that anyone, employers included, can check on <a href="/verify-document">TEN's verification page</a>.</p>
  </section>
  <section>
    <h2>How it works</h2>
    <ol class="steps">
      <li><b>Choose</b> your domain and how long you want to intern for.</li>
      <li><b>Do real work</b> in your domain, released one task at a time.</li>
      <li><b>Mark attendance</b> daily and submit your work for a coordinator to review.</li>
      <li><b>Earn your certificate</b> with 75% attendance and your tasks finished.</li>
    </ol>
  </section>
  <section class="band">
    <h2>Start your ${name} internship</h2>
    <a class="go" href="${apply}">Apply now &rarr;</a>
  </section>
  <section class="others">
    <h2>Other internships at TEN</h2>
    <ul>${others}</ul>
  </section>
</main>
<footer>
  <span>TEN — The Entrepreneurship Network</span>
  <a href="/">Home</a>
  <a href="/blog">Blog</a>
  <a href="/ventures">TEN ventures</a>
  <a href="/domains">All domains</a>
  <a href="/overview">How the internship works</a>
  <a href="/verify-document">Verify a certificate</a>
</footer>
</body>
</html>
`;
    return seo.withJsonLd(html, { '@context': 'https://schema.org', ...seo.courseLd({ name: d.name, about: ABOUT[d.name], url }) });
}

const router = express.Router();

router.get('/', (req, res) => res.redirect(301, '/domains'));

router.get('/:slug', async (req, res, next) => {
    const d = offered().find((o) => slugOf(o.name) === req.params.slug);
    if (!d) return next();
    res.set('Cache-Control', 'no-cache').type('html').send(renderPage(d, await tasksFor(d.name), tenures()));
});

/** For /sitemap.xml: every domain page, dated by the newest of the files it is built from. */
router.pages = () => {
    const lastmod = new Date(Math.max(...[__filename, '../config/domains.js', '../public/register.html']
        .map((f) => fs.statSync(path.resolve(__dirname, f)).mtimeMs)));
    return offered().map((d) => ({ url: urlOf(d), lastmod }));
};
Object.assign(router, { ABOUT, TITLE, esc, slugOf, urlOf, offered, tenures, renderPage });

module.exports = router;

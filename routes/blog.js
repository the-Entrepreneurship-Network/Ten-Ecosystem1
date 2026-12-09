'use strict';

/**
 * /blog: guides the SEO agent writes and publishes by itself
 * (docs/seo-agent.md, "Write and publish blog posts").
 *
 * Posts are kept in MongoDB (models/BlogPost.js), not in this repository, so a
 * post goes live without a pull request. The agent publishes through
 * POST /api/blog/posts with SEO_AGENT_KEY as "Authorization: Bearer <key>",
 * which its cloud environment adds; no other key can write here.
 * (The same key reads its two Growth OS reports: routes/growth.js.) No person reads a post
 * before it goes live, so three limits hold whatever the agent sends:
 *   - at most 2 new posts a week, Monday to Sunday India time; an edit or a
 *     hide is not a new post;
 *   - a post is plain Markdown (headings, lists, bold, links), escaped as it is
 *     drawn, so it cannot carry HTML or a script;
 *   - { slug, hidden: true } takes a post off the site and the sitemap at once.
 * Every Apply button and link within the site carries ?ref=blog-<slug>, so the
 * sign-up report (/api/growth/signup-sources) shows which post brought a student.
 */
const express = require('express');
const mongoose = require('mongoose');
const BlogPost = require('../models/BlogPost');
const seo = require('../utils/seo');
const { sendsKey } = require('../utils/agentKey');
const internships = require('./internships');

const { esc } = internships;
const NEW_PER_WEEK = 2;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const IST_MS = 330 * 60 * 1000; // India is UTC+5:30 all year

/**
 * Monday 00:00 India time of the week `now` falls in. The weekly limit counts
 * from here, not over the last 7 days: the agent runs every Monday, and a run
 * that publishes a few minutes earlier than the last one must still find the
 * week's posts free.
 */
function weekStart(now = new Date()) {
    const local = new Date(now.getTime() + IST_MS);
    const sinceMonday = (local.getUTCDay() + 6) % 7;
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - sinceMonday) - IST_MS);
}
// "blog-" + the slug has to fit a ?ref= label (utils/signupRef.js: 64 characters).
const SLUG = /^(?=.{3,58}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LIMITS = { title: [10, 100], description: [50, 160], body: [1500, 40000] };
// TEN promises no job, placement or stipend (docs/seo-agent.md, "Truth only"), so no post may.
const PROMISE = /guaranteed? (a |an |your )?(job|placement|internship|stipend|selection|offer)|(jobs?|placements?) (is |are )?(guaranteed|assured)|100% (job|placement)|assured (job|placement)/i;

const dbUp = () => mongoose.connection.readyState === 1;
const urlOf = (slug) => `${seo.SITE}/blog/${slug}`;
const domainOf = (slug) => internships.offered().find((d) => internships.slugOf(d.name) === slug);
const iso = (d) => new Date(d).toISOString();
const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** A link within the site, with ?ref= so a sign-up after it is credited to the post. */
function withRef(href, ref) {
    const [where, hash] = href.split('#');
    if (/[?;]ref=/.test(where)) return href;
    return `${where}${where.includes('?') ? '&amp;' : '?'}ref=${ref}${hash === undefined ? '' : `#${hash}`}`;
}

/** **bold** and [text](link) in one escaped line. A link may go to an https:// page or a page on this site, nowhere else. */
function inline(text, ref) {
    return esc(text)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
            // "/\host" and "//host" leave the site in a browser, so neither counts as a page here.
            if (/^\/(?![/\\])/.test(href)) return `<a href="${withRef(href, ref)}">${label}</a>`;
            if (href.startsWith('https://')) {
                return `<a href="${href}"${href.startsWith(seo.SITE + '/') ? '' : ' rel="nofollow noopener"'}>${label}</a>`;
            }
            return label;
        });
}

/**
 * A post's Markdown as HTML: "## " and "### " headings, "- " and "1. " lists,
 * paragraphs split by blank lines, and inline() inside each. A line straight
 * after a list item continues that item; items with blank lines between them
 * are still one list. Anything else is text.
 */
function renderBody(md, ref) {
    const out = [];
    let para = [];
    let list = null;
    let gap = false; // a blank line since the list's last item
    const flush = () => {
        if (para.length) out.push(`<p>${inline(para.join(' '), ref)}</p>`);
        if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i, ref)}</li>`).join('')}</${list.tag}>`);
        para = [];
        list = null;
        gap = false;
    };
    for (const line of String(md).split(/\r?\n/).map((l) => l.trim())) {
        const heading = line.match(/^(#{1,6})\s+(.+)$/);
        const item = line.match(/^(?:([-*+])|\d+[.)])\s+(.+)$/);
        if (!line) {
            if (list) gap = true;
            else flush();
        } else if (heading) {
            flush();
            const h = heading[1].length < 3 ? 'h2' : 'h3';
            out.push(`<${h}>${inline(heading[2], ref)}</${h}>`);
        } else if (item) {
            const tag = item[1] ? 'ul' : 'ol';
            if (para.length || (list && list.tag !== tag)) flush();
            if (!list) list = { tag, items: [] };
            list.items.push(item[2]);
            gap = false;
        } else if (list && !gap) {
            list.items[list.items.length - 1] += ` ${line}`;
        } else {
            if (list) flush();
            para.push(line);
        }
    }
    flush();
    return out.join('\n');
}

const STYLE = `
/* The internship pages' language (routes/internships.js): black, one gold accent, mono labels. */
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
h1{font-family:'Outfit',sans-serif;font-weight:900;line-height:1.02;letter-spacing:-.03em;font-size:clamp(34px,6vw,64px);text-wrap:balance;max-width:900px;}
h1 em,.cta h2 em{font-style:normal;color:var(--gold);}
.lede{max-width:680px;margin-top:20px;font-size:17px;color:var(--soft);}
.sub{font-size:15px;color:var(--soft);padding-bottom:56px;}
.posts{list-style:none;display:grid;gap:12px;padding-bottom:56px;max-width:760px;}
.posts a{display:block;text-decoration:none;border:1px solid var(--line);border-radius:16px;padding:20px 22px;background:var(--card);}
.posts a:hover{border-color:var(--gold);}
.posts time{font-family:'IBM Plex Mono',monospace;font-size:11px;letter-spacing:.08em;color:var(--muted);}
.posts h2{font-family:'Outfit',sans-serif;font-weight:800;font-size:22px;letter-spacing:-.01em;margin-top:6px;text-wrap:balance;}
.posts p{margin-top:6px;font-size:14.5px;color:var(--soft);}
.post{padding-bottom:40px;font-size:17px;line-height:1.75;color:var(--soft);}
.post>*{max-width:700px;}
.post>:first-child{margin-top:0;}
.post h2{font-family:'Outfit',sans-serif;font-weight:800;font-size:clamp(22px,3vw,28px);line-height:1.2;letter-spacing:-.015em;color:var(--ink);margin-top:40px;text-wrap:balance;}
.post h3{font-size:18px;font-weight:800;line-height:1.35;color:var(--ink);margin-top:28px;}
.post p{margin-top:16px;}
.post ul,.post ol{margin-top:16px;padding-left:1.3em;}
.post li{margin-top:8px;padding-left:4px;}
.post li::marker{color:var(--gold);}
.post strong{color:var(--ink);}
.post a{color:var(--gold);text-underline-offset:3px;}
.cta{max-width:700px;margin-bottom:56px;border:1px solid rgba(245,197,66,.45);border-radius:18px;padding:26px 24px;background:var(--card);}
.cta h2{font-family:'Outfit',sans-serif;font-weight:900;font-size:clamp(22px,3vw,28px);letter-spacing:-.02em;}
.cta p{margin-top:8px;font-size:15px;color:var(--soft);}
.ctas{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center;margin-top:20px;}
.go{display:inline-block;background:var(--ink);color:#000;text-decoration:none;font-weight:900;font-size:15px;border-radius:999px;padding:14px 26px;}
.go:hover{background:var(--gold);}
.alt{font-size:14px;font-weight:700;color:var(--soft);text-underline-offset:4px;}
footer{padding-top:30px;padding-bottom:60px;border-top:1px solid var(--line);font-size:13px;color:var(--muted);display:flex;flex-wrap:wrap;gap:8px 18px;}
footer a{text-decoration:none;}
footer a:hover{color:var(--ink);}
`;

/** The page around the list or a post: the same head, bar and footer as the internship pages. */
function page({ title, description, url, type, back, apply, noindex, main, style = '' }) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<link rel="canonical" href="${url}">
<meta property="og:type" content="${type}">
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
<style>${STYLE}${style}</style>
<script src="/ref.js" defer></script>
</head>
<body>
<nav class="bar">
  <a class="back" href="${back[0]}">&larr; ${back[1]}</a>
  <span class="spacer"></span>
  <a class="join" href="${apply}">Apply</a>
</nav>
${main}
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
}

// ponytail: one page lists every post; add paging when there are a few hundred.
function renderList(posts) {
    const items = posts.map((p) => `<li><a href="/blog/${p.slug}"><time datetime="${iso(p.createdAt)}">${day(p.createdAt)}</time>`
        + `<h2>${esc(p.title)}</h2><p>${esc(p.description)}</p></a></li>`).join('\n');
    return page({
        title: 'Internship guides for students | TEN Blog',
        description: 'Guides for students from TEN on remote internships: choosing a domain, what the work involves and how the certificate works.',
        url: `${seo.SITE}/blog`,
        type: 'website',
        back: ['/', 'Home'],
        apply: '/register.html?role=student&amp;ref=blog',
        noindex: !posts.length, // an empty list is no page for Google
        main: `<header class="hero">
  <p class="eyebrow mono">TEN blog</p>
  <h1>Internship guides for <em>students</em></h1>
  <p class="lede">Choosing a domain, what the work involves, and how to get the most out of a remote internship.</p>
</header>
<main class="wrap">
${posts.length ? `<ul class="posts">\n${items}\n</ul>` : '<p class="sub">The first guides are on their way.</p>'}
</main>`
    });
}

function renderPost(p) {
    const ref = `blog-${p.slug}`;
    const url = urlOf(p.slug);
    const d = domainOf(p.domain);
    const apply = `/register.html?role=student${d ? `&amp;domain=${encodeURIComponent(d.name)}` : ''}&amp;ref=${ref}`;
    const cta = d
        ? `<h2>${esc(d.name)} <em>internship</em></h2>
  <p>${esc(internships.ABOUT[d.name] || '')}</p>
  <div class="ctas"><a class="go" href="${apply}">Apply for this internship &rarr;</a>
  <a class="alt" href="/internships/${internships.slugOf(d.name)}?ref=${ref}">See what you will work on</a></div>`
        : `<h2>Find your <em>internship</em></h2>
  <p>Remote internships in technology, business and research, with real tasks reviewed by a coordinator.</p>
  <div class="ctas"><a class="go" href="${apply}">Apply now &rarr;</a>
  <a class="alt" href="/domains?ref=${ref}">See all domains</a></div>`;
    const html = page({
        title: p.title.length <= 54 ? `${p.title} | TEN` : p.title,
        description: p.description,
        url,
        type: 'article',
        back: ['/blog', 'All guides'],
        apply,
        main: `<article>
<header class="hero">
  <p class="eyebrow mono">TEN blog · <time datetime="${iso(p.createdAt)}">${day(p.createdAt)}</time></p>
  <h1>${esc(p.title)}</h1>
  <p class="lede">${esc(p.description)}</p>
</header>
<div class="wrap post">
${renderBody(p.body, ref)}
</div>
</article>
<aside class="wrap"><div class="cta">
  ${cta}
</div></aside>`
    });
    return seo.withJsonLd(html, seo.blogPostingLd(p, url));
}

const unavailable = (res) => res.status(503).type('text').send('The blog is unavailable for a moment. Please try again.');

const router = express.Router();

router.get('/blog', async (req, res) => {
    if (!dbUp()) return unavailable(res);
    try {
        const posts = await BlogPost.find({ hidden: { $ne: true } }).sort({ createdAt: -1 })
            .select('slug title description createdAt').maxTimeMS(3000).lean();
        res.set('Cache-Control', 'no-cache').type('html').send(renderList(posts));
    } catch (err) {
        console.error('[blog] list failed:', err.message);
        unavailable(res);
    }
});

router.get('/blog/:slug', async (req, res, next) => {
    if (!SLUG.test(req.params.slug)) return next();
    if (!dbUp()) return unavailable(res);
    try {
        const p = await BlogPost.findOne({ slug: req.params.slug, hidden: { $ne: true } }).maxTimeMS(3000).lean();
        if (!p) return next();
        res.set('Cache-Control', 'no-cache').type('html').send(renderPost(p));
    } catch (err) {
        console.error('[blog] post failed:', err.message);
        unavailable(res);
    }
});

/** The fields this request sets, each checked; throws a message the agent can act on. */
function fieldsOf(b) {
    const f = {};
    for (const [k, [min, max]] of Object.entries(LIMITS)) {
        if (b[k] === undefined) continue;
        const v = typeof b[k] === 'string' ? b[k].trim() : '';
        if (v.length < min || v.length > max) throw new Error(`${k} must be ${min} to ${max} characters; it has ${v.length}.`);
        if (PROMISE.test(v)) throw new Error(`${k} promises a job, placement or stipend ("${v.match(PROMISE)[0]}"); TEN does not.`);
        f[k] = v;
    }
    if (b.domain !== undefined) {
        if (b.domain !== '' && !domainOf(b.domain)) {
            throw new Error(`domain must be '' or one of: ${internships.offered().map((d) => internships.slugOf(d.name)).join(', ')}.`);
        }
        f.domain = b.domain;
    }
    if (b.hidden !== undefined) {
        if (typeof b.hidden !== 'boolean') throw new Error('hidden must be true or false.');
        f.hidden = b.hidden;
    }
    return f;
}

const summary = (p) => ({ slug: p.slug, url: urlOf(p.slug), title: p.title, hidden: p.hidden, createdAt: p.createdAt, updatedAt: p.updatedAt });

/**
 * POST /api/blog/posts { slug, title, description, body, domain, hidden }
 * A new slug publishes a post and needs title, description and body. A slug
 * already used changes only the fields sent, so { slug, hidden: true } hides it.
 */
router.post('/api/blog/posts', async (req, res) => {
    if (!sendsKey(req, 'SEO_AGENT_KEY')) {
        return res.status(401).json({ success: false, message: 'Publishing needs SEO_AGENT_KEY as "Authorization: Bearer <key>".' });
    }
    const b = req.body || {};
    if (typeof b.slug !== 'string' || !SLUG.test(b.slug)) {
        return res.status(400).json({ success: false, message: 'slug must be 3 to 58 lowercase letters and digits, words joined by single hyphens.' });
    }
    let fields;
    try {
        fields = fieldsOf(b);
    } catch (err) {
        return res.status(400).json({ success: false, message: err.message });
    }
    if (!dbUp()) return res.status(503).json({ success: false, message: 'The database is unavailable. Try again in a minute.' });
    try {
        const known = await BlogPost.findOne({ slug: b.slug });
        if (known) {
            Object.assign(known, fields);
            await known.save();
            return res.json({ success: true, created: false, post: summary(known) });
        }
        if (!fields.title || !fields.description || !fields.body) {
            return res.status(400).json({ success: false, message: 'A new post needs title, description and body.' });
        }
        // ponytail: count, then create, so two posts sent at the same instant could both pass.
        // The agent publishes one at a time; a unique index on a week number would close it.
        const from = weekStart();
        if (await BlogPost.countDocuments({ createdAt: { $gte: from } }) >= NEW_PER_WEEK) {
            const nextAt = new Date(from.getTime() + WEEK_MS);
            return res.status(429).json({
                success: false,
                message: `At most ${NEW_PER_WEEK} new posts a week (Monday to Sunday, India time). The next one can go out from ${nextAt.toISOString()}.`,
                nextAt
            });
        }
        const post = await BlogPost.create({ slug: b.slug, ...fields });
        res.status(201).json({ success: true, created: true, post: summary(post) });
    } catch (err) {
        console.error('[blog] publish failed:', err.message);
        res.status(500).json({ success: false, message: 'The post could not be saved.' });
    }
});

/** For /sitemap.xml: /blog and every live post, or nothing while there are no posts or no database. */
router.pages = async () => {
    if (!dbUp()) return [];
    try {
        const posts = await BlogPost.find({ hidden: { $ne: true } }).select('slug updatedAt').maxTimeMS(2000).lean();
        if (!posts.length) return [];
        const newest = new Date(Math.max(...posts.map((p) => new Date(p.updatedAt).getTime())));
        return [{ url: `${seo.SITE}/blog`, lastmod: newest }, ...posts.map((p) => ({ url: urlOf(p.slug), lastmod: p.updatedAt }))];
    } catch (err) {
        console.error('[blog] sitemap entries skipped:', err.message);
        return [];
    }
};
Object.assign(router, { page, renderBody, renderList, renderPost, weekStart, NEW_PER_WEEK });

module.exports = router;

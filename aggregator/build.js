'use strict';

/**
 * TEN Internships (the aggregator): a static site built from the portal's own data
 * and from the admin sheet.
 *
 *   node aggregator/build.js                       writes aggregator/dist/
 *   SITE_URL=https://example.com node build.js     the address it is served from
 *
 * Nothing here runs on the portal's server: express serves only public/, and the
 * deploy does not build this. Cloudflare Pages builds it on every push to main,
 * and whenever the admin sheet calls its deploy hook (docs/aggregator-admin.md):
 *   root directory  aggregator        build command  node build.js
 *   output          dist              variables      SITE_URL (production only),
 *                                                    SHEET_INTERNSHIPS_CSV, SHEET_COMPANIES_CSV,
 *                                                    EMPLOYER_FORM_URL (the sheet's employer form)
 * Without SITE_URL every page says noindex, so a preview is never indexed.
 *
 * A listing can only say what the portal offers:
 *   - one internship per domain a new intern can choose (config/domains.js),
 *     described by config/domainAbout.js, with the lengths and fees read from
 *     the registration form, as routes/internships.js reads them;
 *   - one project per TEN venture (config/ventures.js);
 *   - one internship per Published row of the sheet's Internships tab. Each is
 *     applied for through the portal in the domain its row names, so it carries
 *     the same lengths, fees and certificate as that domain's internship;
 *   - unless its row has an Apply link: then it is another company's internship,
 *     found on that company's own website (docs/sourcing-agent.md). Its page says
 *     only what its row says, its Apply opens the link, and it offers a TEN
 *     internship in its domain beside it. It stays up while someone has checked
 *     it was still open within the last FRESH_DAYS days.
 * A row whose Trending gives the day it was seen trending and the report that
 * shows it comes right after the featured ones, with a Trending badge, for
 * TRENDING_DAYS days after that day.
 * The companies are companies.json, the PRD's, plus or edited by the sheet's
 * Companies tab. Only companies.json's are TEN's, and the site says "TEN
 * companies" only while it lists no other. An "upcoming" one has no page until
 * it has an internship, and a "hidden" one none at all. If the sheet cannot be
 * read, the build fails and the site already live stays up. No dependencies, so
 * Pages installs nothing.
 */
const fs = require('fs');
const path = require('path');
const { DOMAINS, SELECTABLE_DOMAIN_NAMES } = require('../config/domains');
const { VENTURES } = require('../config/ventures');
const { ABOUT, SKILLS, INDUSTRY } = require('../config/domainAbout');
const { SITE: PORTAL } = require('../utils/seo');
const COMPANIES = require('./companies.json');

const ROOT = path.join(__dirname, '..');
const NAME = 'TEN Internships';

// As in routes/internships.js, which needs express and so cannot be required here.
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const listOf = (a, and = 'and') => a.length > 1 ? `${a.slice(0, -1).join(', ')} ${and} ${a[a.length - 1]}` : a[0];
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
/** A meta description: whole words, at most n characters. */
const clip = (s, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

/** The lengths and fees on the registration form, parsed as routes/internships.js tenures() does. */
function tenures() {
    const html = fs.readFileSync(path.join(ROOT, 'public', 'register.html'), 'utf8');
    const at = html.indexOf('id="stu_tenure"');
    const select = at < 0 ? '' : html.slice(at, html.indexOf('</select>', at));
    return [...select.matchAll(/<option value="([^"]+)">[^<—]*—\s*([^<]+)<\/option>/g)]
        .map((m) => ({ name: m[1], cost: m[2].trim() }));
}

/** TEN as the portal's home page describes it to search engines, so both sites name one organisation with one list of profiles. */
function organisation() {
    const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    const org = ld && (JSON.parse(ld[1])['@graph'] || []).find((n) => n['@type'] === 'Organization');
    if (!org || !org['@id'] || !Array.isArray(org.sameAs)) throw new Error('aggregator: no Organization with an @id and sameAs in public/index.html\'s structured data');
    return org;
}

/** Every redirect to the portal says where it came from: `ref` is what the portal records against a sign-up. */
const track = (ref, content) => `ref=${ref}&utm_source=ten_internship_aggregator&utm_medium=referral`
    + `&utm_campaign=internship_discovery&utm_content=${content}`;
const portalHome = (content) => `${PORTAL}/?${track('agg', content)}`;
/** The portal keeps a ref of at most 64 characters (utils/signupRef.js), so a long address is cut short. */
const refOf = (slug) => `agg-${slug}`.slice(0, 64);
const applyUrl = (job) => `${PORTAL}/register.html?role=student&domain=${encodeURIComponent(job.domain)}`
    + `&${track(refOf(job.slug), job.slug)}`;

const HTTPS = /^https:\/\/[^\s"<>]+$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 2026-12-31 as "31 December 2026", or null when it is not a real date written that way. */
function dateOf(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(d.getTime()) || !d.toISOString().startsWith(iso)) return null;
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** Days a listing stays up after its deadline (PRD 7: a configurable grace period). */
const GRACE_DAYS = Math.max(0, Number(process.env.EXPIRY_GRACE_DAYS) || 0);
/** Days another company's internship stays up after it was last checked open. The sourcing agent checks weekly. */
const FRESH_DAYS = 14;
/** Days an internship is marked Trending after the day it was seen trending. The sourcing agent renews it weekly while it still is. */
const TRENDING_DAYS = 14;

/** The rows of a CSV file. A quoted field may hold commas, line breaks and "" for a quote, as Google Sheets writes them. */
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch !== '"') field += ch;
            else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') { row.push(field); field = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(field); rows.push(row); row = []; field = '';
        } else field += ch;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows;
}

/** The columns each tab of the admin sheet must have. Without them it is not the sheet: perhaps a sign-in page. */
const SHEET_COLUMNS = {
    Internships: ['status', 'company', 'title', 'domain', 'description'],
    Companies: ['name']
};

/** A tab's rows, keyed by its lower-cased headers, each with the row number the sheet shows. */
function records(text, tab) {
    const [head = [], ...rows] = parseCsv(text.replace(/^﻿/, ''));
    const keys = head.map((h) => h.trim().toLowerCase());
    const missing = SHEET_COLUMNS[tab].filter((k) => !keys.includes(k));
    if (missing.length) throw new Error(`aggregator: the sheet's ${tab} tab has no ${listOf(missing)} column${missing.length > 1 ? 's' : ''}`);
    return rows.map((r, i) => ({ ...Object.fromEntries(keys.map((k, j) => [k, (r[j] || '').trim()])), rowNumber: i + 2 }))
        .filter((r) => keys.some((k) => r[k]));
}

/** The admin sheet, each tab published to the web as CSV (docs/aggregator-admin.md). A tab with no address is empty. */
async function loadSheet(env = process.env) {
    const read = async (tab, url) => {
        if (!url) return [];
        const res = await fetch(url);
        if (!res.ok) throw new Error(`aggregator: the sheet's ${tab} tab answered ${res.status}`);
        return records(await res.text(), tab);
    };
    return { internships: await read('Internships', env.SHEET_INTERNSHIPS_CSV), companies: await read('Companies', env.SHEET_COMPANIES_CSV) };
}

/** What an intern does in a domain's internship. A sheet row without its own Responsibilities says the same. */
const stepsIn = (domain) => [
    `Do real ${domain} work, released one task at a time.`,
    'Mark your attendance every day.',
    'Submit each task in the portal for a coordinator to review.',
    'Finish your tasks with 75% attendance or better to receive verifiable documents.'
].map(esc);

function companiesAndListings({ sheet = { internships: [], companies: [] }, now = Date.now() } = {}) {
    const problems = [];
    const companies = COMPANIES.map((c) => ({ ...c, ten: true, slug: slugOf(c.name) }));
    const bySlug = new Map(companies.map((c) => [c.slug, c]));
    if (bySlug.size !== companies.length) throw new Error('aggregator: two companies in companies.json share a slug');
    for (const c of companies) {
        for (const k of ['website', 'linkedin']) {
            if (c[k] && !HTTPS.test(c[k])) throw new Error(`aggregator: ${c.name}'s ${k} is not an https address`);
        }
    }

    // The Companies tab edits a company, found by its name, or adds one. A blank cell keeps what the site has.
    for (const r of sheet.companies) {
        const at = `Companies row ${r.rowNumber}`;
        const slug = slugOf(r.name);
        if (!slug) { problems.push(`${at} is skipped: it has no name`); continue; }
        const edit = {};
        if (r.industry) edit.industry = r.industry;
        if (r.description) edit.description = r.description;
        for (const k of ['website', 'linkedin']) {
            if (HTTPS.test(r[k] || '')) edit[k] = r[k];
            else if (r[k]) problems.push(`${at}: its ${k} "${r[k]}" does not start with https://, so it is left out`);
        }
        const status = (r.status || '').toLowerCase();
        if (['active', 'upcoming', 'hidden'].includes(status)) edit.status = status;
        else if (status) problems.push(`${at}: its status "${r.status}" is not Active, Upcoming or Hidden, so it is ignored`);
        const known = bySlug.get(slug);
        if (known) Object.assign(known, edit);
        else {
            const added = { name: r.name, status: 'active', ...edit, slug };
            companies.push(added);
            bySlug.set(slug, added);
        }
    }

    const lengths = tenures();
    if (!lengths.length) throw new Error('aggregator: no lengths found in public/register.html #stu_tenure');
    const free = lengths.filter((l) => /free/i.test(l.cost)).map((l) => l.name.toLowerCase());
    const span = `${lengths[0].name} to ${lengths[lengths.length - 1].name}`.toLowerCase();

    const ten = bySlug.get('ten');
    const domains = DOMAINS.filter((d) => d.selectable).map((d) => {
        const missing = Object.entries({ ABOUT, SKILLS, INDUSTRY }).filter(([, map]) => !map[d.name]).map(([k]) => k);
        if (missing.length) throw new Error(`aggregator: add "${d.name}" to ${missing.join(', ')} in config/domainAbout.js`);
        const title = `${d.name.replace(/ Intern$/, '')} Intern`;
        const slug = slugOf(`${title} ${ten.slug}`);
        return {
            slug, title, company: ten, domain: d.name,
            industry: INDUSTRY[d.name], skills: SKILLS[d.name], summary: ABOUT[d.name], about: [ABOUT[d.name]],
            duration: span[0].toUpperCase() + span.slice(1),
            fee: free.length ? `Free for ${listOf(free, 'or')}` : 'See lengths and fees',
            eligibility: 'Open to students',
            certificate: 'Verifiable, with 75% attendance and your tasks finished',
            lengths,
            doing: stepsIn(d.name),
            more: { href: `${PORTAL}/internships/${slugOf(d.name)}?ref=${refOf(slug)}`, text: `The ${d.name} internship on TEN Virtual Internships, with its task plan` }
        };
    });

    // Listed only while a newcomer can join it: joining needs one of the venture's domains,
    // and only the open ones take new sign-ups (config/domains.js).
    const ventures = VENTURES.filter((v) => v.domains.some((d) => SELECTABLE_DOMAIN_NAMES.includes(d))).map((v) => {
        const company = bySlug.get(slugOf(v.name));
        if (!company) throw new Error(`aggregator: venture "${v.name}" is not in companies.json`);
        const weeks = v.milestones.length * 2; // routes/ventures.js gives each milestone two weeks
        return {
            slug: slugOf(`Project Intern ${company.slug}`), title: 'Project Intern', company, domain: v.leadDomain,
            industry: INDUSTRY[v.leadDomain], skills: v.skills, summary: v.summary, about: [v.about, v.project],
            duration: `${weeks} weeks, alongside a TEN internship`,
            fee: 'Free',
            eligibility: `TEN interns in ${listOf(v.domains, 'or')}`,
            doing: v.milestones.map((m, i) => `<b>Weeks ${2 * i + 1}–${2 * i + 2}: ${esc(m.title)}.</b> ${esc(m.about)}`),
            join: [
                `Apply for a TEN internship in ${listOf(v.domains, 'or')}.`,
                `Once you are signed in, open <a href="${esc(`${PORTAL}/ventures/${v.slug}`)}">the project's page</a> on TEN Virtual Internships and press Join.`,
                `Work through the milestones over ${weeks} weeks, with a leader.`
            ],
            note: 'This is one of TEN\'s own ventures. Joining is free, does not replace your internship tasks, and is not a job or placement offer.'
        };
    });

    // The Internships tab: each Published row is one more internship. It is applied for through the portal
    // in the row's domain, so it keeps that domain internship's lengths, fees and certificate. A row with an
    // Apply link is another company's, applied for on its website: it says only what its row says.
    const byDomain = new Map(domains.map((j) => [j.domain.toLowerCase(), j]));
    const taken = new Set([...domains, ...ventures].map((j) => j.slug));
    const fromSheet = [];
    for (const r of sheet.internships) {
        if (r.status.toLowerCase() !== 'published') continue;
        const at = `Internships row ${r.rowNumber}`;
        const company = bySlug.get(slugOf(r.company));
        const base = byDomain.get(r.domain.toLowerCase());
        const deadline = r.deadline ? dateOf(r.deadline) : '';
        const link = r['apply link'] || '';
        const checked = link ? dateOf(r.checked || '') : '';
        const why = !r.title ? 'it has no title'
            : !r.description ? 'it has no description'
            : !company ? `no company is called "${r.company}"`
            : !base ? `"${r.domain}" is not a domain on the registration form`
            : deadline === null ? `its deadline "${r.deadline}" is not a date written like 2026-12-31`
            : link && !HTTPS.test(link) ? `its apply link "${link}" does not start with https://`
            : link && !r.location ? 'an internship with an apply link needs its location'
            : checked === null ? `an internship with an apply link needs the day it was last checked open, written like 2026-12-31${r.checked ? `, not "${r.checked}"` : ''}` : '';
        if (why) { problems.push(`${at} is not on the site: ${why}`); continue; }
        // The deadline is the last day to apply, in India. The listing goes at the first build after it, plus any grace days.
        if (deadline && Date.parse(`${r.deadline}T23:59:59.999+05:30`) + GRACE_DAYS * 864e5 < now) continue;
        // Another company's posting can close without a deadline, so it stays up only while someone keeps checking it.
        if (checked && Date.parse(`${r.checked}T23:59:59.999+05:30`) + FRESH_DAYS * 864e5 < now) {
            problems.push(`${at} is not on the site: it was last checked open on ${checked}, more than ${FRESH_DAYS} days ago`);
            continue;
        }
        const slug = slugOf(`${r.title} ${company.slug}`);
        if (taken.has(slug)) { problems.push(`${at} is not on the site: another internship already has its address, /internships/${slug}`); continue; }
        taken.add(slug);
        // Trending: the day it was seen trending and a link to the report that shows it.
        const [, day = '', story = ''] = (r.trending || '').match(/^(\S+)\s+(\S+)$/) || [];
        const seen = dateOf(day) && HTTPS.test(story) && Date.parse(`${day}T00:00:00+05:30`) <= now ? dateOf(day) : null;
        if (r.trending && !seen) {
            problems.push(`${at}: its trending "${r.trending}" is not the day it was seen trending and a link, written like 2026-12-31 https://..., so it shows no Trending badge`);
        }
        const trending = seen && Date.parse(`${day}T23:59:59.999+05:30`) + TRENDING_DAYS * 864e5 >= now ? { on: seen, story } : null;
        const about = r.description.split(/\s*\n\s*/).filter(Boolean);
        const steps = (r.responsibilities || '').split(/\s*\n\s*/).filter(Boolean);
        const skills = (r.skills || '').split(/\s*[,\n]\s*/).filter(Boolean);
        fromSheet.push({
            ...base, slug, title: r.title, company,
            industry: r.industry || base.industry,
            skills: skills.length || link ? skills : base.skills,
            summary: about[0], about,
            doing: steps.length || link ? steps.map(esc) : base.doing,
            duration: r.duration || (link ? '' : base.duration),
            eligibility: r.eligibility || (link ? '' : base.eligibility),
            location: r.location, stipend: r.stipend, deadline, openings: r.openings,
            featured: /^(yes|y|true|1)$/i.test(r.featured || ''),
            trending,
            more: { ...base.more, href: base.more.href.replace(/ref=[^&]*/, `ref=${refOf(slug)}`) },
            // None of TEN's lengths, fees or certificate: the company sets its own.
            ...(link ? { applyLink: link, checked, lengths: null, fee: null, certificate: null } : {})
        });
    }

    // Featured internships first, then trending ones. Otherwise the sheet's, in its order, then the portal's own.
    const listings = [...fromSheet, ...domains, ...ventures]
        .filter((j) => j.company.status !== 'hidden')
        .map((j) => ({ ...j, location: j.location || 'Remote', stipend: j.stipend || (j.applyLink ? '' : 'Unpaid') }))
        .sort((a, b) => Boolean(b.featured) - Boolean(a.featured) || Boolean(b.trending) - Boolean(a.trending));
    for (const c of companies) c.jobs = listings.filter((j) => j.company === c);
    // An upcoming company stays a draft until it has an internship (PRD 3.2). A hidden one never shows.
    const shown = companies.filter((c) => c.status !== 'hidden' && (c.status !== 'upcoming' || c.jobs.length));
    return { companies: shown, listings, domainCount: domains.length, lengths, problems };
}

/** The company's mark: TEN's logo, or its initials in TEN's colours. */
function logo(c, size = 44) {
    if (c.slug === 'ten') return `<img class="logo" src="/logo.png" alt="" width="${size}" height="${size}">`;
    const words = c.name.replace(/^TENX? /, '').split(/\s+/);
    const initials = (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
    return `<span class="logo mono" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px" aria-hidden="true">${esc(initials)}</span>`;
}

function card(j) {
    const q = [j.title, j.company.name, j.industry, j.domain, ...j.skills, j.summary].join(' ').toLowerCase();
    const extra = j.skills.length - 4;
    return `<li class="card" data-industry="${esc(j.industry)}" data-company="${esc(j.company.name)}" data-q="${esc(q)}">
  <div class="card-top">${logo(j.company)}<div><h3><a href="/internships/${j.slug}">${esc(j.title)}</a></h3><p class="co">${esc(j.company.name)} · ${esc(j.industry)}</p></div></div>
  <p class="meta">${[j.location, j.duration.replace(/, alongside.*/, ''), j.stipend].filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join('')}</p>
  ${j.skills.length ? `<ul class="skills">${j.skills.slice(0, 4).map((s) => `<li>${esc(s)}</li>`).join('')}${extra > 0 ? `<li class="more">+${extra}</li>` : ''}</ul>` : ''}
  <p class="card-foot">${j.featured ? '<span class="badge badge-feat">Featured</span>' : j.trending ? '<span class="badge badge-trend">Trending</span>' : `<span class="badge">${j.applyLink ? 'Apply on company site' : 'TEN programme'}</span>`}<span class="go" aria-hidden="true">View internship →</span></p>
</li>`;
}

function companyCard(c) {
    const q = [c.name, c.industry || '', c.description || ''].join(' ').toLowerCase();
    return `<li class="card company" data-industry="${esc(c.industry || '')}" data-q="${esc(q)}">
  <div class="card-top">${logo(c)}<div><h3><a href="/companies/${c.slug}">${esc(c.name)}</a></h3><p class="co">${esc(c.industry || (c.ten ? 'TEN company' : 'Company'))}</p></div></div>
  ${c.description ? `<p class="desc">${esc(c.description)}</p>` : ''}
  <p class="card-foot"><span class="${c.jobs.length ? 'badge badge-green' : 'badge badge-quiet'}">${c.jobs.length ? `${plural(c.jobs.length, 'internship')}` : 'No internships listed'}</span><span class="go" aria-hidden="true">View company →</span></p>
</li>`;
}

const crumbs = (trail) => `<nav class="crumbs" aria-label="Breadcrumb"><ol>${trail.map(([text, href]) => href
    ? `<li><a href="${href}">${esc(text)}</a></li>` : `<li aria-current="page">${esc(text)}</li>`).join('')}</ol></nav>`;

const filters = (selects) => `<form class="filters" id="filters" role="search" hidden>
  <label class="field grow"><span class="sr">Search</span><input name="q" type="search" placeholder="Search by role, skill, company or industry" autocomplete="off"></label>
  ${selects.filter(([, , values]) => values.length > 1).map(([name, all, values]) => `<label class="field"><span class="sr">${esc(all)}</span><select name="${name}"><option value="">${esc(all)}</option>${values.map((v) => `<option>${esc(v)}</option>`).join('')}</select></label>`).join('\n  ')}
  <button class="btn btn-line" type="reset">Clear</button>
</form>`;

const uniq = (a) => [...new Set(a)].filter(Boolean).sort();

/**
 * Writes the site. `sheet` is what loadSheet() read, `now` the moment deadlines are measured against,
 * and `employerForm` the address of the form employers submit internships through.
 */
function build(out = path.join(__dirname, 'dist'), siteUrl = process.env.SITE_URL || '', { sheet, now, employerForm } = {}) {
    const indexable = Boolean(siteUrl);
    const site = (siteUrl || process.env.CF_PAGES_URL || 'http://localhost:8788').replace(/\/+$/, '');
    const { companies, listings, domainCount, lengths, problems } = companiesAndListings({ sheet, now });
    const form = HTTPS.test(employerForm || '') ? employerForm : '';
    if (employerForm && !form) problems.push(`EMPLOYER_FORM_URL "${employerForm}" does not start with https://, so For employers links to no form`);
    const ORG = organisation();
    // The site says "TEN companies", and that every internship is applied for through the portal, only while both are true.
    const tenOnly = companies.every((c) => c.ten);
    const viaTen = listings.every((j) => !j.applyLink);
    const cos = (n) => (tenOnly ? plural(n, 'TEN company', 'TEN companies') : plural(n, 'company', 'companies'));

    // What students ask, answered with what the site already says. The home page shows the answers and
    // marks them up as an FAQPage for search engines and AI assistants; llms.txt repeats them.
    const lower = (l) => l.name.toLowerCase();
    const free = lengths.filter((l) => /free/i.test(l.cost));
    const fees = lengths.filter((l) => !free.includes(l)).map((l) => `${(l.cost.match(/₹\s*[\d,]+/) || [l.cost])[0]} for ${lower(l)}`);
    const faq = [
        ['How do I apply for an internship here?', viaTen
            ? 'Open the internship and press Apply Through TEN Virtual Internships. You register there as a student, in the internship\'s domain, and choose how long your internship lasts.'
            : 'Open the internship and press its Apply button. Through TEN Virtual Internships, you register there as a student, in the internship\'s domain, and choose how long your internship lasts. An internship TEN found on another company\'s website is applied for on that website, with the company.'],
        ['How long is a TEN internship?', `You choose the length when you register: ${listOf(lengths.map(lower), 'or')}.`],
        ['Does a TEN internship cost anything?', [free.length ? `It is free if you choose ${listOf(free.map(lower), 'or')}.` : '', fees.length ? `The other lengths cost ${listOf(fees)}.` : ''].join(' ').trim()],
        ['Do TEN internships pay a stipend?', 'No, TEN\'s own internships are unpaid. An internship from another company shows its stipend on its page, if it has one.'],
        ['Do I get a certificate?', viaTen ? 'Yes, a verifiable one. You receive it when you finish your tasks with 75% attendance or better.'
            : 'From a TEN internship, yes: a verifiable one, when you finish your tasks with 75% attendance or better. An internship at another company gives what that company offers.'],
        ['Are TEN internships remote?', 'Yes, TEN\'s own internships are remote. Your tasks are released one at a time, you mark your attendance every day, and a coordinator reviews each task you submit. Each listing shows its location.'],
        ['How can a company list its internship here?', `${form ? 'Submit it with the form under For employers on this page.' : 'Write to hr@entrepreneurshipnetwork.net.'} TEN reviews each internship before it is published, and students apply through TEN Virtual Internships.`]
    ];
    const hiring = companies.filter((c) => c.jobs.length);
    const industries = uniq([...listings.map((j) => j.industry), ...companies.map((c) => c.industry)])
        .map((name) => ({ name, jobs: listings.filter((j) => j.industry === name), companies: companies.filter((c) => c.industry === name) }))
        .sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name));
    const indexed = []; // the pages that may be indexed: sitemap.xml and llms.txt list them

    fs.rmSync(out, { recursive: true, force: true });
    const put = (rel, content) => {
        fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
        fs.writeFileSync(path.join(out, rel), content);
    };

    const page = ({ file, url, title, description, body, nav, noindex, script, ld }) => {
        if (!noindex) indexed.push({ url, title, description });
        const here = (n) => (nav === n ? ' aria-current="page"' : '');
        put(file, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="google-site-verification" content="nIblNQNZP5XkTOgOpRCpuf792kkWhYNZrBec7SCjiN4">
<meta name="google-site-verification" content="q6634FAlfCyjTOrHTJ1tGjzx7Fe4vduMHvLhFnfQv7k">
${noindex || !indexable ? '<meta name="robots" content="noindex">\n' : ''}<link rel="canonical" href="${esc(site + url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(site + url)}">
<meta property="og:image" content="${esc(site)}/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b1e3c">
<link rel="icon" href="/logo.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/style.css">
${script ? '<script src="/filter.js" defer></script>\n' : ''}${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n` : ''}</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap top-in">
    <a class="brand" href="/"><img src="/logo.png" alt="" width="36" height="36"><span><b>TEN</b> Internships</span></a>
    <nav class="nav" aria-label="Main">
      <a href="/internships"${here('internships')}>Internships</a>
      <a href="/companies"${here('companies')}>Companies</a>
      <a href="/industries"${here('industries')}>Industries</a>
      <a href="/#resources">Career resources</a>
      <a href="/#employers">For employers</a>
      <a class="btn btn-go" href="${esc(portalHome('nav'))}">Explore TEN Virtual Internships</a>
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div>
      <a class="brand" href="/"><img src="/logo.png" alt="" width="32" height="32"><span><b>TEN</b> Internships</span></a>
      <p>${tenOnly ? 'Internships from across TEN, The Entrepreneurship Network.' : 'Internships from TEN, The Entrepreneurship Network, and other companies.'} ${viaTen ? 'You apply for every one of them through TEN Virtual Internships.' : 'Each one says where you apply for it.'}</p>
    </div>
    <ul>
      <li><a href="/internships">Internships</a></li>
      <li><a href="/companies">Companies</a></li>
      <li><a href="/industries">Industries</a></li>
      <li><a href="${esc(portalHome('footer'))}">TEN Virtual Internships</a></li>
      <li><a href="https://entrepreneurshipnetwork.net">The Entrepreneurship Network</a></li>
      <li><a href="https://www.linkedin.com/company/the-entrepreneurship-network">TEN on LinkedIn</a></li>
    </ul>
  </div>
</footer>
</body>
</html>
`);
    };

    const applyBand = (heading, text, href, label = 'Explore TEN Virtual Internships') => `<section class="band"><div class="wrap band-in">
  <div><h2>${esc(heading)}</h2><p>${esc(text)}</p></div>
  <a class="btn btn-go btn-lg" href="${esc(href)}">${esc(label)}</a>
</div></section>`;

    // Home
    page({
        file: 'index.html', url: '/',
        title: `${NAME}: find your next internship`,
        description: clip(`Find internships ${tenOnly ? 'across TEN companies' : 'at TEN and other companies'}: ${plural(listings.length, listings.every((j) => j.location === 'Remote') ? 'remote internship' : 'internship')} in ${listOf(industries.filter((i) => i.jobs.length).map((i) => i.name.toLowerCase()))}.${viaTen ? ' Apply through TEN Virtual Internships.' : ''}`),
        ld: { '@context': 'https://schema.org', '@graph': [
            ORG,
            { '@type': 'WebSite', '@id': `${site}/#website`, name: NAME, url: `${site}/`, publisher: { '@id': ORG['@id'] } },
            { '@type': 'FAQPage', '@id': `${site}/#faq`, mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
        ] },
        body: `<section class="hero"><div class="wrap">
  <h1>Find Your Next <em>Internship</em></h1>
  <p class="lede">Explore internships from TEN's companies and ventures${tenOnly ? '' : ' and from other companies'}${viaTen ? ', and apply through TEN Virtual Internships.' : '. Each one says where to apply: through TEN Virtual Internships, or on the company\'s own website.'}</p>
  <form class="search" action="/internships" method="get" role="search">
    <label class="sr" for="home-q">Search internships</label>
    <input id="home-q" name="q" type="search" placeholder="Role, skill, company or industry" autocomplete="off">
    <button class="btn btn-go" type="submit">Search</button>
  </form>
  <p class="hero-links"><a class="btn btn-light" href="/internships">Explore Internships</a><a class="btn btn-ghost" href="/companies">Explore Companies</a></p>
  <ul class="stats">
    <li><b>${listings.length}</b> internships</li>
    <li><b>${hiring.length}</b> companies hiring</li>
    <li><b>${industries.filter((i) => i.jobs.length).length}</b> industries</li>
  </ul>
</div></section>
<section class="sec"><div class="wrap">
  <div class="sec-head"><h2>Internships open now</h2><a href="/internships">See all ${listings.length} internships →</a></div>
  <ul class="cards">${listings.slice(0, 6).map(card).join('\n')}</ul>
</div></section>
<section class="sec alt"><div class="wrap">
  <div class="sec-head"><h2>Explore by industry</h2><a href="/industries">All industries →</a></div>
  <ul class="chips">${industries.filter((i) => i.jobs.length).map((i) => `<li><a href="/internships?industry=${encodeURIComponent(i.name)}">${esc(i.name)} <span>${i.jobs.length}</span></a></li>`).join('')}</ul>
</div></section>
<section class="sec"><div class="wrap">
  <div class="sec-head"><h2>Companies hiring interns</h2><a href="/companies">All ${companies.length} companies →</a></div>
  <ul class="cards">${hiring.map(companyCard).join('\n')}</ul>
</div></section>
<section class="sec alt" id="resources"><div class="wrap">
  <div class="sec-head"><h2>Career resources</h2></div>
  <ul class="cards resources">
    <li class="card"><h3><a href="/resume">Build your resume</a></h3><p>TEN's Resume Portal builds an ATS-proof resume and checks it against a real job description. See what ₹150 gets you before you pay.</p></li>
    <li class="card"><h3><a href="/mentors">Find a mentor</a></h3><p>Choose a TEN mentor for a one-to-one online session, from ₹250. See how booking works before you pay.</p></li>
    <li class="card"><h3><a href="${esc(`${PORTAL}/blog`)}">Read the TEN blog</a></h3><p>Articles on internships, skills and careers from TEN Virtual Internships.</p></li>
    <li class="card"><h3><a href="${esc(`${PORTAL}/overview`)}">How a TEN internship works</a></h3><p>Tasks, attendance, reviews and the certificate, step by step.</p></li>
  </ul>
</div></section>
<section class="sec" id="employers"><div class="wrap"><div class="narrow">
  <h2>For employers</h2>
  <p>Companies outside TEN can list their internships here. TEN reviews each one before it is published, and students apply through TEN Virtual Internships.${form ? '' : ' To list yours, write to <a href="mailto:hr@entrepreneurshipnetwork.net">hr@entrepreneurshipnetwork.net</a>.'}</p>
  ${form ? `<p><a class="btn btn-line" href="${esc(form)}">Submit an internship</a></p>
  <p>Questions? Write to <a href="mailto:hr@entrepreneurshipnetwork.net">hr@entrepreneurshipnetwork.net</a>.</p>` : ''}
</div></div></section>
<section class="sec alt" id="faq"><div class="wrap"><div class="narrow">
  <h2>Questions about TEN internships</h2>
  ${faq.map(([q, a]) => `<h3>${esc(q)}</h3>\n  <p>${esc(a)}</p>`).join('\n  ')}
</div></div></section>
${applyBand('Start your internship with TEN', `Remote internships in ${domainCount} domains, with real tasks, a coordinator's review and a verifiable certificate.`, portalHome('home-band'))}`
    });

    // The listing directory
    page({
        file: 'internships.html', url: '/internships', nav: 'internships', script: true,
        title: `Internships at ${tenOnly ? 'TEN companies' : 'TEN and other companies'} | ${NAME}`,
        description: `${plural(listings.length, 'internship')} from ${cos(hiring.length)}, searchable by role, skill, company and industry.${viaTen ? ' Apply through TEN Virtual Internships.' : ''}`,
        body: `<section class="head"><div class="wrap">
  ${crumbs([['Home', '/'], ['Internships']])}
  <h1>Internships</h1>
  <p class="lede">${plural(listings.length, 'internship')} from ${cos(hiring.length)}. ${viaTen ? 'You apply for each one through TEN Virtual Internships.' : 'Each one says where you apply for it.'}</p>
</div></section>
<section class="sec tight"><div class="wrap">
  ${filters([['industry', 'All industries', uniq(listings.map((j) => j.industry))], ['company', 'All companies', uniq(listings.map((j) => j.company.name))]])}
  <p class="count" id="count" data-noun="internship|internships" aria-live="polite">${plural(listings.length, 'internship')}</p>
  <ul class="cards" id="list">${listings.map(card).join('\n')}</ul>
  <p class="empty" id="empty" hidden>No internship matches that. <a href="/internships">Show them all</a>.</p>
</div></section>`
    });

    // One page per internship
    const slugs = new Set();
    for (const j of listings) {
        if (slugs.has(j.slug)) throw new Error(`aggregator: two internships share the address /internships/${j.slug}`);
        slugs.add(j.slug);
        const c = j.company;
        const related = [...listings.filter((o) => o !== j && o.industry === j.industry), ...listings.filter((o) => o.industry !== j.industry)].slice(0, 3);
        const fact = (term, value) => `<div><dt>${term}</dt><dd>${esc(value)}</dd></div>`;
        const area = j.domain.replace(/ Intern$/, ''); // "Space Intern" is the Space domain
        page({
            file: `internships/${j.slug}.html`, url: `/internships/${j.slug}`, nav: 'internships',
            title: `${j.title} at ${c.name} | ${NAME}`,
            description: clip(j.location === 'Remote' ? `Remote ${j.title} at ${c.name}: ${j.summary}` : `${j.title} at ${c.name}, ${j.location}: ${j.summary}`),
            body: `<section class="head"><div class="wrap">
  ${crumbs([['Home', '/'], ['Internships', '/internships'], [`${j.title}, ${c.name}`]])}
  <div class="title-row">${logo(c, 56)}<div>
    <h1>${esc(j.title)}</h1>
    <p class="co"><a href="/companies/${c.slug}">${esc(c.name)}</a> · ${esc(j.industry)} · ${esc(j.location)}</p>
  </div></div>
  <p class="badges">${j.featured ? '<span class="badge badge-feat">Featured</span>' : ''}${j.trending ? '<span class="badge badge-trend">Trending</span>' : ''}<span class="badge">${j.applyLink ? 'Apply on company site' : 'TEN programme'}</span>${j.stipend ? `<span class="badge badge-quiet">${esc(j.stipend)}</span>` : ''}</p>
</div></section>
<section class="sec tight"><div class="wrap detail">
  <div class="detail-main">
    <section><h2>About the internship</h2>${j.about.map((p) => `<p>${esc(p)}</p>`).join('')}</section>
    ${j.doing.length ? `<section><h2>What you will do</h2><ul class="ticks">${j.doing.map((d) => `<li>${d}</li>`).join('')}</ul></section>` : ''}
    ${j.skills.length ? `<section><h2>Skills you will use</h2><ul class="skills big">${j.skills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>` : ''}
    ${j.lengths ? `<section><h2>Lengths and fees</h2><p>You choose the length when you register. Shorter internships cover fewer tasks.</p><ul class="lengths">${j.lengths.map((l) => `<li${/free/i.test(l.cost) ? ' class="free"' : ''}><b>${esc(l.name)}</b><span>${esc(l.cost)}</span></li>`).join('')}</ul></section>` : ''}
    ${j.join ? `<section><h2>How to join</h2><ol class="steps">${j.join.map((s) => `<li>${s}</li>`).join('')}</ol><p class="note">${esc(j.note)}</p></section>` : ''}
    <section><h2>About ${esc(c.name)}</h2>${c.description ? `<p>${esc(c.description)}</p>` : ''}<p class="links"><a href="/companies/${c.slug}">Company profile</a>${c.website ? `<a href="${esc(c.website)}">Website</a>` : ''}${c.linkedin ? `<a href="${esc(c.linkedin)}">LinkedIn</a>` : ''}</p></section>
  </div>
  <aside class="detail-side">
    <div class="facts-card">
      <dl class="facts">
        ${fact('Location', j.location)}
        ${fact('Duration', j.duration || 'Not listed')}
        ${fact('Stipend', j.stipend || 'Not listed')}
        ${j.fee ? fact('Fee', j.fee) : ''}
        ${fact('Eligibility', j.eligibility || 'Not listed')}
        ${fact('Deadline', j.deadline || 'None listed')}${j.openings ? fact('Openings', j.openings) : ''}
        ${j.certificate ? fact('Certificate', j.certificate) : ''}${j.checked ? fact('Checked open', j.checked) : ''}${j.trending
            ? `<div><dt>Trending</dt><dd><a href="${esc(j.trending.story)}" rel="nofollow">Reported on ${esc(j.trending.on)}</a></dd></div>` : ''}
      </dl>
      ${j.applyLink ? `<a class="btn btn-go btn-block" href="${esc(j.applyLink)}" rel="nofollow">Apply on ${esc(c.name)}'s website</a>
      <p class="hint">TEN found this internship on ${esc(c.name)}'s own website. You apply there, and ${esc(c.name)} chooses its interns.</p>`
        : `<a class="btn btn-go btn-block" href="${esc(applyUrl(j))}">Apply Through TEN Virtual Internships</a>`}
    </div>
  </aside>
</div></section>
<section class="band"><div class="wrap band-in">
  <div><h2>${j.applyLink ? 'Get experience with TEN too' : 'Ready to apply?'}</h2><p>${j.applyLink ? `Alongside your applications, a remote TEN internship in ${esc(area)} gives you real tasks, a coordinator's review and a verifiable certificate.` : 'Explore and apply through TEN Virtual Internships.'}</p>${j.more ? `<p class="more"><a href="${esc(j.more.href)}">${esc(j.more.text)}</a></p>` : ''}</div>
  <a class="btn btn-go btn-lg" href="${esc(applyUrl(j))}">${j.applyLink ? `Start a TEN internship in ${esc(area)}` : 'Apply Through TEN Virtual Internships'}</a>
</div></section>
<section class="sec"><div class="wrap">
  <div class="sec-head"><h2>More internships</h2><a href="/internships">See all →</a></div>
  <ul class="cards">${related.map(card).join('\n')}</ul>
</div></section>`
        });
    }

    // The company directory, and one page per company
    page({
        file: 'companies.html', url: '/companies', nav: 'companies', script: true,
        title: `${tenOnly ? 'Companies at TEN' : 'Companies'} | ${NAME}`,
        description: `${plural(companies.length, 'company', 'companies')} ${tenOnly ? 'in the TEN ecosystem' : 'on TEN Internships'}, ${hiring.length} of them with internships open now.`,
        body: `<section class="head"><div class="wrap">
  ${crumbs([['Home', '/'], ['Companies']])}
  <h1>Companies</h1>
  <p class="lede">${plural(companies.length, 'company', 'companies')} ${tenOnly ? 'across TEN, The Entrepreneurship Network' : 'from TEN, The Entrepreneurship Network, and beyond'}. ${hiring.length} of them have internships open now.</p>
</div></section>
<section class="sec tight"><div class="wrap">
  ${filters([['industry', 'All industries', uniq(companies.map((c) => c.industry))]])}
  <p class="count" id="count" data-noun="company|companies" aria-live="polite">${plural(companies.length, 'company', 'companies')}</p>
  <ul class="cards" id="list">${[...hiring, ...companies.filter((c) => !c.jobs.length)].map(companyCard).join('\n')}</ul>
  <p class="empty" id="empty" hidden>No company matches that. <a href="/companies">Show them all</a>.</p>
</div></section>`
    });

    for (const c of companies) {
        const thin = !c.description && !c.jobs.length;
        const others = [...companies.filter((o) => o !== c && o.industry && o.industry === c.industry), ...companies.filter((o) => o !== c && o.industry !== c.industry && o.jobs.length)].slice(0, 6);
        page({
            file: `companies/${c.slug}.html`, url: `/companies/${c.slug}`, nav: 'companies', noindex: thin,
            title: `${c.name}${c.jobs.length ? ' internships' : ''} | ${NAME}`,
            description: clip((c.description ? `${c.name}: ${c.description}` : `${c.name}${c.ten ? ', a TEN company' : ''}.`)
                + (c.jobs.length ? ` ${plural(c.jobs.length, 'internship')} open now.` : '')),
            body: `<section class="head"><div class="wrap">
  ${crumbs([['Home', '/'], ['Companies', '/companies'], [c.name]])}
  <div class="title-row">${logo(c, 64)}<div>
    <h1>${esc(c.name)}</h1>
    <p class="co">${esc(c.industry || (c.ten ? 'TEN company' : 'Company'))}</p>
  </div></div>
  ${c.description ? `<p class="lede">${esc(c.description)}</p>` : ''}
  <p class="links">${c.website ? `<a href="${esc(c.website)}">Website</a>` : ''}${c.linkedin ? `<a href="${esc(c.linkedin)}">LinkedIn</a>` : ''}</p>
</div></section>
<section class="sec tight"><div class="wrap">
  <div class="sec-head"><h2>${c.jobs.length ? `Internships at ${esc(c.name)} (${c.jobs.length})` : 'Internships'}</h2></div>
  ${c.jobs.length ? `<ul class="cards">${c.jobs.map(card).join('\n')}</ul>`
        : `<p class="empty-box">No internships at ${esc(c.name)} are listed right now. TEN Virtual Internships has remote internships in ${domainCount} domains.<br><a class="btn btn-go" href="${esc(portalHome(`company-${c.slug}`))}">Explore TEN Virtual Internships</a></p>`}
</div></section>
${others.length ? `<section class="sec alt"><div class="wrap">
  <div class="sec-head"><h2>${others.every((o) => o.ten) ? 'Other TEN companies' : 'Other companies'}</h2><a href="/companies">All companies →</a></div>
  <ul class="cards">${others.map(companyCard).join('\n')}</ul>
</div></section>` : ''}`
        });
    }

    // Industries
    page({
        file: 'industries.html', url: '/industries', nav: 'industries',
        title: `Internships by industry | ${NAME}`,
        description: `Internships at ${tenOnly ? 'TEN companies' : 'TEN and other companies'} by industry: ${listOf(industries.filter((i) => i.jobs.length).map((i) => i.name))}.`,
        body: `<section class="head"><div class="wrap">
  ${crumbs([['Home', '/'], ['Industries']])}
  <h1>Industries</h1>
  <p class="lede">The industries ${tenOnly ? 'TEN\'s companies' : 'these companies'} work in, and the internships open in each.</p>
</div></section>
<section class="sec tight"><div class="wrap">
  <ul class="cards">${industries.map((i) => `<li class="card industry">
    <h3>${i.jobs.length ? `<a href="/internships?industry=${encodeURIComponent(i.name)}">${esc(i.name)}</a>` : esc(i.name)}</h3>
    <p class="co">${i.jobs.length ? plural(i.jobs.length, 'internship') : 'No internships listed yet'}</p>
    ${i.companies.length ? `<p class="desc">${i.companies.map((c) => `<a href="/companies/${c.slug}">${esc(c.name)}</a>`).join(', ')}</p>` : ''}
  </li>`).join('\n')}</ul>
</div></section>`
    });

    // Career resources: what a paid TEN section gives, and what it costs, before a student pays.
    // Both buttons open the portal, which takes payment first (manual UPI, approved by TEN's team):
    // the Resume Portal through the Career Studio (config/studioPricing.js, middleware/studioGate.js),
    // mentor sessions through the Coin Marketplace (routes/v2/marketplace.js). Check the price there
    // before changing one here.
    const signUp = (slug) => `${PORTAL}/register.html?role=student&${track(`agg-${slug}`, slug)}`;
    const resumePortal = `${PORTAL}/resume-portal/?${track('agg-resume', 'resume')}`;
    // The Coin Marketplace is the first panel in #ten-extras-mount, so the browser scrolls to it.
    const mentorSessions = `${PORTAL}/student-dashboard.html?${track('agg-mentors', 'mentors')}#ten-extras-mount`;
    const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`;
    const upiStep = 'Pay by UPI: scan the QR code, then enter the UTR (the transaction reference) from your payment app.';
    for (const r of [{
        slug: 'resume', heading: 'Build your resume', product: 'TEN',
        title: `Build your resume in TEN's Resume Portal | ${NAME}`,
        description: 'Build an ATS-proof resume in TEN\'s Resume Portal and have it checked against a real job description. ₹150, paid once by UPI. See what you get before you pay.',
        lede: 'The Resume Portal is part of the TEN Career Studio. It costs ₹150, paid once, and opens as soon as TEN approves your payment. Here is what you get before you pay.',
        gets: ['An ATS-proof resume built from your real work.', 'A line-by-line check against a job description you choose.',
            'A resume you export and reuse for every application.'],
        steps: [`${link(signUp('resume'), 'Register as a student')} on TEN Virtual Internships, if you have not already.`,
            'Sign in and open the Resume Portal. You see the payment page first.', `${upiStep} The price is ₹150.`,
            'TEN checks your payment, usually within a day. Once it is approved you get an email, and the Resume Portal opens for you.'],
        paid: 'The Resume Portal costs ₹150, paid once. Nothing opens until TEN has approved your payment. The whole Career Studio (the course, the Resume Portal and the Job Portal) is ₹500. If your paid internship track already includes the Career Studio, there is nothing to pay.',
        facts: [['Before you start', 'Register as a student'], ['Cost', '₹150, paid once'], ['Pay by', 'UPI'], ['Opens', 'When TEN approves your payment, usually within a day']],
        actions: [[signUp('resume'), 'Register as a student'], [resumePortal, 'Pay ₹150 and open the Resume Portal', 'Registered already?']],
        band: ['No experience to list yet?', 'A remote TEN internship gives you real tasks to put on your resume, a coordinator\'s review and a verifiable certificate.'],
    }, {
        slug: 'mentors', heading: 'Find a mentor', product: 'TEN',
        title: `Book a one-to-one mentor session with TEN | ${NAME}`,
        description: 'Book a one-to-one online session with a TEN mentor you choose: 30 minutes for ₹250, 45 for ₹500 or 60 for ₹1,000. Register as a student and pay by UPI.',
        lede: 'TEN mentor sessions are one-to-one and online. You choose a session and a mentor and pay first, then your coordinator sets the time. Here is how it works before you pay.',
        gets: ['30 minutes of resume and career advice: ₹250.', '45 minutes of technical mock interview and feedback: ₹500.',
            '60 minutes of one-to-one founder and leadership advice: ₹1,000.', 'The mentor you choose, or one your coordinator picks if you leave it to them.', 'An email with your mentor\'s name and the time, once your session is booked.'],
        steps: [`${link(signUp('mentors'), 'Register as a student')} on TEN Virtual Internships, if you have not already.`,
            'Sign in and open Coin Marketplace &amp; Rewards on your dashboard. Pick a session, then choose your mentor from the list, or leave the choice to your coordinator.', upiStep,
            'Your coordinator checks the payment, then books your mentor (the one you chose, when they are free) and a time. You get an email with both, and the booking shows on your dashboard.'],
        paid: 'Every session is paid before it is booked: ₹250, ₹500 or ₹1,000. TEN Coins you have earned on your internship take money off the price (100 coins take off ₹50), up to ₹100, ₹200 or ₹400 a session.',
        facts: [['Before you start', 'Register as a student'], ['Sessions', 'One-to-one, online'], ['Mentor', 'You choose, or your coordinator does'], ['Cost', '₹250 to ₹1,000 a session'], ['Pay by', 'UPI']],
        actions: [[signUp('mentors'), 'Register as a student'], [mentorSessions, 'Book a mentor session', 'Registered already?']],
        band: ['Start your internship with TEN', `Remote internships in ${domainCount} domains, with real tasks, a coordinator's review and a verifiable certificate.`],
    }]) {
        const maker = companies.find((c) => c.name === r.product);
        page({
            file: `${r.slug}.html`, url: `/${r.slug}`, title: r.title, description: clip(r.description),
            body: `<section class="head"><div class="wrap">
  ${crumbs([['Home', '/'], ['Career resources', '/#resources'], [r.heading]])}
  <h1>${esc(r.heading)}</h1>
  <p class="lede">${esc(r.lede)}</p>
</div></section>
<section class="sec tight"><div class="wrap detail">
  <div class="detail-main">
    <section><h2>What you get</h2><ul class="ticks">${r.gets.map((g) => `<li>${esc(g)}</li>`).join('')}</ul></section>
    <section><h2>How it works</h2><ol class="steps">${r.steps.map((s) => `<li>${s}</li>`).join('')}</ol></section>
    <section><h2>What is paid</h2><p>${esc(r.paid)}</p></section>
  </div>
  <aside class="detail-side">
    <div class="facts-card">
      <dl class="facts">
        <div><dt>Made by</dt><dd>${maker ? `<a href="/companies/${maker.slug}">${esc(r.product)}</a>` : esc(r.product)}</dd></div>
        ${r.facts.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}</dd></div>`).join('\n        ')}
      </dl>
      ${r.actions.map(([href, label, hint], i) => `${hint ? `<p class="hint">${esc(hint)}</p>` : ''}<a class="btn ${i ? 'btn-line' : 'btn-go'} btn-block" href="${esc(href)}">${esc(label)}</a>`).join('\n      ')}
    </div>
  </aside>
</div></section>
${applyBand(...r.band, portalHome(r.slug))}`
        });
    }

    page({
        file: '404.html', url: '/404', noindex: true,
        title: `Page not found | ${NAME}`,
        description: 'This page does not exist.',
        body: `<section class="head"><div class="wrap"><div class="narrow">
  <h1>Page not found</h1>
  <p class="lede">There is no page at this address. It may have moved, or the internship may have closed.</p>
  <p class="hero-links"><a class="btn btn-go" href="/internships">See all internships</a><a class="btn btn-line" href="/">Go to the home page</a></p>
</div></div></section>`
    });

    put('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + indexed.map((p) => `  <url><loc>${esc(site + p.url)}</loc></url>`).join('\n') + '\n</urlset>\n');
    put('robots.txt', `User-agent: *\n${indexable ? 'Allow: /' : 'Disallow: /'}\nSitemap: ${site}/sitemap.xml\n`);
    // Cloudflare Pages' redirects. The pages that went when their domains closed to new sign-ups (config/domains.js)
    // move for good to the nearest page still here, so Google and every link already shared land somewhere.
    // Written from the config, and never for a page this build made.
    const built = (url) => fs.existsSync(path.join(out, `${url.slice(1)}.html`));
    const listing = (name) => `/internships/${slugOf(`${name.replace(/ Intern$/, '')} Intern ten`)}`;
    const shut = VENTURES.filter((v) => !v.domains.some((d) => SELECTABLE_DOMAIN_NAMES.includes(d))).map((v) => `/companies/${slugOf(v.name)}`);
    const moved = [
        ...DOMAINS.filter((d) => d.closed).map((d) => [listing(d.name), d.nearest ? listing(d.nearest) : '/internships']),
        ...shut.map((c) => [c.replace('/companies/', '/internships/project-intern-'), built(c) ? c : '/companies']),
        ...shut.map((c) => [c, '/companies'])
    ].filter(([from, to]) => !built(from) && built(to));
    put('_redirects', moved.map(([from, to]) => `${from} ${to} 301\n`).join(''));
    // llms.txt (llmstxt.org): the site in brief for AI assistants, with the same answers and the sitemap's pages.
    const list = (ps) => ps.map((p) => `- [${p.title.replace(` | ${NAME}`, '').replace(/[[\]]/g, '\\$&')}](${site}${p.url}): ${p.description.replace(/\s+/g, ' ')}`).join('\n');
    const under = (dir) => indexed.filter((p) => p.url.startsWith(`/${dir}/`));
    put('llms.txt', `# ${NAME}

> Internships from TEN, The Entrepreneurship Network${tenOnly ? '' : ', and other companies'}: ${plural(listings.length, 'internship')} at ${cos(hiring.length)}. ${viaTen ? 'Students apply for every one through TEN Virtual Internships, TEN\'s internship portal.' : 'Students apply for TEN\'s through TEN Virtual Internships, TEN\'s internship portal, and for one TEN found on another company\'s website on that website.'}

${faq.map(([q, a]) => `- **${q}** ${a}`).join('\n')}

## Internships

${list(under('internships'))}

## Companies

${list(under('companies'))}

## Pages

${list(indexed.filter((p) => !/^\/(internships|companies)\//.test(p.url)))}

## Optional

- [TEN Virtual Internships](${PORTAL}/): where students register, do their tasks and receive their certificate.
- [The Entrepreneurship Network](${ORG.url}): TEN's own site.
`);
    for (const [from, to] of [[path.join(__dirname, 'style.css'), 'style.css'], [path.join(__dirname, 'filter.js'), 'filter.js'],
        [path.join(__dirname, 'logo.png'), 'logo.png'], [path.join(ROOT, 'public', 'og-image.jpg'), 'og-image.jpg']]) {
        fs.copyFileSync(from, path.join(out, to));
    }
    return { out, pages: indexed.length, listings: listings.length, companies: companies.length, problems };
}

module.exports = { build, loadSheet, parseCsv, records };

if (require.main === module) {
    // If the sheet cannot be read the build fails, so Cloudflare keeps the site that is live.
    loadSheet().then((sheet) => {
        const r = build(undefined, undefined, { sheet, employerForm: process.env.EMPLOYER_FORM_URL });
        for (const p of r.problems) console.warn(`aggregator: ${p}`);
        console.log(`aggregator: ${r.listings} internships, ${r.companies} companies, ${r.pages} indexable pages in ${r.out}`);
    }).catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
    });
}

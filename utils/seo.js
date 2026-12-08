'use strict';

/**
 * What Google is told about the public site: the page list (/sitemap.xml) and
 * the hidden labels (schema.org JSON-LD) on the pages that are built from data.
 *
 * A page is public when its HTML names its own address with
 * <link rel="canonical"> and is not marked noindex. That is the whole rule.
 * A new page with a canonical link is in the sitemap from the next deploy, a
 * page marked noindex never is, and nobody keeps a list by hand.
 * tests/public/seoBasics.test.js fails any page that is neither, so a new
 * private page cannot slip into Google by forgetting the tag.
 */
const fs = require('fs');
const path = require('path');

const SITE = 'https://virtualinternships.entrepreneurshipnetwork.net';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CANONICAL = /<link rel="canonical" href="([^"]+)"/i;
const NOINDEX = /<meta name="robots" content="[^"]*noindex/i;
const HACKATHONS = SITE + '/hackathon-portal/';
const ORG = { '@type': 'Organization', name: 'The Entrepreneurship Network', url: 'https://www.entrepreneurshipnetwork.net/' };

/**
 * public/*.html and public/<dir>/index.html: every page the site serves from a
 * file. A Search Console ownership file (google<hex>.html) is not a page: its
 * whole content is fixed by Google, so it can carry neither tag.
 */
function pageFiles(dir = PUBLIC_DIR) {
    const out = [];
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isFile() && e.name.endsWith('.html') && !/^google[0-9a-f]+\.html$/.test(e.name)) out.push(e.name);
        else if (e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'index.html'))) out.push(e.name + '/index.html');
    }
    return out;
}

/**
 * The pages Google may show, each with its address and when its file last changed.
 *
 * Read from disk once per directory, then served from memory: the pages change
 * only with a deploy, which restarts the app. /sitemap.xml, which anyone may
 * ask for as often as they like, read and scanned every page in public/ (about
 * 3 MB, synchronously) each time it was built. Each caller gets its own copy.
 */
const pagesRead = new Map();
function publicPages(dir = PUBLIC_DIR) {
    if (!pagesRead.has(dir)) pagesRead.set(dir, readPublicPages(dir));
    return pagesRead.get(dir).map((p) => ({ ...p, lastmod: new Date(p.lastmod) }));
}

function readPublicPages(dir) {
    const pages = [];
    for (const file of pageFiles(dir)) {
        const full = path.join(dir, file);
        const html = fs.readFileSync(full, 'utf8');
        const url = (html.match(CANONICAL) || [])[1];
        if (url && url.startsWith(SITE + '/') && !NOINDEX.test(html)) {
            pages.push({ url, file, lastmod: fs.statSync(full).mtime });
        }
    }
    return pages;
}

function sitemapXml(pages) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n'
        + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + pages.map((p) => `  <url><loc>${p.url.replace(/&/g, '&amp;')}</loc>`
            + `<lastmod>${new Date(p.lastmod).toISOString().slice(0, 10)}</lastmod></url>`).join('\n')
        + '\n</urlset>\n';
}

/** Adds a JSON-LD block before </head>. "<" is escaped so no title can close the script. */
function withJsonLd(html, data) {
    const json = JSON.stringify(data).replace(/</g, '\\u003c');
    return html.replace('</head>', `<script type="application/ld+json">${json}</script>\n</head>`);
}

/** One internship domain, labelled as a course; `url` is its page under /internships. */
function courseLd(d) {
    return {
        '@type': 'Course',
        name: `${d.name} internship`,
        description: d.about || `A remote ${d.name} internship with TEN (The Entrepreneurship Network): `
            + 'real tasks released week by week, reviewed by a coordinator, ending in a verifiable certificate.',
        provider: ORG,
        url: d.url
    };
}

/** Every internship domain on /domains, labelled as courses. */
function coursesLd(domains) {
    return {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'TEN virtual internship domains',
        itemListElement: domains.map((d, i) => ({ '@type': 'ListItem', position: i + 1, item: courseLd(d) }))
    };
}

/** Each dated hackathon or ideathon on /hackathon-portal/, labelled as an event. */
function eventsLd(events) {
    const iso = (d) => (d ? new Date(d).toISOString() : undefined);
    return events.map((e) => {
        const online = !e.venue || /^\s*online\s*$/i.test(e.venue);
        return {
            '@context': 'https://schema.org',
            '@type': 'Event',
            name: e.title,
            description: e.description || e.tagline || undefined,
            startDate: iso(e.startsAt),
            endDate: iso(e.endsAt),
            eventStatus: 'https://schema.org/EventScheduled',
            eventAttendanceMode: `https://schema.org/${online ? 'Online' : 'Offline'}EventAttendanceMode`,
            location: online
                ? { '@type': 'VirtualLocation', url: HACKATHONS }
                : { '@type': 'Place', name: e.venue, address: e.venue },
            image: SITE + '/og-image.jpg',
            organizer: ORG,
            offers: {
                '@type': 'Offer',
                price: e.entryFee == null ? 200 : e.entryFee,
                priceCurrency: 'INR',
                url: HACKATHONS,
                validFrom: iso(e.registrationOpensAt),
                availability: e.status === 'registration_open' ? 'https://schema.org/InStock' : undefined
            },
            url: HACKATHONS
        };
    });
}

/** One /blog post (routes/blog.js), labelled as an article; `url` is its page. */
function blogPostingLd(p, url) {
    return {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: p.title,
        description: p.description,
        datePublished: new Date(p.createdAt).toISOString(),
        dateModified: new Date(p.updatedAt || p.createdAt).toISOString(),
        mainEntityOfPage: url,
        url,
        image: SITE + '/og-image.jpg',
        author: ORG,
        publisher: ORG
    };
}

module.exports = { SITE, PUBLIC_DIR, CANONICAL, NOINDEX, pageFiles, publicPages, sitemapXml, withJsonLd, courseLd, coursesLd, eventsLd, blogPostingLd };

'use strict';

/**
 * The LLM portal's curriculum: one module per domain, loaded from
 * data/learn/<slug>.json.
 *
 * The domain list is config/domains.js — the same list every other page uses —
 * so a domain added there shows up here as "content coming" rather than
 * silently missing, and a JSON file with no matching domain is ignored rather
 * than invented into the product.
 *
 * Each topic carries the module text (a technical explanation, then a simple
 * one), the videos that follow it, and a difficulty from 1 to 5 that must
 * never decrease as the topics advance — the ramp is part of the spec.
 *
 * Deliberately NO question bank in the seeds: questions are generated fresh
 * per attempt by the exam service, which is what makes a retake's questions
 * different from the first sitting's. Content here is what a HUMAN maintains.
 */

const fs = require('fs');
const path = require('path');
const { DOMAINS } = require('./domains');

const DATA_DIR = path.join(__dirname, '..', 'data', 'learn');

function slugify(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Loaded once at boot. The files are the source of truth; editing them and
 *  restarting is the whole content-management story, on purpose. */
let CACHE = null;

function load() {
    if (CACHE) return CACHE;
    const modules = {};
    for (const d of DOMAINS) {
        // Every domain interns are in, closed to new sign-ups or not: its interns keep their course.
        if (!d.selectable && !d.closed) continue;
        const slug = slugify(d.name);
        const file = path.join(DATA_DIR, slug + '.json');
        let topics = [];
        try {
            const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
            topics = (raw.topics || []).map((t, i) => ({
                n: i + 1,
                title: String(t.title || '').trim(),
                technical: String(t.technical || '').trim(),
                simple: String(t.simple || '').trim(),
                videos: (Array.isArray(t.videos) ? t.videos : [])
                    .map((v) => v && v.embed).filter(isAllowedEmbed),
                difficulty: Math.min(5, Math.max(1, Number(t.difficulty) || 1))
            })).filter((t) => t.title && t.technical && t.simple);
        } catch (err) {
            if (err.code !== 'ENOENT') {
                console.error('[learn] bad curriculum file ' + slug + '.json:', err.message);
            }
        }
        modules[slug] = {
            slug,
            name: d.name,
            shortCode: d.shortCode || '',
            topics,
            ready: topics.length >= 20
        };
    }
    CACHE = modules;
    return modules;
}

function getModules() {
    return Object.values(load());
}

function getModule(slug) {
    return load()[String(slug || '').toLowerCase()] || null;
}

function getTopic(slug, n) {
    const mod = getModule(slug);
    if (!mod) return null;
    return mod.topics[Number(n) - 1] || null;
}

/**
 * The players a topic's video may come from. No YouTube, by the owner's call:
 * Internet Archive, any PeerTube instance, and Dailymotion, each through its
 * own embed player and over https only. The list is picked per topic by
 * scripts/learn/find-videos.js; anything else in the file is dropped here, so
 * a hand edit cannot put a YouTube or plain-http frame on the page.
 */
const EMBEDS = [
    /^https:\/\/archive\.org\/embed\/[\w.-]+$/,
    /^https:\/\/www\.dailymotion\.com\/embed\/video\/[a-zA-Z0-9]+$/,
    /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/videos\/embed\/[\w-]+$/      // PeerTube
];
function isAllowedEmbed(url) {
    const u = String(url || '');
    return !/youtu\.?be/i.test(u) && EMBEDS.some((re) => re.test(u));
}

/** A topic's videos, best first, as embed urls. */
function videosFor(slug, topicN) {
    const t = getTopic(slug, topicN);
    return t ? t.videos.slice() : [];
}

/** Test hook: forget the cache so a suite can point DATA_DIR at fixtures. */
function _reload() { CACHE = null; }

module.exports = { getModules, getModule, getTopic, videosFor, isAllowedEmbed, slugify, _reload, DATA_DIR };

'use strict';

const DomainTask = require('../../models/new/DomainTask');
const { ALL_TASKS, deriveTrackWeeks } = require('../../seeds/domainTasks.seed');
const { httpFetch } = require('./httpFetch');

const lessons = () => DomainTask.find({}).select('domain durationType weekNumber taskTitle videoUrl').lean();

/**
 * Brings the lessons in the database in line with the lesson list
 * (seeds/domainTasks.seed.js). server.js runs it once the database is open.
 *
 *   - A lesson the database does not have is added, for students who register
 *     from now on (models/new/DomainTask.js). Those who are here keep the plan
 *     they have.
 *   - One that is there gets the video the list names. Nothing else in it
 *     changes, and only where the course, plan, week and title are the list's.
 *
 * The seeder never touches a lesson that is already there, and nobody ran it
 * after the short plans got more lessons, so neither had reached a student.
 */
async function applyLessonList() {
    try {
        const place = (t) => [t.domain, t.durationType, t.weekNumber].join('|');
        const list = new Map(ALL_TASKS.concat(deriveTrackWeeks(ALL_TASKS)).map((t) => [place(t), t]));
        const here = await lessons();
        if (!here.length) return;        // a new library: `npm run seed` fills it, for everyone

        const taken = new Set(here.map(place));
        const missing = [...list.values()].filter((t) => !taken.has(place(t)));
        if (missing.length) {
            const forStudentsFrom = new Date();
            const added = await DomainTask.insertMany(missing.map((t) => Object.assign({}, t, { forStudentsFrom })), { ordered: false });
            console.log(`[lessons] ${added.length} of ${missing.length} missing lesson(s) added, for students who register from now on.`);
        }

        const listed = (t) => { const l = list.get(place(t)); return l && l.taskTitle === t.taskTitle ? l.videoUrl : t.videoUrl; };
        const old = here.filter((t) => listed(t) !== t.videoUrl);
        if (!old.length) return;
        await DomainTask.bulkWrite(old.map((t) => ({
            updateOne: { filter: { _id: t._id }, update: { $set: { videoUrl: listed(t) } } }
        })));
        console.log(`[lessons] ${old.length} lesson(s) got the video the list names. Replaced: ${[...new Set(old.map((t) => t.videoUrl))].join(' ')}`);
    } catch (err) {
        console.error('[lessons] the lessons were not brought up to date: ' + err.message);
    }
}

/**
 * Asks YouTube about every video the lessons use. Its oembed address answers
 * 200 for one that plays on another site, and 400 to 404 for one that is gone,
 * private or not allowed there. Anything else says nothing about the video.
 *
 * @returns {{ lessons: number, videos: number, unsure: number, broken: { lesson: string, status: number }[] }}
 *          `unsure`: lessons whose video YouTube said nothing about
 */
async function checkLessonVideos() {
    const all = await lessons();
    const uses = new Map();
    for (const t of all) {
        const id = (String(t.videoUrl).match(/(?:watch\?v=|embed\/|youtu\.be\/)([\w-]{11})/) || [])[1] || String(t.videoUrl);
        uses.set(id, (uses.get(id) || []).concat(`${t.domain}, ${t.durationType} week ${t.weekNumber}: ${t.taskTitle}`));
    }
    const out = { lessons: all.length, videos: uses.size, unsure: 0, broken: [] };
    const ids = [...uses.keys()];
    for (let i = 0; i < ids.length; i += 10) {
        await Promise.all(ids.slice(i, i + 10).map(async (id) => {
            const url = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://youtu.be/' + id);
            const status = await httpFetch(url, { timeoutMs: 10000 }).then((r) => r.status, () => 0);
            if (status === 200) return;
            if (status >= 400 && status <= 404) out.broken.push(...uses.get(id).map((lesson) => ({ lesson, status })));
            else out.unsure += uses.get(id).length;
        }));
    }
    return out;
}

module.exports = { applyLessonList, checkLessonVideos };

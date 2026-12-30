'use strict';

/**
 * The lessons in the database follow the lesson list. On 29 December 2026
 * YouTube no longer played the video of 229 of the 644 lessons, and changing
 * the list in seeds/domainTasks.seed.js would have reached no student: the
 * seeder never touches a lesson that is already in the database, and nobody
 * had run it for the lessons that were new.
 *
 * On a real database: CI runs MongoDB 5 for this; on a computer without one
 * those checks have nothing to run on.
 */
jest.mock('../../services/v2/httpFetch', () => ({ httpFetch: jest.fn() }));

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const DomainTask = require('../../models/new/DomainTask');
const { httpFetch } = require('../../services/v2/httpFetch');
const { ALL_TASKS, deriveTrackWeeks } = require('../../seeds/domainTasks.seed');
const { applyLessonList, checkLessonVideos } = require('../../services/v2/lessonVideos');

const read = (rel) => fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8');
const rowOf = ({ domain, durationType, weekNumber, taskTitle }, videoUrl, more) =>
    Object.assign({ domain, durationType, weekNumber, taskTitle, taskDescription: 'Kept as it was', videoUrl, coinReward: 25 }, more);
let up = false;

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_lesson_videos_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    jest.restoreAllMocks();
    if (up) await DomainTask.collection.deleteMany({});
});
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

describe('the list', () => {
    it('every lesson names one YouTube video, in the form the lesson page reads', () => {
        expect(ALL_TASKS.filter((t) => !/^https:\/\/youtu\.be\/[\w-]{11}$/.test(t.videoUrl))).toEqual([]);
    });

    it('neither a lesson nor a backup names a video that was already gone', () => {
        const gone = ('qbLc5a9LAfE nCKkHvU-Z_g IttZfFoMnAI 7v2onIHi9gQ SdrAlFRQlhM abb8EsfHpxE 7XDeI5fyj3c 2Fu0TzE_-GY WjMvSMFMHmg LH93xBGmwMY KgCVC9MhoC4 '
            + 'ul_3NxBZu6I o8rnd4kB0b8 BGTx6maW9dg yi5duDg4gpI Ib_8WG9T0Kk yZvFH7B6gKk YHk2q4D_rlA gRaXB5hNuX4 bCGkSFwbFXc Jc0s3G99HcM 0R6GVTJEsKo '
            + 'xNGrSup6YsU CMt6jTPdj1s _w2YBWM0lEM gd_ydCWKMpE gVv3cxfQO4c DZXGMTnHWwc 5CIlXnhWMBw gEv5pSCJMCQ PKVm0znLOoQ JpBCUCxiGZ4 KJ15_bX6SBc '
            + 'b_3AvnUHFBI c4NtKH9KbdA 7W8Yl7JCQWE N7oJpZjFCkY 8_Zrt4ozmGM 9psmcSEWGGU RLTfFyVe6u4 XrX5GFt468s FkHjG759ab8 XcFABjHIxtI 9wMDVSzMqoU '
            + 'TDH0zHKtHOU kN7g0cjyNFE TpTt6LMSACs GvZ03MEzH5Q i94LMpDkjO4 xF_UiVFq2dU gd1lqiPNxWI lizvFTYXX3E vkgZHMSbIAs StwE0jj3bD4 N_c9pD1BdLU '
            + 'yalIhONmXaY s3euyoMZP1E obhBuH3XCUQ ZC3xT8W7Rbk XKozl-apqM8 bixR-NZYWDQ xRyUfGPEf_s ulprqHHWlng Law7wfdg_ls CVpUuw9XSjY G3e-cpL7ofc '
            + 'EerdGm-ehJQ IfUjHNODRoM').split(' ');
        const inUse = ['seeds/domainTasks.seed.js', 'routes/v2/studentPortal.js', 'public/v2-tasks.html'].map(read).join('\n');
        expect(gone.filter((id) => inUse.includes(id))).toEqual([]);
    });
});

describe('applyLessonList', () => {
    const [first, second] = ALL_TASKS;
    const list = ALL_TASKS.concat(deriveTrackWeeks(ALL_TASKS));
    const derived = list.find((t) => t.durationType === '1week');

    it('puts the list\'s video in a lesson that has another, and changes nothing else in it', async () => {
        if (!up) return;
        const log = jest.spyOn(console, 'log').mockImplementation(() => {});
        await DomainTask.collection.insertMany([
            rowOf(first, 'https://youtu.be/aaaaaaaaaaa'),
            rowOf(derived, 'https://youtu.be/aaaaaaaaaaa'),       // a short track's copy of the same course
            rowOf(second, second.videoUrl),
            rowOf(ALL_TASKS[2], 'https://youtu.be/bbbbbbbbbbb', { taskTitle: 'A lesson the team rewrote' }),
            rowOf(first, 'https://youtu.be/ccccccccccc', { domain: 'A course of its own' })
        ]);
        const before = await DomainTask.find({}).sort('_id').lean();

        await applyLessonList();

        const after = await DomainTask.find({ _id: { $in: before.map((t) => t._id) } }).sort('_id').lean();
        expect(after.map((t) => t.videoUrl)).toEqual([first.videoUrl, derived.videoUrl, second.videoUrl, 'https://youtu.be/bbbbbbbbbbb', 'https://youtu.be/ccccccccccc']);
        const rest = (rows) => rows.map(({ videoUrl, updatedAt, ...t }) => t);
        expect(rest(after)).toEqual(rest(before));
        expect(log.mock.calls[1]).toEqual(['[lessons] 2 lesson(s) got the video the list names. Replaced: https://youtu.be/aaaaaaaaaaa']);

        // Every restart does it again: nothing left to write.
        const write = jest.spyOn(DomainTask, 'bulkWrite');
        const add = jest.spyOn(DomainTask, 'insertMany');
        await applyLessonList();
        expect(write).not.toHaveBeenCalled();
        expect(add).not.toHaveBeenCalled();
    });

    it('adds every lesson the database lacks, for students who register from now on', async () => {
        if (!up) return;
        const log = jest.spyOn(console, 'log').mockImplementation(() => {});
        await DomainTask.collection.insertMany([rowOf(first, first.videoUrl), rowOf(second, second.videoUrl)]);
        const start = new Date();

        await applyLessonList();

        const rows = await DomainTask.find({}).lean();
        const text = (t) => [t.domain, t.durationType, t.weekNumber, t.taskTitle, t.videoUrl, t.coinReward].join('|');
        expect(rows).toHaveLength(list.length);
        expect(rows.filter((t) => t.forStudentsFrom >= start).map(text).sort()).toEqual(list.slice(2).map(text).sort());
        expect(rows.filter((t) => !t.forStudentsFrom)).toHaveLength(2);      // those that were there stay everyone's
        expect(log.mock.calls).toEqual([[`[lessons] ${list.length - 2} of ${list.length - 2} missing lesson(s) added, for students who register from now on.`]]);
    });

    it('leaves an empty library to the seeder, whose lessons are everyone\'s', async () => {
        if (!up) return;
        await applyLessonList();
        expect(await DomainTask.countDocuments()).toBe(0);
    });

    it('a database that fails is logged, and the server goes on', async () => {
        const log = jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(DomainTask, 'find').mockImplementation(() => { throw new Error('no primary'); });
        await applyLessonList();
        expect(log.mock.calls).toEqual([['[lessons] the lessons were not brought up to date: no primary']]);
    });

    it('server.js runs it once the connection is open', () => {
        expect(read('server.js')).toContain("mongoose.connection.once('open', require('./services/v2/lessonVideos').applyLessonList);");
    });
});

describe('checkLessonVideos', () => {
    it('names the lessons whose video does not play, and does not guess when YouTube says nothing', async () => {
        if (!up) return;
        const says = { aaaaaaaaaaa: 200, bbbbbbbbbbb: 404, ccccccccccc: 401, ddddddddddd: 429 };
        httpFetch.mockImplementation(async (url) => {
            const id = new URL(new URL(url).searchParams.get('url')).pathname.slice(1);
            if (!says[id]) throw new Error('timeout');
            return { status: says[id] };
        });
        await DomainTask.collection.insertMany(['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'eeeeeeeeeee', 'bbbbbbbbbbb']
            .map((id, i) => rowOf(ALL_TASKS[i], 'https://youtu.be/' + id)));

        const name = (t) => `${t.domain}, ${t.durationType} week ${t.weekNumber}: ${t.taskTitle}`;
        const result = await checkLessonVideos();
        expect(result).toMatchObject({ lessons: 6, videos: 5, unsure: 2 });
        expect(result.broken.sort((a, b) => a.lesson.localeCompare(b.lesson, 'en', { numeric: true }))).toEqual([
            { lesson: name(ALL_TASKS[1]), status: 404 }, { lesson: name(ALL_TASKS[2]), status: 401 }, { lesson: name(ALL_TASKS[5]), status: 404 }
        ]);
        expect(httpFetch).toHaveBeenCalledTimes(5);           // each video once
    });
});

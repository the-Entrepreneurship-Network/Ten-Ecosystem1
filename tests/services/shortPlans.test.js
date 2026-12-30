'use strict';

/**
 * The short plans gave too little work: 1 lesson for the 1 Week a student pays
 * for, 2 for 15 Days, 4 for 1 Month and 6 for 45 Days. New students get 4, 6,
 * 8 and 10. Those who were here before keep the plan they had: the completion
 * letter needs every lesson finished, so a plan that grew under someone who
 * had finished it would take the letter away.
 *
 * The story here is the deploy: a database with the lessons and students of
 * before, a server start (applyLessonList), then students who register.
 *
 * On a real database: CI runs MongoDB 5 for this; on a computer without one
 * these checks have nothing to run on.
 */
jest.mock('../../services/v2/adaptiveTasks', () => ({
    prepare: async () => new Set(), prepareSoon: () => {}, display: () => ({})
}));

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const DomainTask = require('../../models/new/DomainTask');
const Progress = require('../../models/new/StudentTaskProgress');
const Student = require('../../models/Student');
const { ALL_TASKS } = require('../../seeds/domainTasks.seed');
const { applyLessonList } = require('../../services/v2/lessonVideos');
const engine = require('../../services/v2/taskEngine');

const DAY = 24 * 60 * 60 * 1000;
const PLANS = [
    // plan, its key, lessons of a student who was here before, of a new one, and what the page calls one
    ['1 Week', '1week', 1, 4, 'Lesson'],
    ['15 Days', '15days', 2, 6, 'Lesson'],
    ['1 Month', '1month', 4, 8, 'Lesson'],
    ['45 Days', '45days', 6, 10, 'Lesson'],
    ['3 Months', '3months', 12, 12, 'Week'],
    ['6 Months', '6months', 24, 24, 'Week']
];
const COURSE = 'Data Science';
let up = false;
let count = 0;

/** A student as the database keeps one. `daysAgo`: when they registered. */
async function student(tenure, daysAgo, more) {
    count += 1;
    return Student.create(Object.assign({
        name: `Test Student ${count}`, email: `s${count}@test-mail.org`, employeeId: `TEN/TEST/${count}`,
        password: 'x', domain: COURSE, tenure, createdAt: new Date(Date.now() - daysAgo * DAY)
    }, more));
}
const rowsOf = async (s) => {
    const rows = await Progress.find({ studentId: s._id }).populate('taskId').lean();
    return rows.map((r) => ({ plan: r.taskId.durationType, week: r.taskId.weekNumber, title: r.taskId.taskTitle, status: r.status }))
        .sort((a, b) => a.week - b.week);
};
const finish = (s, query) => Progress.updateMany(Object.assign({ studentId: s._id }, query), { $set: { status: 'approved', quiz_passed: true } });
/** The Task Journey: how many lessons it shows, how many of them the student does not have, and how it names them. */
async function shown(s) {
    const page = await engine.getStudentTasks(s);
    const lessons = page.weeks.flatMap((w) => w.tasks);
    return { plan: page.durationType, step: page.step, lessons: lessons.length, notTheirs: lessons.filter((t) => !t.progressId).length };
}

const here = {};    // the students of before, by plan: one who finished everything, one who never opened a lesson
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_short_plans_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    await DomainTask.syncIndexes();
    await DomainTask.collection.insertMany(ALL_TASKS.map((t) => Object.assign({}, t)));

    for (const [tenure] of PLANS) {
        here[tenure] = { done: await student(tenure, 10), unopened: await student(tenure, 10) };
        await engine.assignTasksForStudent(here[tenure].done);
        await finish(here[tenure].done);
    }

    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await applyLessonList();
    expect(log.mock.calls).toEqual([['[lessons] 252 of 252 missing lesson(s) added, for students who register from now on.']]);
    log.mockRestore();
}, 60000);
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

describe.each(PLANS)('%s', (tenure, key, before, now, step) => {
    it(`a student who was here before keeps ${before}, finished ones included`, async () => {
        if (!up) return;
        const { done, unopened } = here[tenure];
        const had = await rowsOf(done);
        expect(had).toHaveLength(before);

        // A visit, and HR saving the student's record, change nothing.
        await engine.resyncTasksForStudent(done);
        expect(await shown(done)).toEqual({ plan: key, step: 'Week', lessons: before, notTheirs: 0 });
        expect(await rowsOf(done)).toEqual(had);
        expect(had.every((r) => r.status === 'approved')).toBe(true);

        // Nor does it matter that they had not opened a lesson yet.
        await engine.assignTasksForStudent(unopened);
        expect((await rowsOf(unopened)).map((r) => [r.plan, r.week])).toEqual(had.map((r) => [r.plan, r.week]));
    });

    it(`a new student gets ${now}, one after the other`, async () => {
        if (!up) return;
        const s = await student(tenure, 0);
        await engine.assignTasksForStudent(s);
        expect(await shown(s)).toEqual({ plan: key, step, lessons: now, notTheirs: 0 });

        for (let week = 1; week <= now; week += 1) {
            const rows = await rowsOf(s);
            expect(rows.map((r) => r.status)).toEqual(rows.map((r) => (r.week < week ? 'approved' : r.week === week ? 'available' : 'locked')));
            const open = await Progress.findOne({ studentId: s._id, status: 'available' });
            await engine.approveTask(s, open._id, null, 'Good');
        }
        expect((await rowsOf(s)).every((r) => r.status === 'approved')).toBe(true);
    });
});

it('a student HR moves to another plan gets that plan as it is for them, and keeps what they finished', async () => {
    if (!up) return;
    for (const [daysAgo, first, then] of [[10, 1, 4], [0, 4, 8]]) {
        const s = await student('1 Week', daysAgo);
        await engine.assignTasksForStudent(s);
        expect(await rowsOf(s)).toHaveLength(first);
        await finish(s);
        s.tenure = '1 Month';
        await engine.resyncTasksForStudent(s);
        expect(await shown(s)).toEqual({ plan: '1month', step: daysAgo ? 'Week' : 'Lesson', lessons: then, notTheirs: 0 });
        expect((await rowsOf(s)).filter((r) => r.status === 'approved')).toHaveLength(first);
    }
});

it('a hand-in named after a lesson finds the student\'s own, not another plan\'s', async () => {
    if (!up) return;
    const s = await student('1 Week', 0, { domain: 'Artificial Intelligence' });    // the course whose lessons Data Science has
    await engine.assignTasksForStudent(s);
    const [one, two] = await rowsOf(s);
    expect(await DomainTask.countDocuments({ domain: COURSE, taskTitle: one.title })).toBeGreaterThan(1);

    const found = await engine.openLessonNamed(s, one.title);
    expect((await DomainTask.findById(found.taskId)).durationType).toBe('1week');
    expect(await engine.openLessonNamed(s, two.title)).toBeNull();            // still locked
    expect(await engine.openLessonNamed(s, 'A task of the coordinator')).toBeNull();
});

it('HR\'s overview and the chat assistant count the student\'s own lessons', async () => {
    if (!up) return;
    const who = { hr: { name: 'Test Director', level: 7 } };
    const app = express();
    app.use((req, _res, next) => { req.session = who; next(); });
    app.use('/hr', require('../../routes/v2/hr'));
    app.use('/assistant', require('../../routes/v2/assistant'));

    const fresh = await student('1 Month', 0);
    await engine.assignTasksForStudent(fresh);
    const old = here['1 Month'].done;

    const { body } = await request(app).get('/hr/internship-tracker').expect(200);
    const line = (s) => body.students.find((r) => r.employee_id === s.employeeId);
    expect(line(old)).toMatchObject({ tasks_completed: 4, total_tasks: 4, progress_percent: 100, status: 'completed' });
    expect(line(fresh)).toMatchObject({ tasks_completed: 0, total_tasks: 8, progress_percent: 0 });

    const plan = async (s) => {
        who.student = { employeeId: s.employeeId };
        const res = await request(app).get('/assistant/plan').query({ domain: COURSE, duration: '1month' }).expect(200);
        return res.body.weeks.length;
    };
    expect(await plan(old)).toBe(4);
    expect(await plan(fresh)).toBe(8);
});

it('the next server start adds nothing', async () => {
    if (!up) return;
    const lessons = await DomainTask.countDocuments();
    const write = jest.spyOn(DomainTask, 'insertMany');
    await applyLessonList();
    expect(write).not.toHaveBeenCalled();
    expect(await DomainTask.countDocuments()).toBe(lessons);
    expect(lessons).toBe(ALL_TASKS.length + 252);
});

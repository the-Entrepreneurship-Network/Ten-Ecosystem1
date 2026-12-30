'use strict';

/**
 * A student finishes a Task Journey lesson by passing its quiz, and in no other
 * way. Until 30 December 2026 "I've watched 80%+" and a second visit did it: the
 * page calls /quiz/:taskId/fallback-complete by itself when it opens, and that
 * approved every lesson without 30 questions in the question bank, so all.
 *
 * The real routes on a real database: CI runs MongoDB 5 for this; on a computer
 * without one these checks have nothing to run on.
 */
jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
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
const { questionsFor } = require('../../services/v2/lessonQuiz');
const engine = require('../../services/v2/taskEngine');

let up = false;
let me;
let lessons;        // the student's, in order
const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = { student: { employeeId: me.employeeId } }; next(); });
app.use('/api/v2/quiz', require('../../routes/v2/quiz'));
app.use('/api/v2', require('../../routes/v2/studentPortal'));

const statuses = async () => {
    const rows = await Progress.find({ studentId: me._id }).lean();
    return lessons.map((l) => rows.find((r) => String(r.taskId) === String(l._id)).status);
};
const watch = (l) => request(app).patch(`/api/v2/tasks/${l._id}/video-progress`).send({ percent: 80 }).expect(200);
const visitAgain = (l) => request(app).post(`/api/v2/quiz/${l._id}/fallback-complete`).send({});
/** Takes the lesson's quiz the way the page does, with `right` of the five answers right. */
async function quiz(l, right) {
    const served = (await request(app).post('/api/v2/student/generate-quiz').send({ taskId: l._id }).expect(200)).body.questions;
    const key = questionsFor(l);
    const answers = served.map((q, i) => ({ id: q.id, selected: i < right ? key[i].answer : (key[i].answer + 1) % 4 }));
    return (await request(app).post('/api/v2/student/quiz-result').send({ taskId: l._id, answers }).expect(200)).body;
}

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_lesson_quiz_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    await DomainTask.collection.insertMany(ALL_TASKS.filter((t) => t.domain === 'HR Management').map((t) => Object.assign({}, t)));
    me = await Student.create({ name: 'Test Student', email: 's1@test-mail.org', employeeId: 'TEN/TEST/1', password: 'x', domain: 'HR', tenure: '3 Months' });
    await engine.assignTasksForStudent(me);
    lessons = await DomainTask.find({ domain: 'HR Management', durationType: '3months' }).sort({ weekNumber: 1 }).lean();
}, 60000);
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

it('watching the video, and visiting the page again, finishes nothing', async () => {
    if (!up) return;
    await watch(lessons[0]);
    const again = await visitAgain(lessons[0]);
    expect(again.status).toBe(400);
    expect(again.body.message).toBe('Pass the quiz to finish this lesson.');
    expect((await statuses()).slice(0, 2)).toEqual(['available', 'locked']);

    // What the page reads to say so.
    const status = await request(app).get(`/api/v2/quiz/${lessons[0]._id}/status`).expect(200);
    expect(status.body).toMatchObject({ own_quiz: true, quiz_passed: false, attempts_used: 0 });
});

it('two right of five fails; three finish it, open the next one, and pay its coins and the quiz\'s once', async () => {
    if (!up) return;
    const [first] = lessons;
    expect(await quiz(first, 2)).toMatchObject({ score: 2, passed: false, awarded: 0 });
    expect((await statuses()).slice(0, 2)).toEqual(['available', 'locked']);

    expect(await quiz(first, 3)).toMatchObject({ score: 3, passed: true, awarded: 25 + first.coinReward });
    expect((await statuses()).slice(0, 3)).toEqual(['approved', 'available', 'locked']);
    expect(await Progress.findOne({ studentId: me._id, taskId: first._id }).lean())
        .toMatchObject({ quiz_passed: true, quiz_attempts: 2, quiz_best_score: 3, coinsAwarded: first.coinReward });

    expect(await quiz(first, 5)).toMatchObject({ passed: true, awarded: 0 });
    // On the first try the quiz pays 50.
    expect(await quiz(lessons[1], 5)).toMatchObject({ passed: true, awarded: 50 + lessons[1].coinReward });
});

it('a lesson finished by watching before stays finished', async () => {
    if (!up) return;
    const old = lessons[2];
    await Progress.updateOne({ studentId: me._id, taskId: old._id }, { $set: { status: 'approved', quiz_passed: true, videoWatchedPercent: 80 } });
    expect((await visitAgain(old)).body).toMatchObject({ success: true, already_completed: true });
    expect((await statuses())[2]).toBe('approved');
});

it('only a lesson without questions is still finished by watching, so nobody is stuck on one', async () => {
    if (!up) return;
    const own = lessons[3];
    await DomainTask.updateOne({ _id: own._id }, { $set: { taskTitle: 'A lesson nobody wrote questions for' } });
    await Progress.updateOne({ studentId: me._id, taskId: own._id }, { $set: { status: 'available' } });
    await watch(own);
    expect((await visitAgain(own)).body).toMatchObject({ success: true, completed: true });
    expect((await statuses())[3]).toBe('approved');
});

'use strict';

/**
 * A student HR moves to another domain, and a student who has two.
 *
 * HR's edit moved `domain` and left `domains`, the list the dashboard shows: the
 * student went on seeing the old domain, and a second one could not be taken
 * away. The completion letter counted the lessons of both domains, so opening
 * the other list once held back the letter of somebody who had finished.
 *
 * On a real database with the real lesson list: CI runs MongoDB 5 for this; on
 * a computer without one there is nothing to check it on.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');

jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
jest.mock('../../services/v2/adaptiveTasks', () => ({
    prepare: async () => new Set(), prepareSoon: () => {}, display: () => ({})
}));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const DomainTask = require('../../models/new/DomainTask');
const Progress = require('../../models/new/StudentTaskProgress');
const Notification = require('../../models/Notification');
const Student = require('../../models/Student');
const { ALL_TASKS } = require('../../seeds/domainTasks.seed');
const { applyLessonList } = require('../../services/v2/lessonVideos');
const { evaluate } = require('../../services/certificateEligibility');
const { progressOf } = require('../../services/aiCoordinator');
const { updateStudentAndPropagate, repairDomainLists } = require('../../services/studentPropagation');

const [PY, WEB, HR] = ['Python Development', 'Web Development', 'HR'];
const LESSONS = 10;   // of the 45 Days plan, for who registers today

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session']); next(); });
app.use('/admin', require('../../routes/adminPortal'));
app.use('/api/v2', require('../../routes/v2/studentPortal'));

const as = (s) => JSON.stringify({ student: { _id: String(s._id), employeeId: s.employeeId } });
const get = async (s, url) => (await request(app).get('/api/v2' + url).set('x-session', as(s))).body;
/** HR's Edit window: PUT /students/:id hands what it sends to this. */
const hrSaves = (s, patch) => updateStudentAndPropagate({ studentId: s._id, patch, actor: 'HR' });

let count = 0;
const student = (domains, more) => {
    count += 1;
    return Student.create({
        name: 'Priya Sharma', email: `priya${count}@test-mail.org`, password: 'x', employeeId: `TEN/TEST/98${count}`,
        domain: domains[0], domains, tenure: '45 Days', v2Onboarded: true, joiningDate: '2026-12-01', ...more
    });
};
/** The student is in that domain and opens the Task Journey. */
async function opens(s, domain) {
    if (domain) await Student.updateOne({ _id: s._id }, { $set: { domain } });
    const page = await get(s, '/tasks/my-tasks');
    return page.weeks.flatMap((w) => w.tasks);
}
/** What the student has, as "course plan": how many. */
async function has(s) {
    const out = {};
    for (const r of await Progress.find({ studentId: s._id }).populate('taskId').lean()) {
        const key = `${r.taskId.domain} ${r.taskId.durationType}`;
        out[key] = (out[key] || 0) + 1;
    }
    return out;
}
const set = (s, lessons, status) => Progress.updateMany({ studentId: s._id, taskId: { $in: lessons.map((t) => t._id) } }, { $set: { status } });
const percent = async (s) => (await evaluate(await Student.findById(s._id))).measured.taskCompletionPercent;
const listOf = async (s) => [...(await Student.findById(s._id)).domains];

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_domain_change_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    await DomainTask.collection.insertMany(ALL_TASKS.map((t) => Object.assign({}, t)));
    await applyLessonList();   // the server start: the lessons only new students get
}, 60000);
beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (up) await Promise.all([Student, Progress, Notification].map((m) => m.deleteMany({})));
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 60000);

describe('HR changes the domains', () => {
    const adminSaves = (s, patch) => request(app).put(`/admin/students/${s._id}`)
        .set('x-session', JSON.stringify({ adminUser: { username: 'tenadmin', lastActivity: Date.now() } })).send(patch);

    for (const [who, save] of [['HR', (s) => hrSaves(s, { domain: WEB, secondDomain: '' })], ['admin', (s) => adminSaves(s, { domain: WEB })]]) {
        onDb(`${who} moves a student: the dashboard, the lessons and the notice follow`, async () => {
            const s = await student([PY]);
            expect(await opens(s)).toHaveLength(LESSONS);
            await save(s);

            expect((await get(s, '/student/me')).student).toMatchObject({ domain: WEB, domains: [WEB] });
            expect(await has(s)).toEqual({ [`${WEB} 45days`]: LESSONS });
            expect((await Notification.findOne({ targetEmployeeId: s.employeeId })).message).toContain('your domain is now Web Development. ');
        });
    }

    onDb('a second domain taken away: its unopened lessons go, finished work stays and holds nothing up', async () => {
        const s = await student([PY, WEB]);
        const web = await opens(s, WEB);
        const python = await opens(s, PY);
        await set(s, python, 'approved');
        await set(s, web.slice(0, 1), 'approved');
        await set(s, web.slice(1, 2), 'in_progress');

        const { report } = await hrSaves(s, { domain: PY, secondDomain: '' });
        expect(report).toMatchObject({ changed: ['domains'], tasks: { removed: LESSONS - 2, preserved: 2 }, offerLetterStale: false });
        expect(await listOf(s)).toEqual([PY]);
        expect(await has(s)).toEqual({ [`${PY} 45days`]: LESSONS, [`${WEB} 45days`]: 2 });
        expect(await percent(s)).toBe(100);
        // The weekly reminder does not ask for the lesson they had started there.
        expect(await progressOf(await Student.findById(s._id))).toMatchObject({ total: LESSONS, approved: LESSONS, current: [] });
        expect((await Notification.findOne({ targetEmployeeId: s.employeeId })).message).toContain('your only domain is now Python Development');
    });

    onDb('the other one of theirs: both stay, and so does all of the first list', async () => {
        const s = await student([PY, WEB]);
        await set(s, (await opens(s, PY)).slice(0, 1), 'approved');
        await hrSaves(s, { domain: WEB, secondDomain: PY });

        expect(await listOf(s)).toEqual([PY, WEB]);
        expect(await has(s)).toEqual({ [`${PY} 45days`]: LESSONS, [`${WEB} 45days`]: LESSONS });
        const back = await opens(s, PY);
        expect(back.map((t) => t.status)).toEqual(['approved', 'available', ...Array(LESSONS - 2).fill('locked')]);
        expect(back.every((t) => t.progressId)).toBe(true);
    });

    onDb('a student from before the plans grew keeps the shorter list in both', async () => {
        const s = await student([PY, WEB], { createdAt: new Date('2026-11-20') });
        await opens(s, PY);
        await set(s, await opens(s, WEB), 'approved');
        await hrSaves(s, { domain: PY, secondDomain: WEB });
        await hrSaves(s, { domain: WEB, secondDomain: PY });
        expect(await has(s)).toEqual({ [`${PY} 45days`]: 6, [`${WEB} 45days`]: 6 });
        expect(await percent(s)).toBe(100);
    });

    onDb('a new plan reaches both lists', async () => {
        const s = await student([PY, WEB]);
        await set(s, (await opens(s, WEB)).slice(0, 1), 'approved');
        await opens(s, PY);
        await hrSaves(s, { domain: PY, secondDomain: WEB, tenure: '3 Months' });

        expect(await has(s)).toEqual({ [`${PY} 3months`]: 12, [`${WEB} 3months`]: 12, [`${WEB} 45days`]: 1 });
        expect((await opens(s, WEB)).every((t) => t.progressId)).toBe(true);
    });

    onDb('one of two linked accounts: the other one is still there to switch to', async () => {
        const one = await student([PY], { email: 'two@test-mail.org', domains: [] });
        const two = await student([WEB], { email: 'two@test-mail.org', domains: [] });
        await get(one, '/student/me');
        await hrSaves(one, { domain: HR, secondDomain: '' });

        const me = (await get(one, '/student/me')).student;
        expect(me).toMatchObject({ domain: HR, domains: [] });
        expect(me.linkedDomains.map((l) => [l.employeeId, l.domain])).toEqual([[one.employeeId, HR], [two.employeeId, WEB]]);
    });

    it('the window asks for both, and the server takes both', () => {
        const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
        const [server, page] = [read('server.js'), read('public/hr-portal.html')];
        expect(page).toMatch(/id="es-domain2" data-options="domains" data-none="None"/);
        expect(page).toMatch(/secondDomain:document\.getElementById\('es-domain2'\)\.value/);
        expect(server).toMatch(/LEGACY_STUDENT_EDITABLE_FIELDS = \[[^\]]*"secondDomain"/);
        // Without the list the window would show "None" and save it.
        expect(server).toMatch(/app\.get\("\/hr\/students",[\s\S]{0,250}\.select\('[^']* domain domains /);
        expect(server).toContain("mongoose.connection.once('open', require('./services/studentPropagation').repairDomainLists)");
    });
});

describe('the completion letter', () => {
    onDb('counts the lessons of the domain they are in', async () => {
        const s = await student([PY, WEB]);
        await opens(s, WEB);
        await set(s, await opens(s, PY), 'approved');
        expect(await percent(s)).toBe(100);
        await Student.updateOne({ _id: s._id }, { $set: { domain: WEB } });
        expect(await percent(s)).toBe(0);
    });

    onDb('is not held up by a lesson started in an earlier plan', async () => {
        const s = await student([PY]);
        await set(s, (await opens(s)).slice(0, 1), 'in_progress');
        await hrSaves(s, { tenure: '3 Months' });
        expect(await has(s)).toEqual({ [`${PY} 45days`]: 1, [`${PY} 3months`]: 12 });
        await set(s, await opens(s), 'approved');
        expect(await percent(s)).toBe(100);
    });

    onDb('still counts everything for a record whose domain has no course', async () => {
        const s = await student([PY]);
        await set(s, await opens(s), 'approved');
        await Student.updateOne({ _id: s._id }, { $set: { domain: 'python' } });
        expect(await percent(s)).toBe(100);
    });
});

describe('students moved before the list followed', () => {
    onDb('are put right when the server starts, once', async () => {
        const moved = await student([PY], { domain: WEB });
        const movedOfTwo = await student([PY, WEB], { domain: HR });
        const onTheirSecond = await student([PY, WEB], { domain: WEB });
        const older = await student([PY], { domains: [] });

        console.log.mockClear();
        await repairDomainLists();
        await repairDomainLists();
        expect(console.log.mock.calls).toEqual([['[domains] 2 student(s) HR had moved still had their old domain on the dashboard: put right.']]);
        expect(await Promise.all([moved, movedOfTwo, onTheirSecond, older].map(listOf))).toEqual([[WEB], [HR, WEB], [PY, WEB], []]);
    });
});

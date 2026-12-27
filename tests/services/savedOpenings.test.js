'use strict';

/**
 * The job alerts and the job search read the collector's openings with a text
 * search. For a month neither could on the live site: the search needs an
 * index that nothing had made, and every other test here answers for the
 * database. So, on a real one: CI runs MongoDB 5 for this; on a computer
 * without one there is nothing to check it on.
 */
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const JobOpening = require('../../models/JobOpening');
const JobAlert = require('../../models/JobAlert');
const Notification = require('../../models/Notification');
const jobStore = require('../../services/v2/jobStore');
const createUniqueIndexes = require('../../services/uniqueIndexes');
const { runDaily } = require('../../services/v2/careerAlerts');

const DAY = 86400000;
const PROFILE = { role: 'backend developer', seniority: 'entry', skills: ['java', 'spring boot'], years: 0 };
const ago = (days) => new Date(Date.now() - days * DAY);
const row = (title, company, more = {}) => ({
    key: `${title}|${company}`.toLowerCase(), source: 'Lever', title, company, type: 'Full-time', tags: ['java'],
    url: 'https://jobs.lever.co/x/1', directUrl: 'https://jobs.lever.co/x/1', directKind: 'ats', posted: ago(1).toISOString(),
    description: 'Java and Spring Boot services. 0-1 years. Freshers welcome.', seenAt: new Date(), ...more,
});
let up = false;

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_saved_openings_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    await JobOpening.collection.insertMany([
        row('Backend Developer', 'Kite'),
        row('Junior Backend Developer', 'Gone Co', { seenAt: ago(1.1) }),                      // left its board
        row('Backend Developer', 'No Link Co', { directUrl: null }),                           // the portal would hold it back
        row('Backend Developer', 'Old Co', { posted: ago(20).toISOString() }),                 // no news
        row('Office Manager', 'Desk Co', { tags: [], description: 'Keep the office running.' }),
        row('Junior Backend Developer', 'Last Month Co', { seenAt: ago(40) }),
    ]);
}, 30000);

afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

it('finds what the boards list now, once the search index is made at start; nothing is deleted', async () => {
    if (!up) return;
    await expect(jobStore.find(PROFILE)).rejects.toThrow(/text index/);
    await createUniqueIndexes();
    const found = (await jobStore.find(PROFILE)).map((j) => j.company).sort();
    expect(found).toEqual(['Kite', 'No Link Co', 'Old Co']);
    expect((await JobOpening.collection.indexes()).map((ix) => ix.name)).not.toContain('seenAt_1');   // deletes by age
    expect(await JobOpening.countDocuments()).toBe(6);
}, 30000);

it('the daily run tells each student once, and only of an open, linked, recent job that fits', async () => {
    if (!up) return;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await JobAlert.collection.insertMany(['on', 'off'].map((name) => (
        { subject: name, employeeId: `TEST/${name}`, alerts: name === 'on', weeklyEmail: false, seen: [], profile: PROFILE })));
    expect(await runDaily()).toEqual({ nudged: 0, alerted: 1, emailed: 0 });
    expect(await runDaily()).toEqual({ nudged: 0, alerted: 0, emailed: 0 });
    const notes = await Notification.find().lean();
    expect(notes.map((n) => [n.targetEmployeeId, n.title, n.message])).toEqual([
        ['TEST/on', '1 new job fits your resume', 'Backend Developer at Kite. Open the Job Portal to see it.'],
    ]);
    log.mockRestore();
}, 30000);

it('counts all that fit, and a student who then searches again and again is not told twice', async () => {
    if (!up) return;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    // 400 that fit; the remote ones come first, so every search shows the same 80 of them.
    await JobOpening.collection.insertMany(Array.from({ length: 400 }, (_, i) => row('Backend Developer', `Firm ${i}`, i < 80 ? { location: 'Remote' } : {})));
    expect((await runDaily()).alerted).toBe(1);
    expect(await Notification.countDocuments({ title: '400 new jobs fit your resume' })).toBe(1);
    const app = express();
    app.use((req, res, next) => { req.studioSubject = { _id: 'on', employeeId: 'TEST/on' }; next(); });
    app.use(require('../../routes/v2/jobAgent'));
    for (let i = 0; i < 7; i += 1) {
        const since = new Date();
        const res = await request(app).post('/search').field('text', 'Asha K\nBackend developer\nasha@example.com\nSkills: Java, Spring Boot');
        expect([res.body.jobs.length, res.body.sources[0].name]).toEqual([80, expect.stringContaining('Saved openings')]);
        while (!(await JobAlert.exists({ subject: 'on', updatedAt: { $gte: since } }))) await new Promise((r) => setTimeout(r, 10));   // saved after the answer
    }
    expect((await runDaily()).alerted).toBe(0);
    log.mockRestore();
}, 30000);

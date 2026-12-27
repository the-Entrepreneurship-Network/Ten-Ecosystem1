'use strict';

/**
 * services/uniqueIndexes.js switches on the "no duplicates" rules the models
 * declare. server.js loads the models before the database is connected, with
 * command buffering off, so Mongoose's own attempt fails without a word.
 *
 * On a real database: CI runs MongoDB 5 for this; on a computer without one
 * there is nothing to check it on.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const { Schema, Types } = mongoose;
// First, so what follows shows that one rule that cannot go on does not stop the rest.
const Repeating = mongoose.model('RuleTestRepeating', new Schema({ slug: { type: String, unique: true } }));
const Thing = mongoose.model('RuleTestThing', new Schema({ code: { type: String, unique: true }, seenAt: { type: Date, expires: 60 } }));
const DailyJobPost = require('../../models/DailyJobPost');
const AiCoordinatorLog = require('../../models/AiCoordinatorLog');
const HackathonTeam = require('../../models/HackathonTeam');
const AcademicProgress = require('../../models/new/AcademicProgress');
const createUniqueIndexes = require('../../services/uniqueIndexes');

const refused = expect.objectContaining({ code: 11000 });
const names = (model) => model.collection.indexes().then((list) => list.map((ix) => ix.name), () => []);
let up = false;
let log;

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_unique_indexes_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    log = jest.spyOn(console, 'error').mockImplementation(() => {});
}, 30000);

afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

it('switches on what loading the models did not, and only the "no duplicates" rules', async () => {
    if (!up) return;
    const student = new Types.ObjectId();
    await Repeating.collection.insertMany([{ slug: 'private-1' }, { slug: 'private-1' }]);
    await DailyJobPost.collection.insertMany([{ studentId: student, date: '2026-12-01' }, { studentId: student, date: '2026-12-01' }]);
    await AiCoordinatorLog.collection.insertMany([1, 2].map(() => ({ kind: 'reminder', key: 'inactive:TEST/1:2026-12-01', createdAt: new Date('2026-12-04') })));
    expect((await names(Thing)).concat(await names(DailyJobPost), await names(HackathonTeam)).filter((name) => name !== '_id_')).toEqual([]);

    await createUniqueIndexes();
    await createUniqueIndexes();         // every restart does it again

    await Thing.create({ code: 'a' });
    await expect(Thing.create({ code: 'a' })).rejects.toEqual(refused);
    expect(await names(Thing)).not.toContain('seenAt_1');      // deletes records by age
    expect(await names(HackathonTeam)).toEqual(expect.arrayContaining(['hackathonId_1_name_1', 'hackathonId_1_leadEmail_1', 'code_1', 'paymentRefKey_1']));

    // A rule that stored records break stays off, is named without their values, and nothing is removed.
    expect(await names(Repeating)).toEqual(['_id_']);
    expect(await Repeating.countDocuments()).toBe(2);
    expect(log.mock.calls.flat()).toEqual(Array(2).fill('[indexes] RuleTestRepeating by slug was not made: stored records already repeat'));

    // Two rules start in 2027, because records from before then repeat.
    const post = (date) => DailyJobPost.create({ studentId: student, employeeId: 'TEST/1', date });
    await post('2027-01-01');
    await expect(post('2027-01-01')).rejects.toEqual(refused);
    await post('2027-01-02');
    const entry = (key) => AiCoordinatorLog.create({ kind: 'reminder', key, createdAt: new Date('2027-01-05') });
    await entry('inactive:TEST/1:2027-01-02');
    await expect(entry('inactive:TEST/1:2027-01-02')).rejects.toEqual(refused);
    await entry();
    await entry();                       // most log lines have no key
    expect(await DailyJobPost.countDocuments({ date: '2026-12-01' })).toBe(2);
    expect(await AiCoordinatorLog.countDocuments()).toBe(5);
}, 30000);

it('a course opened twice at once by a new student loads both times', async () => {
    if (!up) return;
    await mongoose.connection.db.collection('domaintasks').insertOne({ domain: 'Web Development', durationType: '3months', weekNumber: 1 });
    await AcademicProgress.create({ employeeId: 'TEST/1', domain: 'Web Development' });
    // The second request looked before the first had saved.
    jest.spyOn(AcademicProgress, 'findOne').mockResolvedValueOnce(null);
    const app = express();
    app.use((req, res, next) => { req.session = { student: { employeeId: 'TEST/1' } }; next(); });
    app.use(require('../../routes/v2/academics'));
    const res = await request(app).get('/domain/Web%20Development');
    expect([res.status, res.body.modules]).toEqual([200, [expect.objectContaining({ locked: false })]]);
    expect(await AcademicProgress.countDocuments()).toBe(1);
}, 30000);

it('server.js runs it once the connection is open', () => {
    const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
    expect(server).toContain("mongoose.connection.once('open', require('./services/uniqueIndexes'));");
});

'use strict';

/**
 * scripts/server/duplicateCheck.js, run by "Server ops" → duplicates. What must
 * hold: it finds every "no duplicates" rule in the code, tells a rule the
 * database enforces from one it does not, prints counts and never a record's
 * values, and changes nothing in the database.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { declaredRules, look, report } = require('../../scripts/server/duplicateCheck');

const root = path.join(__dirname, '../..');

it('finds every rule in the code, in models/, models/new/ and server.js', () => {
    expect(declaredRules().map((r) => `${r.model} ${r.fields.join('+')}`)).toEqual(expect.arrayContaining([
        'Payment orderId', 'StudentProfile userId', 'StudentCertificate studentId+certificateType', 'Student employeeId', 'CoordinatorTask domain'
    ]));
    // server.js cannot be loaded here, so its rules are listed by hand in the script.
    const inServer = fs.readFileSync(path.join(root, 'server.js'), 'utf8').match(/^(?!\s*\/\/).*\bunique:\s*true/gm);
    expect(inServer).toEqual([expect.stringMatching(/^\s+domain:/)]);
});

describe('one rule against the database', () => {
    const rule = { model: 'Thing', collection: 'things', fields: ['a', 'b'], sparse: false };
    const db = (indexes, docs) => ({ collection: () => ({ indexes: async () => { if (indexes instanceof Error) throw indexes; return indexes; }, find: async function* find() { yield* docs; } }) });

    it.each([
        ['a unique index on the same fields, in any order', [{ key: { b: 1, a: 1 }, unique: true }], true],
        ['an index that is not unique', [{ key: { a: 1, b: 1 } }], false],
        ['a unique index on other fields', [{ key: { a: 1 }, unique: true }], false],
        ['no such collection yet', Object.assign(new Error('ns does not exist'), { code: 26 }), false]
    ])('%s: on is %s', async (_, indexes, on) => {
        expect((await look(db(indexes, []), rule)).on).toBe(on);
    });

    it('counts repeated values, and records with no value apart from them', async () => {
        const docs = [{ a: 1, b: 1 }, { a: 1, b: 1 }, { a: 1, b: 1 }, { a: 1, b: 2 }, { a: 1 }, { a: 1, b: null }, {}, { a: '', b: null }];
        expect(await look(db([], docs), rule)).toMatchObject({ on: false, records: 8, repeated: 2, extra: 3, blank: 2 });
    });

    it('lets a missing value repeat where the rule does', async () => {
        expect(await look(db([], [{}, {}, { a: 1 }, { a: 1 }]), { ...rule, fields: ['a'], sparse: true }))
            .toMatchObject({ records: 4, repeated: 1, extra: 1, blank: 0 });
    });
});

it('the report names the rules and gives counts', () => {
    const base = { collection: 'x', sparse: false };
    const text = report([
        { ...base, model: 'Student', fields: ['employeeId'], on: true },
        { ...base, model: 'BlogPost', fields: ['slug'], on: false, records: 120, repeated: 2, extra: 3, blank: 0 },
        { ...base, model: 'HR', fields: ['email'], on: false, records: 9, repeated: 0, extra: 0, blank: 4 },
        { ...base, model: 'Hackathon', fields: ['slug'], error: 'not allowed' }
    ]);
    expect(text).toContain('Switched on in the database: 1\n');
    expect(text).toContain('Off: 2 ');
    expect(text).toMatch(/OFF, AND RECORDS ALREADY REPEAT\n {2}BlogPost, by slug: 2 values repeated, 3 extra records \(120 records\)\n/);
    expect(text).toMatch(/OFF, NOTHING REPEATS\n {2}HR, by email \(9 records, 4 with no value\)\n/);
    expect(text).toMatch(/COULD NOT BE CHECKED\n {2}Hackathon, by slug: not allowed\n/);
});

/*
 * The whole script on a real database. CI runs MongoDB 5 for this; on a
 * computer without one there is nothing to run it on.
 */
it('on a real database: finds the repeats, prints no values, changes nothing', async () => {
    const uri = 'mongodb://127.0.0.1:27017/ten_duplicate_check_test';
    const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 }).catch(() => null);
    if (!client && !process.env.CI) return;
    const db = client.db();
    const everything = async () => {
        const out = {};
        for (const { name } of await db.listCollections().toArray()) out[name] = [await db.collection(name).indexes(), await db.collection(name).find().toArray()];
        return out;
    };
    try {
        await db.dropDatabase();
        await db.collection('students').createIndex({ employeeId: 1 }, { unique: true, sparse: true });
        await db.collection('blogposts').insertMany([{ slug: 'private-1' }, { slug: 'private-1' }, { slug: 'private-2' }]);
        // Before the day this rule starts, so not in its way.
        await db.collection('dailyjobposts').insertMany([{ studentId: 1, date: '2026-12-01' }, { studentId: 1, date: '2026-12-01' }]);
        await db.collection('studentprofiles').insertMany([{ userId: new mongoose.Types.ObjectId() }, { userId: new mongoose.Types.ObjectId() }]);
        const before = await everything();

        const r = spawnSync(process.execPath, ['scripts/server/duplicateCheck.js'], { cwd: root, encoding: 'utf8', timeout: 30000, env: { ...process.env, MONGODB_URI: uri } });
        expect(r.status).toBe(0);
        expect(r.stdout).toContain('BlogPost, by slug: 1 value repeated, 1 extra record (3 records)');
        expect(r.stdout).toContain('StudentProfile, by userId (2 records)');
        expect(r.stdout).toContain('DailyJobPost, by studentId + date (0 records)');
        expect(r.stdout.split('\nON\n')[1]).toContain('Student, by employeeId');
        expect(r.stdout + r.stderr).not.toContain('private-');
        expect(r.stderr).toContain('duplicate check: done');
        expect(r.stderr).not.toContain('BlogPost');
        expect(await everything()).toEqual(before);
    } finally {
        await db.dropDatabase();
        await client.close();
    }
}, 45000);

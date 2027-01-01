'use strict';

/**
 * scripts/server/restoreDetails.js, run by "Server ops" → restore-details. What
 * must hold: what a Save in the admin portal deleted is there again as it was,
 * and nothing that is there now is overwritten. The whole script runs on a real
 * database. CI has MongoDB 5 for this; on a computer without one there is
 * nothing to run it on.
 */
const { spawnSync } = require('child_process');
const path = require('path');
const mongoose = require('mongoose');

const uri = 'mongodb://127.0.0.1:27017/ten_restore_details_test';
const DELETED = { whatsapp: '', gender: '', college: '' };

it('puts back what the Saves deleted, once, and changes nothing else', async () => {
    const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 }).catch(() => null);
    if (!client && !process.env.CI) return;
    const db = client.db(), students = db.collection('students'), history = db.collection('auditlogs'), ids = {};
    /** Intern `n` with this record, and what the admin history has of each Save, the oldest first. */
    const intern = async (n, record, saves = []) => {
        const s = { employeeId: `TEN/RESTORE/${n}`, name: 'Asha Verma', email: `restore${n}@test-mail.org`, password: `$2b$12$own-${n}`, domain: 'Web Development', updatedAt: new Date('2026-11-01'), ...record };
        ids[n] = (await students.insertOne(s)).insertedId;
        if (saves.length) await history.insertMany(saves.map(([oldState, newState]) => ({ userId: String(ids[n]), actionType: 'student_updated', performedBy: 'tenadmin', oldState, newState, createdAt: new Date() })));
    };
    const account = (n, more) => db.collection('ecosystemusers').insertOne({ role: 'student', fullName: 'Asha Verma', email: `restore${n}@test-mail.org`, password: `$2b$12$own-${n}`, phone: `900000000${n}`, ...more });
    const restore = () => {
        const r = spawnSync(process.execPath, ['scripts/server/restoreDetails.js'], { cwd: path.join(__dirname, '../..'), encoding: 'utf8', timeout: 30000, env: { ...process.env, MONGODB_URI: uri } });
        expect([r.status, r.stderr]).toEqual([0, '']);
        return r.stdout.split('\n').filter(Boolean).slice(1);
    };
    const records = async () => Object.fromEntries((await students.find().toArray()).map((s) => [s.employeeId.split('/')[2], s]));
    try {
        await db.dropDatabase();
        // The history has the number that HR had corrected after the sign-up; the account has the one from the sign-up.
        await intern(1, DELETED, [[{ whatsapp: '9111111111', gender: 'female', college: 'St. Xavier\'s College' }, DELETED]]);
        await account(1);
        // The last number the admin typed, not the one before it. It was deleted by a Save whose history is not complete.
        await intern(2, { whatsapp: '', college: 'City College' }, [[{ whatsapp: '9222222221' }, { whatsapp: '9222222222' }], [{}, { whatsapp: '' }], [{ domain: 'Web Development' }, { tenure: '3 Months' }]]);
        // Before 9 August the history had the new values only, so the account is asked. HR has changed the email on the internship since.
        await intern(3, { ...DELETED, email: 'new3@test-mail.org' }, [[undefined, DELETED]]);
        await account(3);
        // Typed in again since: that one stays.
        await intern(4, { whatsapp: '9444444444', gender: null }, [[{ whatsapp: '9444444440', gender: 'male' }, DELETED]]);
        // Somebody else's account has the email of this intern by mistake. Their number is not this intern's.
        await intern(5, { ...DELETED, name: 'Ravi Nair', email: 'restore6@test-mail.org' });
        await intern(6, { whatsapp: '9000000006', gender: 'male', college: 'City College' });
        await account(6);
        // The account has no number either.
        await intern(7, { whatsapp: '', gender: '', college: 'City College' }, [[{ gender: 'male' }, DELETED]]);
        await account(7, { phone: '' });
        const before = await records();

        expect(restore()).toEqual([
            'PUT BACK, students: 5 (WhatsApp number 3, gender 3, college 1)',
            '  TEN/RESTORE/1 | WhatsApp number, gender, college',
            '  TEN/RESTORE/2 | WhatsApp number',
            '  TEN/RESTORE/3 | WhatsApp number (number from the account)',
            '  TEN/RESTORE/4 | gender',
            '  TEN/RESTORE/7 | gender',
            'STILL WITHOUT A WHATSAPP NUMBER, because none is kept anywhere: 2',
            '  TEN/RESTORE/5',
            '  TEN/RESTORE/7'
        ]);
        const after = await records();
        expect(after).toEqual({
            ...before,
            1: { ...before[1], whatsapp: '9111111111', gender: 'female', college: 'St. Xavier\'s College' },
            2: { ...before[2], whatsapp: '9222222222' },
            3: { ...before[3], whatsapp: '9000000003' },
            4: { ...before[4], gender: 'male' },
            7: { ...before[7], gender: 'male' }
        });
        // The admin history says who put it back.
        expect(await history.find({ performedBy: 'server' }).sort({ _id: 1 }).project({ _id: 0, userId: 1, newState: 1, description: 1 }).limit(1).toArray()).toEqual([{
            userId: String(ids[1]), newState: { whatsapp: '9111111111', gender: 'female', college: 'St. Xavier\'s College' },
            description: 'Put back on student TEN/RESTORE/1 what an earlier Save had deleted: whatsapp, gender, college'
        }]);

        // A second run finds nothing to do.
        expect(restore()[0]).toBe('PUT BACK, students: 0 (WhatsApp number 0, gender 0, college 0)');
        expect(await records()).toEqual(after);
        expect(await history.countDocuments({ performedBy: 'server' })).toBe(5);
    } finally {
        await db.dropDatabase();
        await client.close();
    }
}, 60000);

// Loading a model on a connected database makes the model's indexes, and some of those delete old records.
it('makes no indexes on the live database', () => {
    expect(require('fs').readFileSync(path.join(__dirname, '../../scripts/server/restoreDetails.js'), 'utf8')).toMatch(/mongoose\.connect\([^;]*autoIndex: false, autoCreate: false/);
});

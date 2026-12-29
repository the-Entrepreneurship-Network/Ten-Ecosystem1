'use strict';

/**
 * scripts/server/oldCopyLetters.js, run by "Server ops" → old-letters. What
 * must hold: it lists the letters the old copy marked and no others, tells an
 * earned one from one that is not by the portal's own rule, names nobody
 * outside the emailed report, and changes nothing in the database.
 */
const { spawnSync } = require('child_process');
const path = require('path');
const mongoose = require('mongoose');
const { fromOldCopy, report } = require('../../scripts/server/oldCopyLetters');

const root = path.join(__dirname, '../..');
const SEPT = new Date('2026-09-14T06:00:00Z');

describe('whose letter is it?', () => {
    const row = (over) => ({ studentId: '6b0000000000000000abcdef', employeeId: 'TEN/DATA/1003', documentKey: 'loc', documentNumber: 'TEN-LOC-TEN-DATA-1003', sentAt: SEPT, ...over });

    it.each([
        ['the old copy numbers a letter by employee ID', {}, true],
        ['also one with a space in it', { employeeId: 'TEN/WEB DEVELOPMENT/7', documentNumber: 'TEN-LOC-TEN-WEB DEVELOPMENT-7' }, true],
        ['or by the record when there is none', { employeeId: '', documentNumber: 'TEN-LOC-ABCDEF' }, true],
        ['the live portal gives a year and a code', { documentNumber: 'TEN-LOC-2026-A1B2C3' }, false],
        ['before 16 August the live portal used the old numbers too', { sentAt: new Date('2026-08-15T23:00:00Z') }, false],
        ['another letter\'s number', { documentKey: 'lor' }, false]
    ])('%s', (_, over, expected) => expect(fromOldCopy(row(over))).toBe(expected));
});

describe('the report', () => {
    const letter = (over) => ({ id: '1', kind: 'loc', at: SEPT, last: SEPT, name: 'Asha Verma', employeeId: 'TEN/DATA/1003', mails: [{ status: 'failed', sentAt: SEPT }], other: null, shown: true, earned: false, reason: 'Requires above 75% attendance.', ...over });
    const counts = { older: 7, unpaid: 4, paid: 1 };

    it('with nothing marked, says so', () => {
        const text = report({ ...counts, letters: [] });
        expect(text).toMatch(/^The old copy has marked no letter as issued since 16 August 2026\.\n/);
        expect(text).toContain('7 older letters cannot be told apart');
        expect(text).toContain('Students asked for a fine on a letter: 4 have not paid, 1 paid.');
    });

    it('does not call a mail that may have arrived "not sent"', () => {
        const on = (day) => [{ status: 'sent', sentAt: new Date(day) }];
        const text = report({ ...counts, letters: [
            letter({ id: '1', earned: true, mails: on('2026-10-19T06:00:00Z') }),
            letter({ id: '2', earned: true, name: 'Rohan Mehta', mails: on('2026-10-20T06:00:00Z') })
        ] });
        expect(text).toContain('0 failed, 1 refused but recorded as sent, 1 recorded as sent before 20 October (these may have arrived), 0 not recorded.');
        expect(text).toMatch(/Asha Verma \| Completion \| its email may have arrived\n/);
        expect(text).toMatch(/Rohan Mehta \| Completion\n/);
    });

    it('too long for one email: keeps the totals and says that the rest is missing', () => {
        const many = Array.from({ length: 3000 }, (_, i) => letter({ id: String(i) }));
        const text = report({ ...counts, letters: many });
        expect(text.length).toBeLessThan(200000);   // what mail-team.js sends
        expect(text).toContain('NOT EARNED, BUT SHOWN AS ISSUED: 3000 letters, 3000 students (Completion 3000)');
        expect(text).toMatch(/The rest did not fit in one email\. The totals at the top count all of it\.\n$/);
    });
});

/*
 * The whole script on a real database. CI runs MongoDB 5 for this; on a
 * computer without one there is nothing to run it on.
 */
it('on a real database: each letter in its place, nobody named in the job log, nothing changed', async () => {
    const uri = 'mongodb://127.0.0.1:27017/ten_old_letters_test';
    const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 }).catch(() => null);
    if (!client && !process.env.CI) return;
    const db = client.db();
    const everything = async () => {
        const out = {};
        for (const { name } of await db.listCollections().toArray()) out[name] = [await db.collection(name).indexes(), await db.collection(name).find().toArray()];
        return out;
    };
    const DAY = 864e5;
    const joined = new Date('2026-08-01T06:00:00Z');   // a 45-day internship: over on 14 September

    /** A student who finished, came on `share` of the days, and had both letters marked by the old copy. */
    const student = async (name, id, share, { tasks = 'approved', after = {} } = {}) => {
        const _id = new mongoose.Types.ObjectId();
        await db.collection('students').insertOne({
            _id, name, email: `${id}@test-mail.org`, employeeId: `TEN/DATA/${id}`, domain: 'Data Science', tenure: '45 Days', joiningDate: '2026-08-01', createdAt: joined,
            milestones: { internshipCompleted: SEPT }, locStatus: 'issued', lorStatus: 'issued', offerLetterStatus: 'issued', ...after
        });
        const days = [];
        for (let d = 0; d < 45; d += 1) { const x = new Date(+joined + d * DAY); if (x.getUTCDay() !== 0) days.push(x); }
        await db.collection('attendances').insertMany(days.slice(0, Math.round(days.length * share)).map((date) => ({ employeeId: `TEN/DATA/${id}`, date, dateKey: date.toISOString().slice(0, 10), status: 'Present', markedBy: 'self' })));
        await db.collection('studenttaskprogresses').insertMany([1, 2, 3, 4].map(() => ({ studentId: _id, taskId: new mongoose.Types.ObjectId(), status: tasks })));
        await mark(_id, name, id, ['offer', 'loc', 'lor'], SEPT);
        return _id;
    };
    const mark = async (studentId, name, id, keys, sentAt, status = 'failed') => {
        for (const key of keys) {
            await db.collection('documenthistories').insertOne({ studentId, studentName: name, employeeId: `TEN/DATA/${id}`, documentType: key, documentKey: key, documentNumber: `TEN-${key.toUpperCase()}-TEN-DATA-${id}`, sentAt, sentBy: 'System Automation' });
            await db.collection('mailhistories').insertOne({ studentId, mailType: key, sentAt: new Date(+sentAt + 900), status });
        }
    };
    const issued = (studentId, id, documentKey, sentBy, over = {}) => db.collection('documenthistories').insertOne({ studentId, studentName: 'x', employeeId: `TEN/DATA/${id}`, documentType: documentKey, documentKey, documentNumber: 'TEN-X-2026-A1B2C3', sentAt: new Date('2026-10-05T06:00:00Z'), sentBy, ...over });

    try {
        await db.dropDatabase();
        const low = await student('Asha Verma', 1003, 0.6);
        const good = await student('Rohan Mehta', 1002, 1);
        const half = await student('Kabir Singh', 1004, 1, { tasks: 'rejected' });
        const byHand = await student('Priya Sharma', 1001, 0.5);
        // Both of Meera's were taken back, but the PDF of one is still on the record, so the student can still download it.
        await student('Meera Nair', 1005, 0.5, { after: { locStatus: 'not_eligible', lorStatus: 'not_eligible', locPdfBase64: 'JVBERi0xLjQ=' } });
        // Everyone but Kabir had an offer letter from HR; HR also gave Priya the completion letter by hand.
        for (const [who, id] of [[low, 1003], [good, 1002], [byHand, 1001]]) await issued(who, id, 'offer_letter', 'HR Portal');
        await issued(byHand, 1001, 'loc', 'HR Portal');
        await issued(byHand, 1001, 'lor', 'HR Portal', { revokedAt: new Date() });
        // Six hours later the old copy came round again, and now called it sent.
        await mark(low, 'Asha Verma', 1003, ['loc'], new Date(+SEPT + DAY / 4), 'sent');
        // From before 16 August, when the live portal numbered letters the same way.
        await mark(new mongoose.Types.ObjectId(), 'Not Listed', 1010, ['loc'], new Date('2026-08-03T06:00:00Z'));
        const fine = (reason, paid) => ({ fineType: 'lor_criteria', amount: 50, reason, paid });
        await db.collection('students').updateOne({ _id: good }, { $set: { pendingFines: [fine('Performance 0% is below 75% (attendance is fine at 96%).', false)] } });
        await db.collection('students').updateOne({ _id: low }, { $set: { pendingFines: [fine('Attendance 59% and Performance 0% are both below 75%.', true)] } });
        await db.collection('students').updateOne({ _id: half }, { $set: { pendingFines: [fine('Performance 62% is not above 70%.', false)] } });
        // The live portal's own letter for somebody else.
        await issued(new mongoose.Types.ObjectId(), 1009, 'loc', 'System Automation', { studentName: 'Not Listed' });
        const before = await everything();

        const r = spawnSync(process.execPath, ['scripts/server/oldCopyLetters.js'], { cwd: root, encoding: 'utf8', timeout: 30000, env: { ...process.env, MONGODB_URI: uri } });
        expect(r.stderr).toBe('old letters: done\n');
        expect(r.status).toBe(0);

        expect(r.stdout.split('\n').slice(0, 6)).toEqual([
            'Letters the old copy marked as issued since 16 August 2026: 15 letters, 5 students (Offer 5, Completion 5, Recommendation 5)',
            '  EARNED, BUT NOT EMAILED: 3 letters, 2 students (Completion 2, Recommendation 1)',
            '  NOT EARNED, BUT SHOWN AS ISSUED: 5 letters, 4 students (Completion 2, Recommendation 3)',
            '  OFFER LETTER MARKED, AND NO OTHER ON RECORD: 2 letters, 2 students (Offer 2)',
            '  ALSO ISSUED BY HR OR THE LIVE PORTAL: 4 letters, 3 students (Offer 3, Completion 1)',
            '  NO LONGER SHOWN AS ISSUED: 1 letter, 1 student (Recommendation 1)'
        ]);
        expect(r.stdout).toMatch(/The latest: 14 Sept? 2026, 5:30 pm, Indian time\./);
        expect(r.stdout).toContain('Marked 16 times in all. Its emails: 15 failed, 0 refused but recorded as sent, 1 recorded as sent before 20 October (these may have arrived), 0 not recorded.');
        expect(r.stdout).toContain('1 older letter cannot be told apart');
        expect(r.stdout).toContain('Students asked for a fine on a letter: 2 have not paid, 1 paid.');
        const part = (title) => (r.stdout.split(`\n\n${title}\n`)[1] || '').split('\n\n')[0].trim().split('\n').slice(1).map((l) => l.trim()).sort();
        const line = (id, name, letters, why = '') => expect.stringMatching(new RegExp(`^14 Sept? 2026 \\| TEN/DATA/${id} \\| ${name} \\| ${letters}${why}$`));
        expect(part('EARNED, BUT NOT EMAILED')).toEqual([line(1002, 'Rohan Mehta', 'Completion, Recommendation'), line(1004, 'Kabir Singh', 'Completion')]);
        expect(part('NOT EARNED, BUT SHOWN AS ISSUED')).toEqual([
            line(1001, 'Priya Sharma', 'Recommendation', ' \\| Requires above 75% attendance.*'),   // HR took its own back
            line(1003, 'Asha Verma', 'Completion, Recommendation', ' \\| Requires above 75% attendance.*'),
            line(1004, 'Kabir Singh', 'Recommendation', ' \\| Requires above 70% performance.*'),
            line(1005, 'Meera Nair', 'Completion', ' \\| Requires above 75% attendance.*')
        ]);
        expect(part('OFFER LETTER MARKED, AND NO OTHER ON RECORD')).toEqual([line(1004, 'Kabir Singh', 'Offer'), line(1005, 'Meera Nair', 'Offer')]);
        expect(part('ALSO ISSUED BY HR OR THE LIVE PORTAL')).toEqual([
            line(1001, 'Priya Sharma', 'Offer, Completion', ' \\| by HR Portal on 5 Oct 2026'), line(1002, 'Rohan Mehta', 'Offer', ' \\| by HR Portal.*'), line(1003, 'Asha Verma', 'Offer', ' \\| by HR Portal.*')
        ]);
        expect(r.stdout).not.toContain('Not Listed');
        expect(await everything()).toEqual(before);
    } finally {
        await db.dropDatabase();
        await client.close();
    }
}, 45000);

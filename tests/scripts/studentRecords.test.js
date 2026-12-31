'use strict';

/**
 * scripts/server/studentRecords.js, run by "Server ops" → students. What must
 * hold: each line says what is on the record now, a letter that prints
 * something else comes first, nobody is named, and nothing changes. The whole
 * script runs on a real database with real letters. CI has MongoDB 5 for this;
 * on a computer without one there is nothing to run it on.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const certFile = require('../../services/certificateFile');
const { generateOfferLetterPDF } = require('../../services/v2/offerLetterService');

const root = path.join(__dirname, '../..');
const DAY = 864e5;

it('says what is saved, and which letters print something else', async () => {
    const uri = 'mongodb://127.0.0.1:27017/ten_student_records_test';
    const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 }).catch(() => null);
    if (!client && !process.env.CI) return;
    const students = client.db().collection('students');
    const now = new Date();
    const day = (n) => new Date(+now + n * DAY).toISOString().slice(0, 10);
    const [WEB, PY, SPACE] = ['Web Development', 'Python Development', 'Space Intern'];
    const made = [];
    /** Student `n`, newest first, with an offer letter that prints `letter` ([domain, plan]) when given. */
    const student = async (n, record, letter, letterAt = now) => {
        const s = { employeeId: `TEN/RECORDS/${n}`, name: 'Asha Verma', email: `records${n}@test-mail.org`, joiningDate: day(-3), tenure: '3 Months', createdAt: new Date(+now - n * 1000), ...record };
        if (letter) {
            Object.assign(s, { offerLetterStatus: 'issued', offerLetterGeneratedAt: letterAt });
            const file = certFile.pathFor(s, 'OFFER');
            fs.mkdirSync(path.dirname(file), { recursive: true });
            await generateOfferLetterPDF({ studentName: s.name, employeeId: s.employeeId, domain: letter[0], durationText: letter[1] }, file);
        }
        made.push(s);
        await students.insertOne(s);
    };
    try {
        await client.db().dropDatabase();
        await student(1, { domain: WEB, domains: [WEB] }, [WEB, '3 Months']);
        // HR has changed both since the letter; on the next one, only the plan.
        await student(2, { domain: WEB, domains: [WEB], tenure: '6 Months' }, [SPACE, '3 Months']);
        await student(3, { domain: PY, domains: [PY], tenure: '6 Months' }, [PY, '3 Months']);
        // Two domains: a letter for either is right. So is one HR had printed differently because the student asked.
        await student(4, { domain: PY, domains: [PY, WEB] }, [WEB, '3 Months']);
        await student(5, { domain: PY, certificateDates: { OFFER: { domain: WEB, tenure: '6 Months' } } }, [WEB, '6 Months']);
        await student(6, { domain: SPACE, joiningDate: day(-50) }, [WEB, '3 Months'], new Date(+now - 40 * DAY));
        await student(7, { domain: '', joiningDate: '', tenure: '' });
        // The start HR or the admin portal gave counts, not the day of signing up; the end is stored with it.
        await student(8, { domain: WEB, internshipStartDate: new Date(day(2)), internshipEndDate: new Date(day(91) + 'T23:59:59.999Z') });
        await student(9, { domain: WEB, joiningDate: day(-200) });
        await student(10, { domain: WEB, deactivated: true });
        const before = await students.find().toArray();

        const r = spawnSync(process.execPath, ['scripts/server/studentRecords.js'], { cwd: root, encoding: 'utf8', timeout: 30000, env: { ...process.env, MONGODB_URI: uri } });
        expect(r.stderr).toBe('students: done\n');
        expect(r.status).toBe(0);

        const at = (d) => new Date(+d + 5.5 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
        const [months3, months6] = [`${day(-3)} to ${day(87)}`, `${day(-3)} to ${day(177)}`];
        expect(r.stdout.split('\n').slice(3)).toEqual([
            'Left out: deactivated accounts, and 1 whose internship ended more than 60 days ago.',
            'This only reads the database. It changed nothing.',
            '',
            'THE LETTER PRINTS SOMETHING ELSE: 2',
            `  TEN/RECORDS/2 | Web Development | 6 Months | ${months6} | letter ${at(now)}, prints Space Intern, 3 Months`,
            `  TEN/RECORDS/3 | Python Development | 6 Months | ${months6} | letter ${at(now)}, prints Python Development, 3 Months`,
            '',
            'EVERYONE ELSE, NEWEST FIRST: 6',
            `  TEN/RECORDS/1 | Web Development | 3 Months | ${months3} | letter ${at(now)}, same`,
            `  TEN/RECORDS/4 | Python Development + Web Development | 3 Months | ${months3} | letter ${at(now)}, same`,
            `  TEN/RECORDS/5 | Python Development | 3 Months | ${months3} | letter ${at(now)}, same`,
            `  TEN/RECORDS/6 | Space Intern | 3 Months | ${day(-50)} to ${day(40)} | letter ${at(+now - 40 * DAY)}, not read`,
            '  TEN/RECORDS/7 | no domain | no plan | ? to ? | no offer letter',
            `  TEN/RECORDS/8 | Web Development | 3 Months | ${day(2)} to ${day(91)} | no offer letter`,
            '',
            ''
        ]);
        expect(await students.find().toArray()).toEqual(before);
        expect((await client.db().listCollections().toArray()).map((c) => c.name)).toEqual(['students']);
        expect(await students.indexes()).toHaveLength(1);
    } finally {
        made.forEach((s) => certFile.remove(s, 'OFFER'));
        await client.db().dropDatabase();
        await client.close();
    }
}, 45000);

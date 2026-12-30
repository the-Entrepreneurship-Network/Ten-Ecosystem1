'use strict';

/**
 * The day an internship ends, wherever a student sees it.
 *
 * Six places guessed the length of the plan from a digit in its name ("6", "3",
 * else a month). A 45 Days student was told "Internship ended" on day 31 and
 * marked as completed, with a Graduate badge, while attendance went on counting
 * to day 45. The date now comes from services/certificateDates.js, the one the
 * letters print.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const { getTenureDays } = require('../../utils/tenure');
const { isInternshipComplete } = require('../../utils/internshipStatus');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const [SERVER, PAGE, EXTRAS] = ['server.js', 'public/student-dashboard.html', 'public/ten-extras.js'].map(read);
const DAY = 864e5;
/** The start of a student who is on this day of the plan today. */
const onDay = (n) => new Date(Date.now() - (n - 1) * DAY).toISOString().slice(0, 10);
/** A function of server.js or the page, run with stand-ins for what it calls. */
const run = (source, head, scope) => {
    const at = source.indexOf(head);
    if (at < 0) throw new Error(`no ${head}`);
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(scope), `return (${source.slice(at, source.indexOf('\n}\n', at) + 2)});`)(...Object.values(scope));
};

describe('what the server answers', () => {
    const app = express();
    app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session']); next(); });
    app.use('/api/v2', require('../../routes/v2/studentPortal'));

    let up = false, n = 0;
    beforeAll(async () => {
        up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_end_date_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
            .then(() => true, () => false);
        if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
        if (up) await mongoose.connection.db.dropDatabase();
    }, 30000);
    afterAll(async () => {
        if (up) await mongoose.connection.db.dropDatabase();
        await mongoose.disconnect();
    });

    it.each([
        ['45 Days', { tenure: '45 Days', joiningDate: '2026-11-30' }, '2027-01-14'],
        ['1 Week', { tenure: '1 Week', joiningDate: '2026-12-28' }, '2027-01-04'],
        ['3 Months', { tenure: '3 Months', joiningDate: '2026-11-30' }, '2027-02-28'],
        ['a WhatsApp joiner, from their real start', { tenure: '45 Days', joinerType: 'whatsapp', joiningDate: '2026-12-18', internshipStartDate: '2026-11-21' }, '2027-01-05'],
        ['the end date HR saved', { tenure: '45 Days', joiningDate: '2026-12-11', internshipEndDate: '2027-01-24T23:59:59.999Z' }, '2027-01-24']
    ])('%s', async (_, more, end) => {
        if (!up) return;   // CI has a database; a computer without one has nothing to check this on
        const s = await Student.create({ name: 'Priya Sharma', email: `end${++n}@test-mail.org`, password: 'x', employeeId: `TEN/TEST/97${n}`, domain: 'Web Development', ...more });
        const get = async (url) => (await request(app).get('/api/v2' + url)
            .set('x-session', JSON.stringify({ student: { _id: String(s._id), employeeId: s.employeeId } }))).body;
        const me = (await get('/student/me')).student, status = await get('/student/status');
        expect([me.internshipEnd, me.endDate, status.endDate].map((d) => String(d).slice(0, 10))).toEqual([end, end, end]);
        expect(status.startDate.slice(0, 10)).toBe(more.internshipStartDate || more.joiningDate);
    }, 30000);
});

describe('the completed mark and the badges', () => {
    const bump = run(SERVER, 'async function bumpStreakAndMilestones(', {
        computeAttendanceStats: async () => ({}), toDateKey: () => 'today', isInternshipComplete, console,
        require: () => ({ awardCoins: async () => {} })
    });
    /** The mark after a day of attendance. */
    const mark = async (tenure, day, before) => {
        const s = { tenure, joiningDate: onDay(day), milestones: { internshipCompleted: before }, save: async () => {} };
        await bump(s);
        return s.milestones.internshipCompleted;
    };

    it('marks 45 Days as completed after 45 days, not after 30', async () => {
        expect(await mark('45 Days', 32)).toBeUndefined();
        expect(await mark('45 Days', 47)).toBeInstanceOf(Date);
        expect(await mark('1 Month', 32)).toBeInstanceOf(Date);
    });

    it('takes back a mark given too early, and keeps the day of a right one', async () => {
        const given = new Date('2026-12-01');
        expect(await mark('45 Days', 32, given)).toBeUndefined();
        expect(await mark('45 Days', 47, given)).toBe(given);
    });

    it('gives Halfway There and Graduate by the real length', async () => {
        const badges = async (tenure, day) => {
            const won = [];
            await run(SERVER, 'async function recomputeBadgesFor(', {
                Student: { findOne: async () => ({ tenure, joiningDate: onDay(day) }) },
                Submission: { find: async () => [] }, Attendance: { find: async () => [] },
                computeAttendanceStats: async () => ({}), calculatePerformance: async () => null, toDateKey: () => 'today',
                getTenureTotalDays: getTenureDays, awardBadgeIfNew: async (s, id) => { won.push(id); }, console
            })('TEN/TEST/1');
            return won.join();
        };
        expect(await badges('45 Days', 20)).toBe('');
        expect(await badges('45 Days', 32)).toBe('halfway_there');
        expect(await badges('45 Days', 47)).toBe('halfway_there,graduate');
    });
});

describe('the dashboard', () => {
    const card = (student) => {
        const on = {};
        const document = { getElementById: (id) => on[id] || (on[id] = { textContent: '—' }) };
        run(PAGE, 'function populateProfileCard(', { student, document })();
        return on.profileDaysLeft.textContent;
    };

    it.each([
        [14.5, '14 days remaining'], [1.5, '1 day remaining'], [0.5, '0 days remaining'], [-0.5, 'Internship ended'], [null, '—']
    ])('counts the days after today to the server\'s end date: %s', (days, said) => {
        expect(card({ tenure: '45 Days', joiningDate: onDay(31), internshipEnd: days && new Date(Date.now() + days * DAY).toISOString() })).toBe(said);
    });

    it('draws the card again with what the server says, for a student already signed in', async () => {
        const at = PAGE.indexOf('(function refreshStudentProfile()');
        const kept = { student: JSON.stringify({ employeeId: 'TEN/TEST/1', tenure: '3 Months', internshipEnd: '2027-03-01' }) };
        let drawn;
        const page = {
            student: JSON.parse(kept.student), document: { getElementById: () => null }, window: {},
            localStorage: { getItem: (k) => kept[k], setItem: (k, v) => { kept[k] = v; } },
            fetch: async () => ({ ok: true, json: async () => ({ success: true, student: { tenure: '45 Days', internshipEnd: '2027-01-14' } }) }),
            populateProfileCard: () => { drawn = { ...page.student }; }
        };
        vm.runInNewContext(PAGE.slice(at, PAGE.indexOf('})();', at) + 5), page);
        await new Promise((done) => setTimeout(done, 20));
        expect(drawn).toMatchObject({ tenure: '45 Days', internshipEnd: '2027-01-14' });
    });

    it('puts the same end date in the calendar buttons, and none when it is not known', () => {
        const buttons = (student) => {
            const on = {}, element = () => ({ style: {}, appendChild() {} }), window = {};
            vm.runInNewContext(EXTRAS, {
                window, URL, console, location: { host: 'portal', origin: 'https://portal' }, fetch: () => new Promise(() => {}),
                document: { readyState: 'complete', head: element(), createElement: element, getElementById: (id) => on[id] || (on[id] = element()) },
                localStorage: { getItem: (k) => (k === 'student' ? JSON.stringify(student) : null) }, setTimeout() {}, setInterval() {}
            });
            window.TenExtras.injectStudent({ employeeId: 'TEN/TEST/1', domain: 'Web Development' });
            return on['ten-x-actions'].innerHTML.split('</a>');
        };
        const [ends, daily] = buttons({ internshipEnd: '2027-01-14T00:00:00.000Z' });
        expect(ends).toContain('dates=20270114%2F20270114');
        expect(daily).toContain('UNTIL%3D20270114T235959Z');
        expect(buttons({})[0]).not.toContain('dates=');
    });
});

it('no page or route guesses the length of a plan from a digit in its name', () => {
    for (const source of [SERVER, PAGE, EXTRAS, read('routes/v2/studentPortal.js')]) {
        expect(source).not.toMatch(/(includes|indexOf)\(["']6["']\)[^;\n]*\? ?(180|6)\b/);
    }
});

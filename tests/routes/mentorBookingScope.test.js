'use strict';

/**
 * A mentor acts only on their own bookings and their own students.
 *
 * GET /api/v2/mentor/student-profile, POST /api/v2/mentor/launch-session and
 * POST /api/v2/mentor/complete-session checked WHO was asking (a mentor or
 * staff), not WHAT they asked for: any signed-in mentor could read any student
 * by Employee ID, and launch or complete another mentor's booking, mailing that
 * student a link of the caller's choosing. An unknown or demo booking id mailed
 * a fixed address instead of answering "not found", and so did assign-mentor.
 *
 * The routes live inline in server.js. This lifts the mentor helpers and the
 * four route blocks out of the file as they stand, mounts them on a real
 * express app with in-memory models and a recording mailer, and drives them
 * over HTTP, so it exercises the code the server runs.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const root = path.join(__dirname, '../..');
const SERVER = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

/** A top-level route block, from its `app.<verb>(` to its closing `});`. */
function routeBlock(opening) {
    const start = SERVER.indexOf(opening);
    if (start === -1) throw new Error(`${opening} not found in server.js`);
    return SERVER.slice(start, SERVER.indexOf('\n});', start) + 4);
}

// The helpers the mentor routes share, whatever they are called: everything
// from isStaffSession() up to the first mentor route.
const HELPERS = SERVER.slice(SERVER.indexOf('function isStaffSession('),
    SERVER.indexOf('app.get("/api/v2/mentor/assigned-sessions"'));
const ROUTES = [
    'app.post("/api/v2/coordinator/assign-mentor"',
    'app.post("/api/v2/mentor/complete-session"',
    'app.get("/api/v2/mentor/student-profile"',
    'app.post("/api/v2/mentor/launch-session"'
].map(routeBlock).join('\n');

const MENTOR_A = 'mentor.a@example.test';
const MENTOR_B = 'mentor.b@example.test';
const id = (n) => '64b0c0de00000000000000' + String(n).padStart(2, '0');

const SESSIONS = {
    // The session holds the address as the account has it; the scope ignores case.
    mentorA: { ecosystemUserId: 'm-a', ecosystemUserRole: 'mentor', ecosystemUserEmail: 'Mentor.A@example.test' },
    mentorB: { ecosystemUserId: 'm-b', ecosystemUserRole: 'mentor', ecosystemUserEmail: MENTOR_B },
    hr: { hr: { username: 'hr-test', name: 'HR Test' } },
    coordinator: { coordinator: { username: 'coord-test', domain: ['Web Development'] } }
};

const STUDENTS = [
    { employeeId: 'TEN/WEB/0001', name: 'Student One', email: 'student.one@example.test', whatsapp: '9000000001', domain: 'Web Development' },
    { employeeId: 'TEN/WEB/0002', name: 'Student Two', email: 'student.two@example.test', whatsapp: '9000000002', domain: 'Data Science' },
    { employeeId: 'TEN/WEB/0003', name: 'Student Three', email: 'student.three@example.test', whatsapp: '9000000003', domain: 'Web Development' }
];

// Every address a mail may legitimately go to.
const KNOWN = new Set([MENTOR_A, MENTOR_B, ...STUDENTS.map((s) => s.email)]);

function bookings() {
    const row = (n, fields) => ({
        _id: id(n), itemType: 'mentorship', title: 'Extended Mentor Session (45 Min)', status: 'assigned',
        meetUrl: 'https://meet.google.com/new', completedAt: null, mentorName: '', slotTime: '', ...fields
    });
    return [
        row(1, { employeeId: 'TEN/WEB/0001', studentName: 'Student One', studentEmail: 'student.one@example.test', mentorName: 'Mentor A', mentorEmail: MENTOR_A }),
        // Mentor A's too, stored in another letter case and with a link already set.
        row(2, { employeeId: 'TEN/WEB/0001', studentName: 'Student One', studentEmail: 'student.one@example.test', mentorName: 'Mentor A', mentorEmail: ' Mentor.A@Example.TEST ', meetUrl: 'https://meet.google.com/kept-link' }),
        row(3, { employeeId: 'TEN/WEB/0002', studentName: 'Student Two', studentEmail: 'student.two@example.test', mentorName: 'Mentor B', mentorEmail: MENTOR_B }),
        // Paid, waiting for a mentor.
        row(4, { employeeId: 'TEN/WEB/0003', studentName: 'Student Three', studentEmail: 'student.three@example.test', mentorEmail: '', status: 'completed' }),
        // Not a mentorship booking at all.
        row(5, { itemType: 'certificate', employeeId: 'TEN/WEB/0001', studentName: 'Student One', studentEmail: 'student.one@example.test', mentorEmail: MENTOR_A, status: 'completed' })
    ];
}

/** The four routes from server.js on an express app, with in-memory models and mail. */
function harness() {
    const rows = bookings();
    const saved = [];
    for (const b of rows) b.save = jest.fn(async () => { saved.push(b._id); return b; });

    // Mongoose queries are thenables with chainable modifiers.
    const query = (result) => {
        const q = { select: () => q, lean: () => q, sort: () => q, then: (ok, ko) => Promise.resolve(result).then(ok, ko) };
        return q;
    };
    // An array value is cast to $in, as mongoose does.
    const matches = (doc, filter) => Object.entries(filter)
        .every(([k, want]) => (Array.isArray(want) ? want.includes(doc[k]) : doc[k] === want));
    const CoinRedemption = {
        findById: jest.fn((bookingId) => (typeof bookingId === 'string' && /^[0-9a-f]{24}$/.test(bookingId)
            ? Promise.resolve(rows.find((b) => b._id === bookingId) || null)
            : Promise.reject(Object.assign(new Error('Cast to ObjectId failed'), { name: 'CastError' })))),
        find: jest.fn((filter) => query(rows.filter((b) => matches(b, filter))))
    };
    const Student = { findOne: jest.fn((filter) => query(STUDENTS.find((s) => matches(s, filter)) || null)) };
    const counts = { countDocuments: jest.fn(() => Promise.resolve(2)) };

    const sent = [];
    const transporter = { sendMail: jest.fn(async (mail) => { sent.push(mail); return { messageId: String(sent.length) }; }) };
    const stubs = {
        './models/Student': Student,
        './models/Attendance': counts,
        './models/Submission': counts,
        './utils/mailer': { createEmailTransporter: () => transporter, EMAIL_FROM: 'TEN <no-reply@example.test>' }
    };
    const load = (p) => (p in stubs ? stubs[p] : require(path.join(root, p)));

    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.session = { ...(SESSIONS[req.get('x-test-as')] || {}) }; next(); });
    const requireStaffSession = (req, res, next) => ((req.session.hr || req.session.coordinator || req.session.adminUser)
        ? next() : res.status(401).json({ success: false }));
    // eslint-disable-next-line no-new-func
    new Function('app', 'require', 'CoinRedemption', 'requireStaffSession', `${HELPERS}\n${ROUTES}`)(
        app, load, CoinRedemption, requireStaffSession);

    const byId = (n) => rows.find((b) => b._id === id(n));
    const state = (n) => { const { save, ...plain } = byId(n); return JSON.parse(JSON.stringify(plain)); };
    const call = (method, url, who, body) => {
        const r = request(app)[method](url).set('x-test-as', who || '');
        return body === undefined ? r : r.send(body);
    };
    return { app, sent, saved, byId, state, call };
}

const recipients = (h) => h.sent.map((m) => String(m.to).toLowerCase().trim());

beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('POST /api/v2/mentor/launch-session', () => {
    const launch = (h, who, body) => h.call('post', '/api/v2/mentor/launch-session', who, body);

    test('a mentor launches their own booking, in any letter case, and nobody else\'s', async () => {
        const h = harness();
        const untouched = [1, 3, 4, 5].map(h.state);

        // Another mentor, an unassigned booking, a certificate: not found, and nothing changes or is mailed.
        for (const [who, n] of [['mentorB', 1], ['mentorA', 3], ['mentorA', 4], ['mentorA', 5], ['mentorB', 4]]) {
            const r = await launch(h, who, { bookingId: id(n), meetUrl: 'https://meet.google.com/abc-defg-hij' });
            expect([who, n, r.status, r.body.success]).toEqual([who, n, 404, false]);
        }
        expect([1, 3, 4, 5].map(h.state)).toEqual(untouched);
        expect(h.sent).toHaveLength(0);
        expect(h.saved).toHaveLength(0);

        // Their own booking: live, the link saved, the student mailed it.
        let r = await launch(h, 'mentorA', { bookingId: id(1), meetUrl: 'https://meet.google.com/abc-defg-hij' });
        expect(r.status).toBe(200);
        expect(r.body).toEqual({ success: true, meetUrl: 'https://meet.google.com/abc-defg-hij' });
        expect(h.byId(1)).toMatchObject({ status: 'live', meetUrl: 'https://meet.google.com/abc-defg-hij' });
        expect(recipients(h)).toEqual(['student.one@example.test']);
        expect(h.sent[0].html).toContain('https://meet.google.com/abc-defg-hij');

        // Stored as " Mentor.A@Example.TEST " — still theirs. No link given keeps the stored one.
        r = await launch(h, 'mentorA', { bookingId: id(2) });
        expect(r.status).toBe(200);
        expect(h.byId(2)).toMatchObject({ status: 'live', meetUrl: 'https://meet.google.com/kept-link' });
        expect(recipients(h)).toEqual(['student.one@example.test', 'student.one@example.test']);
        expect(h.sent[1].html).toContain('https://meet.google.com/kept-link');
    });

    test('an unknown or demo booking id is not found and mails nobody, whoever asks; staff launch any real booking', async () => {
        const h = harness();
        for (const who of ['mentorA', 'hr']) {
            for (const bookingId of ['demo_b1', 'live_s1', id(99), undefined, '', 12345, { $ne: null }]) {
                const r = await launch(h, who, { bookingId, meetUrl: 'https://meet.google.com/abc-defg-hij' });
                expect([who, bookingId, r.status, r.body.success]).toEqual([who, bookingId, 404, false]);
            }
        }
        expect(h.sent).toHaveLength(0);
        expect(h.saved).toHaveLength(0);

        // Staff keep full access to real mentorship bookings, whoever they are assigned to.
        let r = await launch(h, 'hr', { bookingId: id(3), meetUrl: 'https://meet.google.com/hr-launch' });
        expect(r.status).toBe(200);
        expect(h.byId(3)).toMatchObject({ status: 'live', meetUrl: 'https://meet.google.com/hr-launch' });
        r = await launch(h, 'coordinator', { bookingId: id(1) });
        expect(r.status).toBe(200);
        expect(h.byId(1).status).toBe('live');
        expect(recipients(h)).toEqual(['student.two@example.test', 'student.one@example.test']);

        // Nobody signed in: the sign-in guard still answers first.
        r = await launch(h, '', { bookingId: id(1) });
        expect(r.status).toBe(401);
    });

    test('the link must be an absolute http(s) URL; none given keeps the stored one', async () => {
        const h = harness();
        const before = h.state(1);
        for (const meetUrl of ['javascript:alert(1)', 'data:text/html,<b>hi</b>', 'ftp://files.example.test/x',
            '/relative/path', 'meet.google.com/abc-defg-hij', 'https://x"onmouseover=alert(1)"y.example.test/',
            '   ', 42, ['https://meet.google.com/abc-defg-hij'], { href: 'https://meet.google.com/abc-defg-hij' }]) {
            const r = await launch(h, 'mentorA', { bookingId: id(1), meetUrl });
            expect([meetUrl, r.status, r.body.success]).toEqual([meetUrl, 400, false]);
        }
        expect(h.state(1)).toEqual(before);
        expect(h.sent).toHaveLength(0);

        // A real link is kept in its normalised form.
        let r = await launch(h, 'mentorA', { bookingId: id(1), meetUrl: '  HTTPS://MEET.GOOGLE.COM/abc-defg-hij  ' });
        expect(r.status).toBe(200);
        expect(h.byId(1).meetUrl).toBe('https://meet.google.com/abc-defg-hij');

        // A stored link that is not http(s) is never mailed again: the default room goes instead.
        h.byId(2).meetUrl = 'javascript:alert(1)';
        r = await launch(h, 'mentorA', { bookingId: id(2) });
        expect(r.status).toBe(200);
        expect(h.byId(2).meetUrl).toBe('https://meet.google.com/new');
        expect(h.sent.map((m) => m.html).join('\n')).not.toContain('javascript:');
        expect(recipients(h).every((to) => KNOWN.has(to))).toBe(true);
    });
});

describe('POST /api/v2/mentor/complete-session', () => {
    const complete = (h, who, body) => h.call('post', '/api/v2/mentor/complete-session', who, body);

    test('a mentor completes only their own booking; staff any; unknown and demo ids are not found', async () => {
        const h = harness();
        const untouched = [1, 3, 5].map(h.state);
        for (const [who, bookingId] of [['mentorB', id(1)], ['mentorA', id(3)], ['mentorA', id(5)],
            ['mentorA', 'demo_b1'], ['mentorA', 'live_s1'], ['mentorA', id(99)], ['hr', 'demo_b1'], ['hr', id(99)]]) {
            const r = await complete(h, who, { bookingId });
            expect([who, bookingId, r.status, r.body.success]).toEqual([who, bookingId, 404, false]);
        }
        expect([1, 3, 5].map(h.state)).toEqual(untouched);
        expect(h.saved).toHaveLength(0);

        let r = await complete(h, 'mentorA', { bookingId: id(1) });
        expect(r.status).toBe(200);
        expect(r.body.success).toBe(true);
        expect(h.byId(1).status).toBe('finished');
        expect(h.byId(1).completedAt).toBeInstanceOf(Date);

        r = await complete(h, 'hr', { bookingId: id(3) });
        expect(r.status).toBe(200);
        expect(h.byId(3).status).toBe('finished');
        expect(h.sent).toHaveLength(0);
    });
});

describe('GET /api/v2/mentor/student-profile', () => {
    const profile = (h, who, qs) => h.call('get', '/api/v2/mentor/student-profile?' + qs, who);
    const one = (employeeId) => 'employeeId=' + encodeURIComponent(employeeId);

    test('a mentor reads only a student they have a booking with; staff read any', async () => {
        const h = harness();
        for (const [who, qs] of [['mentorA', one('TEN/WEB/0002')], ['mentorA', one('TEN/WEB/0003')],
            ['mentorB', one('TEN/WEB/0001')], ['mentorA', one('TEN/WEB/0001') + '&' + one('TEN/WEB/0002')]]) {
            const r = await profile(h, who, qs);
            expect([who, qs, r.status, r.body.success, r.body.student]).toEqual([who, qs, 404, false, undefined]);
        }

        let r = await profile(h, 'mentorA', one('TEN/WEB/0001'));
        expect(r.status).toBe(200);
        expect(r.body.student).toMatchObject({ name: 'Student One', email: 'student.one@example.test', whatsapp: '9000000001' });
        r = await profile(h, 'mentorB', one('TEN/WEB/0002'));
        expect(r.body.student).toMatchObject({ email: 'student.two@example.test' });
        r = await profile(h, 'hr', one('TEN/WEB/0003'));
        expect(r.body.student).toMatchObject({ email: 'student.three@example.test' });
        r = await profile(h, 'coordinator', one('TEN/WEB/0002'));
        expect(r.body.student).toMatchObject({ email: 'student.two@example.test' });

        r = await profile(h, '', one('TEN/WEB/0001'));
        expect(r.status).toBe(401);
    });
});

describe('POST /api/v2/coordinator/assign-mentor', () => {
    const assign = (h, body) => h.call('post', '/api/v2/coordinator/assign-mentor', 'hr', body);

    test('an unknown or demo booking, or no mentor chosen, saves nothing and mails nobody', async () => {
        const h = harness();
        const before = h.state(4);
        for (const body of [{ bookingId: 'demo_b1', mentorEmail: MENTOR_B }, { bookingId: id(99), mentorEmail: MENTOR_B },
            { mentorEmail: MENTOR_B }, { bookingId: { $ne: null }, mentorEmail: MENTOR_B }]) {
            const r = await assign(h, body);
            expect([body, r.status, r.body.success]).toEqual([body, 404, false]);
        }
        for (const mentorEmail of [undefined, '', '   ', { $ne: null }]) {
            const r = await assign(h, { bookingId: id(4), mentorEmail, mentorName: 'Mentor B' });
            expect([mentorEmail, r.status, r.body.success]).toEqual([mentorEmail, 400, false]);
        }
        expect(h.state(4)).toEqual(before);
        expect(h.sent).toHaveLength(0);
        expect(h.saved).toHaveLength(0);

        // The real thing: saved, and only the booking's student and the chosen mentor are mailed.
        const r = await assign(h, { bookingId: id(4), mentorEmail: MENTOR_B, mentorName: 'Mentor B', slotTime: 'Monday, 5:00 PM' });
        expect(r.status).toBe(200);
        expect(r.body.success).toBe(true);
        expect(h.byId(4)).toMatchObject({ mentorEmail: MENTOR_B, mentorName: 'Mentor B', slotTime: 'Monday, 5:00 PM', status: 'assigned' });
        expect(recipients(h)).toEqual(['student.three@example.test', MENTOR_B]);
    });
});

test('no mentorship booking route falls back to a fixed address', () => {
    const section = SERVER.slice(SERVER.indexOf('// ===== MENTORSHIP BOOKINGS FLOW'), SERVER.indexOf('server.listen(PORT'));
    expect(section.length).toBeGreaterThan(1000);
    expect(section).not.toMatch(/["'`][^"'`\s@]+@[^"'`\s@]+\.[a-z]{2,}["'`]/i);
});

'use strict';

/**
 * Mentorship bookings: who may see and act on which.
 *
 * - A mentor acts only on their own bookings and students. student-profile,
 *   launch-session and complete-session checked WHO was asking (a mentor or
 *   staff), not WHAT they asked for, and an unknown or demo booking id mailed
 *   a fixed address instead of answering "not found" (assign-mentor too).
 * - A coordinator acts only on their own domain's bookings. The booking lists
 *   (each row carries the student's name, email and payment reference),
 *   verify-payment and assign-mentor answered any coordinator for any domain.
 *   HR and admins keep every domain.
 * - assign-mentor mails the mentor it names, so that is one address, of an
 *   approved mentor, and the coordinator page says so when it is refused.
 *
 * The routes live inline in server.js. This lifts the helpers and the route
 * blocks out of the file as they stand, mounts them on a real express app with
 * in-memory models and a recording mailer, and drives them over HTTP, so it
 * exercises the code the server runs. The marketplace router is mounted for
 * real with its models stubbed, and the coordinator page's handler is run
 * against a stubbed fetch and dialog.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const root = path.join(__dirname, '../..');
const SERVER = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const staffScope = require(path.join(root, 'utils/staffScope'));

/** A top-level route block, from its `app.<verb>(` to its closing `});`. */
function routeBlock(opening) {
    const start = SERVER.indexOf(opening);
    if (start === -1) throw new Error(`${opening} not found in server.js`);
    return SERVER.slice(start, SERVER.indexOf('\n});', start) + 4);
}

/** A top-level function declaration, by brace matching. */
function lift(source, name) {
    const start = source.indexOf(`function ${name}(`);
    if (start === -1) throw new Error(`${name} not found`);
    let depth = 0; let i = source.indexOf('{', start);
    for (; i < source.length; i++) {
        if (source[i] === '{') depth++;
        else if (source[i] === '}' && --depth === 0) break;
    }
    return source.slice(start, i + 1);
}

const between = (from, to) => SERVER.slice(SERVER.indexOf(from) + from.length, SERVER.indexOf(to));
// Everything the routes share, whatever it is called: the domain rule, the
// helpers at the top of the mentorship section, and the mentor helpers.
const HELPERS = [
    lift(SERVER, 'staffMayUseDomain'),
    between("const CoinRedemption = require('./models/new/CoinRedemption');", 'app.get("/api/v2/coordinator/mentorship-bookings"'),
    SERVER.slice(SERVER.indexOf('function isStaffSession('), SERVER.indexOf('app.get("/api/v2/mentor/assigned-sessions"'))
].join('\n');
const ROUTES = [
    'app.get("/api/v2/coordinator/mentorship-bookings"',
    'app.post("/api/v2/coordinator/verify-payment"',
    'app.post("/api/v2/coordinator/assign-mentor"',
    'app.get("/api/v2/mentor/assigned-sessions"',
    'app.post("/api/v2/mentor/complete-session"',
    'app.get("/api/v2/mentor/student-profile"',
    'app.post("/api/v2/mentor/launch-session"'
].map(routeBlock).join('\n');

const WEB = 'Web Development';
const DATA = 'Data Science';
const MENTOR_A = 'mentor.a@example.test';
const MENTOR_B = 'mentor.b@example.test';
const id = (n) => '64b0c0de00000000000000' + String(n).padStart(2, '0');

const SESSIONS = {
    // The session holds the address as the account has it; the scope ignores case.
    mentorA: { ecosystemUserId: 'm-a', ecosystemUserRole: 'mentor', ecosystemUserEmail: 'Mentor.A@example.test' },
    mentorB: { ecosystemUserId: 'm-b', ecosystemUserRole: 'mentor', ecosystemUserEmail: MENTOR_B },
    hr: { hr: { username: 'hr-test', name: 'HR Test' } },
    admin: { adminUser: { username: 'admin-test' } },
    // As /coordinator-login writes it: one domain.
    coordWeb: { coordinator: { username: 'coord-web', name: 'Coord Web', domain: WEB } },
    coordData: { coordinator: { username: 'coord-data', name: 'Coord Data', domain: 'data science ' } }
};

const STUDENTS = [
    { employeeId: 'TEN/WEB/0001', name: 'Student One', email: 'student.one@example.test', whatsapp: '9000000001', domain: WEB },
    { employeeId: 'TEN/WEB/0002', name: 'Student Two', email: 'student.two@example.test', whatsapp: '9000000002', domain: DATA },
    { employeeId: 'TEN/WEB/0003', name: 'Student Three', email: 'student.three@example.test', whatsapp: '9000000003', domain: WEB }
];

// The mentor roster: accounts, and whether their mentor profile is approved.
const ACCOUNTS = [
    { _id: 'u-a', email: MENTOR_A, role: 'mentor', fullName: 'Mentor A', approved: true },
    { _id: 'u-b', email: MENTOR_B, role: 'mentor', fullName: 'Mentor B', approved: true },
    { _id: 'u-p', email: 'mentor.pending@example.test', role: 'mentor', fullName: 'Mentor Pending', approved: false },
    { _id: 'u-f', email: 'founder@example.test', role: 'founder', fullName: 'A Founder', approved: true }
];

// Every address a mail may legitimately go to.
const KNOWN = new Set([MENTOR_A, MENTOR_B, ...STUDENTS.map((s) => s.email)]);

function bookings() {
    const row = (n, fields) => ({
        _id: id(n), studentId: `student-${n}`, itemType: 'mentorship', title: 'Extended Mentor Session (45 Min)', status: 'assigned', paymentId: `UTR-${n}`,
        coinsRedeemed: 200, netPaidAmount: 400, meetUrl: 'https://meet.google.com/new', completedAt: null, mentorName: '', slotTime: '', ...fields
    });
    const one = { employeeId: 'TEN/WEB/0001', studentName: 'Student One', studentEmail: 'student.one@example.test', domain: WEB };
    const two = { employeeId: 'TEN/WEB/0002', studentName: 'Student Two', studentEmail: 'student.two@example.test', domain: DATA };
    const three = { employeeId: 'TEN/WEB/0003', studentName: 'Student Three', studentEmail: 'student.three@example.test', domain: WEB };
    return [
        row(1, { ...one, mentorName: 'Mentor A', mentorEmail: MENTOR_A }),
        // Mentor A's too, stored in another letter case and with a link already set.
        row(2, { ...one, mentorName: 'Mentor A', mentorEmail: ' Mentor.A@Example.TEST ', meetUrl: 'https://meet.google.com/kept-link' }),
        row(3, { ...two, mentorName: 'Mentor B', mentorEmail: MENTOR_B }),
        // Paid, waiting for a mentor.
        row(4, { ...three, mentorEmail: '', status: 'completed' }),
        // Not a mentorship booking at all.
        row(5, { ...one, itemType: 'certificate', mentorEmail: MENTOR_A, status: 'completed' }),
        // Waiting for the coordinator to check the payment, one per domain.
        row(6, { ...three, mentorEmail: '', status: 'pending' }),
        row(7, { ...two, mentorEmail: '', status: 'pending' }),
        // Paid, waiting for a mentor, in Data Science.
        row(8, { ...two, mentorEmail: '', status: 'completed' })
    ];
}

/** The routes from server.js on an express app, with in-memory models and mail. */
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
        find: jest.fn((filter) => query(rows.filter((b) => matches(b, filter)))),
        // A conditional update: it changes the row only if the row still matches.
        updateOne: jest.fn(async ({ _id, ...rest }, update) => {
            const b = rows.find((r) => r._id === String(_id) && matches(r, rest));
            if (!b) return { matchedCount: 0, modifiedCount: 0 };
            Object.assign(b, update.$set);
            return { matchedCount: 1, modifiedCount: 1 };
        })
    };
    const Student = { findOne: jest.fn((filter) => query(STUDENTS.find((s) => matches(s, filter)) || null)) };
    const counts = { countDocuments: jest.fn(() => Promise.resolve(2)) };
    const payments = [];
    const Payment = { updateOne: jest.fn(async (filter, update) => { payments.push([filter, update]); return {}; }) };
    const coinRefunds = [];
    const StudentCoin = { updateOne: jest.fn(async (filter, update) => { coinRefunds.push([filter, update]); return { modifiedCount: 1 }; }) };
    const EcosystemUser = { findOne: jest.fn((filter) => query(ACCOUNTS.find((u) => matches(u, filter)) || null)) };
    const MentorProfile = { exists: jest.fn(async ({ userId, verificationStatus }) => (
        ACCOUNTS.some((u) => u._id === userId && u.approved && verificationStatus === 'approved') ? { _id: 'p-' + userId } : null)) };

    const sent = [];
    const transporter = { sendMail: jest.fn(async (mail) => { sent.push(mail); return { messageId: String(sent.length) }; }) };
    const stubs = {
        './models/Student': Student,
        './models/Attendance': counts,
        './models/Submission': counts,
        './models/Payment': Payment,
        './models/new/StudentCoin': StudentCoin,
        './models/EcosystemUser': EcosystemUser,
        './models/MentorProfile': MentorProfile,
        './utils/mailer': { createEmailTransporter: () => transporter, EMAIL_FROM: 'TEN <no-reply@example.test>' }
    };
    const load = (p) => (p in stubs ? stubs[p] : require(path.join(root, p)));

    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.session = { ...(SESSIONS[req.get('x-test-as')] || {}) }; next(); });
    const requireStaffSession = (req, res, next) => ((req.session.hr || req.session.coordinator || req.session.adminUser)
        ? next() : res.status(401).json({ success: false }));
    // eslint-disable-next-line no-new-func
    new Function('app', 'require', 'CoinRedemption', 'requireStaffSession', 'staffScope', 'Student', `${HELPERS}\n${ROUTES}`)(
        app, load, CoinRedemption, requireStaffSession, staffScope, Student);

    const byId = (n) => rows.find((b) => b._id === id(n));
    const state = (n) => { const { save, ...plain } = byId(n); return JSON.parse(JSON.stringify(plain)); };
    const call = (method, url, who, body) => {
        const r = request(app)[method](url).set('x-test-as', who || '');
        return body === undefined ? r : r.send(body);
    };
    return { app, sent, saved, payments, coinRefunds, byId, state, call };
}

const recipients = (h) => h.sent.map((m) => String(m.to).toLowerCase().trim());
const ids = (list) => (list || []).map((b) => b._id).sort();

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

    test('an unknown or demo booking id is not found and mails nobody, whoever asks; staff launch real bookings in their reach', async () => {
        const h = harness();
        for (const who of ['mentorA', 'hr']) {
            for (const bookingId of ['demo_b1', 'live_s1', id(99), undefined, '', 12345, { $ne: null }]) {
                const r = await launch(h, who, { bookingId, meetUrl: 'https://meet.google.com/abc-defg-hij' });
                expect([who, bookingId, r.status, r.body.success]).toEqual([who, bookingId, 404, false]);
            }
        }
        expect(h.sent).toHaveLength(0);
        expect(h.saved).toHaveLength(0);

        // HR keeps every domain; a coordinator their own domain only.
        let r = await launch(h, 'hr', { bookingId: id(3), meetUrl: 'https://meet.google.com/hr-launch' });
        expect(r.status).toBe(200);
        expect(h.byId(3)).toMatchObject({ status: 'live', meetUrl: 'https://meet.google.com/hr-launch' });
        r = await launch(h, 'coordData', { bookingId: id(1) });
        expect([r.status, h.byId(1).status]).toEqual([404, 'assigned']);
        r = await launch(h, 'coordWeb', { bookingId: id(1) });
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

    test('a mentor completes only their own booking; staff any in their reach; unknown and demo ids are not found', async () => {
        const h = harness();
        const untouched = [1, 3, 5].map(h.state);
        for (const [who, bookingId] of [['mentorB', id(1)], ['mentorA', id(3)], ['mentorA', id(5)],
            ['mentorA', 'demo_b1'], ['mentorA', 'live_s1'], ['mentorA', id(99)], ['hr', 'demo_b1'], ['hr', id(99)],
            ['coordWeb', id(3)]]) {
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

    test('a mentor reads only a student they have a booking with; a coordinator their domain\'s; HR any', async () => {
        const h = harness();
        for (const [who, qs] of [['mentorA', one('TEN/WEB/0002')], ['mentorA', one('TEN/WEB/0003')],
            ['mentorB', one('TEN/WEB/0001')], ['mentorA', one('TEN/WEB/0001') + '&' + one('TEN/WEB/0002')],
            ['coordWeb', one('TEN/WEB/0002')], ['coordData', one('TEN/WEB/0001')]]) {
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
        r = await profile(h, 'coordData', one('TEN/WEB/0002'));
        expect(r.body.student).toMatchObject({ email: 'student.two@example.test' });
        r = await profile(h, 'coordWeb', one('TEN/WEB/0003'));
        expect(r.body.student).toMatchObject({ email: 'student.three@example.test' });

        r = await profile(h, '', one('TEN/WEB/0001'));
        expect(r.status).toBe(401);
    });
});

describe('booking lists: a coordinator sees their own domain\'s, HR and admins every domain\'s', () => {
    const MENTORSHIP = bookings().filter((b) => b.itemType === 'mentorship');
    const inDomain = (d) => MENTORSHIP.filter((b) => b.domain === d).map((b) => b._id).sort();
    const all = MENTORSHIP.map((b) => b._id).sort();

    test('GET /api/v2/coordinator/mentorship-bookings and GET /api/v2/mentor/assigned-sessions', async () => {
        const h = harness();
        const list = async (who, url) => {
            const r = await h.call('get', url, who);
            expect([who, url, r.status]).toEqual([who, url, 200]);
            return ids(r.body.bookings || r.body.sessions);
        };

        expect(await list('coordWeb', '/api/v2/coordinator/mentorship-bookings')).toEqual(inDomain(WEB));
        expect(await list('coordData', '/api/v2/coordinator/mentorship-bookings')).toEqual(inDomain(DATA));
        expect(await list('hr', '/api/v2/coordinator/mentorship-bookings')).toEqual(all);
        expect(await list('admin', '/api/v2/coordinator/mentorship-bookings')).toEqual(all);

        expect(await list('coordWeb', '/api/v2/mentor/assigned-sessions')).toEqual(inDomain(WEB));
        expect(await list('coordWeb', '/api/v2/mentor/assigned-sessions?email=' + MENTOR_B)).toEqual([]);
        expect(await list('coordData', '/api/v2/mentor/assigned-sessions?email=' + MENTOR_B)).toEqual([id(3)]);
        expect(await list('hr', '/api/v2/mentor/assigned-sessions?email=' + MENTOR_B)).toEqual([id(3)]);
        // A mentor's own list is theirs, whatever the domain.
        expect(await list('mentorB', '/api/v2/mentor/assigned-sessions')).toEqual([id(3)]);
    });

    test('GET /api/v2/marketplace/mentor/assigned-sessions', async () => {
        jest.resetModules();
        jest.doMock('../../models/Student', () => ({}));
        jest.doMock('../../models/Notification', () => ({}));
        jest.doMock('../../models/new/StudentCoin', () => ({}));
        jest.doMock('../../middleware/sessionAuth', () => ({ findSessionStudent: async () => null }));
        jest.doMock('../../models/new/CoinRedemption', () => ({
            find: (q) => ({ sort: async () => MENTORSHIP.filter((b) => Object.entries(q).every(([k, v]) => b[k] === v)) })
        }));
        const app = express();
        app.use(express.json());
        app.use((req, res, next) => { req.session = { ...(SESSIONS[req.get('x-test-as')] || {}) }; next(); });
        app.use('/api/v2/marketplace', require('../../routes/v2/marketplace'));
        const list = async (who, qs = '') => {
            const r = await request(app).get('/api/v2/marketplace/mentor/assigned-sessions' + qs).set('x-test-as', who);
            expect([who, qs, r.status]).toEqual([who, qs, 200]);
            return ids(r.body.sessions);
        };

        expect(await list('coordWeb')).toEqual(inDomain(WEB));
        expect(await list('coordData')).toEqual(inDomain(DATA));
        expect(await list('coordWeb', '?email=' + MENTOR_B)).toEqual([]);
        expect(await list('hr')).toEqual(all);
        expect(await list('hr', '?email=' + MENTOR_B)).toEqual([id(3)]);
        expect((await request(app).get('/api/v2/marketplace/mentor/assigned-sessions')).status).toBe(401);
    });
});

describe('POST /api/v2/coordinator/verify-payment', () => {
    const verify = (h, who, body) => h.call('post', '/api/v2/coordinator/verify-payment', who, body);

    test('a coordinator decides only their own domain\'s booking; another domain\'s is not found and nothing changes', async () => {
        const h = harness();
        const untouched = [6, 7].map(h.state);
        for (const [who, bookingId, action] of [['coordData', id(6), 'approve'], ['coordData', id(6), 'reject'],
            ['coordWeb', id(7), 'approve'], ['coordWeb', id(7), 'reject'], ['coordWeb', { $ne: null }, 'approve'],
            ['coordWeb', 'demo_b1', 'approve'], ['hr', id(99), 'approve']]) {
            const r = await verify(h, who, { bookingId, action });
            expect([who, bookingId, action, r.status, r.body.success]).toEqual([who, bookingId, action, 404, false]);
        }
        expect([6, 7].map(h.state)).toEqual(untouched);
        expect(h.saved).toHaveLength(0);
        expect(h.payments).toHaveLength(0);
        expect(h.sent).toHaveLength(0);

        // Their own domain: decided, the payment recorded, the student told.
        let r = await verify(h, 'coordWeb', { bookingId: id(6), action: 'approve' });
        expect([r.status, r.body.success, h.byId(6).status]).toEqual([200, true, 'completed']);
        // HR decides any domain's.
        r = await verify(h, 'hr', { bookingId: id(7), action: 'reject' });
        expect([r.status, r.body.success, h.byId(7).status]).toEqual([200, true, 'failed']);
        expect(h.payments.map(([f]) => f.invoiceRef)).toEqual(['INV-MKT-' + id(6), 'INV-MKT-' + id(7)]);
        expect(recipients(h)).toEqual(['student.three@example.test', 'student.two@example.test']);
    });

    test('rejecting a payment gives back the coins held for it, once', async () => {
        const h = harness();
        let r = await verify(h, 'coordWeb', { bookingId: id(6), action: 'reject' });
        expect([r.status, r.body.success, h.byId(6).status]).toEqual([200, true, 'failed']);
        expect(h.coinRefunds).toHaveLength(1);
        const [filter, update] = h.coinRefunds[0];
        expect(filter).toEqual({ studentId: 'student-6' });
        expect(update.$inc).toEqual({ totalCoins: 200 });
        expect(update.$push.coinsHistory).toMatchObject({ coins: 200 });

        // Decided once: a second click gives nothing more.
        r = await verify(h, 'coordWeb', { bookingId: id(6), action: 'reject' });
        expect(r.body.success).toBe(false);
        expect(h.coinRefunds).toHaveLength(1);

        // No payment proof was saved, so no coins were held: none come back.
        h.byId(7).paymentId = '';
        r = await verify(h, 'hr', { bookingId: id(7), action: 'reject' });
        expect([r.body.success, h.byId(7).status]).toEqual([true, 'failed']);
        expect(h.coinRefunds).toHaveLength(1);
    });
});

describe('POST /api/v2/coordinator/assign-mentor', () => {
    const assign = (h, who, body) => h.call('post', '/api/v2/coordinator/assign-mentor', who, body);

    test('an unknown, demo or other domain\'s booking, or no mentor chosen, saves nothing and mails nobody', async () => {
        const h = harness();
        const before = [4, 8].map(h.state);
        for (const [who, body] of [['hr', { bookingId: 'demo_b1', mentorEmail: MENTOR_B }], ['hr', { bookingId: id(99), mentorEmail: MENTOR_B }],
            ['hr', { mentorEmail: MENTOR_B }], ['hr', { bookingId: { $ne: null }, mentorEmail: MENTOR_B }],
            ['coordData', { bookingId: id(4), mentorEmail: MENTOR_B }], ['coordWeb', { bookingId: id(8), mentorEmail: MENTOR_A }]]) {
            const r = await assign(h, who, body);
            expect([who, body, r.status, r.body.success]).toEqual([who, body, 404, false]);
        }
        for (const mentorEmail of [undefined, '', '   ', { $ne: null }]) {
            const r = await assign(h, 'hr', { bookingId: id(4), mentorEmail, mentorName: 'Mentor B' });
            expect([mentorEmail, r.status, r.body.success]).toEqual([mentorEmail, 400, false]);
        }
        expect([4, 8].map(h.state)).toEqual(before);
        expect(h.sent).toHaveLength(0);
        expect(h.saved).toHaveLength(0);

        // The real thing: saved, and only the booking's student and the chosen mentor are mailed.
        const r = await assign(h, 'coordWeb', { bookingId: id(4), mentorEmail: MENTOR_B, mentorName: 'Mentor B', slotTime: 'Monday, 5:00 PM' });
        expect(r.status).toBe(200);
        expect(r.body.success).toBe(true);
        expect(h.byId(4)).toMatchObject({ mentorEmail: MENTOR_B, mentorName: 'Mentor B', slotTime: 'Monday, 5:00 PM', status: 'assigned' });
        expect(recipients(h)).toEqual(['student.three@example.test', MENTOR_B]);
    });

    test('the mentor mailed is one address, of an approved mentor, as their account has it', async () => {
        const h = harness();
        const before = h.state(8);
        for (const mentorEmail of [`${MENTOR_B},someone@example.test`, `${MENTOR_B}; someone@example.test`,
            `Mentor B <${MENTOR_B}>`, 'not-an-address', 'mentor.b@example', 'stranger@example.test',
            'mentor.pending@example.test', 'founder@example.test', '"x"@example.test']) {
            const r = await assign(h, 'coordData', { bookingId: id(8), mentorEmail, mentorName: 'Mentor B' });
            expect([mentorEmail, r.status, r.body.success]).toEqual([mentorEmail, 400, false]);
        }
        expect(h.state(8)).toEqual(before);
        expect(h.sent).toHaveLength(0);

        // Typed in another case, with spaces: the mail goes to the address on the mentor's account.
        const r = await assign(h, 'coordData', { bookingId: id(8), mentorEmail: '  Mentor.B@Example.TEST ', mentorName: 'Mentor B' });
        expect(r.status).toBe(200);
        expect(h.byId(8).mentorEmail).toBe(MENTOR_B);
        expect(recipients(h)).toEqual(['student.two@example.test', MENTOR_B]);
        expect(h.sent.every((m) => typeof m.to === 'string' && !/[,;<]/.test(m.to))).toBe(true);
    });
});

describe('the coordinator page says when an assignment is refused', () => {
    const PAGE = fs.readFileSync(path.join(root, 'public/coordinator-dashboard.html'), 'utf8');
    const start = PAGE.indexOf('async function assignMentorToBooking(');
    const SOURCE = PAGE.slice(start, PAGE.indexOf('\n}\n', start) + 2);

    function run(answer) {
        const Swal = { fire: jest.fn() };
        const reload = jest.fn();
        const fetch = jest.fn(async () => {
            if (answer instanceof Error) throw answer;
            return { ok: answer.status === 200, status: answer.status, json: async () => answer.body };
        });
        const document = { getElementById: (elId) => ({ value: elId.startsWith('mentorSelect_') ? `${MENTOR_B}|Mentor B` : 'Monday, 5:00 PM' }) };
        // eslint-disable-next-line no-new-func
        const assignMentorToBooking = new Function('fetch', 'Swal', 'document', 'loadMentorshipBookingsQueue', '_esc',
            `${SOURCE}\nreturn assignMentorToBooking;`)(fetch, Swal, document, reload, (s) => String(s));
        return { Swal, reload, fetch, go: () => assignMentorToBooking(id(4)) };
    }

    test('a refused assignment shows the server\'s reason, not "success"; a saved one still shows success', async () => {
        for (const [answer, message] of [
            [{ status: 404, body: { success: false, message: 'Booking not found.' } }, 'Booking not found.'],
            [{ status: 400, body: { success: false, message: 'That address is not an approved mentor. Choose a mentor from the list.' } },
                'That address is not an approved mentor. Choose a mentor from the list.'],
            [new Error('network down'), 'Could not assign the mentor. Please try again.']
        ]) {
            const page = run(answer);
            await page.go();
            expect(page.fetch).toHaveBeenCalledTimes(1);
            expect(page.Swal.fire).toHaveBeenCalledTimes(1);
            expect([message, page.Swal.fire.mock.calls[0][0]]).toMatchObject([message, { icon: 'error', text: message }]);
            expect(page.reload).not.toHaveBeenCalled();
        }

        const page = run({ status: 200, body: { success: true, message: 'Emails dispatched successfully!' } });
        await page.go();
        expect(page.Swal.fire.mock.calls[0][0]).toMatchObject({ icon: 'success' });
        expect(page.reload).toHaveBeenCalledTimes(1);
    });
});

test('no mentorship booking route falls back to a fixed address', () => {
    const section = SERVER.slice(SERVER.indexOf('// ===== MENTORSHIP BOOKINGS FLOW'), SERVER.indexOf('server.listen(PORT'));
    expect(section.length).toBeGreaterThan(1000);
    expect(section).not.toMatch(/["'`][^"'`\s@]+@[^"'`\s@]+\.[a-z]{2,}["'`]/i);
});

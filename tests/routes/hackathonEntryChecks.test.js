'use strict';

/**
 * @jest-environment node
 *
 * Hackathon entry: who sees a team's code, how many teams one UPI reference can
 * pay for, what signing in waives (nothing), and what the admin's Close reg
 * closes.
 *
 *  1. GET /registration-status is keyed on an email, or on the reference id the
 *     public board shows for every listed team. It returned the team's code —
 *     the team's only sign-in — so anyone could open and edit any team.
 *  2. Nothing stopped one UTR being filed for, and approved on, any number of
 *     teams, typed exactly or with its case and spacing changed.
 *  3. The signed-in registration route charged no fee, and its submit route
 *     took a build from a team that had not paid.
 *  4. Close reg writes status "announced", which registrationOpen() counted as
 *     open, so both registration routes kept taking teams.
 *
 * The router runs for real against an in-memory stand-in for MongoDB: reads are
 * answered from a list, and writes go through Mongoose's own save(), so the
 * HackathonTeam hooks and Hackathon.registrationOpen() are the real ones.
 */

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const mockSession = { student: null };

// Rate limits are not what is under test, and every request here comes from
// one address.
jest.mock('express-rate-limit', () => () => (req, res, next) => next());
jest.mock('../../middleware/sessionAuth', () => ({
    requireStudent: (req, res, next) => {
        if (!mockSession.student) return res.status(401).json({ success: false });
        req.student = mockSession.student;
        return next();
    }
}));
jest.mock('../../middleware/roleGuard', () => ({
    requireRole: () => (req, res) => res.status(403).json({ success: false })
}));

const Hackathon = require('../../models/Hackathon');
const HackathonTeam = require('../../models/HackathonTeam');
const app = express().use('/api/v2/hackathons', require('../../routes/v2/hackathons'));

const SLUG = 'sbx-build-weekend';
const STUDENT = { _id: new mongoose.Types.ObjectId(), employeeId: 'SBX-STU-0001', name: 'Sbx Student', email: 'sbx-student@example.test' };
const IN_USE = /already used for another team/;

let event;   // the one event the routes find
let teams;   // the stored teams, as MongoDB would hold them
let seq = 0;

/** A Query stand-in: chainable, and awaitable. */
function query(result) {
    const p = Promise.resolve(result);
    const q = { sort: () => q, limit: () => q, lean: () => q, select: () => q, then: (a, b) => p.then(a, b), catch: (b) => p.catch(b) };
    return q;
}

/** Enough of MongoDB's matching for the filters these routes and hooks use. */
function fits(value, cond) {
    if (cond instanceof RegExp) return typeof value === 'string' && cond.test(value);
    if (cond && typeof cond === 'object' && !(cond instanceof mongoose.Types.ObjectId)) {
        if ('$ne' in cond) return String(value) !== String(cond.$ne);
        if ('$in' in cond) return cond.$in.map(String).includes(String(value));
    }
    return value !== undefined && String(value) === String(cond);
}
function matches(doc, filter) {
    return Object.entries(filter).every(([k, cond]) =>
        (k === '$or' ? cond.some((f) => matches(doc, f)) : fits(doc[k], cond)));
}
const clone = (t) => ({ ...t, members: (t.members || []).map((m) => ({ ...m })), wantedSkills: [...(t.wantedSkills || [])] });
const stored = (filter) => teams.find((t) => matches(t, filter));
const byName = (name) => teams.find((t) => t.name === name);

/** What the unique index on paymentRefKey answers in MongoDB. */
function duplicateKey() {
    return Object.assign(new Error('E11000 duplicate key error collection: sbx.hackathonteams index: paymentRefKey_1 dup key'),
        { code: 11000, keyPattern: { paymentRefKey: 1 } });
}

/** A team already in the database — written as stored, not through the model. */
function seedTeam(fields) {
    seq += 1;
    const team = {
        _id: new mongoose.Types.ObjectId(), hackathonId: event._id, eventTitle: event.title,
        name: `Seed Team ${seq}`, leadEmail: `seed${seq}@example.test`,
        members: [{ name: `Seed Lead ${seq}`, email: `seed${seq}@example.test`, role: '', skills: [], isLead: true }],
        lookingForMembers: true, wantedSkills: [], timezone: 'IST', status: 'registered',
        paymentStatus: 'unpaid', paymentRef: '', paymentAmount: 0, submissionUrl: '', submittedAt: null,
        registeredAt: new Date(), ...fields
    };
    teams.push(team);
    return team;
}

/** The admin console's approve/reject, as routes/adminPortal.js does it: load, set, save. */
async function adminSets(team, paymentStatus) {
    const doc = await HackathonTeam.findOne({ _id: team._id });
    doc.paymentStatus = paymentStatus;
    if (paymentStatus === 'confirmed') doc.status = 'confirmed';
    await doc.save();
}

function registerPublic(utr, name) {
    seq += 1;
    return request(app).post(`/api/v2/hackathons/${SLUG}/register-public`).send({
        teamName: name || `Public Team ${seq}`, leadName: `Public Lead ${seq}`,
        leadEmail: `public${seq}@example.test`, leadPhone: '9000000001', utr
    });
}

function registerSignedIn(body) {
    return request(app).post(`/api/v2/hackathons/${SLUG}/teams`).send(body);
}

beforeEach(() => {
    teams = [];
    mockSession.student = null;
    event = new Hackathon({ title: 'SBX Build Weekend', slug: SLUG, published: true, status: 'registration_open', entryFee: 200, maxTeamSize: 4 });

    jest.spyOn(Hackathon, 'findOne').mockImplementation((f) => query(f.slug === event.slug && event.published ? event : null));
    jest.spyOn(Hackathon, 'findById').mockImplementation(() => query(event));
    jest.spyOn(Hackathon, 'find').mockImplementation(() => query([event]));
    jest.spyOn(HackathonTeam, 'aggregate').mockImplementation(() => Promise.resolve([]));
    jest.spyOn(HackathonTeam, 'countDocuments').mockImplementation(() => query(teams.length));
    jest.spyOn(HackathonTeam, 'find').mockImplementation((f) => query(teams.filter((t) => matches(t, f)).map(clone)));
    jest.spyOn(HackathonTeam, 'findOne').mockImplementation((f) => {
        const t = stored(f);
        return query(t ? HackathonTeam.hydrate(clone(t)) : null);
    });
    jest.spyOn(HackathonTeam, 'exists').mockImplementation((f) => query(stored(f) ? { _id: stored(f)._id } : null));
    jest.spyOn(HackathonTeam.collection, 'insertOne').mockImplementation((doc, opts, cb) => {
        if (doc.paymentRefKey && teams.some((t) => t.paymentRefKey === doc.paymentRefKey)) return cb(duplicateKey());
        teams.push(clone(doc));
        return cb(null, { acknowledged: true, insertedId: doc._id });
    });
    jest.spyOn(HackathonTeam.collection, 'updateOne').mockImplementation((where, update, opts, cb) => {
        const t = teams.find((x) => String(x._id) === String(where._id));
        const key = update.$set && update.$set.paymentRefKey;
        if (key && teams.some((x) => x !== t && x.paymentRefKey === key)) return cb(duplicateKey());
        if (t) {
            Object.assign(t, update.$set || {});
            Object.keys(update.$unset || {}).forEach((k) => { delete t[k]; });
        }
        return cb(null, { acknowledged: true, matchedCount: t ? 1 : 0, modifiedCount: t ? 1 : 0 });
    });
});

afterEach(() => jest.restoreAllMocks());

// ── 1 ─────────────────────────────────────────────────────────────────────────

describe('the status lookup never hands out a team code', () => {
    let alpha;
    beforeEach(() => {
        alpha = seedTeam({ name: 'Team Alpha', leadEmail: 'alpha-lead@example.test', code: 'ABCD2345',
            status: 'confirmed', paymentStatus: 'confirmed', paymentRef: 'SBXUTR000001', paymentRefKey: 'SBXUTR000001', paymentAmount: 200 });
    });

    it('looked up by email: status only, no code', async () => {
        const res = await request(app).get('/api/v2/hackathons/registration-status?email=alpha-lead@example.test');
        expect(res.status).toBe(200);
        const row = res.body.registrations[0];
        expect(row).not.toHaveProperty('code');
        expect(JSON.stringify(res.body)).not.toContain('ABCD2345');
        // What the portal's "Look me up by email" box renders is all still there.
        expect(row).toMatchObject({ reference: String(alpha._id), team: 'Team Alpha', event: 'SBX Build Weekend',
            paymentStatus: 'confirmed', confirmed: true });
    });

    it('looked up by the id the public board publishes: no code either', async () => {
        const board = await request(app).get(`/api/v2/hackathons/${SLUG}/teams`);
        const listed = board.body.teams.find((t) => t.name === 'Team Alpha');
        expect(listed.id).toBe(String(alpha._id));

        const res = await request(app).get(`/api/v2/hackathons/registration-status?ref=${listed.id}`);
        expect(res.status).toBe(200);
        expect(res.body.registrations).toHaveLength(1);
        expect(JSON.stringify(res.body)).not.toContain('ABCD2345');
    });

    it('the code still opens its own team, for whoever was given it', async () => {
        const lookup = await request(app).get('/api/v2/hackathons/registration-status?email=alpha-lead@example.test');
        expect(lookup.body.registrations[0].code).toBeUndefined();

        const res = await request(app).get('/api/v2/hackathons/team/ABCD2345');
        expect(res.status).toBe(200);
        expect(res.body.team).toMatchObject({ code: 'ABCD2345', name: 'Team Alpha', confirmed: true });
    });
});

// ── 2 ─────────────────────────────────────────────────────────────────────────

describe('one UPI reference pays for one team', () => {
    beforeEach(() => {
        seedTeam({ name: 'Team Alpha', code: 'ABCD2345', status: 'confirmed', paymentStatus: 'confirmed',
            paymentRef: 'SBXUTR000001', paymentRefKey: 'SBXUTR000001', paymentAmount: 200 });
    });

    it('a reference already confirmed on another team is refused, however it is typed', async () => {
        for (const utr of ['SBXUTR000001', 'sbxutr000001', ' SBX UTR 000001 ', 'Sbx Utr 0000 01']) {
            const res = await registerPublic(utr);
            expect(res.status).toBe(409);
            expect(res.body.success).toBe(false);
            expect(res.body.message).toMatch(IN_USE);
        }
        expect(teams).toHaveLength(1);
    });

    it('a new reference is stored in one form, held by its team, at the event fee', async () => {
        const res = await registerPublic('sbx utr 000002', 'Team Beta');
        expect(res.status).toBe(200);
        expect(res.body.paymentStatus).toBe('pending');
        expect(byName('Team Beta')).toMatchObject({
            paymentStatus: 'pending', paymentRef: 'SBXUTR000002', paymentRefKey: 'SBXUTR000002', paymentAmount: 200
        });
        // ...and a second team cannot then use it while it is pending.
        const again = await registerPublic('SBXUTR000002');
        expect(again.status).toBe(409);
    });

    it('a team saved before this rule (no key, reference as typed) still holds its reference', async () => {
        seedTeam({ name: 'Team Old', status: 'confirmed', paymentStatus: 'confirmed', paymentRef: 'legacyRef77', paymentAmount: 200 });
        const res = await registerPublic('LEGACYREF77');
        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(IN_USE);
    });

    it('a rejected team gives its reference back, so the real payer can use it', async () => {
        const gamma = await registerPublic('SBXUTR000003', 'Team Gamma');
        expect(gamma.status).toBe(200);
        expect(byName('Team Gamma').paymentRefKey).toBe('SBXUTR000003');

        await adminSets(byName('Team Gamma'), 'rejected');
        expect(byName('Team Gamma').paymentStatus).toBe('rejected');
        expect(byName('Team Gamma')).not.toHaveProperty('paymentRefKey');

        const delta = await registerPublic('SBXUTR000003', 'Team Delta');
        expect(delta.status).toBe(200);
    });

    it('two registrations racing with one reference: the index stops the second, reported the same way', async () => {
        // The other registration's check ran before this one was stored.
        seedTeam({ name: 'Team Racer', paymentStatus: 'pending', paymentRef: 'SBXUTR000004', paymentRefKey: 'SBXUTR000004' });
        HackathonTeam.exists.mockImplementation(() => query(null));

        const res = await registerPublic('SBXUTR000004');
        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(IN_USE);
        expect(teams.filter((t) => t.paymentRef === 'SBXUTR000004')).toHaveLength(1);
    });

    it("the admin's approval goes through the same rule", async () => {
        // Two teams filed one reference before the rule existed.
        const first  = seedTeam({ name: 'Team First',  paymentStatus: 'pending', paymentRef: 'OLDUTR000009', paymentAmount: 200 });
        const second = seedTeam({ name: 'Team Second', paymentStatus: 'pending', paymentRef: 'oldutr000009', paymentAmount: 200 });

        // Neither can be confirmed while the other still claims it — the
        // admin sees why, instead of confirming both...
        await expect(adminSets(second, 'confirmed')).rejects.toMatchObject({ code: 'PAYMENT_REF_IN_USE', message: expect.stringMatching(IN_USE) });
        expect(byName('Team Second').paymentStatus).toBe('pending');

        // ...until one is rejected, and then the other goes through.
        await adminSets(first, 'rejected');
        await adminSets(second, 'confirmed');
        expect(byName('Team Second')).toMatchObject({ paymentStatus: 'confirmed', paymentRefKey: 'OLDUTR000009' });
    });
});

// ── 3 ─────────────────────────────────────────────────────────────────────────

describe('signing in does not waive the entry fee or the paid-before-submit rule', () => {
    beforeEach(() => { mockSession.student = STUDENT; });

    it('the signed-in route asks for the reference and charges the event fee', async () => {
        const none = await registerSignedIn({ name: 'Team Legacy' });
        expect(none.status).toBe(400);
        expect(none.body.message).toMatch(/UPI reference/);
        expect(teams).toHaveLength(0);

        event.entryFee = 350;
        const res = await registerSignedIn({ name: 'Team Legacy', utr: 'sbx utr 000010', paymentAmount: 0, paymentStatus: 'confirmed' });
        expect(res.status).toBe(200);
        expect(byName('Team Legacy')).toMatchObject({
            leadEmail: STUDENT.email, paymentStatus: 'pending', paymentRef: 'SBXUTR000010', paymentAmount: 350
        });
        expect(byName('Team Legacy').paidAt).toBeTruthy();
    });

    it('and holds to the one-reference rule', async () => {
        seedTeam({ name: 'Team Alpha', status: 'confirmed', paymentStatus: 'confirmed', paymentRef: 'SBXUTR000001', paymentRefKey: 'SBXUTR000001' });
        const res = await registerSignedIn({ name: 'Team Copy', utr: 'SBXUTR000001' });
        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(IN_USE);
        expect(byName('Team Copy')).toBeUndefined();
    });

    it('/teams/:id/submit refuses a team whose payment is not confirmed, then takes it once it is', async () => {
        const unpaid = seedTeam({ name: 'Team Unpaid', leadEmail: STUDENT.email, paymentStatus: 'unpaid' });
        const pending = seedTeam({ name: 'Team Pending', leadEmail: STUDENT.email, paymentStatus: 'pending', paymentRef: 'SBXUTR000011', paymentRefKey: 'SBXUTR000011' });

        for (const team of [unpaid, pending]) {
            const res = await request(app).post(`/api/v2/hackathons/teams/${team._id}/submit`).send({ submissionUrl: 'https://legacy.example.test/build' });
            expect(res.status).toBe(409);
            expect(res.body.message).toMatch(/Submissions open once an admin confirms/);
            expect(byName(team.name).submissionUrl).toBe('');
        }

        pending.paymentStatus = 'confirmed';
        const res = await request(app).post(`/api/v2/hackathons/teams/${pending._id}/submit`).send({ submissionUrl: 'https://legacy.example.test/build' });
        expect(res.status).toBe(200);
        expect(byName('Team Pending').submissionUrl).toBe('https://legacy.example.test/build');
    });

    it('the code route keeps the same rule (one helper for both)', async () => {
        const t = seedTeam({ name: 'Team Coded', code: 'WXYZ6789', paymentStatus: 'pending', paymentRef: 'SBXUTR000012', paymentRefKey: 'SBXUTR000012' });
        const refused = await request(app).post('/api/v2/hackathons/team/WXYZ6789/submit').send({ submissionUrl: 'https://coded.example.test' });
        expect(refused.status).toBe(409);

        t.paymentStatus = 'confirmed';
        const bad = await request(app).post('/api/v2/hackathons/team/WXYZ6789/submit').send({ submissionUrl: 'javascript:alert(1)' });
        expect(bad.status).toBe(400);
        const ok = await request(app).post('/api/v2/hackathons/team/WXYZ6789/submit').send({ submissionUrl: 'https://coded.example.test' });
        expect(ok.status).toBe(200);
        expect(ok.body.team.submissionUrl).toBe('https://coded.example.test/');

        // The signed-in route goes through the same check rather than its own copy.
        const routes = require('fs').readFileSync(require('path').join(__dirname, '../../routes/v2/hackathons.js'), 'utf8');
        const legacy = routes.slice(routes.indexOf("router.post('/teams/:id/submit'"));
        expect(legacy).toMatch(/await recordSubmission\(team, /);
    });
});

// ── 4 ─────────────────────────────────────────────────────────────────────────

describe("the admin console's Close reg closes registration", () => {
    function evt(fields) {
        return new Hackathon({ title: 'X', slug: 'x', published: true, status: 'registration_open', ...fields });
    }

    it('registrationOpen() counts only an event staff have opened', () => {
        expect(evt({}).registrationOpen()).toBe(true);
        // "announced" is what Close reg writes (routes/adminPortal.js, action "close").
        ['announced', 'draft', 'in_progress', 'judging', 'completed', 'cancelled']
            .forEach((status) => expect(evt({ status }).registrationOpen()).toBe(false));
    });

    it('both registration routes refuse once it is closed, and take teams again once reopened', async () => {
        event.status = 'announced';

        const pub = await registerPublic('SBXUTR000020');
        expect(pub.status).toBe(409);
        expect(pub.body.message).toMatch(/not open/);

        mockSession.student = STUDENT;
        const signedIn = await registerSignedIn({ name: 'Team Late', utr: 'SBXUTR000021' });
        expect(signedIn.status).toBe(409);
        expect(teams).toHaveLength(0);

        event.status = 'registration_open';                     // Open reg
        expect((await registerPublic('SBXUTR000020')).status).toBe(200);
    });

    it('the event list and the event page say so, so the portal stops offering the form', async () => {
        event.status = 'announced';
        const list = await request(app).get('/api/v2/hackathons');
        expect(list.body.events[0]).toMatchObject({ slug: SLUG, registrationOpen: false });
        const one = await request(app).get(`/api/v2/hackathons/${SLUG}`);
        expect(one.body.registrationOpen).toBe(false);

        event.status = 'registration_open';
        const open = await request(app).get('/api/v2/hackathons');
        expect(open.body.events[0].registrationOpen).toBe(true);
    });

    describe('and the portal stops offering the form, so nobody pays into a closed event', () => {
        const fs = require('fs');
        const path = require('path');
        const root = path.join(__dirname, '../..');
        const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

        it('in the source: the card says REGISTRATION CLOSED, and the form never reaches its pay step', () => {
            const board = read('hackathon-portal-app/src/components/EventBoard.tsx');
            const form = read('hackathon-portal-app/src/components/Register.tsx');
            expect(board).toMatch(/registrationOpen: e\.registrationOpen,/);
            expect(board).toMatch(/e\.registrationOpen === false \? \(\s*<p[^>]*>REGISTRATION CLOSED<\/p>/);
            expect(form).toMatch(/registrationOpen\?: boolean/);
            expect(form).toMatch(/\{event\.registrationOpen !== false && step === 'details' && \(/);
            expect(form).toMatch(/Registration for this event is closed\./);
        });

        it('in the built bundle the page actually loads (it is not rebuilt on deploy)', () => {
            const idx = read('public/hackathon-portal/index.html');
            const js = read(`public/hackathon-portal/assets/${idx.match(/assets\/(index-[\w-]+\.js)/)[1]}`);
            expect(js).toMatch(/registrationOpen:\w+\.registrationOpen\}/);
            expect(js).toMatch(/\w+\.registrationOpen===(?:false|!1)\?\w+\.jsx\("p",\{[^}]*children:"REGISTRATION CLOSED"\}\)/);
            expect(js).toMatch(/\w+\.registrationOpen!==(?:false|!1)&&\w+==="details"&&/);
            expect(js).toContain('Registration for this event is closed.');
            expect(() => require('@babel/parser').parse(js, { sourceType: 'module' })).not.toThrow();
        });
    });
});

// ── the model, directly ──────────────────────────────────────────────────────

describe('HackathonTeam keeps the reference rule itself', () => {
    const base = () => ({ hackathonId: new mongoose.Types.ObjectId(), name: 'T', leadEmail: 'a@example.test' });

    it('normalises the reference and keys a live one; an unpaid team gets no key at all', async () => {
        const live = new HackathonTeam({ ...base(), paymentStatus: 'pending', paymentRef: ' ab 12cd 34 ' });
        await live.validate();
        expect(live.paymentRef).toBe('AB12CD34');
        expect(live.paymentRefKey).toBe('AB12CD34');

        // An absent key, not null: the sparse index skips absent fields only.
        const unpaid = new HackathonTeam(base());
        await unpaid.validate();
        expect(Object.prototype.hasOwnProperty.call(unpaid.toObject(), 'paymentRefKey')).toBe(false);
    });

    it('asks about other live teams only, by key or by the reference typed any case', async () => {
        const team = new HackathonTeam({ ...base(), paymentStatus: 'pending', paymentRef: 'a.b+c1234' });
        await team.validate();
        const filter = HackathonTeam.exists.mock.calls[0][0];
        expect(filter._id).toEqual({ $ne: team._id });
        expect(filter.paymentStatus).toEqual({ $in: ['pending', 'confirmed'] });
        expect(filter.$or[0]).toEqual({ paymentRefKey: 'A.B+C1234' });
        const re = filter.$or[1].paymentRef;
        expect(re.test('a.b+c1234')).toBe(true);
        expect(re.test('AxB+C1234')).toBe(false);      // escaped, not a pattern
    });

    it('checks when the payment changes, and only then — so other edits to an older team never trip it', async () => {
        const old = HackathonTeam.hydrate({ _id: new mongoose.Types.ObjectId(), ...base(), paymentStatus: 'pending', paymentRef: 'abc123' });
        old.pitch = 'new pitch';
        await old.validate();
        expect(HackathonTeam.exists).not.toHaveBeenCalled();
        expect(old.paymentRefKey).toBeUndefined();

        old.paymentStatus = 'confirmed';                 // the admin approves it
        await old.validate();
        expect(HackathonTeam.exists).toHaveBeenCalledTimes(1);
        expect(old.paymentRefKey).toBe('ABC123');
    });

    it('builds its own index once the database is open, since the automatic build never runs here', async () => {
        const spy = jest.spyOn(HackathonTeam.collection, 'createIndex').mockResolvedValue('paymentRefKey_1');
        await HackathonTeam.ensurePaymentRefIndex();
        expect(spy).toHaveBeenCalledWith({ paymentRefKey: 1 }, expect.objectContaining({ unique: true, sparse: true }));
        expect(mongoose.connection.listeners('open')).toContain(HackathonTeam.ensurePaymentRefIndex);
        // The same index the schema declares, so the two never disagree.
        expect(HackathonTeam.schema.indexes()).toContainEqual([{ paymentRefKey: 1 }, expect.objectContaining({ unique: true, sparse: true })]);
    });
});

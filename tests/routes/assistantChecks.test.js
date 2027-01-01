'use strict';

/**
 * @jest-environment node
 *
 * The TEN Assistant's paid state - tier, message allowance, stored
 * conversations and UPI payment claims - belongs to the signed-in student,
 * and one payment grants one plan, once.
 *
 *   - Every student route reads and writes the session student's own row. A
 *     userId in the body or query string used to choose the row, so one
 *     student could read another's stored conversations, spend their paid
 *     messages and replace their payment claim.
 *   - A message is spent in one conditional update before the answer is
 *     built. Read, check and save as separate steps let requests sent
 *     together all pass the check.
 *   - An approval names the claim the reviewer saw, and a UPI reference pays
 *     for one plan once, whoever submits it.
 *   - No question can hold the server: the text is capped before anything
 *     reads it, and no pattern it meets does more than linear work.
 *
 * The real router is mounted on an in-memory stand-in for MongoDB that
 * answers after a short delay, as a database does, so requests sent together
 * interleave the way they do in production. Nothing reaches a real database.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const request = require('supertest');

const ME = 'TEN/WEB/1002';      // the signed-in student
const OTHER = 'TEN/WEB/1001';   // somebody else
const TOKEN = 'test-admin-token';
const B = '/api/v2/assistant';
const DAY = 24 * 60 * 60 * 1000;
const LATENCY = 2;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms = 5000) {
    const end = Date.now() + ms;
    while (!cond()) {
        if (Date.now() > end) throw new Error('timed out waiting');
        await wait(2);
    }
}

/* ── an in-memory collection, with the MongoDB semantics the router relies on ── */

const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
function setPath(o, p, v) {
    const ks = p.split('.');
    let x = o;
    for (const k of ks.slice(0, -1)) { if (x[k] == null || typeof x[k] !== 'object') x[k] = {}; x = x[k]; }
    x[ks[ks.length - 1]] = v;
}
const num = (v) => (v instanceof Date ? v.getTime() : v);

function satisfies(v, cond) {
    if (cond instanceof RegExp) return typeof v === 'string' && cond.test(v);
    if (cond === null) return v === null || v === undefined;
    if (cond instanceof Date) return v instanceof Date && v.getTime() === cond.getTime();
    if (cond && typeof cond === 'object') {
        return Object.entries(cond).every(([op, x]) => {
            const a = num(v), b = num(x);
            if (op === '$lt') return a != null && a < b;
            if (op === '$lte') return a != null && a <= b;
            if (op === '$gt') return a != null && a > b;
            if (op === '$ne') return x === null ? v != null : v !== x;
            throw new Error('in-memory store: unsupported operator ' + op);
        });
    }
    return v === cond;
}
function matches(doc, filter) {
    return Object.entries(filter || {}).every(([k, cond]) =>
        (k === '$or' ? cond.some((f) => matches(doc, f)) : satisfies(getPath(doc, k), cond)));
}
function apply(doc, update, inserting) {
    const ops = Object.keys(update).some((k) => k.startsWith('$')) ? update : { $set: update };
    for (const [op, fields] of Object.entries(ops)) {
        for (const [p, v] of Object.entries(fields)) {
            if (op === '$set') setPath(doc, p, structuredClone(v));
            else if (op === '$inc') setPath(doc, p, (getPath(doc, p) || 0) + v);
            else if (op === '$setOnInsert') { if (inserting) setPath(doc, p, structuredClone(v)); }
            else throw new Error('in-memory store: unsupported update ' + op);
        }
    }
}

function collection(defaults) {
    const docs = [];
    let seq = 0;
    const gate = { on: false, parked: [] };
    const byId = (id) => docs.find((d) => d._id === id);

    // A loaded document. save() writes only the fields changed since it was
    // read, as Mongoose does, so a stale field is never written back unless
    // the code changed it.
    function asDoc(plain) {
        if (!plain) return null;
        const loaded = JSON.stringify(plain);
        Object.defineProperty(plain, 'save', {
            enumerable: false,
            value: async function save() {
                await wait(LATENCY);
                const stored = byId(this._id);
                const before = JSON.parse(loaded);
                for (const k of Object.keys(this)) {
                    if (JSON.stringify(this[k]) !== JSON.stringify(before[k])) stored[k] = structuredClone(this[k]);
                }
                return this;
            }
        });
        return plain;
    }
    function query(run) {
        const self = {
            isLean: false,
            lean() { self.isLean = true; return self; },
            select() { return self; },
            sort(spec) { self.sortSpec = spec; return self; },
            then(ok, ko) { return run(self).then(ok, ko); },
            catch(ko) { return run(self).catch(ko); }
        };
        return self;
    }
    const out = (self, d) => (d ? (self.isLean ? structuredClone(d) : asDoc(structuredClone(d))) : null);
    function insertFrom(filter) {
        const doc = Object.assign(defaults(), { _id: 'row' + (++seq) });
        for (const [k, v] of Object.entries(filter)) if (typeof v === 'string' || typeof v === 'number') setPath(doc, k, v);
        docs.push(doc);
        return doc;
    }

    return {
        docs,
        // While held, each findOne reads the row at once but answers only when
        // released: the requests have all read it before any of them writes.
        holdReads() { gate.on = true; },
        parkedReads() { return gate.parked.length; },
        releaseRead() { const r = gate.parked.shift(); if (r) r(); },
        findOne(filter) {
            return query(async (self) => {
                if (gate.on) {
                    const snap = structuredClone(docs.find((d) => matches(d, filter)) || null);
                    await new Promise((release) => gate.parked.push(release));
                    return out(self, snap);
                }
                await wait(LATENCY);
                return out(self, docs.find((d) => matches(d, filter)));
            });
        },
        findById(id) {
            return query(async (self) => { await wait(LATENCY); return out(self, byId(id)); });
        },
        find(filter) {
            return query(async (self) => {
                await wait(LATENCY);
                let rows = docs.filter((d) => matches(d, filter));
                if (self.sortSpec) {
                    const [[p, dir]] = Object.entries(self.sortSpec);
                    rows = rows.slice().sort((a, b) => (num(getPath(a, p)) > num(getPath(b, p)) ? dir : -dir));
                }
                return rows.map((d) => structuredClone(d));
            });
        },
        async exists(filter) {
            await wait(LATENCY);
            const d = docs.find((x) => matches(x, filter));
            return d ? { _id: d._id } : null;
        },
        async create(init) {
            await wait(LATENCY);
            const id = init._id !== undefined ? init._id : 'row' + (++seq);
            if (byId(id)) throw Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
            const doc = Object.assign(defaults(), structuredClone(init), { _id: id });
            docs.push(doc);
            return asDoc(structuredClone(doc));
        },
        async findOneAndUpdate(filter, update, opts = {}) {
            await wait(LATENCY);
            let doc = docs.find((d) => matches(d, filter));
            const inserting = !doc;
            if (!doc) { if (!opts.upsert) return null; doc = insertFrom(filter); }
            apply(doc, update, inserting);
            return asDoc(structuredClone(doc));
        },
        async updateOne(filter, update, opts = {}) {
            await wait(LATENCY);
            let doc = docs.find((d) => matches(d, filter));
            const inserting = !doc;
            if (!doc) { if (!opts.upsert) return { matchedCount: 0, modifiedCount: 0 }; doc = insertFrom(filter); }
            apply(doc, update, inserting);
            return { matchedCount: inserting ? 0 : 1, modifiedCount: 1 };
        },
        async deleteOne(filter) {
            await wait(LATENCY);
            const i = docs.findIndex((d) => matches(d, filter));
            if (i >= 0) docs.splice(i, 1);
            return { deletedCount: i >= 0 ? 1 : 0 };
        },
        async estimatedDocumentCount() { return docs.length; }
    };
}

/* ── the router, mounted for one session ── */

const usageDefaults = () => ({
    tier: 'starter', messagesUsed: 0, periodStart: new Date(),
    entitlement: { productId: null, store: null, expiresAt: null, grantedAt: null, appUserId: null },
    pendingPayment: { claimId: null, tier: null, amount: null, utr: null, status: null,
        submittedAt: null, reviewedBy: null, reviewedAt: null, note: null },
    history: []
});
const signedIn = (employeeId) => ({ student: { employeeId } });

function mount(session, { failUnanswered = false } = {}) {
    const who = { session };
    jest.resetModules();
    const usage = collection(usageDefaults);
    const refs = collection(() => ({}));
    const unanswered = [];
    const botLog = [];
    jest.doMock('../../models/new/AssistantUsage', () => usage);
    jest.doMock('../../models/new/AssistantPaymentRef', () => refs);
    jest.doMock('../../models/new/DomainTask', () => ({
        distinct: async () => [],
        find: () => ({ lean: async () => [] }),
        estimatedDocumentCount: async () => 0
    }));
    jest.doMock('../../models/SystemKnowledge', () => ({ find: () => ({ lean: async () => [] }) }));
    jest.doMock('../../models/BotQuery', () => ({
        create: (row) => {
            botLog.push(structuredClone(row));
            if (row.botType === 'query') {
                // What the stored row says while the answer is being built.
                unanswered.push(usage.docs.map((d) => ({ userId: d.userId, messagesUsed: d.messagesUsed })));
                if (failUnanswered) throw new Error('logging is down');
            }
            return Promise.resolve(row);
        }
    }));
    jest.doMock('../../models/Student', () => ({ findOne: () => ({ select: () => ({ lean: async () => null }) }) }));
    for (const m of ['Attendance', 'Submission', 'TaskAssignment', 'CertificateRequest', 'Coordinator']) {
        jest.doMock('../../models/' + m, () => ({}));
    }
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.session = who.session; next(); });
    app.use(B, require('../../routes/v2/assistant'));
    // Sign a different student in on the same server and database.
    const signIn = (employeeId) => { who.session = signedIn(employeeId); };
    return { app, usage, refs, unanswered, botLog, signIn };
}

/** A usage row as the database holds it. */
const row = (userId, extra = {}) => Object.assign(usageDefaults(), { _id: 'row-' + userId, userId }, extra);
const rowOf = (usage, userId) => usage.docs.find((d) => d.userId === userId);
const plusTier = () => ({ tier: 'plus', entitlement: { productId: 'upi:PLUSREF0001', store: 'upi',
    expiresAt: new Date(Date.now() + 20 * DAY), grantedAt: new Date(), appUserId: OTHER } });

const admin = (app) => ({
    list: () => request(app).get(B + '/payment-requests').set('X-Admin-Token', TOKEN),
    decide: (body) => request(app).post(B + '/verify-payment').set('X-Admin-Token', TOKEN).send(body)
});

let savedToken;
beforeAll(() => {
    savedToken = process.env.ASSISTANT_ADMIN_TOKEN;
    process.env.ASSISTANT_ADMIN_TOKEN = TOKEN;
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => {
    if (savedToken === undefined) delete process.env.ASSISTANT_ADMIN_TOKEN;
    else process.env.ASSISTANT_ADMIN_TOKEN = savedToken;
    console.warn.mockRestore();
    console.error.mockRestore();
});

/* ── 1. whose row ── */

describe('every student route uses the signed-in student\'s own row, whatever the request names', () => {
    it('history and entitlement are the session student\'s, not those of the userId in the query string', async () => {
        const { app, usage } = mount(signedIn(ME));
        usage.docs.push(row(OTHER, Object.assign(plusTier(), { messagesUsed: 2,
            history: [{ question: 'what is my employee id', answer: 'Your employee ID is TEN/WEB/1001.', askedAt: new Date() }] })));
        usage.docs.push(row(ME, { tier: 'pro', messagesUsed: 5,
            entitlement: { productId: 'upi:MYREF0001', store: 'upi', expiresAt: new Date(Date.now() + 20 * DAY), grantedAt: new Date(), appUserId: ME },
            history: [{ question: 'how do coins work', answer: 'My own answer.', askedAt: new Date() }] }));

        const h = await request(app).get(B + '/history?userId=' + encodeURIComponent(OTHER));
        expect(h.status).toBe(200);
        expect(h.body.tier).toBe('pro');
        expect(h.body.history).toEqual([expect.objectContaining({ question: 'how do coins work', answer: 'My own answer.' })]);
        expect(JSON.stringify(h.body)).not.toContain('TEN/WEB/1001');

        const e = await request(app).get(B + '/entitlement?userId=' + encodeURIComponent(OTHER));
        expect(e.body).toEqual(expect.objectContaining({ tier: 'pro', used: 5, limit: 90 }));
    });

    it('asking with another student\'s userId spends, stores and logs as the asker, at the asker\'s own tier', async () => {
        const { app, usage, botLog } = mount(signedIn(ME));
        const theirs = row(OTHER, Object.assign(plusTier(), { messagesUsed: 2,
            history: [{ question: 'show my profile details', answer: 'College: Example Victim College', askedAt: new Date() }] }));
        usage.docs.push(structuredClone(theirs));

        const r = await request(app).post(B + '/ask').send({ question: 'hi', userId: OTHER, deepDive: true });
        expect(r.status).toBe(200);
        expect(r.body).toEqual(expect.objectContaining({ tier: 'starter', deepDive: false, used: 1 }));
        // An unanswered question is logged too, for a coordinator to teach.
        await request(app).post(B + '/ask').send({ question: 'what colour is the ten portal mascot', userId: OTHER });

        expect(rowOf(usage, OTHER)).toEqual(theirs);
        expect(rowOf(usage, ME).messagesUsed).toBe(2);
        expect(botLog.map((x) => [x.botType, x.userId])).toEqual([['task', ME], ['query', ME], ['task', ME]]);
    });

    it('leaving userId out is still metered', async () => {
        const { app, usage } = mount(signedIn(ME));
        usage.docs.push(row(ME, { messagesUsed: 25 }));
        const r = await request(app).post(B + '/ask').send({ question: 'hi' });
        expect(r.status).toBe(402);
        expect(r.body.error).toBe('message_limit_reached');
    });

    it('a payment claim is filed for the signed-in student and nobody else', async () => {
        const { app, usage } = mount(signedIn(ME));
        const theirs = { claimId: 'their-claim', tier: 'enterprise', amount: 5000, utr: 'VICTIMREF0001',
            status: 'pending', submittedAt: new Date(), reviewedBy: null, reviewedAt: null, note: null };
        usage.docs.push(row(OTHER, { pendingPayment: structuredClone(theirs) }));

        const r = await request(app).post(B + '/submit-utr').send({ userId: OTHER, tier: 'pro', utr: 'JUNKREF0002' });
        expect(r.status).toBe(200);
        expect(rowOf(usage, OTHER).pendingPayment).toEqual(theirs);
        expect(rowOf(usage, ME).pendingPayment).toEqual(expect.objectContaining({ tier: 'pro', utr: 'JUNKREF0002', status: 'pending' }));
    });

    it('signed out, nothing is read, spent or claimed', async () => {
        const { app, usage } = mount({});
        expect((await request(app).post(B + '/ask').send({ question: 'hi', userId: OTHER })).status).toBe(401);
        expect((await request(app).get(B + '/entitlement?userId=' + encodeURIComponent(OTHER))).status).toBe(401);
        expect((await request(app).get(B + '/history?userId=' + encodeURIComponent(OTHER))).status).toBe(401);
        expect((await request(app).post(B + '/submit-utr').send({ userId: OTHER, tier: 'pro', utr: 'JUNKREF0003' })).status).toBe(401);
        expect(usage.docs).toEqual([]);
    });
});

/* ── one question cannot hold the server ── */

const SRC = fs.readFileSync(path.join(__dirname, '../../routes/v2/assistant.js'), 'utf8');

/**
 * The small-talk check, loaded from the route's own source into a sandbox
 * with a clock. A pattern that never finishes then fails the test - the
 * sandbox stops it after two seconds - instead of hanging the whole run.
 */
function smallTalkSandbox() {
    const from = SRC.indexOf('const GREET_W'), to = SRC.indexOf('const CAPABILITY');
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    const ctx = vm.createContext({ clock: () => Number(process.hrtime.bigint()) / 1e6 });
    vm.runInContext(SRC.slice(from, to), ctx);
    // The pattern smallTalkKind builds, without its length guard in front.
    vm.runInContext(String.raw`function fillerOnly(s) {
        const ALL = [GREET_W, THANK_W, ACK_W, BYE_W, TAIL].join('|');
        return new RegExp('^[\\s!.?,]*(?:' + ALL + ')(?:[\\s!.?,]+(?:' + ALL + '))*[\\s!.?,]*$', 'i').test(s);
    }`, ctx);
    return ctx;
}
// The fastest of three runs, so a busy machine pausing the test once does not
// fail it. A pattern that never finishes is still stopped on its first run.
const timed = (ctx, expr) => vm.runInContext('(() => { let ms = Infinity, value; for (let i = 0; i < 3; i++) {'
    + ' const t0 = clock(); value = ' + expr + '; ms = Math.min(ms, clock() - t0); } return { value, ms }; })()',
    ctx, { timeout: 2000 });

describe('one question cannot hold the server', () => {
    it('a long run of "thank you" ending in another word is turned down at once, and "thank you" still reads as thanks', () => {
        const ctx = smallTalkSandbox();
        ctx.input = 'thank you '.repeat(60) + 'x';
        const r = timed(ctx, 'smallTalkKind(input)');
        expect(r.value).toBeNull();
        expect(r.ms).toBeLessThan(10);

        for (const [said, kind] of [['thank you so much', 'thanks'], ['thank u', 'thanks'], ['Thank you!', 'thanks'],
            ['ok thanks bye', 'thanks'], ['thanks bro', 'thanks'], ['hi', 'greet'], ['bye', 'bye'], ['ok', 'ack'],
            ['thank you for the week 3 plan', null]]) {
            expect([said, vm.runInContext('smallTalkKind(' + JSON.stringify(said) + ')', ctx)]).toEqual([said, kind]);
        }
    });

    it('the filler pattern reads each word one way, so its time grows with the text instead of doubling per word', () => {
        const ctx = smallTalkSandbox();
        for (const said of ['thank you '.repeat(60) + 'x', 'thank u '.repeat(60) + 'x']) {
            ctx.input = said;
            const r = timed(ctx, 'fillerOnly(input)');
            expect(r.value).toBe(false);
            expect(r.ms).toBeLessThan(10);
        }
        ctx.input = 'thank you '.repeat(60);
        expect(timed(ctx, 'fillerOnly(input)').value).toBe(true);
    });

    it('no topic rule does more than linear work on a long question', () => {
        const from = SRC.indexOf('const TOPIC_RULES = [');
        const to = SRC.indexOf('\n];', from);
        const rules = SRC.slice(from, to).split('\n')
            .map((line) => /^\s*test: (\/.+\/[a-z]*),\s*$/.exec(line)).filter(Boolean)
            .map((m) => vm.runInNewContext(m[1]));
        expect(rules.length).toBeGreaterThan(20);
        for (const word of ['what ', 'share ', 'mark ']) {
            const said = word.repeat(8000);
            let ms = Infinity;
            for (let i = 0; i < 3 && ms >= 100; i++) {   // fastest of up to three runs
                const t0 = process.hrtime.bigint();
                for (const re of rules) re.test(said);
                ms = Math.min(ms, Number(process.hrtime.bigint() - t0) / 1e6);
            }
            expect([word, ms < 100]).toEqual([word, true]);
        }
    });

    it('a question over 1000 characters is refused before it is read or charged; one of 1000 is answered', async () => {
        const { app, usage, botLog } = mount(signedIn(ME));
        usage.docs.push(row(ME, { messagesUsed: 3 }));

        const tooLong = 'how do coins work '.repeat(56).slice(0, 1001);
        const r = await request(app).post(B + '/ask').send({ question: tooLong, userId: ME });
        expect(r.status).toBe(413);
        expect(rowOf(usage, ME).messagesUsed).toBe(3);

        const atLimit = 'what '.repeat(200).slice(0, 999) + '?';
        expect(atLimit).toHaveLength(1000);
        const ok = await request(app).post(B + '/ask').send({ question: atLimit, userId: ME });
        expect(ok.status).toBe(200);
        expect(rowOf(usage, ME).messagesUsed).toBe(4);
        // The log keeps the first 500 characters, as the unanswered queue does.
        expect(botLog.length).toBeGreaterThan(0);
        expect(botLog.every((x) => x.question.length <= 500)).toBe(true);
    });
});

/* ── coins are not money ── */

describe('a question about money', () => {
    it.each([
        'how to withdraw my active coin balance', 'how do i convert coins to cash', 'when will i get paid',
        'is the stipend guaranteed', 'is this internship paid', 'how much money can i earn in 3 months'
    ])('"%s" is told how money is earned, and never to ask for a payout', async (question) => {
        const { app, usage } = mount(signedIn(ME));
        usage.docs.push(row(ME));
        // A Starter row: only the first two paragraphs of most answers reach it.
        const { body } = await request(app).post(B + '/ask').send({ question, userId: ME });
        expect(body.answer).toContain('a friend joins with your link and buys a plan or certificate');
        expect(body.answer).toContain('not guaranteed');
        expect(body.answer).not.toMatch(/coins convert|ask your coordinator/i);
        if (!/stipend/.test(question)) expect(body.answer).toContain('Coins are not money');
    });
});

/* ── 3. the message cap ── */

describe('the message cap holds when requests arrive together', () => {
    it('five requests sent together with one message left get one answer between them', async () => {
        const { app, usage } = mount(signedIn(ME));
        usage.docs.push(row(ME, { messagesUsed: 24 }));

        // The student's own userId, as the page sends it.
        const rs = await Promise.all([1, 2, 3, 4, 5].map(() => request(app).post(B + '/ask').send({ question: 'hi', userId: ME })));
        expect(rs.map((r) => r.status).sort()).toEqual([200, 402, 402, 402, 402]);
        expect(rowOf(usage, ME).messagesUsed).toBe(25);
    });

    it('the message is spent before the answer is built, and given back when no answer comes of it', async () => {
        const { app, usage, unanswered } = mount(signedIn(ME), { failUnanswered: true });
        usage.docs.push(row(ME, { messagesUsed: 10 }));

        const r = await request(app).post(B + '/ask').send({ question: 'what colour is the ten portal mascot', userId: ME });
        expect(r.status).toBe(500);
        expect(unanswered).toEqual([[{ userId: ME, messagesUsed: 11 }]]);   // spent while answering
        expect(rowOf(usage, ME).messagesUsed).toBe(10);                     // and given back
    });

    it('requests that all read the row as a period ended still get only the new period\'s messages', async () => {
        const { app, usage } = mount(signedIn(ME));
        usage.docs.push(row(ME, { messagesUsed: 25, periodStart: new Date(Date.now() - 31 * DAY) }));
        usage.holdReads();

        let finished = 0;
        const all = Array.from({ length: 30 }, () => request(app).post(B + '/ask').send({ question: 'hi', userId: ME })
            .then((r) => { finished += 1; return r; }));
        await until(() => usage.parkedReads() === 30);
        // Each request read the old period; they now finish one after another.
        for (let i = 0; i < 30; i++) {
            usage.releaseRead();
            await until(() => finished === i + 1);
        }
        const rs = await Promise.all(all);
        expect(rs.filter((r) => r.status === 200)).toHaveLength(25);
        expect(rs.filter((r) => r.status === 402)).toHaveLength(5);
        expect(rowOf(usage, ME).messagesUsed).toBe(25);
    });
});

/* ── 2. payment approval ── */

/** Submit a reference the way the page does, userId and all. */
const submit = (app, userId, tier, utr) => request(app).post(B + '/submit-utr').send({ userId, tier, utr });
const pending = (claimId, utr, extra = {}) => Object.assign({ claimId, tier: 'pro', amount: 500, utr, status: 'pending',
    submittedAt: new Date(), reviewedBy: null, reviewedAt: null, note: null }, extra);

describe('an approval grants the claim that was reviewed, and a reference pays once', () => {
    it('a claim replaced after it was listed is not approved', async () => {
        const { app, usage, refs } = mount(signedIn(ME));
        await submit(app, ME, 'pro', 'UTRPRO000123');
        const listed = (await admin(app).list()).body.requests[0];
        expect(listed).toEqual(expect.objectContaining({ userId: ME, requested: 'pro', amount: 500 }));

        // Same reference, dearer tier, after the review.
        expect((await submit(app, ME, 'enterprise', 'UTRPRO000123')).status).toBe(200);
        const r = await admin(app).decide({ userId: ME, claimId: listed.claimId, approve: true });
        expect(r.status).toBe(409);
        expect(rowOf(usage, ME).tier).toBe('starter');
        expect(rowOf(usage, ME).pendingPayment).toEqual(expect.objectContaining({ tier: 'enterprise', status: 'pending' }));
        expect(refs.docs).toEqual([]);

        // Listed again it shows what it now is, and is decided on that.
        const again = (await admin(app).list()).body.requests[0];
        expect(again).toEqual(expect.objectContaining({ requested: 'enterprise', amount: 5000 }));
        expect(again.claimId).not.toBe(listed.claimId);
        const no = await admin(app).decide({ userId: ME, claimId: again.claimId, approve: false, note: 'amount does not match' });
        expect(no.body).toEqual(expect.objectContaining({ ok: true, status: 'rejected' }));
    });

    it('the listed claim is approved by its id, and its reference is recorded as spent', async () => {
        const { app, usage, refs } = mount(signedIn(ME));
        await submit(app, ME, 'pro', 'UTRPRO000123');
        const listed = (await admin(app).list()).body.requests[0];

        const r = await admin(app).decide({ userId: ME, claimId: listed.claimId, approve: true, reviewedBy: 'hr1' });
        expect(r.body).toEqual({ ok: true, status: 'verified', tier: 'pro' });
        expect(refs.docs).toEqual([expect.objectContaining({ _id: 'UTRPRO000123', userId: ME, claimId: listed.claimId, tier: 'pro' })]);
        const mine = rowOf(usage, ME);
        expect(mine.tier).toBe('pro');
        expect(mine.messagesUsed).toBe(0);
        expect(mine.pendingPayment).toEqual(expect.objectContaining({ status: 'verified', reviewedBy: 'hr1', claimId: listed.claimId }));

        // Approving it a second time finds nothing pending.
        expect((await admin(app).decide({ userId: ME, claimId: listed.claimId, approve: true })).status).toBe(404);
    });

    it('an approval retried after its reference was recorded, but before the grant, still goes through', async () => {
        const { app, usage, refs } = mount(signedIn(ME));
        await submit(app, ME, 'plus', 'UTRPLUS00456');
        const listed = (await admin(app).list()).body.requests[0];
        expect(listed.claimId).toEqual(expect.any(String));
        refs.docs.push({ _id: 'UTRPLUS00456', userId: ME, claimId: listed.claimId, tier: 'plus' });

        expect((await admin(app).decide({ userId: ME, claimId: listed.claimId, approve: true })).status).toBe(200);
        expect(rowOf(usage, ME).tier).toBe('plus');
        expect(refs.docs).toHaveLength(1);
    });

    it('a decision that does not name the claim is refused', async () => {
        const { app, usage } = mount(signedIn(ME));
        await submit(app, ME, 'pro', 'UTRPRO000123');
        expect((await admin(app).decide({ userId: ME, approve: true })).status).toBe(400);
        expect(rowOf(usage, ME).tier).toBe('starter');
    });

    it('a rejection is bound to the reviewed claim too', async () => {
        const { app, usage } = mount(signedIn(ME));
        await submit(app, ME, 'pro', 'TYPOREF0001');
        const listed = (await admin(app).list()).body.requests[0];
        await submit(app, ME, 'pro', 'REALREF0001');

        expect((await admin(app).decide({ userId: ME, claimId: listed.claimId, approve: false })).status).toBe(409);
        expect(rowOf(usage, ME).pendingPayment).toEqual(expect.objectContaining({ utr: 'REALREF0001', status: 'pending' }));
    });

    it('a verified reference cannot be submitted again, by anyone, in any letter case', async () => {
        const { app, usage, signIn } = mount(signedIn(ME));
        await submit(app, ME, 'pro', 'utrpro000123');
        const listed = (await admin(app).list()).body.requests[0];
        await admin(app).decide({ userId: ME, claimId: listed.claimId, approve: true });

        const again = await submit(app, ME, 'enterprise', 'UTRPRO000123');
        expect(again.status).toBe(409);
        expect(again.body.error).toMatch(/already been used/);
        expect(rowOf(usage, ME).pendingPayment.status).toBe('verified');

        signIn(OTHER);
        const shared = await submit(app, OTHER, 'pro', 'UtrPro000123');
        expect(shared.status).toBe(409);
        expect(rowOf(usage, OTHER)).toBeUndefined();
    });

    it('two pending claims on one reference: the first approval spends it, the second is refused', async () => {
        const { app, usage, refs } = mount(signedIn(ME));
        // As two submissions racing each other could leave them.
        usage.docs.push(row(ME, { pendingPayment: pending('claim-me', 'SHAREDREF001') }),
            row(OTHER, { pendingPayment: pending('claim-other', 'SHAREDREF001') }));

        expect((await admin(app).decide({ userId: ME, claimId: 'claim-me', approve: true })).status).toBe(200);
        const second = await admin(app).decide({ userId: OTHER, claimId: 'claim-other', approve: true });
        expect(second.status).toBe(409);
        expect(rowOf(usage, OTHER).tier).toBe('starter');
        expect(rowOf(usage, OTHER).pendingPayment.status).toBe('pending');
        expect(refs.docs.map((d) => d._id)).toEqual(['SHAREDREF001']);
    });

    it('a reference already waiting on another account is refused at submission', async () => {
        const { app, usage } = mount(signedIn(ME));
        usage.docs.push(row(OTHER, { pendingPayment: pending('c1', 'THEIRREF0001') }));
        const r = await submit(app, ME, 'pro', 'theirref0001');
        expect(r.status).toBe(409);
        expect(rowOf(usage, ME)).toBeUndefined();
    });

    it('claims and grants from before claim ids and the ledger existed are still decided and still spent', async () => {
        const { app, usage, refs } = mount(signedIn(ME));
        // A claim submitted before claims had ids.
        usage.docs.push(row(ME, { pendingPayment: pending(undefined, 'LEGACYREF001') }));
        delete rowOf(usage, ME).pendingPayment.claimId;
        // A grant approved before the ledger existed.
        usage.docs.push(row(OTHER, { tier: 'pro', entitlement: { productId: 'upi:OLDREF0001', store: 'upi',
            expiresAt: new Date(Date.now() + 5 * DAY), grantedAt: new Date(), appUserId: OTHER },
            pendingPayment: pending(undefined, 'OLDREF0001', { status: 'verified', reviewedBy: 'admin', reviewedAt: new Date() }) }));

        const listed = (await admin(app).list()).body.requests;
        expect(listed).toEqual([expect.objectContaining({ userId: ME, claimId: 'legacy-row-' + ME })]);
        expect((await admin(app).decide({ userId: ME, claimId: 'legacy-row-' + ME, approve: true })).status).toBe(200);
        expect(rowOf(usage, ME).tier).toBe('pro');

        // The old grant's reference is spent for everyone, before and after its
        // own row stops recording it.
        expect((await submit(app, ME, 'pro', 'OLDREF0001')).status).toBe(409);
        rowOf(usage, OTHER).pendingPayment = pending('renewal', 'NEWREF0002');
        expect((await admin(app).decide({ userId: OTHER, claimId: 'renewal', approve: true })).status).toBe(200);
        expect(rowOf(usage, OTHER).entitlement.productId).toBe('upi:NEWREF0002');
        expect(refs.docs.map((d) => d._id).sort()).toEqual(['LEGACYREF001', 'NEWREF0002', 'OLDREF0001']);
        expect((await submit(app, ME, 'pro', 'OLDREF0001')).status).toBe(409);
    });
});

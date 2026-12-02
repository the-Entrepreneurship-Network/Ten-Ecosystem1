'use strict';

/**
 * Who has read a notification is nobody else's business.
 *
 *   - GET /notifications/coordinator/:domain sent whole Notification documents,
 *     `readBy` and all, so a coordinator saw every other reader's id: staff and
 *     partner emails, students' Employee IDs. It now sends what the dashboard
 *     shows, with this reader's own read mark only.
 *   - POST /api/notifications/read-all stamped the caller's id on EVERY row in
 *     the collection, other people's personal notices included. It now marks
 *     the notifications the caller can see, the same ones the feed lists.
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

/* ── GET /notifications/coordinator/:domain (inline in server.js) ─────────── */

const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

function liftRoute(head, scope) {
    const at = SERVER.indexOf(head);
    if (at < 0) throw new Error(`no route ${head}`);
    const src = SERVER.slice(SERVER.indexOf('async', at), SERVER.indexOf('\n});', at) + 2);
    const names = Object.keys(scope);
    // eslint-disable-next-line no-new-func
    return new Function(...names, `"use strict"; return (${src});`)(...names.map((n) => scope[n]));
}

function q(result) {
    const o = { lean: () => o, select: () => o, sort: () => o, limit: () => o, then: (ok, bad) => Promise.resolve(result).then(ok, bad) };
    return o;
}

describe('the coordinator dashboard\'s notification list', () => {
    const OTHERS = ['hr.director@ten.com', 'TEN/WEB/7', 'founder@x.test', 'coord:Python Development'];
    const DOCS = [
        { _id: 'n1', title: 'Certificate returned', message: 'HR returned a review.', type: 'warning', from: 'HR',
            targetType: 'coordinator-domain', targetDomain: 'Web Development', targetEmployeeId: '', targetUsername: '',
            readBy: ['coord:Web Development', ...OTHERS], createdAt: new Date('2026-11-30'), __v: 0 },
        { _id: 'n2', title: 'Holiday', message: 'Office closed.', type: 'info', from: 'HR',
            targetType: 'all', targetDomain: '', readBy: OTHERS.slice(0, 3), createdAt: new Date('2026-11-29'), __v: 0 }
    ];
    const handler = liftRoute('app.get("/notifications/coordinator/:domain", requireStaffForDomain(paramDomain),', {
        Notification: { find: () => q(DOCS.map((d) => ({ ...d, readBy: d.readBy.slice() }))) },
        console: { log() {} }
    });
    async function list() {
        const r = { body: null, json(b) { this.body = b; return this; } };
        await handler({ params: { domain: 'Web Development' }, session: { coordinator: { username: 'web_lead', domain: 'Web Development' } } }, r);
        return r.body;
    }

    it('names no other reader', async () => {
        const text = JSON.stringify(await list());
        for (const id of OTHERS) expect(text).not.toContain(id);
    });

    it('sends what the page shows, and this reader\'s own read mark, which the page\'s check reads', async () => {
        const body = await list();
        expect(body.success).toBe(true);
        expect(body.unread).toBe(1);
        expect(body.notifications.map((n) => Object.keys(n).sort())).toEqual([
            ['_id', 'createdAt', 'from', 'message', 'read', 'readBy', 'title', 'type'],
            ['_id', 'createdAt', 'from', 'message', 'read', 'readBy', 'title', 'type']
        ]);
        const [read, unread] = body.notifications;
        expect(read).toMatchObject({ _id: 'n1', read: true, readBy: ['coord:Web Development'] });
        expect(unread).toMatchObject({ _id: 'n2', read: false, readBy: [] });
        // coordinator-dashboard.html: const isUnread = !n.readBy.includes(readerId)
        const readerId = 'coord:' + 'Web Development';
        expect(body.notifications.map((n) => !n.readBy.includes(readerId))).toEqual([false, true]);
    });
});

/* ── POST /api/notifications/read-all (routes/notificationFeed.js) ──────── */

const mockRows = [];

/** Enough of Mongo's matching for the filters these routes build. */
function mockMatches(doc, filter) {
    return Object.entries(filter).every(([k, v]) => {
        if (k === '$or') return v.some((f) => mockMatches(doc, f));
        if (k === '$and') return v.every((f) => mockMatches(doc, f));
        if (k === 'readBy' && v && typeof v === 'object' && '$ne' in v) return !(doc.readBy || []).includes(v.$ne);
        return doc[k] === v;
    });
}

jest.mock('../../models/Notification', () => ({
    find: (f) => {
        const hits = mockRows.filter((d) => mockMatches(d, f));
        const o = { lean: () => o, sort: () => o, limit: () => o, then: (ok, bad) => Promise.resolve(hits).then(ok, bad) };
        return o;
    },
    updateMany: async (f, update) => {
        let n = 0;
        for (const d of mockRows) {
            if (mockMatches(d, f)) { d.readBy.push(update.$addToSet.readBy); n++; }
        }
        return { modifiedCount: n };
    }
}));
jest.mock('../../models/EcosystemNotification', () => ({ updateMany: async () => ({}), find: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) }));
jest.mock('../../models/Message', () => ({ distinct: async () => [] }));
jest.mock('../../models/ChatRead', () => ({ markRead: async () => ({}), mapFor: async () => ({}) }));
jest.mock('../../models/Student', () => ({
    findOne: () => { const o = { select: () => o, lean: async () => ({ domain: 'Web Development' }) }; return o; }
}));

describe('mark all read', () => {
    const feed = require('../../routes/notificationFeed');
    const as = (session) => {
        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => { req.session = session; next(); });
        app.use('/api/notifications', feed);
        return request(app);
    };
    const row = (id, over) => ({ _id: id, title: id, message: id, targetType: 'all', targetDomain: '', targetEmployeeId: '', targetUsername: '', readBy: [], ...over });

    beforeEach(() => {
        mockRows.length = 0;
        mockRows.push(
            row('everyone'),
            row('my-own', { targetType: 'student', targetEmployeeId: 'TEN/WEB/1' }),
            row('someone-elses', { targetType: 'student', targetEmployeeId: 'TEN/WEB/7' }),
            row('my-domain', { targetType: 'domain', targetDomain: 'Web Development' }),
            row('other-domain', { targetType: 'domain', targetDomain: 'Python Development' }),
            row('python-coordinator', { targetType: 'coordinator-domain', targetDomain: 'Python Development' })
        );
    });
    const stamped = (id) => mockRows.filter((r) => r.readBy.includes(id)).map((r) => r._id);

    it('HR marks what HR sees, not every student\'s and coordinator\'s notices', async () => {
        await as({ hr: { username: 'hrdirector', email: 'hr.director@ten.com' } }).post('/api/notifications/read-all').expect(200);
        expect(stamped('hr.director@ten.com')).toEqual(['everyone']);
    });

    it('a student marks their own, their domain\'s and everyone\'s', async () => {
        await as({ student: { employeeId: 'TEN/WEB/1', domain: 'Web Development' } }).post('/api/notifications/read-all').expect(200);
        expect(stamped('TEN/WEB/1')).toEqual(['everyone', 'my-own', 'my-domain']);
    });

    it('a coordinator marks their domain\'s, not another domain\'s', async () => {
        await as({ coordinator: { username: 'py_lead', email: 'py@ten.test', domain: 'Python Development' } })
            .post('/api/notifications/read-all').expect(200);
        expect(stamped('py@ten.test')).toEqual(['everyone', 'python-coordinator']);
    });

    it('marks exactly what the feed lists', async () => {
        const app = as({ student: { employeeId: 'TEN/WEB/1', domain: 'Web Development' } });
        const listed = (await app.get('/api/notifications/feed').expect(200)).body.items.map((i) => i.id).sort();
        await app.post('/api/notifications/read-all').expect(200);
        expect(stamped('TEN/WEB/1').sort()).toEqual(listed);
    });
});

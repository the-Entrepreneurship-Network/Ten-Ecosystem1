'use strict';

/**
 * Signing out ends this browser's push notifications for the account, and the
 * next account to sign in on the browser takes them over.
 *
 * A browser's push subscription stayed bound to whoever turned notifications
 * on. POST /logout only destroyed the session, several sign-out buttons only
 * cleared the tab, and push-client.js posted a subscription only when the
 * browser had none, so the next account never took the endpoint over. The
 * server kept sending the signed-out account's message previews and personal
 * notices to that browser.
 *
 * Now the session that binds an endpoint records it (routes/push.js), every
 * sign-out releases what its session bound (POST /logout, the admin console's
 * sign-out), every sign-out button releases the browser's subscription first,
 * and push-client.js binds an existing subscription to the account signed in
 * now.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const request = require('supertest');

const mockDeleted = [];
const mockSaved = [];
const mockDb = { fail: false };

jest.mock('../../models/PushSubscription', () => ({
    deleteMany: async (f) => {
        if (mockDb.fail) throw new Error('database is down');
        mockDeleted.push(f);
        return { deletedCount: (f.$or || []).length };
    }
}));
jest.mock('../../services/pushService', () => ({
    isEnabled: () => true,
    getPublicKey: () => 'BPublicKey',
    saveSubscription: async (...args) => { mockSaved.push(args); },
    removeSubscription: async () => 1,
    sendToUser: async () => ({ sent: 0, removed: 0, failed: 0 })
}));
// What the admin console's router needs to load (as adminStudentSecrets.test.js).
jest.mock('../../models/AuditLog', () => ({ create: async (e) => e }));
jest.mock('../../services/studentPropagation', () => ({ propagateStudentChange: async () => ({}) }));
jest.mock('node-cron', () => ({ schedule: () => ({ stop() {} }) }));

const bindings = require('../../services/pushBindings');

beforeEach(() => {
    mockDeleted.length = 0;
    mockSaved.length = 0;
    mockDb.fail = false;
});

const A = { student: { employeeId: 'TEN/WEB/1', domain: 'Web Development' } };
const B = { student: { employeeId: 'TEN/WEB/2', domain: 'Web Development' } };
const SUB = { endpoint: 'https://push.example/shared-browser', keys: { p256dh: 'k', auth: 'a' } };

describe('the session records what it binds (routes/push.js)', () => {
    function browser(session) {
        const state = { session };
        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => { req.session = state.session; req.sessionID = 'sid-1'; next(); });
        app.use('/api/push', require('../../routes/push'));
        return { state, agent: request(app) };
    }

    it('tells a signed-out page there is nothing to bind', async () => {
        const { agent } = browser({});
        const res = await agent.get('/api/push/config').expect(200);
        expect(res.body).toMatchObject({ enabled: true, signedIn: false, bound: false });
        expect(res.headers['cache-control']).toBe('no-store');
    });

    it('binds this browser to the account signed in now, and says so after', async () => {
        const { state, agent } = browser({ ...A });
        expect((await agent.get('/api/push/config')).body).toMatchObject({ signedIn: true, bound: false });
        await agent.post('/api/push/subscribe').send({ subscription: SUB }).expect(200);
        expect(mockSaved).toEqual([['TEN/WEB/1', 'student', SUB, undefined]]);
        expect(state.session.pushBindings).toEqual([{ endpoint: SUB.endpoint, userId: 'TEN/WEB/1', role: 'student' }]);
        expect((await agent.get('/api/push/config')).body.bound).toBe(true);
    });

    it('a binding made by the account before is not the next account\'s', async () => {
        // A never signed out; B signed in on the same browser (the session's
        // data survives sign-in) and has not bound the endpoint yet.
        const { state, agent } = browser({ ...B, pushBindings: [{ endpoint: SUB.endpoint, userId: 'TEN/WEB/1', role: 'student' }] });
        expect((await agent.get('/api/push/config')).body.bound).toBe(false);
        await agent.post('/api/push/subscribe').send({ subscription: SUB }).expect(200);
        expect(state.session.pushBindings).toEqual([{ endpoint: SUB.endpoint, userId: 'TEN/WEB/2', role: 'student' }]);
    });

    it('turning notifications off forgets the binding', async () => {
        const { state, agent } = browser({ ...A, pushBindings: [{ endpoint: SUB.endpoint, userId: 'TEN/WEB/1', role: 'student' }] });
        await agent.post('/api/push/unsubscribe').send({ endpoint: SUB.endpoint }).expect(200);
        expect(state.session.pushBindings).toEqual([]);
    });
});

describe('releasing what a session bound (services/pushBindings.js)', () => {
    const session = () => ({
        pushBindings: [
            { endpoint: 'https://push.example/1', userId: 'tenadmin', role: 'admin' },
            { endpoint: 'https://push.example/2', userId: 'TEN/WEB/1', role: 'student' }
        ]
    });

    it('removes each endpoint only while it is still bound to the account that bound it', async () => {
        expect(await bindings.releaseSessionBindings(session())).toBe(2);
        expect(mockDeleted).toEqual([{ $or: [
            { endpoint: 'https://push.example/1', userId: 'tenadmin' },
            { endpoint: 'https://push.example/2', userId: 'TEN/WEB/1' }
        ] }]);
    });

    it('can release one identity\'s and keep the rest', async () => {
        const s = session();
        await bindings.releaseSessionBindings(s, (b) => b.role === 'admin');
        expect(mockDeleted).toEqual([{ $or: [{ endpoint: 'https://push.example/1', userId: 'tenadmin' }] }]);
        expect(s.pushBindings).toEqual([{ endpoint: 'https://push.example/2', userId: 'TEN/WEB/1', role: 'student' }]);
    });

    it('never throws, and does nothing for a session that bound nothing', async () => {
        mockDb.fail = true;
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        await expect(bindings.releaseSessionBindings(session())).resolves.toBe(0);
        await expect(bindings.releaseSessionBindings({})).resolves.toBe(0);
        await expect(bindings.releaseSessionBindings(undefined)).resolves.toBe(0);
        console.warn.mockRestore();
    });
});

describe('POST /logout', () => {
    // The handler lives inline in server.js; lift it out and run it.
    const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
    const HEAD = 'app.post("/logout", ';
    const at = SERVER.indexOf(HEAD);
    const src = SERVER.slice(at + HEAD.length, SERVER.indexOf('\n});', at) + 2);

    async function signOut(session) {
        const order = [];
        const endSessionStreams = jest.fn(() => order.push('streams'));
        // eslint-disable-next-line no-new-func
        const handler = new Function('endSessionStreams', 'require', `"use strict"; return (${src});`)(
            endSessionStreams,
            (m) => (m === './services/pushBindings' ? bindings : require(path.join(__dirname, '../..', m)))
        );
        const req = { session, sessionID: 'sid-9' };
        session.destroy = (cb) => { order.push('destroy'); cb(); };
        const res = { cleared: null, body: null };
        await new Promise((done) => {
            res.clearCookie = (n) => { res.cleared = n; };
            res.json = (b) => { res.body = b; done(); return res; };
            const ran = handler(req, res);
            if (ran && ran.catch) ran.catch(done);
        });
        return { res, order, endSessionStreams };
    }

    it('releases the browser this session bound, and its live streams, then ends the session', async () => {
        const session = { ...A, pushBindings: [{ endpoint: SUB.endpoint, userId: 'TEN/WEB/1', role: 'student' }] };
        const { res, order, endSessionStreams } = await signOut(session);
        expect(mockDeleted).toEqual([{ $or: [{ endpoint: SUB.endpoint, userId: 'TEN/WEB/1' }] }]);
        expect(endSessionStreams).toHaveBeenCalledWith('sid-9');
        expect(order).toEqual(['streams', 'destroy']);
        expect(res.cleared).toBe('ten.sid');
        expect(res.body).toEqual({ success: true });
    });

    it('still signs out when the release cannot reach the database', async () => {
        mockDb.fail = true;
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { res } = await signOut({ ...A, pushBindings: [{ endpoint: SUB.endpoint, userId: 'TEN/WEB/1', role: 'student' }] });
        expect(warn).toHaveBeenCalledWith('[push] could not release a signed-out browser:', 'database is down');
        expect(res.body).toEqual({ success: true });
        warn.mockRestore();
    });
});

describe('the admin console\'s sign-out', () => {
    it('releases the endpoints bound to the admin, and keeps another identity\'s', async () => {
        const session = {
            adminUser: { username: 'tenadmin', lastActivity: Date.now() },
            pushBindings: [
                { endpoint: 'https://push.example/1', userId: 'tenadmin', role: 'admin' },
                { endpoint: 'https://push.example/2', userId: 'TEN/WEB/1', role: 'student' }
            ]
        };
        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => { req.session = session; next(); });
        app.use('/api/admin-internal', require('../../routes/adminPortal'));
        await request(app).post('/api/admin-internal/logout').expect(200);
        expect(mockDeleted).toEqual([{ $or: [{ endpoint: 'https://push.example/1', userId: 'tenadmin' }] }]);
        expect(session.adminUser).toBeNull();
        expect(session.pushBindings).toEqual([{ endpoint: 'https://push.example/2', userId: 'TEN/WEB/1', role: 'student' }]);
    });
});

describe('push-client.js binds the browser to whoever is signed in now', () => {
    const SRC = fs.readFileSync(path.join(__dirname, '../../public/push-client.js'), 'utf8');

    /** Run the client on a page load, with stand-ins for the browser. */
    async function pageLoad({ permission = 'granted', config, existing = null }) {
        const posted = [];
        const subscribed = [];
        let current = existing;
        const reg = {
            pushManager: {
                getSubscription: async () => current,
                subscribe: async () => { current = { endpoint: 'https://push.example/new' }; subscribed.push(current); return current; }
            }
        };
        const navigator = { serviceWorker: { register: async () => reg, ready: Promise.resolve(reg) } };
        const Notification = { permission, requestPermission: async () => permission };
        const window = { PushManager: function PushManager() {}, Notification, atob: (s) => Buffer.from(s, 'base64').toString('binary') };
        const fetch = async (url, opts) => {
            if (url === '/api/push/config') return { json: async () => ({ success: true, enabled: true, publicKey: 'BPublicKey', ...config }) };
            if (url === '/api/push/subscribe') {
                posted.push(JSON.parse(opts.body).subscription.endpoint);
                return { json: async () => ({ success: true }) };
            }
            throw new Error('unexpected ' + url);
        };
        vm.runInNewContext(SRC, { window, navigator, Notification, fetch, console, Promise, JSON, Uint8Array });
        for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
        return { posted, subscribed };
    }

    const OLD = { endpoint: 'https://push.example/shared-browser' };

    it('posts the subscription the browser kept until this session has bound it, then stops', async () => {
        // Kept from whoever used the browser before: posted under this session.
        expect(await pageLoad({ config: { signedIn: true, bound: false }, existing: OLD })).toEqual({ posted: [OLD.endpoint], subscribed: [] });
        // Bound already: nothing more to send on each page.
        expect(await pageLoad({ config: { signedIn: true, bound: true }, existing: OLD })).toEqual({ posted: [], subscribed: [] });
    });

    it('signed out, neither subscribes nor posts; signed in, a dropped one is made again without asking', async () => {
        expect(await pageLoad({ config: { signedIn: false, bound: false }, existing: OLD })).toEqual({ posted: [], subscribed: [] });
        expect(await pageLoad({ config: { signedIn: false, bound: false }, existing: null })).toEqual({ posted: [], subscribed: [] });
        const again = await pageLoad({ config: { signedIn: true, bound: true }, existing: null });
        expect(again.subscribed).toHaveLength(1);
        expect(again.posted).toEqual(['https://push.example/new']);
        // Never allowed on this browser: nothing, whatever the session.
        expect(await pageLoad({ permission: 'default', config: { signedIn: true, bound: false }, existing: OLD })).toEqual({ posted: [], subscribed: [] });
    });
});

describe('every sign-out button releases the browser\'s notifications and ends the session', () => {
    const read = (f) => fs.readFileSync(path.join(__dirname, '../../public', f), 'utf8');
    const SIGNOUT = /\(window\.TenPush \? TenPush\.signOut\(\) : fetch\(["']\/logout["']/;
    const fn = (src, head) => src.slice(src.indexOf(head), src.indexOf('\n    }\n', src.indexOf(head)));

    it.each(['contractor-dashboard.html', 'investor-dashboard.html', 'mentor-dashboard.html'])('%s', (page) => {
        const logout = fn(read(page), 'function logout() {');
        expect(logout).toMatch(SIGNOUT);
        expect(logout).toMatch(/\.then\(function \(\) \{ window\.location\.href = 'login\.html'; \}\)/);
    });

    it('founder-os.html', () => {
        const src = read('founder-os.html');
        expect(src.slice(src.indexOf("getElementById('signOut')"), src.indexOf("getElementById('signOut')") + 400)).toMatch(SIGNOUT);
    });

    it('v2-tasks.html', () => {
        const src = read('v2-tasks.html');
        const logout = src.slice(src.indexOf('function tenV2Logout() {'), src.indexOf('// FEATURE 2 — Auto-login'));
        expect(logout).toMatch(SIGNOUT);
        expect(logout).not.toMatch(/\n\s*window\.location\.href = 'login\.html';\n/);
    });
});

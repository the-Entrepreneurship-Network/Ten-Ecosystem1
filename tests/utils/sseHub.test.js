'use strict';

/**
 * Live event streams are bounded (utils/sseHub.js).
 *
 * Streams were kept with no bound at all: no cap per person or in total, no
 * heartbeat, nothing to notice a dead connection, an entry dropped only when
 * its socket closed. Any signed-in session, a self-registered student's
 * included, could hold as many as it liked. Every SSE route now opens its
 * stream through the hub, which caps streams per person (closing their oldest)
 * and in total, sends a heartbeat, lets dead connections go and ends a stream
 * after a while; the browser's EventSource reconnects by itself.
 */

const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const http = require('http');

const hubs = [];
function freshHub(limits = {}) {
    let hub;
    jest.isolateModules(() => { hub = require('../../utils/sseHub'); });
    Object.assign(hub.LIMITS, limits);
    hubs.push(hub);
    return hub;
}
afterEach(() => {
    // Let every stream go, which also stops each hub's heartbeat timer.
    for (const hub of hubs.splice(0)) {
        for (const arr of Array.from(hub.sseClients.values())) for (const c of arr.slice()) c.res.emit('close');
    }
    jest.restoreAllMocks();
});

function fakeRes() {
    const res = new EventEmitter();
    res.headers = {};
    res.chunks = [];
    res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
    res.flushHeaders = () => { res.flushed = true; };
    res.write = (c) => { res.chunks.push(String(c)); return true; };
    res.end = (c) => {
        if (c) res.chunks.push(String(c));
        res.writableEnded = true;
        res.emit('close');
    };
    return res;
}
function fakeReq(session, sid = 'sid-1') {
    const req = new EventEmitter();
    req.session = session;
    req.sessionID = sid;
    return req;
}

const STUDENT = (id) => ({ student: { employeeId: id, domain: 'Web Development' } });
const HR = { hr: { username: 'hr1', email: 'hr1@ten.test' } };

function open(hub, session, key, meta, sid) {
    const req = fakeReq(session, sid);
    const res = fakeRes();
    const stream = hub.openSSEStream(req, res, key, meta || {});
    return { req, res, stream };
}

describe('a stream', () => {
    it('is an event stream the compression middleware and nginx leave alone', () => {
        const hub = freshHub();
        const { res } = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        expect(res.headers['content-type']).toBe('text/event-stream');
        expect(res.headers['cache-control']).toMatch(/no-transform/);
        expect(res.headers['x-accel-buffering']).toBe('no');
        expect(res.flushed).toBe(true);
        expect(res.chunks[0]).toBe('data: connected\n\n');
        expect(hub.sseClients.get('student:TEN/WEB/1')).toHaveLength(1);
    });

    it('keeps what the fan-outs read, and they still reach it', () => {
        const hub = freshHub();
        const { res } = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1', { domain: 'Web Development' });
        expect(hub.sseClients.get('student:TEN/WEB/1')[0]).toMatchObject({ res, domain: 'Web Development' });
        hub.broadcastToDomain('Web Development', { title: 'Class moved' });
        expect(res.chunks.pop()).toContain('"Class moved"');
    });

    it('goes when the browser closes it', () => {
        const hub = freshHub();
        const { req } = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        req.emit('close');
        expect(hub.sseClients.has('student:TEN/WEB/1')).toBe(false);
        expect(hub._openCount()).toBe(0);
    });
});

describe('one person holds a few at most', () => {
    it('a new stream past the allowance closes that person\'s oldest', () => {
        const hub = freshHub({ perPerson: 3 });
        const streams = [1, 2, 3, 4].map(() => open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1'));
        expect(streams[0].res.writableEnded).toBe(true);
        // Asked to wait before reconnecting, so two tabs do not keep swapping.
        expect(streams[0].res.chunks).toContain('retry: 30000\n\n');
        expect(streams.slice(1).every((s) => !s.res.writableEnded)).toBe(true);
        expect(hub.sseClients.get('student:TEN/WEB/1')).toHaveLength(3);
        expect(hub._openCount()).toBe(3);
    });

    it('counts a person\'s streams on every key together', () => {
        // HR may listen to any domain; that is still one person.
        const hub = freshHub({ perPerson: 3 });
        const streams = ['A', 'B', 'C', 'D'].map((d) => open(hub, HR, `coord:${d}`, { domain: d }));
        expect(streams[0].res.writableEnded).toBe(true);
        expect(hub._openCount()).toBe(3);
    });

    it('leaves everybody else\'s alone', () => {
        const hub = freshHub({ perPerson: 2 });
        const mine = [1, 2, 3].map(() => open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1'));
        const theirs = open(hub, STUDENT('TEN/WEB/2'), 'student:TEN/WEB/2');
        expect(theirs.res.writableEnded).toBeFalsy();
        expect(mine.filter((s) => s.res.writableEnded)).toHaveLength(1);
        expect(hub._openCount()).toBe(3);
    });

    it('a coordinator\'s usual tabs stay inside the default allowance', () => {
        // Two streams per coordinator tab (notice-events and coord-events).
        const hub = freshHub();
        const COORD = { coordinator: { username: 'web_lead', domain: 'Web Development' } };
        const streams = Array.from({ length: 8 }, () => open(hub, COORD, 'coord:Web Development'));
        expect(streams.every((s) => !s.res.writableEnded)).toBe(true);
    });
});

describe('the server holds a limited number in all', () => {
    it('past the limit, a newcomer is asked to come back, and nothing is held for it', () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const hub = freshHub({ perPerson: 3, total: 5 });
        [1, 2, 3].forEach(() => open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1'));
        [1, 2].forEach(() => open(hub, STUDENT('TEN/WEB/2'), 'student:TEN/WEB/2'));
        const late = open(hub, STUDENT('TEN/WEB/3'), 'student:TEN/WEB/3');
        expect(late.stream).toBeNull();
        expect(late.res.writableEnded).toBe(true);
        // A 200 stream naming a retry time: EventSource tries again by itself
        // (it gives up for good on a 503).
        expect(late.res.headers['content-type']).toBe('text/event-stream');
        expect(late.res.chunks).toEqual(['retry: 60000\n\n']);
        expect(hub.sseClients.has('student:TEN/WEB/3')).toBe(false);
        expect(hub._openCount()).toBe(5);
    });

    it('someone at their own allowance still gets in, in place of their oldest', () => {
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const hub = freshHub({ perPerson: 3, total: 5 });
        const mine = [1, 2, 3].map(() => open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1'));
        [1, 2].forEach(() => open(hub, STUDENT('TEN/WEB/2'), 'student:TEN/WEB/2'));
        const again = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        expect(again.stream).not.toBeNull();
        expect(mine[0].res.writableEnded).toBe(true);
        expect(hub._openCount()).toBe(5);
    });

    it('stays under half the process\'s open-file limit, so streams cannot take every socket', () => {
        const hub = freshHub();
        const limits = (soft) => `Limit                     Soft Limit           Hard Limit           Units\nMax open files            ${soft}                 1048576              files\n`;
        expect(hub._fdBudget(() => limits(1024))).toBe(512);
        expect(hub._fdBudget(() => limits('unlimited'))).toBe(Infinity);
        expect(hub._fdBudget(() => { throw new Error('not Linux'); })).toBe(Infinity);
        expect(hub.LIMITS.total).toBe(Math.min(2000, hub._fdBudget()));
    });

    it('dead connections are let go first to make room', () => {
        const hub = freshHub({ perPerson: 3, total: 2 });
        const a = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        open(hub, STUDENT('TEN/WEB/2'), 'student:TEN/WEB/2');
        a.res.destroyed = true;                 // gone without a close event
        const c = open(hub, STUDENT('TEN/WEB/3'), 'student:TEN/WEB/3');
        expect(c.stream).not.toBeNull();
        expect(hub._openCount()).toBe(2);
    });
});

describe('every heartbeat', () => {
    it('pings each live stream', () => {
        const hub = freshHub();
        const a = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        const b = open(hub, { coordinator: { username: 'web_lead', domain: 'Web Development' } }, 'coord:Web Development');
        hub._sweep();
        expect(a.res.chunks.pop()).toBe(': ping\n\n');
        expect(b.res.chunks.pop()).toBe(': ping\n\n');
    });

    it('lets go of a connection that has died', () => {
        const hub = freshHub();
        const a = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        const b = open(hub, STUDENT('TEN/WEB/2'), 'student:TEN/WEB/2');
        a.res.socket = { destroyed: true };
        hub._sweep();
        expect(hub.sseClients.has('student:TEN/WEB/1')).toBe(false);
        expect(a.res.chunks).not.toContain(': ping\n\n');
        expect(b.res.chunks.pop()).toBe(': ping\n\n');
        expect(hub._openCount()).toBe(1);
    });

    it('ends a stream past its age, and the browser reconnects through the sign-in check', () => {
        const hub = freshHub({ maxAgeMs: 1000 });
        const t0 = Date.now();
        jest.spyOn(Date, 'now').mockReturnValue(t0);
        const a = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1');
        Date.now.mockReturnValue(t0 + 999);
        hub._sweep();
        expect(a.res.writableEnded).toBeFalsy();
        Date.now.mockReturnValue(t0 + 1501);  // past the age, whatever its spread
        hub._sweep();
        expect(a.res.writableEnded).toBe(true);
        expect(a.res.chunks).not.toContain('retry: 30000\n\n');
        expect(hub._openCount()).toBe(0);
    });
});

describe('signing out', () => {
    it('ends the streams that session opened, and no others', () => {
        const hub = freshHub();
        const mine = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1', {}, 'sid-out');
        const otherTab = open(hub, STUDENT('TEN/WEB/1'), 'student:TEN/WEB/1', {}, 'sid-out');
        const someoneElse = open(hub, STUDENT('TEN/WEB/2'), 'student:TEN/WEB/2', {}, 'sid-other');
        expect(hub.endSessionStreams('sid-out')).toBe(2);
        expect(mine.res.writableEnded && otherTab.res.writableEnded).toBe(true);
        expect(someoneElse.res.writableEnded).toBeFalsy();
        expect(hub.endSessionStreams('')).toBe(0);
    });
});

describe('through the real compression middleware', () => {
    it('events reach a browser that accepts gzip, uncompressed, at once', async () => {
        const express = require('express');
        const compression = require('compression');
        const hub = freshHub();
        const app = express();
        app.use(compression({ level: 6, threshold: 1024 }));
        app.use((req, _res, next) => { req.session = STUDENT('TEN/WEB/1'); next(); });
        app.get('/student-events/:id', (req, res) => { hub.openSSEStream(req, res, 'student:TEN/WEB/1', {}); });
        const server = app.listen(0);
        let timer;
        try {
            const { headers, first } = await new Promise((resolve, reject) => {
                timer = setTimeout(() => reject(new Error('no event arrived')), 3000);
                const r = http.get({ port: server.address().port, path: '/student-events/x', headers: { 'Accept-Encoding': 'gzip' } }, (resp) => {
                    resp.once('data', (chunk) => { resolve({ headers: resp.headers, first: chunk.toString() }); r.destroy(); });
                });
                r.on('error', reject);
            });
            expect(headers['content-encoding']).toBeUndefined();
            expect(first).toBe('data: connected\n\n');
        } finally {
            clearTimeout(timer);
            server.closeAllConnections();
            await new Promise((done) => server.close(done));
        }
    });
});

describe('server.js', () => {
    const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
    const route = (head) => SERVER.slice(SERVER.indexOf(head), SERVER.indexOf('\n});', SERVER.indexOf(head)));

    it.each([
        ['app.get("/student-events/:employeeId",', 'openSSEStream(req, res, `student:${employeeId}`'],
        ['app.get("/coord-events/:domain",', 'openSSEStream(req, res, `coord:${domain}`'],
        ['app.get("/notice-events/:domain", requireStaffForDomain(paramDomain),', 'openSSEStream(req, res, `coord:${domain}`']
    ])('%s opens its stream through the hub', (head, call) => {
        expect(route(head)).toContain(call);
    });

    it('opens no event stream of its own', () => {
        expect(SERVER).not.toContain('text/event-stream');
        expect(SERVER).not.toMatch(/\baddSSEClient\(/);
    });
});

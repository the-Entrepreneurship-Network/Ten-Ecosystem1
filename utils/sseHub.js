'use strict';

/**
 * Server-Sent Events hub — the live notification channel.
 *
 * The client registry used to be a module-scoped Map inside server.js, so only
 * server.js could push. routes/adminPortal.js therefore wrote Notification rows
 * for a broadcast and never pushed them: an admin announcement did not appear
 * until the student happened to poll. Extracting the hub lets any route push.
 *
 * Keys:
 *   student:<employeeId>   one student's stream
 *   coord:<domain>         the coordinator of a domain
 *   hr:all                 all HR
 *
 * Every stream is opened here (openSSEStream), so every SSE route gets the same
 * bounds. Streams used to be kept with no bound at all: no cap per person or in
 * total, no heartbeat, nothing to notice a dead connection, and an entry left
 * only when its socket closed. Any signed-in session could hold as many as it
 * liked, each a socket and memory in the one process that serves every portal.
 *
 *   - One person holds at most LIMITS.perPerson streams. A new one closes their
 *     oldest, the likeliest to be a closed tab or a connection that died.
 *   - The server holds at most LIMITS.total (2000, or half the process's
 *     open-file limit when that is lower). Past that, a new stream is asked to
 *     come back in a minute, which EventSource does by itself.
 *   SSE_MAX_STREAMS_PER_USER and SSE_MAX_STREAMS override the two caps.
 *   - A heartbeat every 25 s keeps proxies from dropping a quiet stream and
 *     finds connections that have gone.
 *   - A stream ends after a quarter of an hour or so, and the browser reconnects
 *     through the route's sign-in check again.
 *
 * Normal use stays well inside these: the coordinator dashboard opens two
 * streams per tab, the student dashboard one, and a reconnect replaces a stream.
 */

const chatIdentity = require('../services/chatIdentity');

/** A positive whole number from the environment, or the default. */
function limitFromEnv(name, fallback) {
    const n = parseInt(process.env[name], 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Half the process's open-file limit, so streams can never take the sockets
 * the rest of the server needs (Infinity where the limit cannot be read).
 */
function fdBudget(read = () => require('fs').readFileSync('/proc/self/limits', 'utf8')) {
    try {
        const line = read().split('\n').find((l) => l.startsWith('Max open files'));
        const soft = line ? parseInt(line.slice('Max open files'.length).trim(), 10) : NaN;
        return Number.isFinite(soft) && soft > 0 ? Math.floor(soft / 2) : Infinity;
    } catch (_) {
        return Infinity;
    }
}

const LIMITS = {
    perPerson: limitFromEnv('SSE_MAX_STREAMS_PER_USER', 10),
    total: limitFromEnv('SSE_MAX_STREAMS', Math.min(2000, fdBudget())),
    heartbeatMs: 25 * 1000,
    maxAgeMs: 15 * 60 * 1000
};

const sseClients = new Map();   // key -> [stream]
const byPerson = new Map();     // who holds them -> [stream], oldest first
let open = 0;
let sweeper = null;
let fullWarnedAt = 0;

/** Who holds a stream: the signed-in identity, so one person's tabs share one allowance. */
function principalOf(req, key) {
    const me = chatIdentity.identityFromSession(req && req.session);
    return me && me.id ? `${me.role}:${String(me.id).toLowerCase()}` : `key:${key}`;
}

function addSSEClient(key, res, meta = {}, principal = `key:${key}`) {
    const stream = {
        ...meta,
        res,
        key,
        principal,
        // Spread out, so streams opened together (say, after a restart) do not
        // all reconnect in the same second.
        expiresAt: Date.now() + Math.round(LIMITS.maxAgeMs * (1 + Math.random() / 2))
    };
    if (!sseClients.has(key)) sseClients.set(key, []);
    sseClients.get(key).push(stream);
    if (!byPerson.has(principal)) byPerson.set(principal, []);
    const theirs = byPerson.get(principal);
    theirs.push(stream);
    open++;
    // Over their allowance: their oldest goes, and waits a little before retrying.
    while (theirs.length > LIMITS.perPerson) endStream(theirs[0], 30 * 1000);
    startSweeper();
    return stream;
}

function removeSSEClient(key, res) {
    const arr = sseClients.get(key) || [];
    const idx = arr.findIndex((c) => c.res === res);
    if (idx === -1) return;
    const [stream] = arr.splice(idx, 1);
    if (arr.length === 0) sseClients.delete(key);
    const theirs = byPerson.get(stream.principal) || [];
    const at = theirs.indexOf(stream);
    if (at !== -1) theirs.splice(at, 1);
    if (theirs.length === 0) byPerson.delete(stream.principal);
    open--;
    if (open === 0) stopSweeper();
}

/** End a stream. The browser's EventSource reconnects by itself, after `retryMs` when given. */
function endStream(stream, retryMs) {
    removeSSEClient(stream.key, stream.res);
    try {
        if (retryMs) stream.res.write(`retry: ${retryMs}\n\n`);
        stream.res.end();
    } catch (_) {}
}

function isGone(res) {
    return !!(res.writableEnded || res.destroyed || (res.socket && res.socket.destroyed));
}

/** Each heartbeat: let dead connections go, end streams past their age, ping the rest. */
function sweep() {
    const now = Date.now();
    for (const arr of Array.from(sseClients.values())) {
        for (const c of arr.slice()) {
            if (isGone(c.res)) removeSSEClient(c.key, c.res);
            else if (now >= c.expiresAt) endStream(c);
            else {
                try { c.res.write(': ping\n\n'); } catch (_) { removeSSEClient(c.key, c.res); }
            }
        }
    }
}

function startSweeper() {
    if (sweeper) return;
    sweeper = setInterval(sweep, LIMITS.heartbeatMs);
    if (typeof sweeper.unref === 'function') sweeper.unref();
}

function stopSweeper() {
    if (!sweeper) return;
    clearInterval(sweeper);
    sweeper = null;
}

function startEventStream(res) {
    res.setHeader('Content-Type', 'text/event-stream');
    // no-transform keeps the app's compression() off this response. It held
    // every event in a gzip window that a stream never fills, so nothing reached
    // the browser, and each such stream cost about 200 kB.
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    // nginx buffers a proxied response by default, which holds events the same way.
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
}

/**
 * Open an event stream for this request and register it under `key`.
 *
 * The route decides who may listen to `key`. This decides how many streams one
 * person, and everyone together, may hold, and keeps each one healthy.
 *
 * @returns {object|null} the registered stream, or null when the server is full
 */
function openSSEStream(req, res, key, meta = {}) {
    const principal = principalOf(req, key);
    const theirs = byPerson.get(principal) || [];
    // A person at their own allowance replaces their oldest stream, so they add
    // nothing to the total; anyone else needs room.
    if (open >= LIMITS.total && theirs.length < LIMITS.perPerson) {
        for (const arr of Array.from(sseClients.values())) {
            for (const c of arr.slice()) if (isGone(c.res)) removeSSEClient(c.key, c.res);
        }
        if (open >= LIMITS.total) {
            if (Date.now() - fullWarnedAt > 60 * 1000) {
                fullWarnedAt = Date.now();
                console.warn(`[sse] ${open} live streams, the limit: new ones are asked to retry in a minute`);
            }
            // Not a 503: EventSource gives up for good on any status but 200. An
            // empty stream that names a retry time brings it back by itself.
            startEventStream(res);
            res.end('retry: 60000\n\n');
            return null;
        }
    }

    startEventStream(res);
    res.write('data: connected\n\n');
    const stream = addSSEClient(key, res, { ...meta, sid: (req && req.sessionID) || '' }, principal);
    const drop = () => removeSSEClient(key, res);
    if (req && typeof req.on === 'function') req.on('close', drop);
    res.on('close', drop);
    res.on('error', drop);
    return stream;
}

/**
 * Sign-out: end the streams this session opened. A tab still open on the
 * account stops receiving its events; its reconnect meets the sign-in check.
 */
function endSessionStreams(sid) {
    if (!sid) return 0;
    let ended = 0;
    for (const arr of Array.from(sseClients.values())) {
        for (const c of arr.slice()) {
            if (c.sid === sid) { endStream(c); ended++; }
        }
    }
    return ended;
}

function sendSSE(res, data) {
    try { res.write(`data: ${JSON.stringify(data)}\n\n`); } catch (_) {}
}

/** Push a notification to one student and/or the coordinator of a domain. */
function broadcastNotification(domain, employeeId, notif) {
    if (employeeId) {
        for (const c of sseClients.get(`student:${employeeId}`) || []) {
            sendSSE(c.res, { event: 'notification', notification: notif });
        }
    }
    if (domain) {
        for (const c of sseClients.get(`coord:${domain}`) || []) {
            sendSSE(c.res, { event: 'notification', notification: notif });
        }
    }
    // SSE only reaches a portal that is open. Push reaches the phone in a
    // pocket, which is where a notification about an approved document or a
    // marked attendance is actually useful.
    pushNotify(employeeId, notif);
}

/**
 * Mirror a notification to the student's registered devices.
 *
 * Failure-safe by construction: a push that cannot be sent must never break the
 * thing that raised the notification, and push may not be configured at all.
 * Required lazily so this module has no hard dependency on the push service.
 */
function pushNotify(employeeId, notif) {
    if (!employeeId || !notif) return;
    try {
        const push = require('../services/pushService');
        if (!push.isEnabled()) return;
        push.sendToUser(employeeId, {
            title: notif.title || 'TEN Portal',
            body: notif.message || '',
            url: '/notifications',
            // Portal notices share a tag so a run of them collapses to one
            // line rather than burying the lock screen.
            tag: 'ten-portal-notice'
        }).catch(() => {});
    } catch (err) { /* push is optional */ }
}

/** Push to every connected client — used for "all" broadcasts. */
function broadcastToAll(notif) {
    for (const arr of sseClients.values()) {
        for (const c of arr) sendSSE(c.res, { event: 'notification', notification: notif });
    }
}

/** Push to every student of one domain, plus that domain's coordinator. */
function broadcastToDomain(domain, notif) {
    for (const [key, arr] of sseClients.entries()) {
        if (key === `coord:${domain}`) {
            for (const c of arr) sendSSE(c.res, { event: 'notification', notification: notif });
            continue;
        }
        if (!key.startsWith('student:')) continue;
        for (const c of arr) {
            if ((c.domain || c.studentDomain) === domain) {
                sendSSE(c.res, { event: 'notification', notification: notif });
            }
        }
    }
}

module.exports = {
    sseClients,
    LIMITS,
    openSSEStream,
    endSessionStreams,
    addSSEClient,
    removeSSEClient,
    sendSSE,
    broadcastNotification,
    broadcastToAll,
    broadcastToDomain,
    _sweep: sweep,
    _openCount: () => open,
    _fdBudget: fdBudget
};

'use strict';

const crypto = require('crypto');

/**
 * True when the request sends the key held in the environment variable `name`
 * as "Authorization: Bearer <key>", which is how an agent's cloud environment
 * adds it. A key that is not set, or is shorter than 24 characters, opens
 * nothing. Compared in constant time.
 */
function sendsKey(req, name) {
    const key = Buffer.from(process.env[name] || '');
    const sent = Buffer.from(String(req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    return key.length >= 24 && sent.length === key.length && crypto.timingSafeEqual(sent, key);
}

module.exports = { sendsKey };

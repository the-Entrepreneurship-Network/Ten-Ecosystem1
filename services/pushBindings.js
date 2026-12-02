'use strict';

/**
 * Which browsers a session bound to its account for push, so that signing out
 * can release them.
 *
 * A browser keeps its push subscription when the account on it signs out, and
 * the subscription row kept that browser bound to the account. The account's
 * direct-message previews and personal notices went on arriving on a machine it
 * had left, and still did after someone else signed in there. Now the session
 * that binds an endpoint (routes/push.js) records it here, every sign-out
 * releases what its session bound, and the next account to sign in on the
 * browser binds the endpoint to themselves (public/push-client.js).
 */

const PushSubscription = require('../models/PushSubscription');

const MAX_BINDINGS = 5;

/** Record on the session that it bound this browser's endpoint to `me`. */
function rememberBinding(session, me, endpoint) {
  if (!session || !me || !me.id || !endpoint) return;
  const others = (Array.isArray(session.pushBindings) ? session.pushBindings : [])
    .filter((b) => b && b.endpoint !== String(endpoint));
  session.pushBindings = others
    .concat({ endpoint: String(endpoint), userId: String(me.id), role: String(me.role || '') })
    .slice(-MAX_BINDINGS);
}

/** Forget an endpoint the browser has given up (Turn off). */
function forgetBinding(session, endpoint) {
  if (!session || !Array.isArray(session.pushBindings)) return;
  session.pushBindings = session.pushBindings.filter((b) => b && b.endpoint !== String(endpoint));
}

/** Has this session bound this browser's endpoint to `me`, the account signed in now? */
function isBoundBy(session, me) {
  return !!(me && me.id && session && Array.isArray(session.pushBindings) &&
    session.pushBindings.some((b) => b && b.userId === String(me.id)));
}

/**
 * Sign-out: release the endpoints this session bound.
 *
 * Only a row still bound to the account that bound it goes; an endpoint another
 * account has taken over since is theirs. Never throws: a sign-out must succeed.
 *
 * @param {object} session
 * @param {(binding: {endpoint, userId, role}) => boolean} [which]  default: all
 * @returns {Promise<number>} rows removed
 */
async function releaseSessionBindings(session, which) {
  const bound = session && Array.isArray(session.pushBindings) ? session.pushBindings.filter(Boolean) : [];
  const going = which ? bound.filter(which) : bound;
  if (!going.length) return 0;
  session.pushBindings = bound.filter((b) => going.indexOf(b) === -1);
  try {
    const res = await PushSubscription.deleteMany({
      $or: going.map((b) => ({ endpoint: String(b.endpoint), userId: String(b.userId) }))
    });
    return (res && res.deletedCount) || 0;
  } catch (err) {
    console.warn('[push] could not release a signed-out browser:', err.message);
    return 0;
  }
}

module.exports = { rememberBinding, forgetBinding, isBoundBy, releaseSessionBindings };

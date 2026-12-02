'use strict';

/**
 * Subscribe and unsubscribe a browser for push notifications.
 *
 * Identity comes from the session, never from the request body: a caller must
 * not be able to register their own device against someone else's account and
 * receive that person's message previews on their lock screen.
 */

const express = require('express');
const router  = express.Router();
const push    = require('../services/pushService');
const bindings = require('../services/pushBindings');
const chatIdentity = require('../services/chatIdentity');

/**
 * Who is calling, from the session alone: the identity chat and the
 * notification feed use (services/chatIdentity.js). Its own copy here had no
 * founder, mentor, investor or contractor, so they could not turn on phone
 * notifications at all. The ids are the ones chat sends its pushes to.
 */
function identityOf(req) {
  const me = chatIdentity.identityFromSession(req.session);
  return me ? { role: me.role, id: me.id } : null;
}

function requireUser(req, res, next) {
  const me = identityOf(req);
  if (!me || !me.id) {
    return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
  }
  req.me = me;
  next();
}

/**
 * GET /api/push/config
 *
 * The public VAPID key and whether push is switched on at all. Public by
 * design: the key is meant to be handed to browsers, and a signed-out visitor
 * asking is harmless. The client uses `enabled` to decide whether to show the
 * "turn on notifications" prompt rather than asking for permission and then
 * failing.
 *
 * `signedIn` and `bound` tell push-client.js whether this browser's existing
 * subscription still has to be bound to the account signed in now: a browser
 * keeps it across sign-outs, so having one says nothing about whose it is.
 */
router.get('/config', (req, res) => {
  const me = identityOf(req);
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    enabled: push.isEnabled(),
    publicKey: push.getPublicKey(),
    signedIn: !!(me && me.id),
    bound: bindings.isBoundBy(req.session, me)
  });
});

/**
 * POST /api/push/subscribe { subscription }
 *
 * Binds this browser's endpoint to the account signed in now (an endpoint
 * another account bound before moves to this one), and records it on the
 * session so that signing out releases it.
 */
router.post('/subscribe', requireUser, async (req, res) => {
  try {
    if (!push.isEnabled()) {
      return res.status(503).json({ success: false, message: 'Push notifications are not configured on this server.' });
    }
    const sub = req.body && req.body.subscription;
    await push.saveSubscription(req.me.id, req.me.role, sub, req.headers['user-agent']);
    bindings.rememberBinding(req.session, req.me, sub.endpoint);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

/** POST /api/push/unsubscribe { endpoint } */
router.post('/unsubscribe', requireUser, async (req, res) => {
  try {
    const endpoint = req.body && req.body.endpoint;
    const removed = await push.removeSubscription(endpoint);
    bindings.forgetBinding(req.session, endpoint);
    res.json({ success: true, removed });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/push/test — send yourself one, to prove the whole chain works.
 *
 * Deliberately restricted to the caller's own devices. A "send a test to
 * anyone" endpoint is a spam cannon with a friendly name.
 */
router.post('/test', requireUser, async (req, res) => {
  try {
    const result = await push.sendToUser(req.me.id, {
      title: 'TEN Portal',
      body: 'Notifications are working on this device.',
      url: '/notifications',
      tag: 'ten-test'
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

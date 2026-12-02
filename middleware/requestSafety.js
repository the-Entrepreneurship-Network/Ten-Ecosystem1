'use strict';

/**
 * Two checks on what arrives from outside.
 *
 * 1. crossSiteGuard: a state-changing request another site sent is handled
 *    without the visitor's session.
 *
 *    The session cookie is SameSite=None in production, so a browser attaches
 *    it to a form another site submits here, and no route checked where a
 *    request came from: a page an HR member or admin merely opened could
 *    approve payments or accounts with their authority. A POST, PUT, PATCH or
 *    DELETE whose Origin (or, without one, Referer) is neither this site nor an
 *    allowed origin now arrives with its cookies removed, so it acts as a
 *    signed-out visitor that cannot be given a cookie: public forms still
 *    work, signed-in actions answer 401, and a sign-in posted from elsewhere
 *    signs nobody in.
 *    A request with no browser evidence at all (a script, a server, a webhook)
 *    is left alone; it has no victim's cookie to borrow.
 *
 * 2. formBody: form posts get the same `$`/`.` key stripping as JSON.
 *
 *    The app-wide sanitizer runs right after express.json(). The routers that
 *    parse form bodies did it later, inside themselves, so `field[$ne]=x`
 *    reached their queries as a Mongo operator; and the one at '/api' parsed
 *    forms for every /api route registered after it.
 */
const express = require('express');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(value) {
  try { return new URL(value).origin; } catch (_) { return null; }
}

/** @param {{ allowedOrigins?: string[] }} opts  origins (beyond this site's own) trusted to send requests */
function crossSiteGuard({ allowedOrigins = [] } = {}) {
  const allowed = new Set(allowedOrigins.map(originOf).filter(Boolean));
  return function crossSite(req, res, next) {
    if (SAFE_METHODS.has(req.method) || !req.headers.cookie) return next();

    const { origin, referer } = req.headers;
    let from;
    if (origin !== undefined) from = origin === 'null' ? null : originOf(origin);
    else if (referer) from = originOf(referer);
    else if (req.headers['sec-fetch-site'] === 'cross-site') from = null;
    else return next();

    if (from) {
      const host = new URL(from).host.toLowerCase();
      const own = [req.headers.host, req.headers['x-forwarded-host']]
        .filter(Boolean).map((h) => String(h).split(',')[0].trim().toLowerCase());
      if (own.includes(host) || allowed.has(from)) return next();
    }
    console.warn(`[security] ${req.method} ${req.originalUrl} from ${origin || referer || 'another site'}: handled without the session`);
    delete req.headers.cookie;
    // ...and it sets none: a sign-in form posted from another site would
    // otherwise swap the visitor's session for the sender's account.
    const setHeader = res.setHeader;
    res.setHeader = function (name, value) {
      return String(name).toLowerCase() === 'set-cookie' ? this : setHeader.call(this, name, value);
    };
    next();
  };
}

/** Remove keys starting with `$` or containing `.`, at any depth. */
function sanitizeKeys(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of Object.keys(obj)) {
    if (k.startsWith('$') || k.indexOf('.') !== -1) delete obj[k];
    else if (obj[k] && typeof obj[k] === 'object') sanitizeKeys(obj[k]);
  }
}

/** express.urlencoded, then the same key stripping as JSON bodies get. */
function formBody(opts = {}) {
  return [express.urlencoded({ extended: true, ...opts }), (req, _res, next) => { sanitizeKeys(req.body); next(); }];
}

module.exports = { crossSiteGuard, sanitizeKeys, formBody };

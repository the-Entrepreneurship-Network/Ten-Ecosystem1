'use strict';

/**
 * A session ends when the account behind it does.
 *
 * HR, coordinator and partner sessions hold a copy of the identity made at
 * sign-in, and every guard only checked that the copy was there. So an HR or
 * coordinator the admin deleted or reset, a coordinator HR replaced, and a
 * partner HR suspended or rejected all kept working for as long as an open tab
 * kept the rolling cookie alive.
 *
 * This re-reads the account behind each staff or partner identity (at most once
 * every 10 seconds per account) and removes an identity whose account is gone,
 * no longer approved, or whose password changed after that sign-in. The guards
 * then answer 401 as for any signed-out visitor. A database error removes
 * nothing: an outage is not a sign-out.
 *
 * Students are checked by verifySingleSession / requireStudentSession in
 * server.js, which read their records already.
 */
const crypto = require('crypto');

const TTL_MS = 10 * 1000;
const PARTNER_ROLES = ['founder', 'mentor', 'investor', 'contractor'];
const cache = new Map();

/** A short fingerprint of a password hash. It changes when the password does. */
function passwordTag(hash) {
  return hash ? crypto.createHash('sha256').update(String(hash)).digest('base64').slice(0, 16) : '';
}

/**
 * A new session id at sign-in, keeping what the session already held.
 *
 * The sign-in routes wrote the new identity onto whatever session id arrived
 * with the request, so an id known before sign-in (a planted cookie) became an
 * authenticated one. Every sign-in calls this before it writes its role:
 * student, partner, learner, HR, coordinator, admin console and Growth OS.
 *
 * Everything the session held comes across: the other portals this browser is
 * signed into, a student's single-session token, a partner's password tag. A
 * hand-picked list (the admin and Growth sign-ins kept their own) dropped the
 * student's token, and a student session without one is no longer checked for
 * a sign-in elsewhere, a credential reset or a suspension.
 *
 * Rejects if the id did not change, so no sign-in ever writes its role onto
 * the id it arrived with. (express-session issues the new id even when
 * removing the old session fails; a store that did not would be refused here.)
 */
function rotateSession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session || typeof req.session.regenerate !== 'function') return resolve();
    const arrivedWith = req.sessionID;
    const keep = { ...req.session };
    const lifetime = req.session.cookie && req.session.cookie.originalMaxAge;
    delete keep.cookie;
    req.session.regenerate((err) => {
      if (!req.session || req.sessionID === arrivedWith) {
        return reject(err || new Error('the session id was not renewed'));
      }
      if (err) console.warn('[auth] the previous session could not be removed:', err.message);
      if (!err) {
        Object.assign(req.session, keep);
        if (lifetime) req.session.cookie.maxAge = lifetime;   // a signed-in student keeps their day
      }
      resolve();
    });
  });
}

/** One lookup per key per TTL; concurrent requests share it. */
function once(key, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.verdict;
  const verdict = load();
  cache.set(key, { at: Date.now(), verdict });
  verdict.catch(() => cache.delete(key));
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  return verdict;
}

/**
 * @param {object} deps
 * @param {object} deps.HR, deps.Coordinator, deps.EcosystemUser  mongoose models
 * @param {(role: string) => object|null} deps.profileModel  partner profile model for a role
 * @param {(username: string) => boolean} deps.isLegacyHR, deps.isLegacyCoordinator
 *        accounts configured in the environment (no database row to re-read)
 * @param {Function} deps.attachEcosystemUser  re-derives req.user after a removal
 */
function sessionRevalidate(deps) {
  const { HR, Coordinator, EcosystemUser, profileModel, isLegacyHR, isLegacyCoordinator, attachEcosystemUser } = deps;

  async function hrVerdict(hr) {
    if (isLegacyHR(hr.username)) return { ok: true };
    if (!hr.email) return { ok: false };
    const row = await HR.findOne({ email: String(hr.email).toLowerCase() }).select('password level').lean();
    if (!row || (hr.pv && passwordTag(row.password) !== hr.pv)) return { ok: false };
    return { ok: true, level: row.level || 1 };
  }

  async function coordinatorVerdict(c) {
    if (isLegacyCoordinator(c.username)) return { ok: true };
    const or = [];
    if (c.username) or.push({ username: c.username });
    if (c.email) or.push({ email: String(c.email).toLowerCase() });
    if (!or.length) return { ok: false };
    const row = await Coordinator.findOne({ $or: or }).select('password verificationStatus supersededAt domain').lean();
    if (!row || row.verificationStatus !== 'approved' || row.supersededAt) return { ok: false };
    if (c.pv && passwordTag(row.password) !== c.pv) return { ok: false };
    return { ok: true, domain: row.domain };
  }

  async function ecosystemVerdict(id, role, pv) {
    if (!/^[a-f0-9]{24}$/i.test(String(id))) return { ok: false };
    const row = await EcosystemUser.findById(id).select('role isActive password email fullName').lean();
    if (!row || row.isActive === false || row.role !== role) return { ok: false };
    if (pv && passwordTag(row.password) !== pv) return { ok: false };
    if (PARTNER_ROLES.includes(role)) {
      // As at sign-in: a partner HR has not approved, or has rejected or
      // suspended, has no portal.
      const Profile = profileModel(role);
      const p = Profile && await Profile.findOne({ userId: row._id }).select('verificationStatus').lean();
      if (!p || ['pending', 'rejected', 'suspended'].includes(p.verificationStatus || 'pending')) return { ok: false };
    }
    return { ok: true, email: row.email, name: row.fullName };
  }

  // The LLM portal's learner (routes/v2/learn.js): an EcosystemUser too.
  async function learnerVerdict(l) {
    if (!/^[a-f0-9]{24}$/i.test(String(l.id))) return { ok: false };
    const row = await EcosystemUser.findById(l.id).select('isActive password').lean();
    if (!row || row.isActive === false || (l.pv && passwordTag(row.password) !== l.pv)) return { ok: false };
    return { ok: true };
  }

  return async function revalidateSession(req, res, next) {
    const s = req.session;
    const eco = s && s.ecosystemUserId && s.ecosystemUserRole && s.ecosystemUserRole !== 'student';
    if (!s || !(s.hr || s.coordinator || eco || s.learner)) return next();
    try {
      let removed = false;
      if (s.hr) {
        const v = await once(`hr:${s.hr.username}:${s.hr.email}:${s.hr.pv || ''}`, () => hrVerdict(s.hr));
        if (!v.ok) { delete s.hr; removed = true; }
        else if (v.level && v.level !== s.hr.level) s.hr.level = v.level;     // promoted or moved down since
      }
      if (s.coordinator) {
        const c = s.coordinator;
        const v = await once(`co:${c.username}:${c.email}:${c.pv || ''}`, () => coordinatorVerdict(c));
        if (!v.ok) { delete s.coordinator; removed = true; }
        else if (v.domain && v.domain !== c.domain) c.domain = v.domain;      // HR moved them
      }
      if (eco) {
        const v = await once(`eco:${s.ecosystemUserId}:${s.ecosystemUserRole}:${s.ecosystemPv || ''}:${s.ecosystemUserEmail || ''}`,
          () => ecosystemVerdict(s.ecosystemUserId, s.ecosystemUserRole, s.ecosystemPv));
        if (!v.ok) {
          for (const k of ['ecosystemUserId', 'ecosystemUserRole', 'ecosystemUserEmail', 'ecosystemUserName', 'ecosystemPv']) delete s[k];
          removed = true;
        } else if (v.email) {                                                 // HR corrected them
          s.ecosystemUserEmail = v.email;
          s.ecosystemUserName = v.name || '';
        }
      }
      if (s.learner) {
        const v = await once(`learner:${s.learner.id}:${s.learner.pv || ''}`, () => learnerVerdict(s.learner));
        if (!v.ok) delete s.learner;
      }
      if (removed) {
        req.user = undefined;
        attachEcosystemUser(req, res, () => {});
      }
    } catch (err) {
      console.warn('[auth] session re-check skipped:', err.message);
    }
    next();
  };
}

module.exports = { sessionRevalidate, passwordTag, rotateSession, _cache: cache };

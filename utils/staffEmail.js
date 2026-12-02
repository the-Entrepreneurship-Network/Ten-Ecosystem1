'use strict';

/**
 * Is this address a staff member's (HR or coordinator, database or roster)?
 *
 * Staff have no EcosystemUser row, so the unique index there never stopped a
 * sign-up under a staff address, and nothing checks that a sign-up owns its
 * address. Chat identifies people by email, so such an account was read as
 * that staff member: their private messages, their notices. Sign-up refuses
 * these addresses instead.
 *
 * @param {import('express').Application} app  carries the roster ('rosterStaff')
 * @param {string} email
 * @returns {Promise<boolean>}
 */
async function isStaffEmail(app, email) {
    const addr = String(email || '').trim().toLowerCase();
    if (!addr) return false;
    const roster = (app && typeof app.get === 'function' && app.get('rosterStaff')) || [];
    if (roster.some((s) => String(s.id || '').trim().toLowerCase() === addr)) return true;
    const rx = new RegExp('^' + addr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    const [hr, coordinator] = await Promise.all([
        require('../models/HR').exists({ email: rx }),
        require('../models/Coordinator').exists({ email: rx })
    ]);
    return !!(hr || coordinator);
}

module.exports = { isStaffEmail };

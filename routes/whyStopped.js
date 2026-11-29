'use strict';

/**
 * POST /api/why { id, s, code, note }
 *
 * An intern says why they stopped, from the link in the AI Coordinator's
 * sign-in reminder, sent after 3 days away (services/aiCoordinatorJobs.js). No sign-in: the interns this is for are the
 * ones who no longer sign in. The link is signed with SESSION_SECRET
 * (services/growthTracking.sign('why', employeeId)), so nobody can answer for
 * someone else. The answer shows in HR's Internship Tracker.
 */

const express = require('express');
const router = express.Router();
const Student = require('../models/Student');
const { verify } = require('../services/growthTracking');
const { STOP_REASONS } = require('../services/internFunnel');

router.post('/', async (req, res) => {
    const { id, s, code, note } = req.body || {};
    if (typeof id !== 'string' || !verify(String(s || ''), 'why', id)) {
        return res.status(403).json({ success: false, message: 'This link is not valid. Please use the link in your email.' });
    }
    if (!STOP_REASONS[code]) {
        return res.status(400).json({ success: false, message: 'Pick one of the answers.' });
    }
    try {
        const r = await Student.updateOne(
            { employeeId: id },
            { $set: { stopReason: { code, note: String(note || '').trim().slice(0, 300), at: new Date() } } }
        );
        if (!r.matchedCount) return res.status(404).json({ success: false, message: 'We could not find your internship.' });
        res.json({ success: true });
    } catch (err) {
        console.error('[why] save failed:', err.message);
        res.status(500).json({ success: false, message: 'Your answer could not be saved. Please try again.' });
    }
});

module.exports = router;

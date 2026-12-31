'use strict';

/**
 * The New Year 2027 gift page, /newyear. The rules are in services/newYearOffer.js.
 *
 *   GET  /newyear        the page (public/newyear.html)
 *   GET  /newyear/me     the signed-in student's box, or null
 *   POST /newyear/find   { id }         who this is
 *   POST /newyear/open   { id }         open the box
 *   POST /newyear/book   { id, date }   pick a Saturday
 *
 * `id` is an Employee ID, a WhatsApp number or an email. A signed-in student
 * leaves it out. Outside /api on purpose: there, everyone behind one mobile
 * network shares a single allowance, and the link goes to every group at once.
 */

const path = require('path');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { findSessionStudent } = require('../middleware/sessionAuth');
const newYear = require('../services/newYearOffer');

const router = express.Router();

// About fifty students in a quarter of an hour behind one address; not enough to walk through every Employee ID.
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many tries from your network. Please wait 15 minutes and try again.' }
});

/** The student a request is about, and whether it is the signed-in one. */
async function studentOf(req) {
    const me = await findSessionStudent(req);
    const typed = String((req.body && req.body.id) || '').trim();
    if (!typed && me) return { student: me, signedIn: true };
    const student = await newYear.findStudent(typed);
    return { student, signedIn: !!me && String(me._id) === String(student._id) };
}

const answer = (act) => async (req, res) => {
    try {
        const { student, signedIn } = await studentOf(req);
        await act(student, req.body || {});
        res.json({ success: true, gift: await newYear.viewFor(student, { signedIn }) });
    } catch (err) {
        if (err instanceof newYear.OfferError) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
        console.error('[new-year]', req.path, 'failed:', err.message);
        res.status(500).json({ success: false, message: 'That did not work just now. Please try again in a minute.' });
    }
};

router.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'newyear.html')));

router.get('/me', async (req, res) => {
    try {
        const me = await findSessionStudent(req);
        res.json({ success: true, gift: me && !me.deactivated ? await newYear.viewFor(me, { signedIn: true }) : null });
    } catch (err) {
        console.error('[new-year] /me failed:', err.message);
        res.json({ success: true, gift: null });      // the page then asks for the ID
    }
});

router.post('/find', limiter, answer(async () => {}));
router.post('/open', limiter, answer((student) => newYear.openBox(student)));
router.post('/book', limiter, answer((student, body) => newYear.book(student, String(body.date || ''))));

module.exports = router;

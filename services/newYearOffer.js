'use strict';

/**
 * The New Year 2027 offer: one gift box for every student, at /newyear.
 *
 *   - Fifty boxes hold a free mentorship: five students a meeting, Saturdays
 *     only, from 2 January 2027. The student picks a Saturday on the page and
 *     gets the meeting link by email; growth@ gets a mail for every booking.
 *   - Every other box holds 20% of what a friend pays, when the friend joins
 *     with the student's own link within five days (to the end of the fifth).
 *   - Everyone with a box gets the Expert Certificate free once a friend who
 *     joined with their link pays for something.
 *
 * The last two are worked out with the other referral rewards, in settle() in
 * services/referrals.js. The 20% is paid by hand, from the list in /ten-admin.
 *
 * The meeting link is not in the code. An admin pastes it in /ten-admin, New
 * Year offer; the boxes stay shut until then.
 *
 * The page asks for an Employee ID, a WhatsApp number or an email and no
 * password. So it shows a first name and a domain, never more, and the meeting
 * link goes only to the registered email.
 */

const crypto = require('crypto');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const NewYearGift = require('../models/NewYearGift');
const NewYearSetting = require('../models/NewYearSetting');
const { looksLikeEmail, findStudentByEmail, findStudentByEmployeeId } = require('./loginIdentity');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TEAM_INBOX = 'growth@entrepreneurshipnetwork.net';

const OFFER = Object.freeze({
    key: 'newyear-2027',
    places: 50,
    perMeeting: 5,
    oneIn: 6,                                              // one box in six wins, while there are places
    firstMeeting: '2027-01-02',
    from: new Date('2027-01-01T00:00:00+05:30'),
    boxesUntil: new Date('2027-01-08T00:00:00+05:30'),     // through 7 January
    bookDays: 3,
    maxMoves: 2,
    referDays: 5,
    shareRate: 20,
    payUntil: new Date('2027-02-01T00:00:00+05:30')        // a friend's payment counts through 31 January
});

class OfferError extends Error {
    constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}

/* ------------------------------------------------------------------ dates */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2027-01-02" + n days. */
const plusDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
/** The date, weekday (0 = Sunday) and hour in India at a moment. */
function inIndia(at) {
    const t = new Date(at.getTime() + 5.5 * HOUR);
    return { date: t.toISOString().slice(0, 10), weekday: t.getUTCDay(), hour: t.getUTCHours() };
}
/** The last moment, in India, of the day `days` days after `at`: "by Monday" is all of Monday. */
const dayEnd = (at, days) => new Date(Date.parse(`${plusDays(inIndia(at).date, days + 1)}T00:00:00+05:30`) - 1);
const startsAt = (date, time) => new Date(`${date}T${time}:00+05:30`);
const dayName = (date) => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
function clock(time) {
    const [h, m] = time.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
/** Meetings are on Saturdays only: "Saturday 2 January, 6:00 PM". */
const whenOf = (date, time) => `Saturday ${dayName(date)}, ${clock(time)}`;
const dateOf = (slot) => String(slot).slice(0, 10);

/* --------------------------------------------------------------- settings */

const linkIn = (text) => (String(text || '').match(/https:\/\/meet\.google\.com\/[a-z0-9-]{6,}/i) || [''])[0];

async function getSetting() {
    return (await NewYearSetting.findById(OFFER.key).lean()) || { joinText: '', time: '18:00' };
}

async function saveSetting({ joinText, time } = {}, by = '') {
    const text = String(joinText || '').trim().slice(0, 1500);
    if (!linkIn(text)) throw new OfferError('no_link', 'Paste the meeting link. It starts with https://meet.google.com/');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || ''))) throw new OfferError('bad_time', 'Pick the meeting time.');
    await NewYearSetting.updateOne({ _id: OFFER.key }, { $set: { joinText: text, time, updatedBy: String(by) } }, { upsert: true });
    return getSetting();
}

const boxesOpen = (setting, now) => !!linkIn(setting.joinText) && now < OFFER.boxesUntil;

/* ---------------------------------------------------------- who is asking */

const FIELDS = '_id name firstName lastName email whatsapp employeeId domain referralCode deactivated';
const digits = (v) => String(v || '').replace(/\D/g, '').slice(-10);
/** "RIYA SHARMA" and "k riya" are both Riya. */
function firstName(s) {
    const parts = String(s.name || [s.firstName, s.lastName].filter(Boolean).join(' ')).trim().split(/\s+/).filter(Boolean);
    const name = parts.find((p) => p.replace(/[^\p{L}]/gu, '').length > 1) || parts[0] || 'friend';
    return name === name.toUpperCase() || name === name.toLowerCase() ? name[0].toUpperCase() + name.slice(1).toLowerCase() : name;
}

/** By the number in an Employee ID, 17271234. It belongs to one student, so the rest of the ID can be missing or mistyped. */
async function byIdNumber(text) {
    // Not the short numbers of the first IDs (1005): the end of a mistyped phone number looks the same.
    const number = (text.replace(/\s+/g, '').match(/\d{6,9}(?=\D*$)/) || [])[0];
    if (!number) return null;
    const id = new RegExp('(^|\\D)' + number + '\\s*$');
    const found = await Student.find({ $or: [{ employeeId: id }, { employeeIdBeforeOverride: id }] }).select(FIELDS).limit(2).lean();
    return found.length === 1 ? found[0] : null;
}

/** By WhatsApp number. Numbers are saved the way they were typed: +91 98765 43210, 098765-43210. */
async function byPhone(text) {
    const found = await Student.find({ whatsapp: new RegExp([...digits(text)].join('\\D*')), deactivated: { $ne: true } })
        .select(FIELDS).sort({ createdAt: 1 }).limit(10).lean();
    // One student in two domains has two records with one email. Anything else is two people.
    if (new Set(found.map((s) => String(s.email).trim().toLowerCase())).size > 1) {
        throw new OfferError('several', 'This number is on more than one TEN account. Type your Employee ID or email.', 409);
    }
    return found[0] || null;
}

/**
 * The student behind a typed Employee ID, WhatsApp number or email. Someone who
 * is registered must never read here that they are not: each answer says what to
 * try next, and only a sign-up that stopped half way is sent to register.
 */
async function findStudent(typed) {
    const text = String(typed == null ? '' : typed).trim().slice(0, 120);
    if (!text) throw new OfferError('empty', 'Type your Employee ID, WhatsApp number or email.');
    // Shown after signing up, but saved nowhere: TEN-STU-000123.
    if (/^TEN[\s/_.-]*STU[\s/_.-]*\d/i.test(text)) {
        throw new OfferError('member_id', 'That is your Member ID. Type your Employee ID (it looks like TEN/WEB/17270000), your WhatsApp number or your email.');
    }
    let student = null;
    if (looksLikeEmail(text)) {
        const email = text.replace(/\s+/g, '');
        student = await findStudentByEmail(Student, email);
        if (!student && await require('../models/EcosystemUser').exists({ email: email.toLowerCase(), role: 'student' })) {
            throw new OfferError('unfinished', 'A registration with this email was started but not finished. If you have an Employee ID, type that. If not, register again with this same email and password, and then your gift opens.', 409);
        }
    } else if (/^[\d\s()+-]+$/.test(text) && text.replace(/\D/g, '').length >= 10) {
        student = await byPhone(text);
    } else {
        student = await findStudentByEmployeeId(Student, text) || await byIdNumber(text);
    }
    if (!student || student.deactivated) {
        throw new OfferError('not_found', 'We could not find that. Check it for a typing mistake, or try another one: your Employee ID, your WhatsApp number or the email you registered with.', 404);
    }
    return student;
}

/* --------------------------------------------------------------- the page */

/** Next Saturdays with a free seat, the first one first. */
async function openDates(setting, now, want = 3) {
    const slots = await NewYearGift.distinct('slot', { slot: { $gt: '' } });
    const booked = {};
    for (const s of slots) booked[dateOf(s)] = (booked[dateOf(s)] || 0) + 1;
    const out = [];
    for (let date = OFFER.firstMeeting; out.length < want; date = plusDays(date, 7)) {
        const left = OFFER.perMeeting - (booked[date] || 0);
        if (left > 0 && startsAt(date, setting.time) - now > HOUR) out.push({ date, when: whenOf(date, setting.time), left });
    }
    return out;
}

/** r•••@gmail.com: enough to know which inbox to open. */
const maskEmail = (email) => String(email || '').replace(/^(.)[^@]*/, '$1•••');

const canMove = (gift, setting, now) =>
    gift.moves < OFFER.maxMoves && startsAt(dateOf(gift.slot), setting.time) - now > 12 * HOUR;

/** What the page shows this student. `signedIn` adds the meeting link. */
async function viewFor(student, { signedIn = false } = {}, now = new Date()) {
    const [setting, gift] = await Promise.all([getSetting(), NewYearGift.findOne({ studentId: student._id }).lean()]);
    const view = { firstName: firstName(student), domain: student.domain || '', open: boxesOpen(setting, now), ended: now >= OFFER.boxesUntil, opened: !!gift };
    if (!gift) return view;

    const referrals = require('./referrals');
    const { feeSettled } = require('./certificateEntitlement');
    const [code, fee] = await Promise.all([referrals.ensureCode(student), feeSettled(student, 'expert')]);
    view.link = referrals.linkFor(code);
    view.certificate = fee.via === 'gift' ? 'given' : fee.covered || now >= OFFER.payUntil ? 'none' : 'offer';

    if (gift.place) {
        view.won = true;
        if (gift.slot) {
            view.booking = { when: whenOf(dateOf(gift.slot), setting.time), email: maskEmail(student.email), canMove: canMove(gift, setting, now) };
            if (signedIn) view.booking.join = linkIn(setting.joinText);
        } else {
            view.bookBy = gift.bookBy;
        }
        if (!gift.slot || view.booking.canMove) {
            view.dates = (await openDates(setting, now)).filter((d) => !gift.slot || d.date !== dateOf(gift.slot));
        }
    }
    if (gift.lostAt && !gift.place) view.lost = true;
    if (gift.referFrom) {
        const until = dayEnd(gift.referFrom, OFFER.referDays);
        if (now <= until) view.share = { rate: OFFER.shareRate, until };
    }
    return view;
}

/* ---------------------------------------------------------------- the box */

let indexes = null;
/** The "only once" rules must be on before the first box opens. */
function rulesOn() {
    indexes = indexes || NewYearGift.createIndexes().catch((err) => { indexes = null; throw err; });
    return indexes;
}

/** A free mentorship place, 1 to 50, or null when all are taken. */
async function freePlace() {
    const taken = new Set(await NewYearGift.distinct('place', { place: { $gte: 1 } }));
    for (let n = 1; n <= OFFER.places; n++) if (!taken.has(n)) return n;
    return null;
}

/** Open the student's box. Opening it again shows the same gift. */
async function openBox(student, now = new Date()) {
    const mine = () => NewYearGift.findOne({ studentId: student._id }).lean();
    const had = await mine();
    if (had) return had;
    if (!boxesOpen(await getSetting(), now)) {
        throw now >= OFFER.boxesUntil ? new OfferError('ended', 'The New Year boxes closed on 7 January.', 403)
            : new OfferError('not_yet', 'The boxes open very soon. Please come back in a little while.', 403);
    }
    await rulesOn();
    const phone = digits(student.whatsapp);
    const lucky = crypto.randomInt(OFFER.oneIn) === 0;
    for (;;) {
        const place = lucky ? await freePlace() : null;
        try {
            return await NewYearGift.create({
                studentId: student._id,
                openedAt: now,
                ...(phone.length === 10 && { phone }),
                ...(place ? { place, bookBy: dayEnd(now, OFFER.bookDays) } : { referFrom: now })
            });
        } catch (err) {
            if (!err || err.code !== 11000) throw err;
            if (/place_1/.test(err.message)) continue;           // another box just took that place: the next one
            const opened = await mine();
            if (opened) return opened;                           // two taps
            throw new OfferError('phone_used', 'A box was already opened with your WhatsApp number, from another TEN account. Every student gets one box.', 409);
        }
    }
}

/** Book a Saturday, or move the booking to another one. */
async function book(student, date, now = new Date()) {
    const [setting, gift] = await Promise.all([getSetting(), NewYearGift.findOne({ studentId: student._id }).lean()]);
    if (!gift || !gift.place) throw new OfferError('no_place', 'There is no mentorship place for this box.', 403);
    if (gift.slot && dateOf(gift.slot) === date) return gift;    // two taps
    if (gift.slot && !canMove(gift, setting, now)) throw new OfferError('too_late', 'Your Saturday can no longer be changed. Write to growth@entrepreneurshipnetwork.net.', 403);
    if (!(await openDates(setting, now)).some((d) => d.date === date)) {
        throw new OfferError('full', 'That Saturday is full or over. Please pick another one.', 409);
    }
    for (let seat = 1; seat <= OFFER.perMeeting; seat++) {
        try {
            const saved = await NewYearGift.findOneAndUpdate(
                { _id: gift._id, place: gift.place, slot: gift.slot || null },      // as we read it
                { $set: { slot: `${date}#${seat}`, bookedAt: now, mailedAt: null, teamToldAt: null, remindedAt: null }, $inc: { moves: gift.slot ? 1 : 0 } },
                { new: true }
            ).lean();
            if (saved) {
                sendBooking(student, saved, setting).catch((err) => console.error('[new-year] booking mail failed, the hourly job tries again:', err.message));
                tellTeam(student, saved, setting).catch((err) => console.error('[new-year] team note failed, the hourly job tries again:', err.message));
                return saved;
            }
            return NewYearGift.findOne({ _id: gift._id }).lean();                   // changed by another tap
        } catch (err) {
            if (!err || err.code !== 11000) throw err;                              // that seat is taken: the next one
        }
    }
    throw new OfferError('full', 'That Saturday just filled up. Please pick another one.', 409);
}

/* ------------------------------------------------------------------ mails */

async function send(to, subject, parts) {
    const { createEmailTransporter, renderEmail, isSendableAddress, EMAIL_FROM } = require('../utils/mailer');
    if (!isSendableAddress(to)) throw new Error('no usable email address');
    await createEmailTransporter().sendMail({ from: EMAIL_FROM, to, subject, html: renderEmail(parts) });
}

const pageUrl = () => require('../utils/mailer').PORTAL_URL + '/newyear';
const WHY = 'You are receiving this because you opened a New Year gift on the TEN portal.';

function joinPanel(setting) {
    const { escapeHtml } = require('../utils/mailer');
    return { label: 'HOW TO JOIN', html: escapeHtml(setting.joinText).replace(/\r?\n/g, '<br>') };
}

/** The student's mail with the meeting link. */
async function sendBooking(student, gift, setting) {
    const when = whenOf(dateOf(gift.slot), setting.time);
    await send(student.email, `Your free mentorship: ${when}`, {
        heading: 'Your place is booked',
        name: firstName(student),
        bodyHtml: `<p>You won one of the ${OFFER.places} free mentorships in our New Year gift. Your meeting:</p>
            <p style="font-size:18px;"><b>${when}</b> (India time)</p>
            <p>You will be in a small group of ${OFFER.perMeeting} students. Bring one question about your work or your career.</p>`,
        panel: joinPanel(setting),
        cta: { label: 'Join the meeting', url: linkIn(setting.joinText) },
        note: `Open the link at the meeting time. If you cannot come that day, pick another Saturday at <a href="${pageUrl()}" style="color:#cdb24a;">${pageUrl().replace(/^https?:\/\//, '')}</a> up to 12 hours before.`,
        footerWhy: WHY
    });
    await NewYearGift.updateOne({ _id: gift._id }, { $set: { mailedAt: new Date() } });
}

/** The note to growth@ for every booking. */
async function tellTeam(student, gift, setting) {
    const { escapeHtml: e, PORTAL_URL } = require('../utils/mailer');
    const when = whenOf(dateOf(gift.slot), setting.time);
    const seats = await NewYearGift.countDocuments({ slot: new RegExp('^' + dateOf(gift.slot)) });
    await send(TEAM_INBOX, `Mentorship booking: ${student.name || firstName(student)}, ${when}`, {
        heading: gift.moves ? 'Mentorship moved to another Saturday' : 'New mentorship booking',
        bodyHtml: `<p><b>${e(student.name || firstName(student))}</b> ${gift.moves ? 'moved their free mentorship to' : 'won a free mentorship in the New Year offer and booked'} <b>${when}</b>.</p>`,
        panel: { label: 'STUDENT', html: [
            ['Employee ID', student.employeeId], ['Domain', student.domain], ['Email', student.email], ['WhatsApp', student.whatsapp],
            ['This Saturday', `${seats} of ${OFFER.perMeeting} places booked`]
        ].map(([k, v]) => `<div><b>${k}:</b> ${e(v || 'not saved')}</div>`).join('') },
        cta: { label: 'See all bookings', url: PORTAL_URL + '/ten-admin' },
        footerWhy: 'Sent to the TEN team for every booking in the New Year offer.'
    });
    await NewYearGift.updateOne({ _id: gift._id }, { $set: { teamToldAt: new Date() } });
}

/** "You won": to a winner who left without booking, and to one drawn at the end. */
const sendWon = (student, gift) => send(student.email, 'You won a free mentorship: pick your Saturday', {
    heading: 'You won a free mentorship',
    name: firstName(student),
    bodyHtml: `<p>Your New Year gift is one of the ${OFFER.places} free mentorships: a live meeting in a small group of ${OFFER.perMeeting}, on a Saturday.</p>
        <p>Pick your Saturday by <b>${dayName(inIndia(gift.bookBy).date)}</b>. After that the place goes to another student.</p>`,
    cta: { label: 'Pick my Saturday', url: pageUrl() },
    note: 'On the page, type the Employee ID, WhatsApp number or email you registered with.',
    footerWhy: WHY
});

const sendReminder = (student, gift, setting) => send(student.email, `Tomorrow: your free mentorship, ${clock(setting.time)}`, {
    heading: 'Your mentorship is tomorrow',
    name: firstName(student),
    bodyHtml: `<p>We meet on <b>${whenOf(dateOf(gift.slot), setting.time)}</b> (India time). Here is the link once more.</p>`,
    panel: joinPanel(setting),
    cta: { label: 'Join the meeting', url: linkIn(setting.joinText) },
    footerWhy: WHY
});

/* ---------------------------------------------------- with the referrals */

/** The New Year rate for this friend's payment: 20, or 0 when the offer does not cover it. */
function shareRate(gift, joinedAt, paidOn) {
    if (!gift || !gift.referFrom) return 0;
    const inTime = joinedAt >= gift.referFrom && joinedAt <= dayEnd(gift.referFrom, OFFER.referDays);
    return inTime && new Date(paidOn) < OFFER.payUntil ? OFFER.shareRate : 0;
}

/** Does this friend's payment make the Expert Certificate free? */
const earnsCertificate = (gift, joinedAt, paidOn) =>
    !!gift && !gift.certificateAt && joinedAt >= OFFER.from && new Date(paidOn) < OFFER.payUntil;

const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** A 20% share was recorded: tell the student, and growth@, which pays it by hand. */
async function announceShare(student, friendName, reward) {
    const Notification = require('../models/Notification');
    const { escapeHtml: e, PORTAL_URL } = require('../utils/mailer');
    const from = dayName(inIndia(reward.availableAt).date);
    await Notification.notifyStudent(student, {
        type: 'success', title: `Your New Year offer earned ${rupees(reward.amount)}`,
        message: `${friendName} joined with your link and paid ${rupees(reward.base)}. ${reward.rate}% of it, ${rupees(reward.amount)}, is yours. ` +
            `TEN pays it to your UPI ID from ${from}, once the payment is final, and will write to you for the UPI ID.`
    });
    await send(TEAM_INBOX, `New Year offer: pay ${rupees(reward.amount)} to ${student.name || firstName(student)} from ${from}`, {
        heading: 'A 20% share to pay',
        bodyHtml: `<p><b>${e(student.name || firstName(student))}</b> referred ${e(friendName)}, who paid ${rupees(reward.base)}. ${reward.rate}% of it is <b>${rupees(reward.amount)}</b>.</p>
            <p>Pay it by UPI from <b>${from}</b> (15 days after the payment, in case of a refund). Ask the student for their UPI ID first.</p>`,
        panel: { label: 'STUDENT', html: [['Employee ID', student.employeeId], ['Email', student.email], ['WhatsApp', student.whatsapp]]
            .map(([k, v]) => `<div><b>${k}:</b> ${e(v || 'not saved')}</div>`).join('') },
        cta: { label: 'Mark it as paid', url: PORTAL_URL + '/ten-admin' },
        footerWhy: 'Sent to the TEN team for every 20% share in the New Year offer.'
    }).catch((err) => console.error('[new-year] share mail failed:', err.message));
}

/** Make the student's Expert Certificate free, once. */
async function giveCertificate(student, gift, friendName) {
    const claimed = await NewYearGift.updateOne({ _id: gift._id, certificateAt: null }, { $set: { certificateAt: new Date() } });
    if (!claimed.modifiedCount) return;
    try {
        const given = await require('./tenureBenefits').waiveCertificateFee(student, 'cert_expert', null, {
            by: 'newyear_2027', prefix: 'NEWYEAR', description: 'Expert Certificate: free with the New Year 2027 offer'
        });
        if (!given) return;                       // they have paid for it already
    } catch (err) {
        await NewYearGift.updateOne({ _id: gift._id }, { $set: { certificateAt: null } });
        throw err;
    }
    await require('../models/Notification').notifyStudent(student, {
        type: 'success', title: 'Your Expert Certificate is free',
        message: `${friendName} joined with your link and paid for something at TEN, so your Expert Certificate (₹300) now costs nothing. ` +
            'You find it under My Certificates. It opens when 30% of your course is done.'
    });
}

/* ------------------------------------------------------------- hourly job */

/** Send one mail per gift that matches, once: `field` marks it, and is cleared if the mail fails. */
async function mailEach(filter, field, now, sendOne) {
    for (const gift of await NewYearGift.find({ [field]: null, ...filter }).lean()) {
        const mark = await NewYearGift.updateOne({ _id: gift._id, [field]: null }, { $set: { [field]: now } });
        if (!mark.modifiedCount) continue;
        try {
            const student = await Student.findById(gift.studentId).select(FIELDS).lean();
            if (student) await sendOne(student, gift);
        } catch (err) {
            console.error(`[new-year] ${field} mail failed, tried again next hour:`, err.message);
            await NewYearGift.updateOne({ _id: gift._id }, { $set: { [field]: null } });
        }
    }
}

async function runHourly(now = new Date()) {
    if (mongoose.connection.readyState !== 1) return;
    const setting = await getSetting();
    if (!linkIn(setting.joinText)) return;
    const waiting = { place: { $gte: 1 }, slot: null };

    // Not booked in three days: the place is free again.
    const late = { ...waiting, bookBy: { $lte: now } };
    await NewYearGift.updateMany({ ...late, referFrom: null }, { $set: { referFrom: now } });
    await NewYearGift.updateMany(late, { $set: { lostAt: now, bookBy: null }, $unset: { place: 1 } });

    // The boxes are closed: what is left goes to students whose box had no mentorship.
    if (now >= OFFER.boxesUntil && now < OFFER.payUntil) {
        const pool = await NewYearGift.find({ place: null, lostAt: null }).select('_id').lean();
        for (let place = await freePlace(); place && pool.length; place = await freePlace()) {
            const [drawn] = pool.splice(crypto.randomInt(pool.length), 1);
            await NewYearGift.updateOne({ _id: drawn._id }, { $set: { place, bookBy: dayEnd(now, OFFER.bookDays) } });
        }
    }

    // A booking whose mail, or whose note to growth@, did not go out when it was made.
    const booked = { slot: { $gt: '' }, bookedAt: { $lte: new Date(now - 10 * 60 * 1000) } };
    await mailEach(booked, 'mailedAt', now, (s, g) => sendBooking(s, g, setting));
    // null, not missing: bookings from before teamToldAt was kept are left alone.
    await mailEach({ ...booked, teamToldAt: { $type: 'null' } }, 'teamToldAt', now, (s, g) => tellTeam(s, g, setting));
    // A winner who left the page an hour ago without booking, or was drawn just now.
    await mailEach({ ...waiting, $or: [{ openedAt: { $lte: new Date(now - HOUR) } }, { referFrom: { $ne: null } }] }, 'toldAt', now, sendWon);
    // Friday, from 10 in the morning: tomorrow's five, unless they booked today.
    const today = inIndia(now);
    if (today.weekday === 5 && today.hour >= 10 && today.hour < 20) {
        await mailEach({ slot: new RegExp('^' + plusDays(today.date, 1)), bookedAt: { $lt: new Date(today.date + 'T00:00:00+05:30') } },
            'remindedAt', now, (s, g) => sendReminder(s, g, setting));
    }
}

let jobStarted = false;
/** Once an hour, on the cron worker only (server.js decides which). */
function startHourly() {
    if (jobStarted) return;
    jobStarted = true;
    require('node-cron').schedule('12 * * * *', () => {
        runHourly().catch((err) => console.error('[new-year] hourly job failed:', err.message));
    }, { timezone: 'Asia/Kolkata' });
    console.log('[new-year] hourly job scheduled');
}

/* ------------------------------------------------------------------ admin */

async function adminOverview(now = new Date()) {
    const ReferralReward = require('../models/ReferralReward');
    const [setting, gifts, shares] = await Promise.all([
        getSetting(),
        NewYearGift.find({}).lean(),
        ReferralReward.find({ offer: OFFER.key }).sort({ availableAt: 1 }).lean()
    ]);
    const winners = gifts.filter((g) => g.place);
    const ids = [...winners.map((g) => g.studentId), ...shares.map((r) => r.referrerId)];
    const people = new Map((await Student.find({ _id: { $in: ids } }).select(FIELDS).lean()).map((s) => [String(s._id), s]));
    const person = (id) => {
        const s = people.get(String(id)) || {};
        return { name: s.name || '', employeeId: s.employeeId || '', domain: s.domain || '', email: s.email || '', whatsapp: s.whatsapp || '' };
    };
    const meetings = {};
    for (const g of winners.filter((w) => w.slot).sort((a, b) => a.slot.localeCompare(b.slot))) {
        const date = dateOf(g.slot);
        (meetings[date] = meetings[date] || { when: whenOf(date, setting.time), students: [] }).students.push({ ...person(g.studentId), mailed: !!g.mailedAt });
    }
    return {
        joinText: setting.joinText, time: setting.time, open: boxesOpen(setting, now), ended: now >= OFFER.boxesUntil,
        counts: {
            opened: gifts.length, won: winners.length, left: OFFER.places - winners.length,
            booked: winners.filter((g) => g.slot).length, certificates: gifts.filter((g) => g.certificateAt).length
        },
        perMeeting: OFFER.perMeeting,
        meetings: Object.keys(meetings).sort().map((d) => meetings[d]),
        waiting: winners.filter((g) => !g.slot).map((g) => ({ ...person(g.studentId), bookBy: g.bookBy })),
        shares: shares.map((r) => ({
            id: String(r._id), ...person(r.referrerId), amount: r.amount, base: r.base, from: r.availableAt,
            state: r.paidOutAt ? 'paid' : r.status === 'reversed' ? 'reversed' : new Date(r.availableAt) > now ? 'wait' : 'pay'
        }))
    };
}

/** The 20% was sent by UPI: it leaves the list, and the student is told. */
async function markSharePaid(id, by = '') {
    const ReferralReward = require('../models/ReferralReward');
    if (!mongoose.isValidObjectId(id)) throw new OfferError('not_found', 'Share not found.', 404);
    const row = await ReferralReward.findOneAndUpdate(
        { _id: id, offer: OFFER.key, status: 'active', paidOutAt: null },
        { $set: { paidOutAt: new Date(), paidOutBy: String(by) } }, { new: true }
    ).lean();
    if (!row) throw new OfferError('not_found', 'This share is already paid, or its payment was refunded.', 409);
    const student = await Student.findById(row.referrerId).select(FIELDS).lean();
    if (student) {
        await require('../models/Notification').notifyStudent(student, {
            type: 'success', title: `TEN sent you ${rupees(row.amount)}`, message: `Your 20% share from the New Year offer, ${rupees(row.amount)}, was sent to your UPI ID.`
        });
    }
    return row;
}

module.exports = {
    OFFER, OfferError,
    findStudent, viewFor, openBox, book, openDates,
    shareRate, earnsCertificate, announceShare, giveCertificate,
    saveSetting, adminOverview, markSharePaid, runHourly, startHourly
};

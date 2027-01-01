'use strict';

/**
 * The New Year 2027 offer (services/newYearOffer.js, routes/newYear.js).
 *
 * What must hold: 50 free mentorships and never one more, five students on a
 * Saturday and never a sixth, one box for a student and for a phone number;
 * the meeting link goes to the registered email and is never on the page of
 * someone who only typed an ID; 20% and the free certificate only inside the
 * offer's dates.
 *
 * On a real database, because the limits are its unique rules: CI runs MongoDB
 * 5 for this; on a computer without one there is nothing to check it on. The
 * mail server is a stand-in.
 */
const crypto = require('crypto');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const mockMails = [];
let mockMailDown = false;                                             // true: every mail fails; an address: only mails to it
jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    mailerReady: () => true,
    createEmailTransporter: () => ({ sendMail: async (mail) => { if (mockMailDown === true || mockMailDown === mail.to) throw new Error('mail server down'); mockMails.push(mail); } })
}));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const Payment = require('../../models/Payment');
const NewYearGift = require('../../models/NewYearGift');
const NewYearSetting = require('../../models/NewYearSetting');
const EcosystemUser = require('../../models/EcosystemUser');
const Notification = require('../../models/Notification');
const ReferralReward = require('../../models/ReferralReward');
const newYear = require('../../services/newYearOffer');
const referrals = require('../../services/referrals');
const { feeSettled } = require('../../services/certificateEntitlement');

const JOIN = 'To join the video meeting, click this link: https://meet.google.com/abc-defg-hij\nTo join by phone instead, dial +1 555-0100 and enter this PIN: 1234#';
const ist = (text) => new Date(text + '+05:30');
const FRIDAY = ist('2027-01-01T11:00:00');
const TEAM = 'growth@entrepreneurshipnetwork.net';

let up = false, serial = 0;
async function student(over = {}) {
    const n = ++serial;
    return (await Student.create({ name: `Asha Test${n}`, email: `asha${n}@test-mail.org`, whatsapp: String(9000000000 + n), password: 'x',
        employeeId: `TEN/WEB/99${1000 + n}`, domain: 'Web Development', ...over })).toObject();
}
const luck = (win) => jest.spyOn(crypto, 'randomInt').mockImplementation((max) => (win ? 0 : max - 1));
const settled = () => new Promise((r) => setTimeout(r, 60));          // the mails go out behind the answer
const to = (address) => mockMails.filter((m) => m.to === address);
const winner = async (over) => { luck(true); const s = await student(over); await newYear.openBox(s, FRIDAY); return s; };

beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_new_year_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    await Student.collection.createIndex({ referralCode: 1 }, { unique: true, sparse: true });
    await ReferralReward.collection.createIndex({ key: 1 }, { unique: true });
}, 30000);
beforeEach(async () => {
    if (!up) return;
    for (const m of [Student, EcosystemUser, Payment, NewYearGift, Notification, ReferralReward]) await m.deleteMany({});
    await newYear.saveSetting({ joinText: JOIN, time: '18:00' }, 'test');
    mockMails.length = 0;
    mockMailDown = false;
    jest.restoreAllMocks();
});
afterAll(async () => {
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 30000);

describe('who is asking', () => {
    onDb('finds a student by Employee ID, email or phone number, however it is typed', async () => {
        const s = await student({ whatsapp: '+91 98765 43210', email: 'Riya@Test-mail.org' });
        for (const typed of [s.employeeId, s.employeeId.toLowerCase().replace(/\//g, '-'), 'riya@test-mail.org', '9876543210', '098765-43210', '+919876543210']) {
            expect([typed, String((await newYear.findStudent(typed))._id)]).toEqual([typed, String(s._id)]);
        }
    });

    onDb('says so when it finds nobody, a switched-off account, or two accounts with one number', async () => {
        await student({ whatsapp: '9876500000', deactivated: true });
        await student({ whatsapp: '9811111111' });
        await student({ whatsapp: '+91 98111 11111' });
        await expect(newYear.findStudent('TEN/WEB/1')).rejects.toMatchObject({ code: 'not_found', status: 404 });
        await expect(newYear.findStudent('9876500000')).rejects.toMatchObject({ code: 'not_found' });
        await expect(newYear.findStudent('9811111111')).rejects.toMatchObject({ code: 'several' });
        await expect(newYear.findStudent('.*')).rejects.toMatchObject({ code: 'not_found' });
    });

    // The owner, 1 January: "if anyone already registered, they should not see: you are not registered".
    onDb('never tells a registered student to register: every ID of theirs is found, or the answer says what to type', async () => {
        const s = await student({ employeeId: 'TEN/WEB/17271842', employeeIdBeforeOverride: 'TEN/PY/17271111', whatsapp: '+91 90000 12345 / 90000 54321', email: 'meera.k@test-mail.org' });
        for (const typed of ['17271842', 'ID: 17271842', 'TENWEB17271842', 'TEN/AI/17271842', 'TEN/WEB/17271842.', 'TEN/WEB/1727 1842', 'TEN/PY/17271111', '9000012345', '9000054321', 'meera.k @test-mail.org ']) {
            expect([typed, String((await newYear.findStudent(typed))._id)]).toEqual([typed, String(s._id)]);
        }
        // Registered for two domains: two records, one person.
        const first = await student({ email: 'two@test-mail.org', whatsapp: '9811111111' });
        await student({ email: 'Two@test-mail.org', whatsapp: '98111 11111' });
        expect(String((await newYear.findStudent('9811111111'))._id)).toBe(String(first._id));

        await expect(newYear.findStudent('TEN-STU-000123')).rejects.toMatchObject({ code: 'member_id' });
        await EcosystemUser.collection.insertOne({ email: 'half@test-mail.org', role: 'student' });
        await expect(newYear.findStudent('Half@test-mail.org')).rejects.toMatchObject({ code: 'unfinished' });
        await student({ employeeId: 'TEN/WEB/4321' });   // one of the first IDs; "98765 4321" is a phone number with a digit missing
        for (const typed of ['TEN/WEB/17279999', '17279999', 'nobody@test-mail.org', '9123456789', '98765 4321', '987654321']) {
            const err = await newYear.findStudent(typed).catch((e) => e);
            expect([typed, err.code]).toEqual([typed, 'not_found']);
            expect(err.message).not.toMatch(/register now|not registered/i);
        }
    });
});

// The glow around the box is bigger than the box. It lay over the field below and took the taps.
it('the glow around the gift box lets taps through', () => {
    const page = require('fs').readFileSync(require('path').join(__dirname, '../../public/newyear.html'), 'utf8');
    expect(page).toMatch(/\.gift \.rays\{[^}]*pointer-events:none/);
});

describe('the box', () => {
    onDb('stays shut until the meeting link is saved, and after 7 January', async () => {
        const s = await student();
        await NewYearSetting.deleteMany({});
        await expect(newYear.openBox(s, FRIDAY)).rejects.toMatchObject({ code: 'not_yet' });
        await expect(newYear.saveSetting({ joinText: 'see you there', time: '18:00' })).rejects.toMatchObject({ code: 'no_link' });
        await newYear.saveSetting({ joinText: JOIN, time: '18:00' });
        await expect(newYear.openBox(s, ist('2027-01-08T00:00:00'))).rejects.toMatchObject({ code: 'ended' });
        await expect(newYear.openBox(s, ist('2027-01-07T23:59:00'))).resolves.toBeTruthy();
    });

    onDb('gives 50 mentorships and never one more, when 80 lucky students tap at once', async () => {
        luck(true);
        const all = await Promise.all(Array.from({ length: 80 }, () => student()));
        await Promise.all(all.map((s) => newYear.openBox(s, FRIDAY)));
        const gifts = await NewYearGift.find({}).lean();
        expect(gifts).toHaveLength(80);
        expect(gifts.map((g) => g.place).filter(Boolean).sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
        expect(gifts.filter((g) => !g.place).every((g) => g.referFrom)).toBe(true);
    });

    onDb('opens once: again, or tapped twice, shows the same gift; a second account with the same phone gets none', async () => {
        const s = await student({ whatsapp: '9811122233' });
        luck(true);
        const [a, b] = await Promise.all([newYear.openBox(s, FRIDAY), newYear.openBox(s, FRIDAY)]);
        luck(false);
        const c = await newYear.openBox(s, FRIDAY);
        expect([String(a._id), String(b._id), c.place]).toEqual([String(c._id), String(c._id), 1]);
        await expect(newYear.openBox(await student({ whatsapp: '+91-98111-22233' }), FRIDAY)).rejects.toMatchObject({ code: 'phone_used' });
        expect(await NewYearGift.countDocuments()).toBe(1);
    });

});

describe('the Saturday', () => {
    onDb('takes five students and never a sixth, when twelve book at once', async () => {
        const all = [];
        for (let i = 0; i < 12; i++) all.push(await winner());
        const out = await Promise.allSettled(all.map((s) => newYear.book(s, '2027-01-02', FRIDAY)));
        expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(5);
        expect(out.filter((o) => o.status === 'rejected').every((o) => o.reason.code === 'full')).toBe(true);
        expect((await NewYearGift.distinct('slot', { slot: { $gt: '' } })).sort()).toEqual([1, 2, 3, 4, 5].map((n) => '2027-01-02#' + n));
        expect((await newYear.openDates({ time: '18:00' }, FRIDAY)).map((d) => [d.when, d.left]))
            .toEqual([['Saturday 9 January, 6:00 PM', 5], ['Saturday 16 January, 6:00 PM', 5], ['Saturday 23 January, 6:00 PM', 5]]);
        await settled();
    });

    onDb('sends the link to the student and a note to growth@, with the phone number and the PIN as pasted', async () => {
        const s = await winner({ name: 'RIYA SHARMA' });
        await newYear.book(s, '2027-01-02', FRIDAY);
        await settled();
        const [mine] = to(s.email), [note] = to(TEAM);
        expect(mine.subject).toBe('Your free mentorship: Saturday 2 January, 6:00 PM');
        expect(mine.html).toContain('Dear <b>Riya</b>');
        expect(mine.html).toContain('href="https://meet.google.com/abc-defg-hij"');
        expect(mine.html).toContain('PIN: 1234#');
        expect(note.subject).toBe('Mentorship booking: RIYA SHARMA, Saturday 2 January, 6:00 PM');
        for (const part of [s.employeeId, s.email, s.whatsapp, 'Web Development', '1 of 5 places booked']) expect(note.html).toContain(part);
        expect((await NewYearGift.findOne({ studentId: s._id }).lean()).mailedAt).toBeTruthy();
    });

    onDb('refuses a day that is not offered, and a student without a place', async () => {
        const s = await winner();
        for (const date of ['2027-01-03', '2026-12-26', '', '2027-13-45', '2028-01-01']) {
            await expect(newYear.book(s, date, FRIDAY)).rejects.toMatchObject({ code: 'full' });
        }
        await expect(newYear.book(s, '2027-01-02', ist('2027-01-02T17:30:00'))).rejects.toMatchObject({ code: 'full' });
        luck(false);
        const other = await student();
        await newYear.openBox(other, FRIDAY);
        await expect(newYear.book(other, '2027-01-02', FRIDAY)).rejects.toMatchObject({ code: 'no_place' });
    });

    onDb('can be moved twice, until 12 hours before, and frees the old seat', async () => {
        const s = await winner();
        await newYear.book(s, '2027-01-02', FRIDAY);
        await newYear.book(s, '2027-01-09', FRIDAY);
        await expect(newYear.book(s, '2027-01-16', ist('2027-01-09T07:00:00'))).rejects.toMatchObject({ code: 'too_late' });
        await newYear.book(s, '2027-01-02', FRIDAY);
        await expect(newYear.book(s, '2027-01-16', FRIDAY)).rejects.toMatchObject({ code: 'too_late' });
        expect(await NewYearGift.distinct('slot')).toEqual(['2027-01-02#1']);
        await settled();
        expect(to(s.email)).toHaveLength(3);
        expect(to(TEAM)[1].html).toContain('moved their free mentorship to');
    });
});

describe('every hour', () => {
    onDb('a place nobody booked in three days is free again, and that student gets the 20% offer instead', async () => {
        const s = await winner();
        await newYear.runHourly(ist('2027-01-01T12:12:00'));
        await newYear.runHourly(ist('2027-01-01T13:12:00'));
        expect(to(s.email).map((m) => m.subject)).toEqual(['You won a free mentorship: pick your Saturday']);
        expect(to(s.email)[0].html).toContain('4 January');
        await newYear.runHourly(ist('2027-01-04T23:12:00'));                                       // "by 4 January" is all of that day
        expect((await NewYearGift.findOne({ studentId: s._id }).lean()).place).toBe(1);
        await newYear.runHourly(ist('2027-01-05T00:12:00'));
        const view = await newYear.viewFor(s, {}, ist('2027-01-05T00:15:00'));
        expect(view).toMatchObject({ lost: true, share: { rate: 20, until: ist('2027-01-10T23:59:59.999') } });
        expect(view.won).toBeUndefined();
        const next = await winner();
        expect((await NewYearGift.findOne({ studentId: next._id }).lean()).place).toBe(1);
    });

    onDb('after 7 January the places left go to students whose box had none, with a mail', async () => {
        luck(false);
        const all = [];
        for (let i = 0; i < 8; i++) { const s = await student(); all.push(s); await newYear.openBox(s, FRIDAY); }
        await newYear.runHourly(ist('2027-01-07T23:12:00'));
        expect(await NewYearGift.countDocuments({ place: { $gte: 1 } })).toBe(0);
        jest.restoreAllMocks();
        await newYear.runHourly(ist('2027-01-08T00:12:00'));
        expect(await NewYearGift.countDocuments({ place: { $gte: 1 } })).toBe(8);
        expect(new Set(mockMails.map((m) => m.to)).size).toBe(8);
        const view = await newYear.viewFor(all[0], {}, ist('2027-01-08T00:15:00'));
        expect(view.won).toBe(true);
        expect(view.dates[0].when).toBe('Saturday 9 January, 6:00 PM');
    });

    onDb('reminds this Saturday\'s students on Friday, once, but not one who booked today', async () => {
        const early = await winner(), today = await winner(), later = await winner();
        await newYear.book(early, '2027-01-09', FRIDAY);
        await newYear.book(later, '2027-01-16', FRIDAY);
        await newYear.book(today, '2027-01-09', ist('2027-01-08T09:00:00'));
        await settled();
        mockMails.length = 0;
        for (const at of ['2027-01-07T12:12', '2027-01-08T09:12', '2027-01-08T10:12', '2027-01-08T11:12', '2027-01-09T10:12']) await newYear.runHourly(ist(at + ':00'));
        expect(mockMails.map((m) => [m.to, m.subject])).toEqual([[early.email, 'Tomorrow: your free mentorship, 6:00 PM']]);
        expect(mockMails[0].html).toContain('https://meet.google.com/abc-defg-hij');
    });

    onDb('sends the booking mail again when the mail server was down, and then only once', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const s = await winner();
        mockMailDown = true;
        await newYear.book(s, '2027-01-09', FRIDAY);
        await settled();
        await newYear.runHourly(ist('2027-01-01T12:12:00'));
        expect(mockMails).toHaveLength(0);
        mockMailDown = false;
        await newYear.runHourly(ist('2027-01-01T13:12:00'));
        await newYear.runHourly(ist('2027-01-01T14:12:00'));
        expect(to(s.email).map((m) => m.subject)).toEqual(['Your free mentorship: Saturday 9 January, 6:00 PM']);
        expect(to(TEAM).map((m) => m.subject)).toEqual([`Mentorship booking: ${s.name}, Saturday 9 January, 6:00 PM`]);
    });

    onDb('sends a lost note to growth@ again, once, and no second one for a booking from before this was kept', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const older = await winner(), s = await winner();
        await newYear.book(older, '2027-01-02', FRIDAY);
        await settled();
        await NewYearGift.updateOne({ studentId: older._id }, { $unset: { teamToldAt: 1 } });
        mockMailDown = TEAM;                                            // as on 1 January 2027: the student's mail went out, ours did not
        await newYear.book(s, '2027-01-02', FRIDAY);
        await settled();
        expect(to(s.email)).toHaveLength(1);
        mockMailDown = false;
        mockMails.length = 0;
        for (const at of ['11:12', '12:12', '13:12']) await newYear.runHourly(ist(`2027-01-01T${at}:00`));
        expect(mockMails.map((m) => [m.to, m.subject])).toEqual([[TEAM, `Mentorship booking: ${s.name}, Saturday 2 January, 6:00 PM`]]);
        expect(mockMails[0].html).toContain('2 of 5 places booked');
    });
});

describe('a friend who joins and pays', () => {
    /** `s` refers a friend who joined and paid at these times. */
    async function friendOf(s, joined, paid, amount = 300) {
        const f = await student({ name: 'Ravi Kumar', signupRef: 'stu-' + (await referrals.ensureCode(await Student.findById(s._id))) });
        await Student.collection.updateOne({ _id: f._id }, { $set: { createdAt: joined } });
        const p = await Payment.create({ orderId: 'T' + f._id, studentId: f._id, amount, provider: 'manual', mode: 'manual', purpose: 'cert_expert', status: 'success', verifiedAt: paid });
        await Payment.collection.updateOne({ _id: p._id }, { $set: { createdAt: paid } });
        return f;
    }
    const rows = (s) => ReferralReward.find({ referrerId: s._id, kind: 'commission' }).lean();
    const unlucky = async () => { luck(false); const s = await student(); await newYear.openBox(s, FRIDAY); return s; };

    onDb('brings 20% when the friend joined within five days, and 5% as always when later', async () => {
        const inTime = await unlucky(), late = await unlucky();
        await friendOf(inTime, ist('2027-01-06T23:50:00'), ist('2027-01-20T10:00:00'));
        await friendOf(late, ist('2027-01-07T00:10:00'), ist('2027-01-07T10:00:00'));
        await referrals.settleAll(ist('2027-01-21T00:00:00'));
        await referrals.settleAll(ist('2027-01-21T00:30:00'));
        expect((await rows(inTime)).map((r) => [r.rate, r.amount, r.offer])).toEqual([[20, 60, 'newyear-2027']]);
        expect((await rows(late)).map((r) => [r.rate, r.amount, r.offer])).toEqual([[5, 15, undefined]]);
        const [note] = to(TEAM);
        expect(to(TEAM)).toHaveLength(1);
        expect(note.subject).toBe(`New Year offer: pay ₹60 to ${inTime.name} from 4 February`);
        expect(await Notification.countDocuments({ targetEmployeeId: inTime.employeeId, title: 'Your New Year offer earned ₹60' })).toBe(1);
    });

    onDb('brings a winner no 20%, and nobody 20% on a payment after 31 January', async () => {
        const won = await winner(), slow = await unlucky(), none = await student();
        await friendOf(won, ist('2027-01-02T10:00:00'), ist('2027-01-03T10:00:00'));
        await friendOf(slow, ist('2027-01-02T10:00:00'), ist('2027-02-01T10:00:00'));
        await friendOf(none, ist('2027-01-02T10:00:00'), ist('2027-01-03T10:00:00'));
        await referrals.settleAll(ist('2027-02-02T00:00:00'));
        for (const s of [won, slow, none]) expect((await rows(s)).map((r) => r.rate)).toEqual([5]);
    });

    onDb('makes the Expert Certificate free once, for a winner too, but not without a box or outside January', async () => {
        const won = await winner(), before = await unlucky(), none = await student(), bought = await unlucky();
        await Payment.create({ orderId: 'B1', studentId: bought._id, amount: 300, provider: 'manual', mode: 'manual', purpose: 'cert_expert', status: 'success' });
        await friendOf(won, ist('2027-01-01T09:00:00'), ist('2027-01-03T10:00:00'));       // joined before the box was opened, on 1 January
        await friendOf(won, ist('2027-01-02T09:00:00'), ist('2027-01-04T10:00:00'));
        await friendOf(before, ist('2026-12-31T09:00:00'), ist('2027-01-03T10:00:00'));
        await friendOf(none, ist('2027-01-02T09:00:00'), ist('2027-01-03T10:00:00'));
        await friendOf(bought, ist('2027-01-02T09:00:00'), ist('2027-01-03T10:00:00'));
        await Promise.all([referrals.settleAll(ist('2027-01-05T00:00:00')), referrals.settleAll(ist('2027-01-05T00:00:00'))]);
        const free = await Payment.find({ 'metadata.grantedBy': 'newyear_2027' }).lean();
        expect(free.map((p) => [String(p.studentId), p.purpose, p.amount, p.status])).toEqual([[String(won._id), 'cert_expert', 0, 'success']]);
        expect(await feeSettled(won, 'expert')).toMatchObject({ covered: true, via: 'gift' });
        expect((await feeSettled(before, 'expert')).covered).toBe(false);
        expect(await Notification.countDocuments({ title: 'Your Expert Certificate is free' })).toBe(1);
        const seen = async (s, at) => (await newYear.viewFor(s, {}, ist(at))).certificate;
        expect([await seen(won, '2027-01-05T00:00:00'), await seen(bought, '2027-01-05T00:00:00')]).toEqual(['given', 'none']);
        expect([await seen(before, '2027-01-31T23:59:00'), await seen(before, '2027-02-01T00:00:00')]).toEqual(['offer', 'none']);
    });

    onDb('is paid by hand: marked once, and then no longer counted as money to withdraw', async () => {
        const s = await unlucky();
        await friendOf(s, ist('2027-01-02T10:00:00'), ist('2027-01-03T10:00:00'), 1000);
        await referrals.settleAll(ist('2027-01-04T00:00:00'));
        const after = ist('2027-01-20T00:00:00');
        const [share] = (await newYear.adminOverview(after)).shares;
        expect(share).toMatchObject({ amount: 200, state: 'pay', employeeId: s.employeeId });
        const doc = await Student.findById(s._id);
        expect((await referrals.summarize(doc, after)).earnings).toMatchObject({ available: 200, pending: 0 });
        await newYear.markSharePaid(share.id, 'tenadmin');
        await expect(newYear.markSharePaid(share.id, 'tenadmin')).rejects.toMatchObject({ code: 'not_found' });
        const { earnings } = await referrals.summarize(doc, after);
        expect(earnings).toMatchObject({ available: 0, pending: 0, paid: 200 });
        expect(earnings.history[0]).toMatchObject({ status: 'paid', offer: 'newyear-2027' });
        expect((await newYear.adminOverview(after)).shares[0].state).toBe('paid');
        expect((await referrals.adminOverview(after)).totals).toMatchObject({ available: 0, pending: 0 });
    });
});

describe('over HTTP', () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session'] || '{}'); next(); });
    app.use('/newyear', require('../../routes/newYear'));
    app.use('/admin', require('../../routes/adminPortal'));
    const post = (path, body, session = {}) => request(app).post(path).set('x-session', JSON.stringify(session)).send(body);

    onDb('a typed ID shows a first name and a domain, never the full name, the email, the number or the meeting link', async () => {
        const s = await winner({ name: 'Meera Nair', email: 'meera.nair@test-mail.org' });
        await newYear.book(s, '2027-01-02', FRIDAY);
        const typed = await post('/newyear/find', { id: s.employeeId });
        expect(typed.body.gift).toMatchObject({ firstName: 'Meera', domain: 'Web Development', won: true });
        expect(typed.body.gift.booking.email).toBe('m•••@test-mail.org');
        for (const secret of ['Nair', 'meera.nair', s.whatsapp, 'meet.google.com', '1234#']) expect(typed.text).not.toContain(secret);
        const own = await request(app).get('/newyear/me').set('x-session', JSON.stringify({ student: { employeeId: s.employeeId } }));
        expect(own.body.gift.booking.join).toBe('https://meet.google.com/abc-defg-hij');
        await settled();
    });

    onDb('an unknown ID is answered with what else to type, and nobody signed in is not an error', async () => {
        const res = await post('/newyear/find', { id: 'nobody@test-mail.org' });
        expect([res.status, res.body.code]).toEqual([404, 'not_found']);
        expect(res.body.message).toMatch(/WhatsApp number or the email you registered with/);
        expect((await request(app).get('/newyear/me')).body).toEqual({ success: true, gift: null });
        expect((await post('/newyear/open', {})).status).toBe(400);
        expect((await post('/newyear/find', { id: { $gt: '' } })).status).toBe(404);
    });

    onDb('only an admin sees the bookings and saves the link', async () => {
        for (const res of [await request(app).get('/admin/new-year'), await post('/admin/new-year/settings', { joinText: JOIN, time: '19:00' })]) expect(res.status).toBe(401);
        const admin = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } };
        const s = await winner();
        const bad = await post('/admin/new-year/settings', { joinText: 'no link', time: '19:00' }, admin);
        expect([bad.status, bad.body.error]).toEqual([400, 'Paste the meeting link. It starts with https://meet.google.com/']);
        const ok = await post('/admin/new-year/settings', { joinText: JOIN, time: '19:30' }, admin);
        expect(ok.body).toMatchObject({ success: true, time: '19:30', counts: { opened: 1, won: 1, left: 49, booked: 0 } });
        expect(ok.body.waiting[0].employeeId).toBe(s.employeeId);
    });
});

'use strict';

/**
 * Paying the fine on a letter: from My Documents to the letter in the inbox.
 *
 * It could not be done. No page started the payment, My Documents asked for a
 * screenshot by email, and an approved payment looked for a kind of fine that
 * nothing ever adds: the fine stayed unpaid and the letter never came.
 *
 * What must hold: the student pays the amount on their own record, once; the
 * admin's approval, or HR's, sends that one letter; a rejected payment can be
 * made again; and nobody is asked to pay for a letter they have.
 *
 * The real routes, job, PDF and database: CI has one, a computer without one
 * skips them. The mail server is a stand-in.
 */

process.env.RATE_PAYMENT_MAX = '1000';   // read when the route loads: 20 an hour is one student's

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

const mockMails = [];
const mockJobs = {};
jest.mock('node-cron', () => ({ schedule: (when, run) => { (mockJobs[when] = mockJobs[when] || []).push(run); return { stop() {}, start() {} }; } }));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    mailerReady: () => true,
    createEmailTransporter: () => ({ sendMail: async (mail) => { mockMails.push(mail); } })
}));

mongoose.set('bufferCommands', false);   // before the models load, as in server.js

const Student = require('../../models/Student');
const Payment = require('../../models/Payment');
const DocumentHistory = require('../../models/DocumentHistory');
const Notification = require('../../models/Notification');
const certFile = require('../../services/certificateFile');
const { BUSINESS_UPI } = require('../../config/payment');
const { toDateKey } = require('../../utils/attendanceUtils');

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session']); next(); });
app.use('/certificates', require('../../routes/v2/certificates'));
app.use('/payment', require('../../routes/v2/payment'));
app.use('/admin', require('../../routes/adminPortal'));

const call = (who, method, url, body) => request(app)[method](url).set('x-session', JSON.stringify(who)).send(body);
const ADMIN = { adminUser: { username: 'tenadmin', lastActivity: Date.now() } };
const HR = { hr: { username: 'dir', name: 'Test Director', level: 7 } };
const me = (s) => ({ student: { _id: String(s._id), employeeId: s.employeeId } });

const daysAgo = (n) => new Date(Date.now() - n * 864e5);
const hourly = () => mockJobs['20 * * * *'][0]();

let count = 0;
/** A finished internship on 30% attendance, after the hourly job: a fine on each letter. */
async function fined(more) {
    count += 1;
    const s = await Student.create({
        name: 'Priya Sharma', email: `fined${count}@test-mail.org`, password: 'x', employeeId: `TEN/TEST/93${String(count).padStart(2, '0')}`,
        domain: 'Web Development', tenure: '45 Days', joiningDate: toDateKey(daysAgo(50)), createdAt: daysAgo(50), gender: 'female',
        collegeName: 'ABC College', attendancePercentage: 30, coordinatorApprovedAt: daysAgo(2), locStatus: 'pending_hr', lorStatus: 'pending_hr', ...more
    });
    await hourly();
    return s;
}

/** What My Documents gets, and the fines on it. */
const documents = async (s) => (await call(me(s), 'get', '/certificates/my-certs')).body;
const fine = async (s, type = 'LOC') => (await documents(s)).pendingFines.find((f) => f.type === type);
const start = (s, fineId, more) => call(me(s), 'post', '/payment/initiate', { purpose: 'fine_low_attendance', fineId, ...more });
const sendUtr = (s, orderId, utr, more) => call(me(s), 'post', '/payment/utr-confirm', { orderId, utr, ...more });
let utrs = 412345678900;
/** The student pays the fine on this letter and types the UTR. */
async function pay(s, type) {
    const order = (await start(s, (await fine(s, type)).id)).body;
    expect((await sendUtr(s, order.orderId, String(utrs += 1))).body).toMatchObject({ success: true });
    return order.orderId;
}
const byAdmin = async (orderId, body = { action: 'approve' }) => call(ADMIN, 'post', '/admin/payments/verify/' + (await Payment.findOne({ orderId }))._id, body);
const byHR = (orderId, body = { approve: true }) => call(HR, 'post', '/payment/hr-verify', { orderId, ...body });

/** The letters the student has been sent, by email and on the record. */
async function sent() {
    const recorded = (await DocumentHistory.find({}).sort({ _id: 1 }).lean()).map((d) => d.documentKey.toUpperCase());
    const mailed = mockMails.filter((m) => m.attachments).map((m) => (/LOC|Completion/.test(m.attachments[0].filename) ? 'LOC' : 'LOR'));
    expect(mailed).toEqual(recorded);
    return recorded;
}

let up = false;
beforeAll(async () => {
    up = await mongoose.connect('mongodb://127.0.0.1:27017/ten_fine_payment_test', { serverSelectionTimeoutMS: process.env.CI ? 15000 : 500 })
        .then(() => true, () => false);
    if (!up && process.env.CI) throw new Error('no database on 127.0.0.1:27017');
}, 30000);
beforeEach(async () => {
    for (const method of ['log', 'warn', 'error']) jest.spyOn(console, method).mockImplementation(() => {});
    if (!up) return;
    await mongoose.connection.db.dropDatabase();
    mockMails.length = 0;
});
const made = [];
afterEach(async () => {
    if (up) made.push(...await Student.find({}).select('employeeId').lean());
    jest.restoreAllMocks();
});
afterAll(async () => {
    for (const s of made) for (const type of ['LOC', 'LOR']) certFile.remove(s, type);
    if (up) await mongoose.connection.db.dropDatabase();
    await mongoose.disconnect();
});

/** A test that needs the database. */
const onDb = (name, run) => it(name, async () => { if (up) await run(); }, 60000);

onDb('the student pays from My Documents, the admin approves, and that letter goes out', async () => {
    const s = await fined();
    expect((await documents(s)).pendingFines).toEqual([
        { id: expect.any(String), type: 'LOC', label: 'Letter of Completion fine', amount: 100, reason: expect.stringMatching(/^Your attendance is 30%/), checking: false },
        { id: expect.any(String), type: 'LOR', label: 'Letter of Recommendation fine', amount: 50, reason: expect.stringMatching(/^Attendance 30% is below 75%/), checking: false }
    ]);

    const { id } = await fine(s);
    const order = (await start(s, id)).body;
    expect(order).toMatchObject({ success: true, amount: 100, label: 'Letter of Completion fine', upiId: BUSINESS_UPI.upiId, payeeName: BUSINESS_UPI.payeeName });
    expect(order.qrUrl).toBe('/api/upi-qr?amount=100&note=' + encodeURIComponent('Letter of Completion fine ' + s.employeeId));
    const other = (await start(s, (await fine(s, 'LOR')).id)).body;
    expect([other.amount, other.orderId === order.orderId]).toEqual([50, false]);
    expect((await start(s, id)).body.orderId).toBe(order.orderId);   // opened again: the same payment
    await sendUtr(s, order.orderId, '412345678900');
    expect(mockMails.map((m) => m.subject)).toEqual([`Letter of Completion fine payment to verify (within 24 hours) - ${order.orderId}`]);

    // Nobody has looked for the money yet: no letter, and it cannot be paid twice.
    expect([(await fine(s)).checking, (await fine(s, 'LOR')).checking]).toEqual([true, false]);
    expect((await start(s, id)).body).toMatchObject({ success: false, verifying: true });
    expect(await sent()).toEqual([]);

    const list = (await call(ADMIN, 'get', '/admin/payments/pending')).body.data;
    expect(list.map((p) => [p.studentEmployeeId, p.description, p.amount, p.txnUtr])).toEqual([[s.employeeId, 'Letter of Completion fine', 100, '412345678900']]);
    expect((await byAdmin(order.orderId)).body).toMatchObject({ success: true });

    expect(await sent()).toEqual(['LOC']);   // and not the other letter
    const after = await documents(s);
    expect(after).toMatchObject({ locStatus: 'issued', hasLocPdf: true, lorStatus: 'fine_pending', hasLorPdf: false });
    expect(after.pendingFines.map((f) => f.type)).toEqual(['LOR']);
    expect(await Notification.countDocuments({ targetEmployeeId: s.employeeId, message: 'Your payment for Letter of Completion fine has been approved and processed.' })).toBe(1);
    await hourly();
    expect(await sent()).toEqual(['LOC']);
});

onDb('HR approves it as well, and each letter has its own fine', async () => {
    const s = await fined();
    const orderId = await pay(s, 'LOR');
    expect((await byHR(orderId)).body).toMatchObject({ success: true });
    expect(await sent()).toEqual(['LOR']);
    expect((await documents(s)).pendingFines.map((f) => f.type)).toEqual(['LOC']);
    await byAdmin(await pay(s, 'LOC'));
    expect(await sent()).toEqual(['LOR', 'LOC']);
    expect((await documents(s)).pendingFines).toEqual([]);
});

onDb('a rejected payment sends nothing and can be made again', async () => {
    const s = await fined();
    const [first, second] = [await pay(s, 'LOC'), await pay(s, 'LOR')];
    await byAdmin(first, { action: 'reject', rejectionReason: 'UTR not found' });
    await byHR(second, { approve: false, reason: 'UTR not found' });
    expect(await sent()).toEqual([]);
    expect((await documents(s)).pendingFines.map((f) => [f.type, f.checking])).toEqual([['LOC', false], ['LOR', false]]);
    expect(await Notification.countDocuments({ message: /^Your payment for Letter of Completion fine was rejected\. Reason: UTR not found\./ })).toBe(1);

    const again = await pay(s, 'LOC');
    expect(again).not.toBe(first);
    await byAdmin(again);
    expect(await sent()).toEqual(['LOC']);
});

onDb('the amount and the purpose are the server\'s, whatever the browser sends', async () => {
    const s = await fined();
    const { id } = await fine(s);
    const order = (await start(s, id, { amount: 1 })).body;
    expect(order.amount).toBe(100);
    expect((await sendUtr(s, order.orderId, '12345')).status).toBe(400);
    await sendUtr(s, order.orderId, '412345678901', { amount: 1, description: 'donation' });
    expect(await Payment.findOne({ orderId: order.orderId }).lean()).toMatchObject({
        status: 'pending_verification', purpose: 'fine_low_attendance', amount: 100, amountRupees: 100, employeeId: s.employeeId, metadata: { fineId: id }
    });

    // Nothing else can be turned into a fine, and there is no fine without an order.
    await Payment.create({ orderId: 'D-1', studentId: s._id, amount: 1, provider: 'manual', purpose: 'donation' });
    await sendUtr(s, 'D-1', '412345678902', { description: 'fine_low_attendance' });
    expect((await Payment.findOne({ orderId: 'D-1' })).purpose).toBe('donation');
    expect((await call(me(s), 'post', '/payment/utr-confirm', { utr: '412345678903', amount: 1, description: 'fine_low_attendance' })).status).toBe(400);
    expect(await Payment.countDocuments({ purpose: 'fine_low_attendance' })).toBe(1);
});

onDb('only the student who has the fine can pay it, and only while it is due', async () => {
    const [s, other] = [await fined(), await fined()];
    const { id } = await fine(s);
    for (const wrong of [id, undefined, 'x', { $ne: null }]) expect((await start(other, wrong)).body).toMatchObject({ success: false, message: expect.stringMatching(/^There is nothing to pay here/) });
    const signedOut = await call({}, 'post', '/payment/initiate', { purpose: 'fine_low_attendance', fineId: id });
    expect([signedOut.status, signedOut.headers['x-session-expired']]).toEqual([401, '1']);   // the page then asks them to sign in
    await byAdmin(await pay(s, 'LOC'));
    expect((await start(s, id)).status).toBe(400);
    expect(await Payment.countDocuments({})).toBe(1);
});

onDb('nobody is asked to pay for a letter they have', async () => {
    const [byHand, marked, inDocuments] = [await fined(), await fined(), await fined()];
    const { id } = await fine(byHand);
    const orderId = await pay(inDocuments, 'LOR');
    await call(HR, 'post', '/certificates/hr-issue', { employeeId: byHand.employeeId, certType: 'LOC', acknowledged: true, reason: 'worked on WhatsApp' }).expect(200);
    await Student.updateOne({ _id: marked._id }, { $set: { locStatus: 'issued' } });
    await require('../../models/new/StudentDocument').create({ studentId: inDocuments._id, locUrl: '/uploads/certificates/x_loc.pdf' });
    for (const s of [byHand, marked, inDocuments]) expect((await documents(s)).pendingFines.map((f) => f.type)).toEqual(['LOR']);
    expect((await start(byHand, id)).status).toBe(400);
    // Paid before HR issued it: the fine is settled, and there is no second letter.
    await call(HR, 'post', '/certificates/hr-issue', { employeeId: inDocuments.employeeId, certType: 'LOR', acknowledged: true, reason: 'worked on WhatsApp' }).expect(200);
    await byAdmin(orderId);
    expect(await sent()).toEqual(['LOC', 'LOR']);
});

onDb('two people approving at the same time send one letter', async () => {
    const orderId = await pay(await fined(), 'LOC');
    await Promise.all([byAdmin(orderId), byHR(orderId), byAdmin(orderId)]);
    await hourly();
    expect(await sent()).toEqual(['LOC']);
});

onDb('a letter that cannot be made at once is made by the next hourly job', async () => {
    const s = await fined();
    const orderId = await pay(s, 'LOC');
    jest.spyOn(certFile, 'save').mockImplementationOnce(() => { throw new Error('disk full'); });
    expect((await byAdmin(orderId)).body).toMatchObject({ success: true });
    expect(await sent()).toEqual([]);
    expect(await documents(s)).toMatchObject({ locStatus: 'pending_hr', pendingFines: [{ type: 'LOR' }] });
    await hourly();
    expect(await sent()).toEqual(['LOC']);
});

onDb('a letter the old job emailed without marking the student does not hold back the paid one', async () => {
    const s = await fined();
    for (const key of ['loc', 'lor']) await DocumentHistory.logSend({ studentId: s._id, documentType: key, documentKey: key, documentNumber: `TEN-${key}-2026-AAAAAA`, sentBy: 'Auto System' }, 'automation');
    await byAdmin(await pay(s, 'LOC'));
    await byAdmin(await pay(s, 'LOR'));
    expect(await documents(s)).toMatchObject({ locStatus: 'issued', hasLocPdf: true, lorStatus: 'issued', hasLorPdf: true });
});

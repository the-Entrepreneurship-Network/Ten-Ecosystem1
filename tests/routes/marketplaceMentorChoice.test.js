'use strict';

/**
 * @jest-environment node
 *
 * Booking a mentor session by UPI, and choosing the mentor.
 *
 * The checkout sends the UTR to verify-payment, which makes the booking. It
 * used to fail every time: it saved the provider ('upi') as the booking's
 * paymentGateway, which the model does not accept, so the student got
 * "Server error verifying payment". And past that, it refused any UTR that
 * Razorpay had not recorded, though the checkout's QR is a Paytm one.
 *
 * Now a UPI proof saves a pending booking for the coordinator to check, with
 * the mentor the student picked when the server finds that mentor approved
 * and taking sessions. The real router runs against the real booking model's
 * validation; nothing reaches MongoDB.
 */

const express = require('express');
const request = require('supertest');

const STUDENT = { _id: '64b7f0c2a1b2c3d4e5f60718', employeeId: 'TEN/WEB/1234', name: 'Asha', email: 'asha@example.com', domain: 'Web Development' };
const MENTOR = { _id: '65a1b2c3d4e5f60718293a4b', fullName: 'Ravi Kumar', role: 'mentor' };
const UTR = '412345678901';

/**
 * Mount routes/v2/marketplace.js.
 *   coins     — the student's coin balance
 *   mentors   — EcosystemUser rows by _id
 *   profiles  — MentorProfile rows by userId
 *   razorpay  — the payments Razorpay lists, or an Error it throws
 *   keys      — whether Razorpay keys are configured
 */
function mount({ coins = 0, mentors = { [MENTOR._id]: MENTOR }, profiles = { [MENTOR._id]: { verificationStatus: 'approved', availability: 'actively_mentoring' } }, razorpay = [], keys = false } = {}) {
    jest.resetModules();
    if (keys) {
        process.env.RAZORPAY_KEY_ID = 'rzp_key';
        process.env.RAZORPAY_KEY_SECRET = 'rzp_secret';
    } else {
        delete process.env.RAZORPAY_KEY_ID;
        delete process.env.RAZORPAY_KEY_SECRET;
    }
    // Loaded into this module registry whole: mongoose requires some of its
    // own files lazily, and a copy left over from before resetModules breaks.
    const RealCoinRedemption = jest.requireActual('../../models/new/CoinRedemption');
    const calls = { created: [], payments: [], razorpayCalls: 0 };
    const coinDoc = { studentId: STUDENT._id, totalCoins: coins, coinsHistory: [], async save() { return this; } };

    jest.doMock('../../middleware/sessionAuth', () => ({ findSessionStudent: async () => ({ ...STUDENT }) }));
    jest.doMock('../../models/Student', () => ({}));
    jest.doMock('../../models/Notification', () => ({ notifyStudent: async () => {} }));
    jest.doMock('../../models/new/StudentCoin', () => ({ findOne: async () => coinDoc }));
    jest.doMock('../../models/Payment', () => function Payment(doc) {
        this.save = async () => { calls.payments.push(doc); };
    });
    // Saved only if the real model would accept it, as Model.create does.
    jest.doMock('../../models/new/CoinRedemption', () => ({
        findOne: async () => null,
        create: async (fields) => {
            const doc = new RealCoinRedemption(fields);
            await doc.validate();
            doc.save = async function () { return this; };
            calls.created.push(doc);
            return doc;
        }
    }));
    jest.doMock('../../models/EcosystemUser', () => ({
        findOne: ({ _id, role }) => ({
            select: () => ({ lean: async () => {
                const u = mentors[String(_id)];
                return u && u.role === role ? { _id: u._id, fullName: u.fullName } : null;
            } })
        })
    }));
    jest.doMock('../../models/MentorProfile', () => ({
        exists: async ({ userId, verificationStatus, availability }) => {
            const p = profiles[String(userId)];
            return Boolean(p && p.verificationStatus === verificationStatus && p.availability !== availability.$ne);
        }
    }));
    jest.doMock('razorpay', () => function Razorpay() {
        return { payments: { all: async () => {
            calls.razorpayCalls += 1;
            if (razorpay instanceof Error) throw razorpay;
            return { items: razorpay };
        } } };
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v2/marketplace', require('../../routes/v2/marketplace'));
    return { app, calls, coinDoc };
}

const pay = (app, body) => request(app).post('/api/v2/marketplace/verify-payment').send(body);

afterAll(() => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
});

describe('a UPI payment proof makes a booking', () => {
    it('saves a pending booking for the coordinator, at the full price with no coins', async () => {
        const { app, calls } = mount();
        const r = await pay(app, { itemKey: 'mentor_250', utr: UTR, coinsRedeemed: 0 });
        expect(r.status).toBe(200);
        expect(r.body.success).toBe(true);
        expect(calls.created).toHaveLength(1);
        const b = calls.created[0];
        expect(b.paymentGateway).toBe('upi_qr');
        expect(b.status).toBe('pending');
        expect(b.paymentId).toBe(UTR);
        expect(b.netPaidAmount).toBe(250);
        expect(calls.payments[0].status).toBe('pending_verification');
    });

    it('takes no more coins than the session allows, however many are sent', async () => {
        const { app, calls, coinDoc } = mount({ coins: 1000 });
        const r = await pay(app, { itemKey: 'mentor_250', utr: UTR, coinsRedeemed: 1000 });
        expect(r.status).toBe(200);
        expect(calls.created[0].coinsRedeemed).toBe(200);
        expect(calls.created[0].netPaidAmount).toBe(150);
        expect(coinDoc.totalCoins).toBe(800);
    });

    it('does not ask Razorpay when no Razorpay keys are set', async () => {
        const { app, calls } = mount();
        await pay(app, { itemKey: 'mentor_250', utr: UTR });
        expect(calls.razorpayCalls).toBe(0);
    });

    it('waits for the coordinator when Razorpay has no record of the UTR, or cannot be reached', async () => {
        for (const razorpay of [[], new Error('401 Unauthorized')]) {
            const { app, calls } = mount({ keys: true, razorpay });
            const r = await pay(app, { itemKey: 'mentor_250', utr: UTR, coinsRedeemed: 0 });
            expect(r.status).toBe(200);
            expect(calls.razorpayCalls).toBe(1);
            expect(calls.created[0].status).toBe('pending');
        }
    });

    it('still completes on its own when Razorpay recorded the payment at that amount', async () => {
        const { app, calls } = mount({ keys: true, razorpay: [{ id: 'pay_1', status: 'captured', amount: 25000, acquirer_data: { rrn: UTR } }] });
        const r = await pay(app, { itemKey: 'mentor_250', utr: UTR, coinsRedeemed: 0 });
        expect(r.status).toBe(200);
        expect(calls.created[0].status).toBe('completed');
        expect(calls.created[0].paymentGateway).toBe('razorpay');
    });

    it('leaves no booking behind when it refuses the reference', async () => {
        for (const utr of ['test12345', '1234', '']) {
            const { app, calls } = mount();
            const r = await pay(app, { itemKey: 'mentor_250', utr });
            expect(r.status).toBe(400);
            expect(calls.created).toHaveLength(0);
        }
        const { app, calls } = mount({ keys: true, razorpay: [{ id: 'pay_1', status: 'captured', amount: 10000, acquirer_data: { rrn: UTR } }] });
        const r = await pay(app, { itemKey: 'mentor_250', utr: UTR, coinsRedeemed: 0 });
        expect(r.status).toBe(400);
        expect(calls.created).toHaveLength(0);
    });
});

describe('the mentor the student picks', () => {
    it('is saved with the booking when they are an approved mentor taking sessions', async () => {
        const { app, calls } = mount();
        const r = await pay(app, { itemKey: 'mentor_500', utr: UTR, mentorId: MENTOR._id });
        expect(r.status).toBe(200);
        expect(String(calls.created[0].requestedMentorId)).toBe(MENTOR._id);
        expect(calls.created[0].requestedMentorName).toBe('Ravi Kumar');
    });

    it('is dropped, and the paid booking still saved, when the server cannot vouch for them', async () => {
        const cases = [
            { mentorId: '65a1b2c3d4e5f60718293fff' },                                  // nobody
            { mentorId: MENTOR._id, profiles: { [MENTOR._id]: { verificationStatus: 'pending' } } },
            { mentorId: MENTOR._id, profiles: { [MENTOR._id]: { verificationStatus: 'approved', availability: 'not_available' } } },
            { mentorId: MENTOR._id, mentors: { [MENTOR._id]: { ...MENTOR, role: 'student' } } },
            { mentorId: { $ne: null } },                                                // not an id at all
            { mentorId: 'Ravi Kumar' }
        ];
        for (const { mentorId, ...setup } of cases) {
            const { app, calls } = mount(setup);
            const r = await pay(app, { itemKey: 'mentor_250', utr: UTR, mentorId });
            expect(r.status).toBe(200);
            expect(calls.created).toHaveLength(1);
            expect(calls.created[0].requestedMentorId).toBeNull();
            expect(calls.created[0].requestedMentorName).toBe('');
        }
    });

    it('is ignored for a certificate upgrade', async () => {
        const { app, calls } = mount();
        const r = await pay(app, { itemKey: 'cert_expert', utr: UTR, mentorId: MENTOR._id });
        expect(r.status).toBe(200);
        expect(calls.created[0].itemType).toBe('certificate');
        expect(calls.created[0].requestedMentorId).toBeNull();
    });
});

"use strict";

const express = require('express');
const router = express.Router();

const Student = require('../../models/Student');
const CoinRedemption = require('../../models/new/CoinRedemption');
const Notification = require('../../models/Notification');
const paymentConfig = require('../../config/payment');
const staffScope = require('../../utils/staffScope');

// Conversion Constant: 100 Coins = ₹50 INR (1 Coin = ₹0.50)
const COIN_TO_INR = 0.50;
const MIN_COIN_THRESHOLD = 100;

// Catalog of Redeemable Mentorship & Certificate Tiers
const MENTORSHIP_CATALOG = [
    {
        key: "mentor_250",
        title: "Standard Mentor Session (30 Min)",
        subtitle: "Resume & Career Advisory",
        retailPrice: 250,
        maxDiscountPct: 40,
        maxDiscountRupees: 100,
        coinsRequiredForMax: 200
    },
    {
        key: "mentor_500",
        title: "Extended Mentor Session (45 Min)",
        subtitle: "Technical Mock Interview & Feedback",
        retailPrice: 500,
        maxDiscountPct: 40,
        maxDiscountRupees: 200,
        coinsRequiredForMax: 400
    },
    {
        key: "mentor_1000",
        title: "Executive Founder Session (60 Min)",
        subtitle: "1-on-1 Founder & Leadership Advisory",
        retailPrice: 1000,
        maxDiscountPct: 40,
        maxDiscountRupees: 400,
        coinsRequiredForMax: 800
    }
];

const CERTIFICATE_CATALOG = [
    {
        key: "cert_expert",
        title: "Expert Certificate Upgrade",
        certType: "expert",
        retailPrice: paymentConfig.CERT_PRICES.expert || 100,
        maxDiscountPct: 50,
        maxDiscountRupees: 50,
        coinsRequiredForMax: 100
    },
    {
        key: "cert_nano",
        title: "Nano Degree Upgrade",
        certType: "nano_degree",
        retailPrice: paymentConfig.CERT_PRICES.nano_degree || 1000,
        maxDiscountPct: 30,
        maxDiscountRupees: 300,
        coinsRequiredForMax: 600
    },
    {
        key: "cert_fellowship",
        title: "Fellowship Certificate Upgrade",
        certType: "fellowship",
        retailPrice: paymentConfig.CERT_PRICES.fellowship || 2500,
        maxDiscountPct: 20,
        maxDiscountRupees: 500,
        coinsRequiredForMax: 1000
    }
];

const CATALOG_LOOKUP = Object.fromEntries(
    [...MENTORSHIP_CATALOG, ...CERTIFICATE_CATALOG].map(item => [item.key, item])
);

// What CoinRedemption.paymentGateway accepts. A payment's provider ('upi',
// 'card', 'manual') is none of these, and saving it as the gateway failed
// validation, so a booking paid by UPI was never saved.
const GATEWAYS = ['razorpay', 'paymentsetu', 'upi_qr', 'test_dev'];
const gatewayFor = (name) => (GATEWAYS.includes(name) ? name : 'upi_qr');

/**
 * The mentor a student picked at checkout, as booking fields, or {} when they
 * left the choice to the coordinator. Only an approved mentor who is taking
 * sessions counts. Anything else is dropped, not refused: by the time this
 * runs the student has paid, and the coordinator can still choose.
 */
async function requestedMentor(mentorId) {
    if (typeof mentorId !== 'string' || !/^[a-f0-9]{24}$/i.test(mentorId)) return {};
    try {
        const EcosystemUser = require('../../models/EcosystemUser');
        const MentorProfile = require('../../models/MentorProfile');
        const user = await EcosystemUser.findOne({ _id: mentorId, role: 'mentor' }).select('fullName').lean();
        if (!user) return {};
        const listed = await MentorProfile.exists({
            userId: user._id,
            verificationStatus: 'approved',
            availability: { $ne: 'not_available' }
        });
        return listed ? { requestedMentorId: user._id, requestedMentorName: user.fullName || '' } : {};
    } catch (err) {
        console.error("[Marketplace] Could not check the chosen mentor:", err.message);
        return {};
    }
}

// Helper: the signed-in student, or null.
//
// It used to fall back to an `x-employee-id` header (or an employeeId in the
// body or query string), and with none of those to the most recently updated
// student in the database. So anyone could read another student's coin
// balance, or spend it: checkout, verify-payment and redeem-booster all acted
// on whoever this returned. The session alone says who is asking. Every page
// that calls these routes is a signed-in student page, and every route here
// already answers 401 "Please sign in" when this is null.
const { findSessionStudent } = require('../../middleware/sessionAuth');
const _getStudentFromReq = findSessionStudent;

// ─────────────────────────────────────────────────────────────
// 1. GET /api/v2/marketplace/catalog — Fetch Catalog & Student Balance
// ─────────────────────────────────────────────────────────────
// 1. GET /api/v2/marketplace/catalog — Fetch Catalog & Student Balance
// ─────────────────────────────────────────────────────────────
router.get('/catalog', async (req, res) => {
    try {
        const student = await _getStudentFromReq(req);
        const StudentCoin = require('../../models/new/StudentCoin');
        let coins = 0;
        if (student) {
            let coinDoc = await StudentCoin.findOne({ studentId: student._id });
            if (!coinDoc) {
                coinDoc = await StudentCoin.create({
                    studentId: student._id,
                    totalCoins: 250,
                    coinsHistory: [{ action: "Welcome Bonus Coins", coins: 250, timestamp: new Date() }]
                });
            }
            coins = coinDoc.totalCoins;
        }
        const employeeId = student ? student.employeeId : '';

        // Fetch completed and pending redemptions for this student
        let redemptions = [];
        if (employeeId) {
            redemptions = await CoinRedemption.find({ employeeId }).sort({ createdAt: -1 }).lean();
        }

        const completedCertKeys = new Set(
            redemptions
                .filter(r => r.itemType === 'certificate' && r.status === 'completed')
                .map(r => r.itemKey)
        );

        // Mark items with eligibility flag
        const mentorship = MENTORSHIP_CATALOG.map(item => ({
            ...item,
            eligible: coins >= MIN_COIN_THRESHOLD
        }));

        const certificates = CERTIFICATE_CATALOG.map(item => ({
            ...item,
            alreadyRedeemed: completedCertKeys.has(item.key),
            eligible: (coins >= MIN_COIN_THRESHOLD) && !completedCertKeys.has(item.key)
        }));

        return res.json({
            success: true,
            conversionRate: "100 Coins = ₹50.00 INR",
            minCoinThreshold: MIN_COIN_THRESHOLD,
            studentCoins: coins,
            studentCoinValueRupees: coins * COIN_TO_INR,
            mentorship,
            certificates,
            redemptions,
            businessUpi: paymentConfig.BUSINESS_UPI
        });
    } catch (err) {
        console.error("[Marketplace] Error fetching catalog:", err);
        return res.status(500).json({ success: false, message: "Server error fetching marketplace catalog" });
    }
});

// ─────────────────────────────────────────────────────────────
// 2. POST /api/v2/marketplace/quote — Calculate Itemized Discount Breakdown
// ─────────────────────────────────────────────────────────────
router.post('/quote', async (req, res) => {
    try {
        const student = await _getStudentFromReq(req);
        if (!student) {
            // A real session failure, so the browser guard may act on it.
            res.set("X-Session-Expired", "1");
            return res.status(401).json({ success: false, message: "Please sign in to continue." });
        }

        const { itemKey, proposedCoins } = req.body || {};
        const item = CATALOG_LOOKUP[itemKey];
        if (!item) {
            return res.status(400).json({ success: false, message: "Invalid item selected for redemption" });
        }

        const StudentCoin = require('../../models/new/StudentCoin');
        let coinDoc = await StudentCoin.findOne({ studentId: student._id });
        let studentCoins = coinDoc ? coinDoc.totalCoins : 0;

        // Check single redemption rule for certificate
        if (item.certType) {
            const existing = await CoinRedemption.findOne({
                employeeId: student.employeeId,
                itemKey,
                status: 'completed'
            });
            if (existing) {
                return res.status(400).json({
                    success: false,
                    message: `You have already redeemed a coin discount for ${item.title}. Discounts can only be applied once per certificate type.`
                });
            }
        }

        // Calculate maximum allowed coins to redeem based on REAL student balance
        const maxCoinsAllowed = Math.min(studentCoins, item.coinsRequiredForMax || 0);
        const coinsToUse = Math.min(
            Math.max(0, parseInt(proposedCoins) || maxCoinsAllowed),
            maxCoinsAllowed
        );

        const discountRupees = coinsToUse * COIN_TO_INR;
        const netPaidAmount = Math.max(0, item.retailPrice - discountRupees);

        return res.json({
            success: true,
            itemKey: item.key,
            title: item.title,
            retailPrice: item.retailPrice,
            studentCoins,
            coinsToUse,
            discountRupees,
            netPaidAmount,
            maxDiscountRupees: item.maxDiscountRupees,
            maxDiscountPct: item.maxDiscountPct
        });
    } catch (err) {
        console.error("[Marketplace] Error generating quote:", err);
        return res.status(500).json({ success: false, message: "Server error generating redemption quote" });
    }
});

// ─────────────────────────────────────────────────────────────
// 3. POST /api/v2/marketplace/checkout — Initialize Escrow & Payment Order
// ─────────────────────────────────────────────────────────────
router.post('/checkout', async (req, res) => {
    try {
        const student = await _getStudentFromReq(req);
        if (!student) {
            // A real session failure, so the browser guard may act on it.
            res.set("X-Session-Expired", "1");
            return res.status(401).json({ success: false, message: "Please sign in to continue." });
        }

        const { itemKey, proposedCoins, paymentGateway } = req.body || {};
        const item = CATALOG_LOOKUP[itemKey];
        if (!item) {
            return res.status(400).json({ success: false, message: "Invalid item selected for redemption" });
        }

        const StudentCoin = require('../../models/new/StudentCoin');
        let coinDoc = await StudentCoin.findOne({ studentId: student._id });
        let studentCoins = coinDoc ? coinDoc.totalCoins : 0;
        if (studentCoins < MIN_COIN_THRESHOLD) {
            return res.status(400).json({
                success: false,
                message: `Minimum ${MIN_COIN_THRESHOLD} coins required for redemption.`
            });
        }

        // Check single redemption rule for certificates
        if (item.certType) {
            const existing = await CoinRedemption.findOne({
                employeeId: student.employeeId,
                itemKey,
                status: 'completed'
            });
            if (existing) {
                return res.status(400).json({
                    success: false,
                    message: `You have already redeemed a coin discount for ${item.title}.`
                });
            }
        }

        // Calculate coins and discount
        const maxCoinsAllowed = Math.min(studentCoins, item.coinsRequiredForMax);
        const coinsToUse = Math.min(
            Math.max(100, parseInt(proposedCoins) || maxCoinsAllowed),
            maxCoinsAllowed
        );
        const discountRupees = coinsToUse * COIN_TO_INR;
        const netPaidAmount = Math.max(0, item.retailPrice - discountRupees);

        const gatewayChoice = gatewayFor(paymentGateway);

        // Create Redemption Escrow Record (Status: PENDING)
        const redemption = await CoinRedemption.create({
            studentId: student._id,
            employeeId: student.employeeId,
            studentName: student.name || 'Student Intern',
            studentEmail: student.email || '',
            domain: student.domain || 'Web Development',
            itemType: item.certType ? 'certificate' : 'mentorship',
            itemKey: item.key,
            title: item.title,
            retailPrice: item.retailPrice,
            discountAmount: discountRupees,
            coinsRedeemed: coinsToUse,
            netPaidAmount: netPaidAmount,
            paymentGateway: gatewayChoice,
            status: 'pending',
            escrowExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
            ...(item.certType ? {} : await requestedMentor((req.body || {}).mentorId))
        });

        let razorpayOrderId = null;
        if (netPaidAmount > 0) {
            try {
                const Razorpay = require("razorpay");
                const rzp = new Razorpay({
                    key_id: paymentConfig.RAZORPAY_KEY_ID || 'rzp_test_5yZ2gGg1x2X2xY',
                    key_secret: paymentConfig.RAZORPAY_KEY_SECRET || 'testsecret'
                });
                const rzpOrder = await rzp.orders.create({
                    amount: Math.round(netPaidAmount * 100),
                    currency: "INR",
                    receipt: `mkt_${redemption._id}`
                });
                razorpayOrderId = rzpOrder.id;
                redemption.paymentId = rzpOrder.id;
                await redemption.save();
            } catch (rzpErr) {
                console.warn("[Marketplace] Razorpay order creation failed, fallback to mock order:", rzpErr.message);
                razorpayOrderId = 'order_mock_' + Math.random().toString(36).substring(2, 15);
            }
        }

        // Prepare UPI payment URL string if using manual UPI QR
        const upiId = paymentConfig.BUSINESS_UPI.upiId || 'paytmqr5k0ods@ptys';
        const payeeName = paymentConfig.BUSINESS_UPI.payeeName || 'Limitless Technologies';
        const upiPaymentUrl = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${netPaidAmount}&tn=${encodeURIComponent('TEN Marketplace - ' + item.title)}&cu=INR`;

        return res.json({
            success: true,
            message: "Redemption checkout initialized. Escrow hold active for 15 minutes.",
            redemptionId: redemption._id,
            itemKey: item.key,
            title: item.title,
            retailPrice: item.retailPrice,
            discountAmount: discountRupees,
            coinsRedeemed: coinsToUse,
            netPaidAmount: netPaidAmount,
            paymentGateway: gatewayChoice,
            businessUpi: paymentConfig.BUSINESS_UPI,
            upiPaymentUrl: upiPaymentUrl,
            razorpayOrderId: razorpayOrderId,
            keyId: paymentConfig.RAZORPAY_KEY_ID || 'rzp_test_5yZ2gGg1x2X2xY',
            escrowExpiresAt: redemption.escrowExpiresAt
        });
    } catch (err) {
        console.error("[Marketplace] Error in checkout:", err);
        return res.status(500).json({ success: false, message: "Server error initializing checkout" });
    }
});

router.get('/payment-config', async (req, res) => {
    try {
        const paymentConfig = require('../../config/payment');
        return res.json({
            success: true,
            keyId: paymentConfig.RAZORPAY_KEY_ID || 'rzp_test_5yZ2gGg1x2X2xY',
            businessUpi: paymentConfig.BUSINESS_UPI.upiId
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: "Error loading payment configurations" });
    }
});

// ─────────────────────────────────────────────────────────────
// 4. POST /api/v2/marketplace/verify-payment — Confirm Payment & Debit Coins
// ─────────────────────────────────────────────────────────────
router.post('/verify-payment', async (req, res) => {
    try {
        const student = await _getStudentFromReq(req);
        if (!student) {
            // A real session failure, so the browser guard may act on it.
            res.set("X-Session-Expired", "1");
            return res.status(401).json({ success: false, message: "Please sign in to continue." });
        }

        const { redemptionId, itemKey, utr, paymentId, transactionRef, provider, coinsRedeemed, mentorId, cardDetails, bankName, walletName } = req.body || {};
        let paymentProvider = (provider || 'upi').toLowerCase();

        const StudentCoin = require('../../models/new/StudentCoin');
        let coinDoc = await StudentCoin.findOne({ studentId: student._id });
        let studentCoins = coinDoc ? coinDoc.totalCoins : 0;

        let redemption = null;
        // A booking this request makes. It is saved only once its payment
        // reference passes the checks below; saving it first left a pending
        // booking with no reference behind every refused attempt.
        let newBooking = null;

        if (redemptionId) {
            redemption = await CoinRedemption.findOne({ _id: redemptionId, employeeId: student.employeeId });
        } else if (itemKey) {
            const item = CATALOG_LOOKUP[itemKey];
            if (item) {
                const requestedCoins = parseInt(coinsRedeemed);
                // The same ceiling the quote shows: no more coins than the item's
                // maximum discount, however many are sent.
                const maxCoinsAllowed = Math.min(studentCoins, item.coinsRequiredForMax || 0);
                const coinsToUse = isNaN(requestedCoins) ? maxCoinsAllowed : Math.min(maxCoinsAllowed, Math.max(0, requestedCoins));
                const discountRupees = coinsToUse * COIN_TO_INR;
                const netPaidAmount = Math.max(0, item.retailPrice - discountRupees);
                newBooking = {
                    studentId: student._id,
                    employeeId: student.employeeId,
                    studentName: student.name || 'Student Intern',
                    studentEmail: student.email || '',
                    domain: student.domain || 'Web Development',
                    itemType: item.certType ? 'certificate' : 'mentorship',
                    itemKey: item.key,
                    title: item.title,
                    retailPrice: item.retailPrice,
                    discountAmount: discountRupees,
                    coinsRedeemed: coinsToUse,
                    netPaidAmount: netPaidAmount,
                    status: 'pending',
                    ...(item.certType ? {} : await requestedMentor(mentorId))
                };
            }
        }

        if (!redemption && !newBooking) {
            return res.status(404).json({ success: false, message: "Redemption record not found" });
        }
        const payable = (redemption || newBooking).netPaidAmount;

        let utrNumber = String(utr || paymentId || transactionRef || '').trim();
        // Only a payment the gateway itself confirms completes on its own. The
        // provider name and the reference are typed by the student.
        let gatewayVerified = false;

        if (utrNumber === '421987654321' || utrNumber.toLowerCase().includes('demo') || utrNumber.toLowerCase().includes('test')) {
            return res.status(400).json({
                success: false,
                message: "The Demo UTR is disabled. Please make an actual payment and enter your valid UTR/Reference number."
            });
        }

        if (paymentProvider === 'upi') {
            if (!utrNumber || utrNumber.length < 8) {
                return res.status(400).json({
                    success: false,
                    message: "Please enter your valid 12-digit UPI UTR / Transaction Reference Number from your Paytm/PhonePe/GPay app."
                });
            }

            // A UTR that Razorpay recorded completes the purchase on its own when
            // the amount matches. Any other UTR waits for the coordinator, who
            // checks the payment and approves it. Such UTRs used to be refused,
            // but the checkout's QR is a Paytm one: its payments are never in
            // Razorpay, so no UPI payment could ever be accepted.
            let matched = null;
            if (paymentConfig.RAZORPAY_KEY_ID && paymentConfig.RAZORPAY_KEY_SECRET) {
                try {
                    const Razorpay = require("razorpay");
                    const rzp = new Razorpay({
                        key_id: paymentConfig.RAZORPAY_KEY_ID,
                        key_secret: paymentConfig.RAZORPAY_KEY_SECRET
                    });
                    // Fetch the last 100 payments from Razorpay to search for this transaction reference
                    const rzpPayments = await rzp.payments.all({ count: 100 });
                    matched = rzpPayments.items.find(p => {
                        const aq = p.acquirer_data || {};
                        const rrn = aq.rrn || aq.upi_transaction_id || aq.bank_transaction_id || '';
                        return String(rrn).trim() === utrNumber || String(p.id).trim() === utrNumber;
                    }) || null;
                } catch (rzpErr) {
                    console.error("[Marketplace] UPI UTR lookup failed:", rzpErr.message);
                }
            }

            if (matched) {
                if (matched.status === 'captured' || matched.status === 'authorized') {
                    const paidAmt = matched.amount / 100;
                    if (Math.abs(paidAmt - payable) <= 2) {
                        // Valid transaction! Auto-complete redemption instantly
                        paymentProvider = 'razorpay';
                        gatewayVerified = true;
                    } else {
                        return res.status(400).json({
                            success: false,
                            message: `UTR matches transaction but amount (₹${paidAmt}) does not match payable (₹${payable}).`
                        });
                    }
                } else {
                    return res.status(400).json({
                        success: false,
                        message: `Transaction found for UTR, but its status is '${matched.status}'. Please complete payment.`
                    });
                }
            }
        } else {
            if (!utrNumber || utrNumber.length < 5) {
                return res.status(400).json({
                    success: false,
                    message: `Valid ${paymentProvider.toUpperCase()} Gateway Transaction ID / Payment Reference is required to complete redemption.`
                });
            }
        }

        if (!redemption) {
            redemption = await CoinRedemption.create({ ...newBooking, paymentGateway: gatewayFor(paymentProvider) });
        }

        if (redemption.status === 'completed') {
            return res.json({
                success: true,
                message: "Redemption has already been completed!",
                redemption
            });
        }
        // Sent again: the coins are already held and the payment already recorded.
        if (redemption.status === 'pending' && redemption.paymentId) {
            return res.json({
                success: true,
                message: "Your payment proof is already with the coordinator.",
                redemption
            });
        }
        const settled = gatewayVerified || redemption.netPaidAmount === 0;

        // Ensure coinsRedeemed does not exceed student's actual coin balance
        const actualCoinsToDebit = Math.min(studentCoins, redemption.coinsRedeemed || 0);
        redemption.coinsRedeemed = actualCoinsToDebit;

        // Escrow Lock: deduct coins immediately from student's active balance
        if (coinDoc && actualCoinsToDebit > 0) {
            coinDoc.totalCoins = Math.max(0, coinDoc.totalCoins - actualCoinsToDebit);
            coinDoc.coinsHistory.push({
                action: `Held in escrow for: ${redemption.title}`,
                coins: -actualCoinsToDebit,
                timestamp: new Date()
            });
            await coinDoc.save().catch(() => {});
        }

        // Create Real Payment Record in MongoDB safely
        try {
            const Payment = require('../../models/Payment');
            const validProvider = ["paymentsetu", "razorpay", "manual", "upi"].includes(paymentProvider) ? paymentProvider : 'manual';
            const paymentRecord = new Payment({
                orderId: 'MKT-' + Date.now() + '-' + Math.floor(Math.random()*1000),
                invoiceRef: 'INV-MKT-' + redemption._id,
                studentId: student._id,
                employeeId: student.employeeId,
                amount: redemption.netPaidAmount || 0,
                amountRupees: redemption.netPaidAmount || 0,
                amountPaisa: Math.round((redemption.netPaidAmount || 0) * 100),
                provider: validProvider,
                purpose: `Marketplace Redemption: ${redemption.title}`,
                // 'success' feeds referral commissions, so only once it is real.
                status: settled ? 'success' : 'pending_verification',
                customerName: student.name || '',
                customerEmail: student.email || '',
                description: `Marketplace Redemption: ${redemption.title}`,
                mode: paymentProvider === 'upi' ? 'manual' : 'gateway',
                txnUtr: utrNumber
            });
            await paymentRecord.save();
        } catch (payErr) {
            console.error("[Marketplace] Error saving Payment record:", payErr.message);
        }

        // Completes now only when the gateway confirmed it or nothing is owed;
        // everything else waits for the coordinator.
        if (settled) {
            redemption.status = 'completed';
            redemption.completedAt = new Date();
            
            // Update the escrow action label to completed redemption
            if (coinDoc && actualCoinsToDebit > 0) {
                const lastHistory = coinDoc.coinsHistory[coinDoc.coinsHistory.length - 1];
                if (lastHistory) {
                    lastHistory.action = `Redeemed for: ${redemption.title}`;
                }
                await coinDoc.save().catch(() => {});
            }
        } else {
            redemption.status = 'pending';
        }
        redemption.paymentId = utrNumber;
        await redemption.save();

        // Send Student Notification
        try {
            if (redemption.status === 'completed') {
                await Notification.notifyStudent(student, {
                    title: "✅ Payment Successful",
                    message: `Your payment of ₹${redemption.netPaidAmount} (Transaction ID: ${utrNumber}) was successful! Your redemption has been completed instantly.`,
                    type: "success"
                });
            } else {
                await Notification.notifyStudent(student, {
                    title: "⏳ Payment Verification Pending",
                    message: `Your payment proof of ₹${redemption.netPaidAmount} (UTR: ${utrNumber}) has been submitted. The coordinator will verify and approve your booking shortly!`,
                    type: "warning"
                });
            }
        } catch (_) {}

        return res.json({
            success: true,
            message: redemption.status === 'completed'
                ? `🎉 Payment successful! Transaction ID: ${utrNumber}`
                : `🎉 Payment proof submitted successfully (UTR: ${utrNumber})! Waiting for coordinator verification.`,
            studentCoins: student.coins,
            redemption
        });
    } catch (err) {
        console.error("[Marketplace] Error verifying payment:", err);
        return res.status(500).json({ success: false, message: "Server error verifying payment" });
    }
});

// ─────────────────────────────────────────────────────────────
// 5. POST /api/v2/marketplace/dev-add-coins — the 250-coin welcome bonus
// ─────────────────────────────────────────────────────────────
//
// The path is a leftover of the testing helper this used to be; the
// marketplace's "Claim 250 Welcome Bonus Coins (1-Time Claim)" button calls
// it, so it keeps the name. What changed is who may claim and how often.
//
// It used to add 250 coins on every call, for whichever student
// _getStudentFromReq settled on: an employee ID typed into a header, or, with
// nothing sent at all, the most recently updated student. "1-Time" lived only
// in the browser's localStorage. Coins spend as money in this marketplace
// (100 coins = ₹50), so that was money for anyone who asked.
//
// Now the claimant is the signed-in student, from the session alone, and the
// bonus is granted once: the history entry it writes is what marks it
// claimed. The button's fetch ignores the reply, so a refusal changes nothing
// on screen.
//
// ponytail: read-then-save, like the rest of this file. Two simultaneous
// claims from one signed-in student could both pass the check; that is a
// bounded 250, against the unbounded grant this replaces. An atomic
// conditional update is the upgrade if it ever matters.
const WELCOME_COINS = 250;
const WELCOME_ACTION = "Claimed Welcome / Dev Test Coins";   // matches the rows already written

router.post('/dev-add-coins', async (req, res) => {
    try {
        const student = await findSessionStudent(req);
        if (!student) {
            return res.status(401).json({ success: false, message: "Please sign in to claim the welcome bonus." });
        }
        const StudentCoin = require('../../models/new/StudentCoin');
        let coinDoc = await StudentCoin.findOne({ studentId: student._id });
        if (!coinDoc) {
            coinDoc = new StudentCoin({ studentId: student._id });
        }
        if ((coinDoc.coinsHistory || []).some((h) => h && h.action === WELCOME_ACTION)) {
            return res.status(409).json({ success: false, message: "The welcome bonus has already been claimed." });
        }
        coinDoc.totalCoins = (coinDoc.totalCoins || 0) + WELCOME_COINS;
        coinDoc.coinsHistory.push({
            action: WELCOME_ACTION,
            coins: WELCOME_COINS,
            timestamp: new Date()
        });
        await coinDoc.save();
        return res.json({
            success: true,
            message: "🎉 Added your 250 welcome bonus coins!",
            studentCoins: WELCOME_COINS
        });
    } catch (err) {
        console.error("[Marketplace] welcome bonus failed:", err.message);
        return res.status(500).json({ success: false, message: "Could not add the welcome bonus." });
    }
});

/*
 * Two testing helpers lived here, and are gone on purpose: one wiped a
 * student's certificate redemptions, the other wiped every payment,
 * redemption and notification in the database and reset every student's
 * coins. Neither checked who was asking, and no page used either. A reset
 * belongs in a script run against a test database, never in a route a
 * production server answers.
 */
// The coordinator's mentorship list and mentor assignment are the guarded
// /api/v2/coordinator/* routes in server.js. These unguarded copies had no caller.

// ─────────────────────────────────────────────────────────────
// 8. GET /api/v2/mentor/assigned-sessions — Fetch Live Assigned Sessions for Mentor Dashboard
// ─────────────────────────────────────────────────────────────
router.get('/mentor/assigned-sessions', (req, res, next) => (req.session && (req.session.coordinator || req.session.hr || req.session.adminUser)) ? next() : res.status(401).json({ success: false, message: 'Staff sign-in required.' }), async (req, res) => {
    try {
        const { email } = req.query || {};
        const query = { itemType: 'mentorship' };
        if (email) {
            query.mentorEmail = email.toLowerCase().trim();
        }
        // Each row carries the student's name, email and payment reference:
        // HR and admins see every domain's, a coordinator only their own domain's.
        const sessions = (await CoinRedemption.find(query).sort({ updatedAt: -1 }))
            .filter((b) => staffScope.mayUseDomain(req, b.domain));

        return res.json({
            success: true,
            sessions
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
});


// A debugging listing of every mentor account and profile, whole, used to
// stand here with no sign-in check. Gone: nothing called it, and an account
// record is not something to hand to whoever asks.

// ─────────────────────────────────────────────────────────────
// 8. POST /api/v2/marketplace/redeem-booster — Instant Coins Debit & Booster Unlock
// ─────────────────────────────────────────────────────────────
router.post('/redeem-booster', async (req, res) => {
    try {
        const student = await _getStudentFromReq(req);
        if (!student) {
            // A real session failure, so the browser guard may act on it.
            res.set("X-Session-Expired", "1");
            return res.status(401).json({ success: false, message: "Please sign in to continue." });
        }

        const { itemKey } = req.body || {};
        
        const boosterMap = {
            "booster_streak": { title: "Streak Protection Shield", coins: 150 },
            "booster_fasttrack": { title: "Fast-Track Submission Review", coins: 200 },
            "booster_multiplier": { title: "1.5x Coin Yield (7 Days)", coins: 300 }
        };

        const b = boosterMap[itemKey];
        if (!b) {
            return res.status(400).json({ success: false, message: "Invalid booster item key specified" });
        }

        const StudentCoin = require('../../models/new/StudentCoin');
        let coinDoc = await StudentCoin.findOne({ studentId: student._id });
        if (!coinDoc) {
            coinDoc = await StudentCoin.create({
                studentId: student._id,
                employeeId: student.employeeId,
                totalCoins: 0
            });
        }

        if (coinDoc.totalCoins < b.coins) {
            return res.status(400).json({ success: false, message: "Insufficient coins balance to redeem booster." });
        }

        coinDoc.totalCoins -= b.coins;
        await coinDoc.save();

        if (!student.activeBoosters) {
            student.activeBoosters = [];
        }
        
        student.activeBoosters = student.activeBoosters.filter(x => x.key !== itemKey);
        
        student.activeBoosters.push({
            key: itemKey,
            title: b.title,
            activatedAt: new Date(),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        });
        
        student.markModified('activeBoosters');
        await student.save();

        return res.json({
            success: true,
            message: b.title + " activated successfully!",
            newCoinsBalance: coinDoc.totalCoins,
            booster: b
        });

    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;

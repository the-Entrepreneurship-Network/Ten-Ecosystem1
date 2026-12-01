'use strict';

/**
 * Paid things must be paid for:
 *   - the payment webhook is always signature-checked (it used to skip the
 *     check when the signature headers were simply left off);
 *   - the marketplace completes a purchase on its own only when the gateway
 *     confirmed the payment or nothing is owed; a typed reference waits for
 *     the coordinator, and its payment row is not 'success' until then;
 *   - no made-up coin balance funds a discount;
 *   - sending the same proof again, or approving twice, changes nothing.
 * The sandbox run in the PR exercises each of these live.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const payment = read('routes/v2/payment.js');
const marketplace = read('routes/v2/marketplace.js');
const server = read('server.js');

test('the webhook refuses a request without a signature', () => {
    const hook = payment.slice(payment.indexOf("router.post('/webhook'"));
    expect(hook).toMatch(/if \(!apiKey \|\| !signature \|\| !timestamp\) \{[\s\S]{0,120}return res\.status\(401\)/);
    expect(hook).not.toMatch(/if \(signature && timestamp\)/);
    expect(hook).toMatch(/typeof order_id === 'string'/);
});

test('no made-up coin balance', () => {
    expect(marketplace).not.toMatch(/studentCoins = 500/);
    expect(marketplace).not.toMatch(/totalCoins: 500/);
    expect(server).not.toMatch(/StudentCoin\.create\(\{ studentId: student\._id, totalCoins: 500 \}\)/);
});

test('only a gateway-confirmed or fully coin-paid purchase completes on its own', () => {
    const verify = marketplace.slice(marketplace.indexOf("router.post('/verify-payment'"));
    expect(verify).toMatch(/gatewayVerified = true;/);
    expect(verify).toMatch(/const settled = gatewayVerified \|\| redemption\.netPaidAmount === 0;/);
    expect(verify).toMatch(/status: settled \? 'success' : 'pending_verification'/);
    expect(verify).toMatch(/if \(settled\) \{/);
    expect(verify).not.toMatch(/redemption\.itemType === 'certificate' \|\|/);
    expect(verify).not.toMatch(/paymentProvider === 'razorpay'\) \{/);
});

test('sending the same proof again holds no more coins and records no second payment', () => {
    const verify = marketplace.slice(marketplace.indexOf("router.post('/verify-payment'"));
    const replay = verify.indexOf("if (redemption.status === 'pending' && redemption.paymentId)");
    expect(replay).toBeGreaterThan(-1);
    expect(replay).toBeLessThan(verify.indexOf('Escrow Lock'));
});

test('a booking is decided once, and approving takes no second debit', () => {
    const start = server.indexOf('app.post("/api/v2/coordinator/verify-payment"');
    const route = server.slice(start, server.indexOf('\napp.', start + 10));
    expect(route).toMatch(/redemption\.status === 'completed' \|\| redemption\.status === 'failed'/);
    expect(route).not.toMatch(/coinDoc\.totalCoins = Math\.max\(0, coinDoc\.totalCoins - redemption\.coinsRedeemed\)/);
    expect(route).toMatch(/status: 'pending_verification' \},\s*\{ \$set: \{ status: 'success'/);
    expect(route).toMatch(/status: 'pending_verification' \},\s*\{ \$set: \{ status: 'failed'/);
});

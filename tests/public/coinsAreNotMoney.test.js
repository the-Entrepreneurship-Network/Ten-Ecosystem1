'use strict';

/**
 * Coins are a discount, never cash. Interns kept asking how to withdraw them,
 * because the coin box read like a bank balance ("Equivalent to ₹125.00").
 * The assistant's answers are in tests/routes/assistantChecks.test.js.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');

it('the coin box says coins are not money, and how to earn money', async () => {
    const box = { innerHTML: '' };
    const window = {};
    vm.runInNewContext(read('public/ten-extras.js'), {
        window,
        document: {
            getElementById: (id) => (id === 'ten-x-marketplace' ? box : null), readyState: 'complete',
            createElement: () => ({}), head: { appendChild() {} }
        },
        localStorage: { getItem: () => null, setItem() {} },
        fetch: async () => ({ ok: true, json: async () => ({ success: true, studentCoins: 250 }) }),
        setTimeout() {}
    });
    await window.TenExtras.loadMarketplace('TEN/TEST/1');

    const text = box.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('250 Coins Up to ₹125.00 off (100 Coins = ₹50 off)');
    expect(text).toContain('Coins are not money. You cannot withdraw them or change them into cash.');
    expect(text).toContain('When your friend joins with your link and buys a plan or certificate, you earn a share of what they pay.');
    expect(box.innerHTML).toContain('href="/refer"');
});

it('the Task Journey says the same, and a passed quiz adds no rupees to a balance', () => {
    expect(read('public/v2-tasks.html')).toContain('Coins are not money.</b> You cannot withdraw them or change them into cash.');
    expect(read('public/quiz-portal.html')).not.toContain('added to your balance');
});

it('the help desk does not promise a withdrawal while withdrawals are closed', () => {
    const { answer } = require('../../services/supportDesk/starterAnswers').find((a) => a.key === 'coins-earn-and-use');
    expect(answer).toContain('Coins are not paid out as cash, and there is no withdrawal.');
    expect(answer).toContain('Withdrawals are not open yet.');
    expect(read('public/refer.html')).toContain('Withdrawals are not open yet.');   // when they open, change both
});

'use strict';

/**
 * The pages a fine on a letter is paid on. My Documents offers Pay, or says the
 * payment is being checked; the checkout, opened with ?fine=, starts at the
 * payment and leads back to My Documents. The pages' own code runs here with a
 * made-up server; the server's side is in tests/routes/finePayment.test.js.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (page) => fs.readFileSync(path.join(__dirname, '../../public', page), 'utf8');
const between = (text, from, to) => {
    const at = text.indexOf(from);
    expect(at).toBeGreaterThan(-1);
    return text.slice(at, text.indexOf(to, at));
};

const elements = () => {
    const els = {};
    return { els, getElementById: (id) => (els[id] = els[id] || { value: '', textContent: '', innerHTML: '', appendChild() {} }) };
};

test('My Documents: a Pay button for each fine, or that its payment is being checked', () => {
    const html = read('my-documents.html');
    const document = elements();
    const page = {};
    vm.runInNewContext(between(html, 'function esc(', '\n') + between(html, 'function renderFineNotices(', '\nfunction ') + '\nthis.page.show = renderFineNotices;', { document, page });
    const shown = () => document.els['fine-notices-container'].innerHTML;

    const loc = { id: 'f1', type: 'LOC', label: 'Letter of Completion fine', amount: 100, reason: 'Your attendance is 30% <b>', checking: false };
    page.show([loc, { ...loc, id: 'f2', type: 'LOR', label: 'Letter of Recommendation fine', amount: 50, checking: true }]);
    expect(shown().match(/href="[^"]+"/g)).toEqual(['href="/certificate-checkout.html?fine=f1"']);
    expect(shown()).toContain('>Pay ₹100</a>');
    expect(shown()).toContain('Letter of Recommendation fine — ₹50');
    expect(shown()).toContain('We have your payment and check it within 24 hours');
    expect(shown()).toContain('30% &lt;b&gt;');
    page.show([]);
    expect(shown()).toBe('');
});

/** The checkout page, opened with this query, and a server that answers `server(url, body)`. */
async function checkout(search, server) {
    const html = read('certificate-checkout.html');
    const document = { ...elements(), createElement: () => ({ querySelector: () => ({}) }) };
    const page = { els: document.els, asked: [] };
    vm.runInNewContext(between(html, '/*\n * Buying a course certificate', '</script>'), {
        document, URLSearchParams, location: { search, replace() {} }, window: { scrollTo() {} }, navigator: {},
        fetch: async (url, { body } = {}) => { page.asked.push([url, body && JSON.parse(body)]); return { json: async () => server(url) }; }
    });
    await new Promise((done) => { setTimeout(done, 5); });
    /** The student types this UTR and presses submit. */
    page.submit = (utr) => { document.getElementById('utr').value = utr; return page.els.submitBtn.onclick(); };
    page.open = () => ['panelLoading', 'panelBenefits', 'panelPay', 'panelDone'].filter((id) => document.els[id].hidden === false);
    return page;
}
const ORDER = { success: true, orderId: 'O-1', amount: 100, label: 'Letter of Completion fine', upiId: 'a@b', payeeName: 'TEN', note: 'n', qrUrl: '/q' };

test('the checkout with a fine: opens at the payment, sends the UTR, and leads back to My Documents', async () => {
    const page = await checkout('?fine=f1', () => ORDER);
    expect(page.asked).toEqual([['/api/v2/payment/initiate', { purpose: 'fine_low_attendance', fineId: 'f1' }]]);
    expect(page.open()).toEqual(['panelPay']);
    expect(page.els.pTier.textContent).toBe('Letter of Completion fine');
    expect(page.els.pAmount.textContent).toBe('₹100');
    expect([page.els.back.textContent, page.els.back.href]).toEqual(['← My Documents', '/my-documents.html']);

    await page.submit('4123 4567 8901');
    expect(page.asked[1]).toEqual(['/api/v2/payment/utr-confirm', { orderId: 'O-1', utr: '412345678901' }]);
    expect(page.open()).toEqual(['panelDone']);
    expect(page.els.dText.textContent).toMatch(/email you your letter when it is approved\.$/);
    expect([page.els.dBtn.textContent, page.els.dBtn.href]).toEqual(['Back to My Documents', '/my-documents.html']);
});

test.each([
    ['a fine that cannot be paid', { success: false, message: 'There is nothing to pay here.' }, 'Could not start the payment', 'There is nothing to pay here.'],
    ['one that is being checked', { success: false, verifying: true, message: 'We are checking it.' }, 'Payment submitted', 'We are checking it.']
])('the checkout with %s says so', async (_, answer, title, text) => {
    const page = await checkout('?fine=f1', () => answer);
    expect(page.open()).toEqual(['panelDone']);
    expect([page.els.dTitle.textContent, page.els.dText.textContent, page.els.dBtn.href]).toEqual([title, text, '/my-documents.html']);
});

test('the checkout for a certificate is as before: benefits first, then the payment', async () => {
    const mine = { success: true, expert: { unlocked: true, completionPct: 40 }, prices: { expert: 300 } };
    const page = await checkout('?type=expert', (url) => (/my-certs/.test(url) ? mine : { ...ORDER, amount: 300 }));
    expect(page.open()).toEqual(['panelBenefits']);
    await page.els.toPayBtn.onclick();
    expect(page.asked[1]).toEqual(['/api/v2/payment/initiate', { purpose: 'cert_expert' }]);
    expect(page.els.pTier.textContent).toBe('Tier 1 · Expert Certificate');
    await page.submit('412345678901');
    expect(page.els.dText.textContent).toMatch(/the download then opens on My Certificates\.$/);
    expect(page.els.dBtn.href).toBe('/my-certificates.html');
});

test('the admin portal says which letter a fine is for, and no price of its own', () => {
    const html = read('ten-admin.html');
    const page = {};
    vm.runInNewContext(between(html, 'const PURPOSE_LABELS', '\n// ──') + '\nthis.page.paidFor = paidFor;', { page });
    expect(page.paidFor({ purpose: 'fine_low_attendance', description: 'Letter of Completion fine' })).toBe('Letter of Completion fine');
    expect(page.paidFor({ purpose: 'fine_low_attendance' })).toBe('Attendance fine');
    expect(page.paidFor({ purpose: 'cert_expert', description: 'Expert Certificate' })).toBe('Expert Certificate (₹300)');
    expect(page.paidFor({ purpose: 'studio_x', description: 'y' })).toBe('studio_x');
});

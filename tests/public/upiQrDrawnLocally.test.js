'use strict';

/**
 * The UPI QR a student scans to pay is drawn by this server.
 *
 * Two payment screens took the image from api.qrserver.com (one fell back to
 * Google's chart API). Whoever runs that site decides what the scanned code
 * pays, and the screen shows a broken image whenever the site is unreachable.
 * GET /api/upi-qr draws it locally from config/payment.js (BUSINESS_UPI), the
 * same account the screens print beside the code.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const PUBLIC = path.join(root, 'public');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

/* Sites that turn text into a QR image, and the URL shapes they use. */
const QR_GENERATORS = [
  /api\.qrserver\.com/i, /goqr\.me/i, /create-qr-code/i,
  /chart\.googleapis\.com/i, /chart\.apis\.google\.com/i, /[?&]cht=qr\b/i,
  /quickchart\.io/i, /image-charts\.com/i, /qrcode-monkey\.com/i, /tec-it\.com/i,
  /qr-code-generator\.com/i, /zxing\.org/i, /qrickit\.com/i,
];

/* The page and script files public/ serves, minus the SPA bundles vite builds. */
function served(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules') continue;
      if (e.name === 'assets' && /-portal$/.test(path.basename(dir))) continue;
      served(full, out);
    } else if (/\.(html?|js|mjs)$/i.test(e.name)) out.push(full);
  }
  return out;
}

describe('the payment QR', () => {
  it('is never drawn by a third-party QR site', () => {
    const files = served(PUBLIC);
    expect(files.length).toBeGreaterThan(50);
    const hits = [];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      for (const re of QR_GENERATORS) if (re.test(text)) hits.push(`${path.relative(root, f)}: ${re}`);
    }
    expect(hits).toEqual([]);
  });

  /* A page that prints another one sends the student's money to somebody else. */
  it('and the UPI ID beside it are the configured account on every page', () => {
    const { BUSINESS_UPI } = require('../../config/payment');
    const printed = new Set();
    for (const f of served(PUBLIC)) {
      for (const id of fs.readFileSync(f, 'utf8').match(/\b[\w.-]+@(?:upi|ptys|ptyes|paytm|pt\w+|ok\w+|ybl|ibl|axl|apl)\b(?!\.)/g) || []) printed.add(id);
    }
    expect([...printed]).toEqual([BUSINESS_UPI.upiId]);
  });

  it('on the marketplace checkout comes from /api/upi-qr', () => {
    const src = read('public/ten-extras.js');
    expect(src).toMatch(/const qrUrl = `\/api\/upi-qr\?amount=\$\{encodeURIComponent\(payable\)\}&note=/);
    expect(src).toMatch(/<img src="\$\{esc\(qrUrl\)\}"/);
    /* The UPI ID printed beside it, with its copy button, is the configured one. */
    const { BUSINESS_UPI } = require('../../config/payment');
    expect(src).toContain(`navigator.clipboard.writeText('${BUSINESS_UPI.upiId}')`);
  });

  it('on the internship-fee screen comes from /api/upi-qr', () => {
    const src = read('public/student-dashboard.html');
    expect(src).toMatch(/getElementById\('tenureQrImg'\)\.src = '\/api\/upi-qr\?amount=' \+ encodeURIComponent\(currentTenureAmount\)/);
    expect(src).toMatch(/<img id="tenureQrImg" src="\/api\/upi-qr"/);
  });

  /* What keeps /api/upi-qr from becoming a QR-of-any-text service. */
  it('pays only the configured account; a caller sets the amount and the note, nothing else', () => {
    const server = read('server.js');
    const start = server.indexOf("app.get('/api/upi-qr'");
    expect(start).toBeGreaterThan(-1);
    const route = server.slice(start, server.indexOf('\n});', start));
    expect(route).toContain("'pa=' + encodeURIComponent(BUSINESS_UPI.upiId)");
    expect(route).toContain("'pn=' + encodeURIComponent(BUSINESS_UPI.payeeName)");
    expect(route).toMatch(/Math\.min\(100000, Math\.max\(0, Number\(req\.query\.amount\)/);
    expect((route.match(/req\.query\.(\w+)/g) || []).sort()).toEqual(['req.query.amount', 'req.query.note']);
  });
});

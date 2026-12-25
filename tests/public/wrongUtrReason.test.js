'use strict';

/*
 * The Wrong UTR button in the admin's reject boxes.
 *
 * Most rejected payments are a UTR typed without any money behind it, and the
 * admin used to write the same reason by hand each time. The button fills it
 * in. The text goes to the student inside the portal's own notice,
 * "... Reason: <text>. You may submit a new payment.", which brings the full
 * stop, so the text ends without one; the last test pins that wording.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const page = fs.readFileSync(path.join(ROOT, 'public', 'ten-admin.html'), 'utf8');

// The body of a top-level function in the page's script, up to the next one.
function fnSource(name) {
  const start = page.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  const next = page.indexOf('\nfunction ', start + 1);
  const nextAsync = page.indexOf('\nasync function ', start + 1);
  const end = [next, nextAsync].filter((i) => i > -1).reduce((a, b) => Math.min(a, b), page.length);
  return page.slice(start, end);
}

function loadHelper() {
  const decl = page.match(/const WRONG_UTR_REASON = [\s\S]*?;\n/);
  expect(decl).not.toBeNull();
  const boxes = {};
  const sandbox = {
    document: { getElementById: (id) => boxes[id] },
    boxes,
  };
  vm.runInNewContext(`${decl[0]}\n${fnSource('useWrongUtrReason')}\nthis.REASON = WRONG_UTR_REASON; this.use = useWrongUtrReason;`, sandbox);
  return sandbox;
}

describe('Wrong UTR in the reject boxes', () => {
  test('both reject boxes have the button, each filling its own box', () => {
    expect(fnSource('rejectPayment')).toMatch(/onclick="useWrongUtrReason\('rejectReason'\)">Wrong UTR<\/button>/);
    expect(fnSource('rejectTenure')).toMatch(/onclick="useWrongUtrReason\('tenureRejectReason'\)">Wrong UTR<\/button>/);
    expect(page).toMatch(/<textarea id="rejectReason"/);
    expect(page).toMatch(/<textarea id="tenureRejectReason"/);
  });

  test('the button fills the box with the reason and leaves it editable', () => {
    const s = loadHelper();
    let focused = false;
    s.boxes.rejectReason = { value: '', focus: () => { focused = true; } };
    s.use('rejectReason');
    expect(s.boxes.rejectReason.value).toBe(s.REASON);
    expect(focused).toBe(true);
  });

  test('the reason says what was wrong and how to pay, and passes the server check', () => {
    const { REASON } = loadHelper();
    expect(REASON).toMatch(/could not find any payment with this UTR/);
    expect(REASON).toMatch(/pay by UPI first/);
    expect(REASON.trim().length).toBeGreaterThanOrEqual(5); // the reject route's minimum
    expect(REASON).not.toMatch(/[.\s]$/);
  });

  test("the student's notices still close the sentence after the reason", () => {
    const routes = fs.readFileSync(path.join(ROOT, 'routes', 'adminPortal.js'), 'utf8');
    expect(routes).toContain('Reason: ${rejectionReason}. You may submit a new payment.');
    expect(routes).toContain('Reason: ${rejectionReason}. Please resubmit.');
  });
});

'use strict';

/**
 * @jest-environment node
 *
 * Text a person typed is text in the mail, never markup.
 *
 * Several mails built their HTML by pasting request or stored values straight
 * in: a name, an Employee ID, a UPI reference, a booking title, a mentor's slot.
 * Markup typed into any of them arrived as markup — links and formatting
 * inside a TEN-branded message, in HR's own inbox among them — and the payment
 * notice told HR whatever name and Employee ID the request claimed.
 *
 * Every value is now escaped with the one shared helper (utils/escapeHtml.js,
 * also exported by utils/mailer.js), and the payment notice names the
 * signed-in student the payment row belongs to.
 *
 * The routers are mounted with their models stubbed; nothing reaches MongoDB
 * and no mail leaves. The mentorship mails live inline in server.js, so those
 * are read from the source, like the other server.js route tests.
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const MARK = '<u>SBX</u>';
const MARK_ESCAPED = '&lt;u&gt;SBX&lt;/u&gt;';

afterEach(() => { jest.resetModules(); });

describe('one escaper', () => {
    it('the mailer exports the same function the templates use', () => {
        const shared = require('../../utils/escapeHtml').escapeHtml;
        expect(require('../../utils/mailer').escapeHtml).toBe(shared);
        expect(shared('<a href="x">&\'')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
        expect(shared(null)).toBe('');
        expect(shared(250)).toBe('250');
    });
});

/* ── the payment notice to HR ──────────────────────────────────────────── */

const ME = { _id: '64b7f0c2a1b2c3d4e5f60718', employeeId: 'TEN/WEB/1234', name: 'Asha Rao',
    email: 'asha@example.com', domain: 'Web Development' };

function mountPayment({ session = ME, payments = [] } = {}) {
    jest.resetModules();
    const rows = payments.map((p) => ({ ...p }));
    const mails = [];
    const matches = (q) => (r) => Object.entries(q).every(([k, v]) => {
        if (v && typeof v === 'object' && '$in' in v) return v.$in.includes(r[k]);
        if (v && typeof v === 'object' && '$ne' in v) return r[k] !== v.$ne;
        return r[k] === v;
    });
    const find = (q) => rows.find(matches(q)) || null;

    function Payment(doc) { Object.assign(this, doc); }
    Payment.prototype.save = async function save() { if (!rows.includes(this)) rows.push(this); return this; };
    Payment.findOne = (q) => {
        const p = Promise.resolve().then(() => {
            const r = find(q);
            return r ? Object.assign(r, { save: Payment.prototype.save }) : null;
        });
        p.select = () => ({ lean: async () => find(q) });
        return p;
    };

    jest.doMock('../../models/Payment', () => Payment);
    jest.doMock('../../models/Student', () => ({ findOne: async () => null, findById: async () => null }));
    jest.doMock('../../models/Notification', () => function Notification() { this.save = async () => {}; });
    jest.doMock('../../middleware/sessionAuth', () => ({
        findSessionStudent: async () => session,
        requireHR: (req, res, next) => next()
    }));
    // The transport only, as certificatePurchase.test.js stubs it.
    jest.doMock('../../utils/mailer', () => ({
        createEmailTransporter: () => ({ sendMail: async (m) => { mails.push(m); } }),
        EMAIL_FROM: 'TEN <noreply@example.com>', HR_NOTIFY_EMAIL: 'hr@example.com'
    }));

    const app = express();
    app.use(express.json());
    app.use('/api/v2/payment', require('../../routes/v2/payment'));
    return { app, rows, mails };
}

describe('the "verify this payment" mail to HR', () => {
    const typed = {
        utr: '4123<i>56</i>789',
        amount: '1',
        description: `<a href="https://evil.example/">Click</a> ${MARK}`,
        // Claims about who is paying. The pages never send these.
        studentName: '<u>CLAIMED-NAME</u>', employeeId: 'CLAIMED-ID', domain: 'CLAIMED-DOMAIN', email: 'claimed@example.com'
    };

    it('shows what the student typed as text, and names the signed-in student', async () => {
        const { app, mails, rows } = mountPayment();
        const r = await request(app).post('/api/v2/payment/utr-confirm').send(typed);
        expect(r.status).toBe(200);
        expect(mails).toHaveLength(1);
        const { to, subject, html } = mails[0];
        expect(to).toBe('hr@example.com');

        // Typed text arrives escaped …
        expect(html).toContain('4123&lt;i&gt;56&lt;/i&gt;789');
        expect(html).toContain('&lt;a href=&quot;https://evil.example/&quot;&gt;Click&lt;/a&gt; ' + MARK_ESCAPED);
        expect(html).not.toMatch(/<a\b|<i>|<u>/);

        // … and the payer is the session's student, not the request's claim.
        expect(html).toContain('<strong>Asha Rao</strong> (TEN/WEB/1234, Web Development)');
        expect(html).toContain('<strong>Student Email:</strong> asha@example.com');
        expect(html).not.toContain('CLAIMED');
        expect(html).not.toContain('claimed@example.com');
        expect(subject).not.toContain('CLAIMED');
        expect(rows[0].orderId).toMatch(/^UPIPAY-TEN\/WEB\/1234-\d+$/);
    });

    it("escapes the student's own stored name as well", async () => {
        const { app, mails } = mountPayment({ session: { ...ME, name: `Asha ${MARK}` } });
        await request(app).post('/api/v2/payment/utr-confirm').send({ utr: '412345678901', amount: '1' });
        expect(mails[0].html).toContain(`<strong>Asha ${MARK_ESCAPED}</strong>`);
        expect(mails[0].html).not.toContain(MARK);
    });

    it('an existing order: purpose and reference escaped, the row still bound to the student', async () => {
        const open = { orderId: 'PAY-7', studentId: ME._id, purpose: 'Direct UPI Payment', status: 'pending', amount: 1 };
        const { app, mails, rows } = mountPayment({ payments: [open] });
        const r = await request(app).post('/api/v2/payment/utr-confirm')
            .send({ orderId: 'PAY-7', utr: '9988<b>77</b>', description: MARK });
        expect(r.status).toBe(200);
        expect(rows[0]).toMatchObject({ status: 'pending_verification', txnUtr: '9988<b>77</b>' });
        expect(mails[0].html).toContain('<strong>Purpose:</strong> ' + MARK_ESCAPED);
        expect(mails[0].html).toContain('9988&lt;b&gt;77&lt;/b&gt;');
        expect(mails[0].html).not.toMatch(/<b>|<u>/);
    });
});

/* ── the proctoring alert to HR ────────────────────────────────────────── */

function mountLearn({ who, attempt }) {
    jest.resetModules();
    const alerts = [];
    jest.doMock('../../models/LearnExamAttempt', () => ({ findById: async () => attempt }));
    jest.doMock('../../models/ProctorIncident', () => ({ create: async (doc) => ({ _id: 'inc1', ...doc }) }));
    jest.doMock('../../services/hrAlert', () => ({ alertHR: async (a) => { alerts.push(a); } }));
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.session = { learner: who }; next(); });
    app.use('/api/v2/learn', require('../../routes/v2/learn'));
    return { app, alerts };
}

describe('the proctoring alert to HR', () => {
    it("carries the learner's sign-up name and address as text", async () => {
        const who = { id: 'u1', name: `Ravi ${MARK}`, email: 'ravi+"x"@example.com' };
        const attempt = { _id: 'a1', userId: 'u1', warningCount: 2, submittedAt: null, voidedAt: null,
            domainSlug: 'web-development', topicN: 4, async save() { return this; } };
        const { app, alerts } = mountLearn({ who, attempt });

        const r = await request(app).post('/api/v2/learn/exam/a1/warning').send({ reason: 'left the exam tab' });
        expect(r.body).toMatchObject({ success: true, voided: true });
        expect(alerts).toHaveLength(1);
        const { bodyHtml } = alerts[0];
        expect(bodyHtml).toContain(`Ravi ${MARK_ESCAPED} (ravi+&quot;x&quot;@example.com)`);
        expect(bodyHtml).toContain('<b>web-development</b> exam (topic 4)');
        expect(bodyHtml).not.toContain(MARK);
    });
});

/* ── the document-submission notice to HR ──────────────────────────────── */

function mountDocuments({ student }) {
    jest.resetModules();
    const mails = [];
    const doc = { studentId: student._id, addressProofUrl: '/x/a.pdf', marksheetUrl: '/x/m.pdf',
        uploadStatus: 'not_uploaded', async save() { return this; } };
    jest.doMock('../../middleware/sessionAuth', () => ({
        findSessionStudent: async () => student,
        requireHR: (req, res, next) => next()
    }));
    jest.doMock('../../models/Student', () => ({ findByIdAndUpdate: async () => ({}), findOne: async () => null }));
    jest.doMock('../../models/new/StudentDocument', () => ({ findOne: async () => doc }));
    jest.doMock('../../models/new/StudentTaskProgress', () => ({}));
    jest.doMock('../../models/DocumentHistory', () => ({}));
    jest.doMock('../../models/MailHistory', () => ({ create: async () => ({}) }));
    jest.doMock('../../models/Notification', () => ({}));
    jest.doMock('../../services/v2/offerLetterService', () => ({}));
    jest.doMock('../../services/v2/lorService', () => ({}));
    jest.doMock('../../services/v2/locService', () => ({}));
    jest.doMock('../../utils/mailer', () => ({
        ...jest.requireActual('../../utils/mailer'),
        createEmailTransporter: () => ({ sendMail: async (m) => { mails.push(m); } }),
        HR_NOTIFY_EMAIL: 'hr@example.com'
    }));
    const app = express();
    app.use(express.json());
    app.use('/api/v2', require('../../routes/v2/documents'));
    return { app, mails };
}

describe('the document-submission notice to HR', () => {
    it("shows the student's name and Employee ID as text", async () => {
        const student = { _id: 's1', name: `Meera ${MARK}`, employeeId: 'TEN/WEB/<b>9</b>', email: 'meera@example.com' };
        const { app, mails } = mountDocuments({ student });
        const r = await request(app).post('/api/v2/documents/submit').send({});
        expect(r.body).toMatchObject({ success: true, status: 'pending' });
        expect(mails).toHaveLength(1);
        expect(mails[0].to).toBe('hr@example.com');
        expect(mails[0].html).toContain(`<strong>Meera ${MARK_ESCAPED}</strong> (TEN/WEB/&lt;b&gt;9&lt;/b&gt;)`);
        expect(mails[0].html).not.toMatch(/<u>|<b>9/);
    });
});

/* ── the Studio approval mail ──────────────────────────────────────────── */

function mountAdmin(payment) {
    jest.resetModules();
    const mails = [];
    const row = { _id: 'pay1', ...payment, async save() { return this; } };
    jest.doMock('../../middleware/adminAuth', () => ({
        requireAdminAPI: (req, res, next) => { req.session = { adminUser: { username: 'tenadmin' } }; next(); },
        verifyAdminCredentials: async () => false,
        ADMIN_USERNAME: 'tenadmin'
    }));
    jest.doMock('../../models/Payment', () => ({ findById: async () => row }));
    jest.doMock('../../models/Student', () => ({ findById: async () => null }));
    jest.doMock('../../models/Notification', () => ({ notifyStudent: async () => {} }));
    jest.doMock('../../models/AuditLog', () => ({ create: async () => ({}) }));
    jest.doMock('../../utils/mailer', () => ({
        ...jest.requireActual('../../utils/mailer'),
        mailerReady: () => true,
        createEmailTransporter: () => ({ sendMail: async (m) => { mails.push(m); } })
    }));
    const app = express();
    app.use(express.json());
    app.use('/', require('../../routes/adminPortal'));
    return { app, row, mails };
}

describe('the "added to your portal" mail after a Studio approval', () => {
    it('shows the payment description as text', async () => {
        const { app, row, mails } = mountAdmin({ purpose: 'studio_course', status: 'pending_verification',
            amount: 300, amountRupees: 300, customerEmail: 'learner@example.com', customerName: 'Learner',
            description: `Course ${MARK}` });
        const r = await request(app).post('/payments/verify/pay1').send({ action: 'approve' });
        expect(r.status).toBe(200);
        expect(row.status).toBe('success');
        expect(mails).toHaveLength(1);
        expect(mails[0].html).toContain(`<b>Course ${MARK_ESCAPED}</b>`);
        expect(mails[0].html).not.toContain(MARK);
    });
});

/* ── the mentorship mails (inline in server.js) ────────────────────────── */

const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

/** The source of one inline route, up to the next top-level route. */
function route(signature) {
    const start = server.indexOf(signature);
    if (start < 0) throw new Error('route not found: ' + signature);
    const next = server.indexOf('\napp.', start + signature.length);
    return server.slice(start, next < 0 ? undefined : next);
}

/** Every ${…} inside each `html: \`…\`` template literal of `src`. */
function htmlInterpolations(src) {
    const found = [];
    const re = /\bhtml:\s*`/g;
    let m;
    while ((m = re.exec(src))) {
        let i = m.index + m[0].length;
        const exprs = [];
        while (i < src.length && src[i] !== '`') {
            if (src[i] === '\\') { i += 2; continue; }
            if (src[i] === '$' && src[i + 1] === '{') {
                let depth = 1; let j = i + 2; let quote = null;
                while (j < src.length && depth) {
                    const c = src[j];
                    if (quote) { if (c === '\\') j++; else if (c === quote) quote = null; }
                    else if (c === '"' || c === "'") quote = c;
                    else if (c === '{') depth++;
                    else if (c === '}') depth--;
                    j++;
                }
                exprs.push(src.slice(i + 2, j - 1).trim());
                i = j;
                continue;
            }
            i++;
        }
        found.push(exprs);
        re.lastIndex = i + 1;
    }
    return found;
}

/** True when the whole expression is one escapeHtml(...) call. */
function wholeEscape(expr) {
    if (!expr.startsWith('escapeHtml(')) return false;
    let depth = 0;
    for (let i = 'escapeHtml'.length; i < expr.length; i++) {
        if (expr[i] === '(') depth++;
        else if (expr[i] === ')' && --depth === 0) return i === expr.length - 1;
    }
    return false;
}

describe('the mentorship mails', () => {
    it.each([
        ['the payment receipt and the rejection', 'app.post("/api/v2/coordinator/verify-payment"', 2],
        ['the slot confirmation and the mentor assignment', 'app.post("/api/v2/coordinator/assign-mentor"', 2],
        ['the "join now" mail with the meeting link', 'app.post("/api/v2/mentor/launch-session"', 1]
    ])('%s escape every value they print', (_name, signature, mails) => {
        const src = route(signature);
        const templates = htmlInterpolations(src);
        expect(templates).toHaveLength(mails);
        for (const exprs of templates) {
            expect(exprs.length).toBeGreaterThan(0);
            for (const expr of exprs) expect([expr, wholeEscape(expr)]).toEqual([expr, true]);
        }
        // The shared helper, not a local copy.
        expect(src).toContain("const { escapeHtml } = require('./utils/escapeHtml');");
    });

    it('the meeting link is escaped where it is an attribute too', () => {
        const src = route('app.post("/api/v2/mentor/launch-session"');
        expect(src).not.toContain('href="${targetMeetUrl}"');
        expect((src.match(/href="\$\{escapeHtml\(targetMeetUrl\)\}"/g) || []).length).toBe(2);
    });
});

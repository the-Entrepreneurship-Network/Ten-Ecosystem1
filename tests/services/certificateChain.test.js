'use strict';

/**
 * @jest-environment node
 *
 * The automation chain's certificate step (services/automationCron.js
 * autoGenerateCertificates) and the HR notice that opens the chain
 * (initiateCertificateApproval).
 *
 *   - A document HR declined on the request is never issued by the job, and
 *     STAR always rests on HR having accepted the contribution.
 *   - A request is issued once: the run takes it in one conditional update
 *     before generating, so two runs at once (the 30-minute fallback
 *     overlapping itself, or HR approving while the fallback holds it) issue
 *     one set. A run that fails before the student is told hands it back.
 *   - Nothing is made here: the senders in routes/v2/certificates.js are asked,
 *     and what they do is tested on a real database in
 *     tests/routes/completionLetterRule.test.js.
 *   - What the student typed reaches HR's mail as text, not HTML.
 *
 * The real functions run against in-memory models. findOneAndUpdate and
 * updateOne match and write without yielding, as MongoDB does per document,
 * so interleaved runs behave as they would against the database.
 */

const mockDb = { requests: new Map(), students: new Map(), history: [], notices: [], mails: [], fail: {} };

function mockMatches(doc, filter) {
    return Object.entries(filter).every(([key, cond]) => {
        const val = doc[key];
        if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
            if ('$in' in cond) return cond.$in.includes(val);
            if ('$ne' in cond) return val !== cond.$ne;
        }
        return String(val) === String(cond);
    });
}

function mockFindDoc(collection, filter) {
    for (const doc of collection.values()) if (mockMatches(doc, filter)) return doc;
    return null;
}

jest.mock('../../models/CertificateRequest', () => ({
    findOneAndUpdate: async (filter, update, opts = {}) => {
        const doc = mockFindDoc(mockDb.requests, filter);
        if (!doc) return null;
        const before = { ...doc };
        Object.assign(doc, update.$set || {});
        return opts.new ? { ...doc } : before;
    },
    updateOne: async (filter, update) => {
        const doc = mockFindDoc(mockDb.requests, filter);
        if (doc) Object.assign(doc, update.$set || {});
        return { modifiedCount: doc ? 1 : 0 };
    },
    findOne: async (filter) => {
        const doc = mockFindDoc(mockDb.requests, filter);
        return doc ? { ...doc } : null;
    },
    create: async (fields) => {
        const doc = { _id: 'req-new', ...fields };
        mockDb.requests.set(doc._id, doc);
        return { ...doc };
    }
}));
jest.mock('../../models/Student', () => ({
    findById: async (id) => {
        const s = mockDb.students.get(String(id));
        return s ? { ...s } : null;
    },
    findByIdAndUpdate: async () => null
}));
// The senders: like the real ones, nothing for a student who has not earned it or has one.
function mockSender(key, earned) {
    return async (student) => {
        if (mockDb.fail[key]) { mockDb.fail[key] -= 1; throw new Error('disk full'); }
        const doc = mockDb.students.get(String(student._id));
        if (doc[`${key}Status`] === 'issued' || !earned(doc)) return false;
        doc[`${key}Status`] = 'issued';
        mockDb.history.push({ documentKey: key });
        return true;
    };
}
const mockStar = mockSender('star', (s) => s.starStatus === 'approved');
jest.mock('../../routes/v2/certificates', () => ({
    sendCompletionLetter: mockSender('loc', (s) => s.internshipCompleted),
    sendRecommendationLetter: mockSender('lor', (s) => s.internshipCompleted && s.performanceScore > 70),
    issueOnce: async (id, type, from, student) => type === 'STAR' && from.join() === 'approved' && mockStar(student)
}));
jest.mock('../../services/performance', () => ({ measurePerformance: async (s) => ({ score: s.performanceScore }) }));
jest.mock('../../models/Attendance', () => ({ find: () => ({ lean: async () => [] }) }));
jest.mock('../../models/Notification', () => ({
    notifyStudent: async (student, n) => {
        mockDb.notices.push(n);
        if (mockDb.fail.notice) { mockDb.fail.notice -= 1; throw new Error('database unavailable'); }
    }
}));
jest.mock('../../models/new/StudentTaskProgress', () => ({ findOne: async () => null }));
jest.mock('../../services/v2/taskEngine', () => ({ lessonCounts: async () => ({ total: 0, approved: 0 }) }));
jest.mock('../../utils/mailer', () => {
    const actual = jest.requireActual('../../utils/mailer');
    return {
        ...actual,
        HR_NOTIFY_EMAIL: 'hr-inbox@test-mail.org',
        createEmailTransporter: () => ({ sendMail: async (m) => { mockDb.mails.push(m); return { messageId: 'test' }; } })
    };
});

const { autoGenerateCertificates, initiateCertificateApproval } = require('../../services/automationCron');

// Eligible for all three under services/certificateEligibility: internship
// complete, attendance and performance above the bars, and a Star
// contribution HR has accepted (starStatus 'approved').
const ELIGIBLE = {
    _id: 'stu1', employeeId: 'TEN/TEST/9001', name: 'Test Intern', email: 'intern@test-mail.org',
    domain: 'Web Development', tenure: '1 Month', joiningDate: '2026-01-01',
    attendancePercentage: 90, performanceScore: 90, internshipCompleted: true,
    starStatus: 'approved', locStatus: 'not_eligible', lorStatus: 'not_eligible'
};
const HR_DECIDED_AT = new Date('2026-02-03T10:00:00Z');

function student(over = {}) {
    const s = { ...ELIGIBLE, ...over };
    mockDb.students.set(String(s._id), s);
    return s;
}

/** Store a request; returns the copy a cron query would have handed the job. */
function request(over = {}) {
    const r = {
        _id: 'req1', studentId: 'stu1', status: 'awaiting_hr', processed: false,
        hrApproved: false, hrApprovedAt: null, hrAutoApproved: false,
        approveLoC: null, approveLor: null, approveStarPerformance: null, ...over
    };
    mockDb.requests.set(r._id, r);
    return { ...r };
}

/** As POST /api/v2/hr/admin/certificates/approve leaves it. */
const hrDecision = (flags) => ({ hrApproved: true, hrApprovedAt: HR_DECIDED_AT, status: 'generating', ...flags });

const issued = () => mockDb.history.map((h) => h.documentKey).sort();
const stored = (id = 'req1') => mockDb.requests.get(id);

beforeEach(() => {
    mockDb.requests.clear();
    mockDb.students.clear();
    mockDb.history = [];
    mockDb.notices = [];
    mockDb.mails = [];
    mockDb.fail = {};
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('the job issues only what HR has not declined', () => {
    it('a STAR needs HR to have accepted the contribution, and HR declining it on the request stands', async () => {
        student({ starStatus: 'not_submitted', attendancePercentage: 0, performanceScore: 0, internshipCompleted: false });
        await autoGenerateCertificates(request());                   // nobody acted: the 24-hour fallback
        expect(issued()).toEqual([]);
        expect(stored()).toMatchObject({ status: 'completed', processed: true, hrAutoApproved: true });

        mockDb.requests.clear();
        student({ attendancePercentage: 0, performanceScore: 0, internshipCompleted: false });   // contribution accepted
        await autoGenerateCertificates(request(hrDecision({ approveLoC: true, approveLor: true, approveStarPerformance: false })));
        expect(issued()).toEqual([]);
        expect(stored()).toMatchObject({ status: 'completed', hrAutoApproved: false });
    });

    it('HR declining every document leaves all of them unissued, though the rules allow them', async () => {
        student();
        await autoGenerateCertificates(request(hrDecision({ approveLoC: false, approveLor: false, approveStarPerformance: false })));

        expect(issued()).toEqual([]);
        expect(mockDb.notices).toHaveLength(1);
        expect(mockDb.notices[0].message.match(/not approved by HR/g)).toHaveLength(3);
        expect(stored()).toMatchObject({
            status: 'completed', hrApproved: true, hrAutoApproved: false,
            locEligible: false, lorEligible: false
        });
    });

    it('what HR approved is issued, once, and the request keeps HR\'s decision and time', async () => {
        student();
        await autoGenerateCertificates(request(hrDecision({ approveLoC: true, approveLor: true, approveStarPerformance: false })));

        expect(issued()).toEqual(['loc', 'lor']);
        expect(mockDb.mails).toEqual([]);   // each one goes in its sender's own email
        expect(mockDb.notices.map((n) => n.message)).toEqual([expect.stringContaining(
            'Earned: Letter of Completion; Letter of Recommendation. Not earned: Star Performance Certificate — not approved by HR.')]);
        expect(stored()).toMatchObject({ status: 'completed', hrAutoApproved: false, locEligible: true, lorEligible: true });
        expect(stored().hrApprovedAt).toEqual(HR_DECIDED_AT);
    });

    it('a document the student already holds is not issued again under a new number', async () => {
        student({ starStatus: 'issued', locStatus: 'issued' });
        await autoGenerateCertificates(request());

        expect(issued()).toEqual(['lor']);
        expect(mockDb.notices[0].message).not.toMatch(/Not earned/);
    });
});

describe('one run per request', () => {
    it('two runs at once issue one set, and tell the student once', async () => {
        student();
        const copyA = request();
        const copyB = { ...copyA };                                   // an overlapping tick's own read

        await Promise.all([autoGenerateCertificates(copyA), autoGenerateCertificates(copyB)]);

        expect(issued()).toEqual(['loc', 'lor', 'star']);
        expect(mockDb.notices).toHaveLength(1);
        expect(stored()).toMatchObject({ status: 'completed', processed: true });
    });

    it('HR deciding while the fallback holds an old copy: one set, and HR\'s decline stands', async () => {
        student();
        const fallbacksCopy = request();                              // read before HR acted
        Object.assign(stored(), hrDecision({ approveLoC: true, approveLor: true, approveStarPerformance: false }));
        const hrsCopy = { ...stored() };

        await Promise.all([autoGenerateCertificates(fallbacksCopy), autoGenerateCertificates(hrsCopy)]);

        expect(issued()).toEqual(['loc', 'lor']);
        expect(mockDb.notices).toHaveLength(1);
        expect(stored()).toMatchObject({ status: 'completed', hrAutoApproved: false });
    });

    it('a failed run is repeated until the student is told, and sends only what is left', async () => {
        student();
        mockDb.fail.lor = 1;
        await autoGenerateCertificates(request());
        expect(issued()).toEqual(['loc']);
        expect(mockDb.notices).toEqual([]);
        expect(stored()).toMatchObject({ status: 'awaiting_hr', processed: false });
        await autoGenerateCertificates({ ...stored() });
        expect(issued()).toEqual(['loc', 'lor', 'star']);
        expect(mockDb.notices).toHaveLength(1);

        // Failing once the student is told: the request stays taken, so they are not told again.
        mockDb.requests.clear();
        mockDb.notices = [];
        student();
        mockDb.fail.notice = 1;
        await autoGenerateCertificates(request());
        expect(stored().processed).toBe(true);
        await autoGenerateCertificates({ ...stored(), processed: false });   // even from a stale copy
        expect(mockDb.notices).toHaveLength(1);
    });
});

describe('the HR notice when an internship ends', () => {
    it('carries what the student typed as text, on one subject line', async () => {
        await initiateCertificateApproval({
            _id: 'stu2',
            name: 'Sbx <a href="https://phish.invalid/hr">Open the HR portal</a>\r\nBcc: someone@phish.invalid',
            employeeId: 'TEN/WEB/<b>1</b>',
            domain: 'Web <img src=x onerror=alert(1)>'
        });

        const mail = mockDb.mails.find((m) => /Certificate Approval Required/.test(m.subject));
        expect(mail).toBeDefined();
        expect(mail.to).toBe('hr-inbox@test-mail.org');
        expect(mail.html).not.toMatch(/<a href|<img|<b>/);
        expect(mail.html).toContain('Sbx &lt;a href=&quot;https://phish.invalid/hr&quot;&gt;Open the HR portal&lt;/a&gt;');
        expect(mail.html).toContain('TEN/WEB/&lt;b&gt;1&lt;/b&gt;');
        expect(mail.subject).not.toMatch(/[\r\n]/);
        expect(stored('req-new')).toMatchObject({ studentId: 'stu2', status: 'awaiting_coordinator' });
    });
});

'use strict';

/**
 * @jest-environment node
 *
 * The hourly certificate jobs in routes/v2/certificates.js issue each letter
 * once and fine a student once, however many runs overlap.
 *
 * They are scheduled when the file loads, in every process that loads it, and
 * a tick can start while the last is still running. The jobs read a student,
 * generated, mailed and registered, and only then did the status say
 * "issued"; the fine was a read, a check and a push. Two runs at once issued
 * every letter twice (two numbers, two mails) and added two fines. Each
 * letter is now claimed by a conditional update on its status before it is
 * generated, and a fine is pushed only while there is none.
 *
 * The real router loads with its models stubbed; node-cron hands over the
 * jobs instead of scheduling them. The stubbed updates match and write without
 * yielding, as MongoDB does per document, so overlapping runs interleave as
 * they would against the database.
 */

const mockState = { students: new Map(), mails: [], history: [], fail: {}, printed: [] };
const mockCron = {};

function mockMatch(doc, filter) {
    return Object.entries(filter).every(([key, cond]) => {
        if (key === '$or') return cond.some((f) => mockMatch(doc, f));
        const val = key === 'pendingFines.fineType' ? (doc.pendingFines || []).map((f) => f.fineType) : doc[key];
        if (cond instanceof Date) return val instanceof Date && val.getTime() === cond.getTime();
        if (cond === null) return val == null;
        if (typeof cond === 'object') {
            if ('$in' in cond) return cond.$in.includes(val);
            if ('$ne' in cond) return Array.isArray(val) ? !val.includes(cond.$ne) : val !== cond.$ne;
            if ('$lt' in cond) return val != null && val < cond.$lt;
        }
        return String(val) === String(cond);
    });
}
function mockApply(doc, update) {
    for (const [key, value] of Object.entries(update)) {
        if (key === '$set') Object.assign(doc, value);
        else if (key === '$push') {
            for (const [field, item] of Object.entries(value)) (doc[field] = doc[field] || []).push({ paid: false, ...item });
        } else doc[key] = value;
    }
}
const mockCopy = (d) => ({ ...d, pendingFines: (d.pendingFines || []).map((f) => ({ ...f })) });
const mockFind = (filter) => [...mockState.students.values()].find((d) => mockMatch(d, filter)) || null;
/** A Mongoose-like query: chainable, run once when awaited. */
function mockQuery(run) {
    let p = null;
    const go = () => (p = p || Promise.resolve().then(run));
    const q = { select: () => q, lean: () => q, then: (res, rej) => go().then(res, rej), catch: (rej) => go().catch(rej) };
    return q;
}

jest.mock('../../models/Student', () => ({
    schema: { path: () => true, add: () => {} },
    find: (filter) => mockQuery(() => [...mockState.students.values()].filter((d) => mockMatch(d, filter)).map(mockCopy)),
    findById: (id) => mockQuery(() => { const d = mockState.students.get(String(id)); return d ? mockCopy(d) : null; }),
    findByIdAndUpdate: (id, update) => mockQuery(() => {
        const d = mockState.students.get(String(id));
        if (d) mockApply(d, update);
        return d ? mockCopy(d) : null;
    }),
    findOneAndUpdate: (filter, update) => mockQuery(() => {
        const d = mockFind(filter);
        if (!d) return null;
        const before = mockCopy(d);
        mockApply(d, update);
        return before;
    }),
    updateOne: async (filter, update) => {
        const d = mockFind(filter);
        if (d) mockApply(d, update);
        return { modifiedCount: d ? 1 : 0 };
    }
}));
jest.mock('../../models/StudentProfile', () => ({ find: () => mockQuery(() => [{ email: 'intern@test-mail.org', degree: 'BCA' }]) }));
jest.mock('../../models/DocumentHistory', () => ({
    logSend: async (row) => { mockState.history.push(row); },
    exists: async ({ documentKey }) => mockState.history.some((h) => h.documentKey === documentKey),
    create: async () => ({})
}));
jest.mock('../../models/CertificateRequest', () => ({ exists: async () => null }));
// The register adds up to the number each student is given below.
jest.mock('../../models/Attendance', () => ({ find: () => mockQuery(() => []) }));
jest.mock('../../utils/attendanceUtils', () => ({
    ...jest.requireActual('../../utils/attendanceUtils'),
    getAttendanceSummary: (days, student) => ({ percentage: student.attendancePercentage })
}));
jest.mock('../../services/performance', () => ({ measurePerformance: async (student) => ({ score: student.performanceScore }) }));
jest.mock('../../models/new/CertificateApplication', () => ({ exists: async () => null }));
jest.mock('../../models/MailHistory', () => ({ create: async () => ({}) }));
jest.mock('../../models/Notification', () => ({ notifyStudent: async () => null, create: async () => ({}) }));
jest.mock('../../models/new/StudentCertificate', () => ({ find: () => mockQuery(() => []) }));
jest.mock('../../models/new/StudentTaskProgress', () => ({ aggregate: async () => [] }));
jest.mock('../../services/v2/taskEngine', () => ({ lessonCounts: async () => ({ total: 0, approved: 0 }) }));
jest.mock('../../models/new/PsychologyTrigger', () => ({ find: () => mockQuery(() => []), create: async () => ({}) }));
jest.mock('../../models/new/StudentDocument', () => {
    function StudentDocument(fields) { Object.assign(this, fields); }
    StudentDocument.findOne = async () => null;
    StudentDocument.exists = async () => null;
    StudentDocument.prototype.save = async function save() { return this; };
    return StudentDocument;
});
jest.mock('../../services/certificateEntitlement', () => ({ feeSettled: async () => ({ covered: false }), feeSettledAll: async () => ({}), CERT_KEYS: {} }));
jest.mock('../../services/studioAccess', () => ({ getStudioAccess: async () => ({ portals: {} }), canOpen: async () => false }));
jest.mock('node-cron', () => ({ schedule: (expr, fn) => { mockCron[expr] = fn; return { stop() {}, start() {} }; } }));

// The PDF templates: a few bytes in the temp file buildCertPDF reads back.
function mockTemplate(type) {
    return async (data, file) => {
        if (mockState.fail[type]) { mockState.fail[type] -= 1; throw new Error('template failed'); }
        mockState.printed.push({ type, ...data });
        require('fs').writeFileSync(file, `%PDF-${type}`);
    };
}
jest.mock('../../services/v2/locService', () => ({ generateLOCPDF: mockTemplate('LOC') }));
jest.mock('../../services/v2/lorService', () => ({ generateLORPDF: mockTemplate('LOR') }));
jest.mock('../../services/v2/offerLetterService', () => ({ generateOfferLetterPDF: mockTemplate('OFFER') }));
jest.mock('../../services/v2/promotionLetterService', () => ({ generateLetterOfPromotionPDF: mockTemplate('LOP') }));
jest.mock('../../services/v2/certificateService', () => ({
    generateCertificateId: () => 'TEN-EXP-2026-abc123',
    generateExpertCertificate: async () => '/x.pdf',
    generateNanoCertificate: async () => '/x.pdf',
    generateFellowshipCertificate: async () => '/x.pdf',
    generateStarCertificate: mockTemplate('STAR')
}));
// The file is the only copy in production; here it is not written at all.
jest.mock('../../services/certificateFile', () => ({
    ...jest.requireActual('../../services/certificateFile'),
    save: () => '/virtual/certificate.pdf'
}));
jest.mock('../../utils/mailer', () => ({
    ...jest.requireActual('../../utils/mailer'),
    mailerReady: () => true,
    createEmailTransporter: () => ({ sendMail: async (m) => { mockState.mails.push(m); return { messageId: 'test' }; } })
}));

const { generateAndSaveCert } = require('../../routes/v2/certificates');
const issueTick = mockCron['20 * * * *'];

const TWO_DAYS_AGO = new Date(Date.now() - 2 * 24 * 3600 * 1000);

function student(over = {}) {
    const s = {
        _id: 'stu1', employeeId: 'TEN/TEST/9101', name: 'Test Intern', email: 'intern@test-mail.org',
        domain: 'Web Development', tenure: '1 Month', joiningDate: '2026-01-01',
        attendancePercentage: 80, performanceScore: 80, internshipCompleted: true,
        locStatus: 'pending_hr', lorStatus: 'pending_hr', starStatus: 'approved', offerLetterStatus: 'issued',
        coordinatorApprovedAt: TWO_DAYS_AGO, pendingFines: [],
        locIssuedAt: null, lorIssuedAt: null, starIssuedAt: null, offerLetterGeneratedAt: null,
        ...over
    };
    mockState.students.set(String(s._id), s);
    return s;
}
const stored = (id = 'stu1') => mockState.students.get(id);
const mailed = (type) => mockState.mails.filter((m) => m.subject.includes(`Your ${type} —`)).length;
const logged = (key) => mockState.history.filter((h) => h.documentKey === key).length;

beforeEach(() => {
    mockState.students.clear();
    mockState.mails = [];
    mockState.history = [];
    mockState.fail = {};
    mockState.printed = [];
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('the :20 job (checkAndIssueCerts)', () => {
    it('two runs at once issue each letter once', async () => {
        student();
        await Promise.all([issueTick(), issueTick()]);

        for (const [type, key] of [['LOC', 'loc'], ['LOR', 'lor'], ['STAR', 'star']]) {
            expect(mailed(type)).toBe(1);
            expect(logged(key)).toBe(1);
        }
        expect(stored()).toMatchObject({ locStatus: 'issued', lorStatus: 'issued', starStatus: 'issued' });
        // The course given at sign-up, for the completion letter.
        expect(mockState.printed.find((p) => p.type === 'LOC').degreeCourse).toBe('BCA');
    });

    it('a student under the bar is fined once, however many runs', async () => {
        student({ attendancePercentage: 60, performanceScore: 60, starStatus: 'not_submitted' });
        await Promise.all([issueTick(), issueTick()]);
        await issueTick();

        const fines = stored().pendingFines.map((f) => f.fineType).sort();
        expect(fines).toEqual(['loc_attendance', 'lor_criteria']);
        expect(stored()).toMatchObject({ locStatus: 'fine_pending', lorStatus: 'fine_pending' });
        expect(mockState.mails).toEqual([]);
    });

    it('a generate that fails before anything is written hands the letter back, and the retry issues it once', async () => {
        student({ lorStatus: 'issued', starStatus: 'issued' });
        mockState.fail.LOC = 1;
        await issueTick();
        expect(stored().locStatus).toBe('pending_hr');
        expect(mailed('LOC')).toBe(0);

        await Promise.all([issueTick(), issueTick()]);
        expect(mailed('LOC')).toBe(1);
        expect(logged('loc')).toBe(1);
        expect(stored().locStatus).toBe('issued');
    });
});

describe('an offer letter issued or corrected from the certificate screens', () => {
    // It read fields the Student schema does not have, so every letter said "45 Days".
    it.each([
        ['45 Days', '15/02/2026'], ['3 Months', '01/04/2026'], ['6 Months', '30/06/2026'], ['1 Month', '31/01/2026']
    ])('for the %s plan prints that plan and its end date', async (tenure, endDate) => {
        await generateAndSaveCert('stu1', 'OFFER', student({ tenure }), 'HR Portal');

        expect(mockState.printed).toHaveLength(1);
        expect(mockState.printed[0]).toMatchObject({ type: 'OFFER', durationText: tenure, endDate });
    });

    it('does not print a plan nobody recorded as 45 Days', async () => {
        await generateAndSaveCert('stu1', 'OFFER', student({ tenure: undefined }), 'HR Portal');

        expect(mockState.printed[0].durationText).toBe('');
    });
});

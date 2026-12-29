'use strict';

/**
 * @jest-environment node
 *
 * /api/v2/certificate-appeals: a student appeals a certificate with a mistake,
 * and HR level 7 and above decide.
 *
 * What must hold: no appeal before the internship ends and only one per
 * certificate; no certificate made without a decision, or twice for one; a
 * mismatch is never approved without HR confirming the warning; and a failed
 * print never uses up the one correction a certificate can have.
 *
 * The real router and level guard run; the models, the AI and the PDF maker
 * are stubbed. The stubbed updates match and write without yielding, as
 * MongoDB does for one document.
 */

const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const mockState = { students: new Map(), profiles: [], appeals: new Map(), told: [], printed: [], pdf: '', failPrint: false, ai: null };
const mockUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'appeals-'));

const mockQuery = (run) => {
    const q = { select: () => q, sort: () => q, limit: () => q, lean: () => q, then: (ok, no) => Promise.resolve().then(run).then(ok, no) };
    return q;
};
const mockMatches = (doc, filter) => Object.entries(filter).every(([key, want]) => {
    if (key === '$or') return want.some((f) => mockMatches(doc, f));
    if (want && want.$in) return want.$in.map(String).includes(String(doc[key]));
    if (want && want.$lt) return !!doc[key] && doc[key] < want.$lt;
    if (want && want.$ne) return doc[key] !== want.$ne;
    return want === null ? doc[key] == null : String(doc[key]) === String(want);
});
const mockUpdate = (map, filter, { $set }) => {
    const doc = [...map.values()].find((d) => mockMatches(d, filter));
    if (!doc) return null;
    for (const [key, value] of Object.entries($set)) {
        const [top, sub] = key.split('.');
        if (sub) doc[top] = { ...doc[top], [sub]: value }; else doc[top] = value;
    }
    return { ...doc };
};

jest.mock('../../models/new/CertificateAppeal', () => ({
    create: async (doc) => {
        if (mockState.appeals.has(doc._id)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        mockState.appeals.set(doc._id, { status: 'pending', claimedAt: null, check: { status: 'pending', items: [], matchPercent: 0 }, createdAt: new Date(), ...doc });
    },
    find: (filter) => mockQuery(() => [...mockState.appeals.values()].filter((d) => mockMatches(d, filter)).map((d) => ({ ...d }))),
    findById: (id) => mockQuery(() => (mockState.appeals.has(id) ? { ...mockState.appeals.get(id) } : null)),
    updateOne: async (filter, update) => mockUpdate(mockState.appeals, filter, update),
    findOneAndUpdate: async (filter, update) => mockUpdate(mockState.appeals, filter, update)
}));
jest.mock('../../models/Student', () => ({
    find: (filter) => mockQuery(() => [...mockState.students.values()].filter((d) => mockMatches(d, filter)).map((d) => ({ ...d }))),
    findById: (id) => {
        const doc = mockState.students.get(String(id));
        // A Mongoose document holds certificateDates as a Map; lean() gives a plain object.
        const q = mockQuery(() => doc && { ...doc, certificateDates: new Map(Object.entries(doc.certificateDates || {})) });
        q.lean = () => mockQuery(() => doc && { ...doc });
        return q;
    },
    updateOne: async (filter, update) => mockUpdate(mockState.students, filter, update)
}));
jest.mock('../../models/StudentProfile', () => ({
    find: (filter) => mockQuery(() => mockState.profiles.filter((d) => mockMatches(d, filter)))
}));
jest.mock('../../models/Notification', () => ({ notifyStudent: async (s, n) => { mockState.told.push([s.employeeId, n.message]); } }));
jest.mock('../../services/certificateFile', () => ({
    ...jest.requireActual('../../services/certificateFile'), UPLOADS: mockUploads, read: () => Buffer.from(mockState.pdf)
}));
jest.mock('../../services/v2/pdfText', () => ({ pdfText: async (buf) => buf.toString() }));
jest.mock('../../utils/gemini', () => ({
    Type: {}, ask: async () => { if (!mockState.ai) throw new Error('busy'); return { items: mockState.ai }; }
}));
jest.mock('../../routes/v2/certificates', () => ({
    generateAndSaveCert: async (_id, type, student, by, { corrected }) => {
        if (!corrected) throw new Error('the student is told it replaces the old one');
        await new Promise((r) => setTimeout(r, 10)); // long enough for a second click to arrive
        if (mockState.failPrint) return { success: false, error: 'disk full' };
        const dates = require('../../services/certificateDates');
        const day = (d) => d.toISOString().slice(0, 10);
        const { start, end } = dates.datesFor(student, type);
        mockState.printed.push([type, dates.nameFor(student, type), day(start), day(end), by, student.degreeCourse]);
        return { success: true, emailSent: true };
    }
}));
jest.mock('../../middleware/sessionAuth', () => ({
    ...jest.requireActual('../../middleware/sessionAuth'),
    requireStudent: (req, res, next) => {
        req.student = mockState.students.get(req.headers['x-student']);
        return req.student ? next() : res.status(401).json({ success: false });
    }
}));

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = JSON.parse(req.headers['x-session'] || '{}'); next(); });
app.use('/a', require('../../routes/v2/certificateAppeals'));

const ID = '64b000000000000000000001';
const LOC = `${ID}-LOC`;
const HR7 = { hr: { username: 'dir', name: 'Test Director', level: 7 } };
const student = (over = {}) => ({
    _id: ID, name: 'Priya Sharma', employeeId: 'TEN/DATA/1', domain: 'Data Science', tenure: '45 Days',
    joiningDate: new Date('2026-01-01T00:00:00Z'), locStatus: 'issued', certificateDates: {}, ...over
});
const reads = (field, printed, wanted) => ({ field, printed, wanted, asRegistered: false });
const NAME = reads('name', 'Pirya Sharm', 'Priya Sharma');

const appeal = (body = {}) => request(app).post('/a').set('x-student', ID)
    .send({ certificateType: 'LOC', message: 'My name is printed as Pirya Sharm. It should be Priya Sharma.', ...body });
const mine = async () => (await request(app).get('/a/mine').set('x-student', ID)).body.certificates.LOC;
const hr = (method, url, body, session = HR7) => request(app)[method]('/a/hr' + url).set('x-session', JSON.stringify(session)).send(body);
const list = async (status = 'pending') => (await hr('get', '?status=' + status)).body.appeals;
const checked = async () => { for (let i = 0; i < 50 && mockState.appeals.get(LOC).check.status === 'pending'; i++) await new Promise((r) => setTimeout(r, 5)); };
/** An appeal the AI has read as `items`. */
const appealed = async (...items) => { mockState.ai = items; await appeal(); await checked(); };

beforeEach(() => {
    mockState.students = new Map([[ID, student()]]);
    Object.assign(mockState, { profiles: [], appeals: new Map(), told: [], printed: [], pdf: 'This is to certify that Pirya Sharm', failPrint: false, ai: [NAME] });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => fs.rmSync(mockUploads, { recursive: true, force: true }));

describe('the student', () => {
    it('cannot appeal before the internship ends', async () => {
        const soon = new Date(Date.now() - 5 * 864e5);
        mockState.students.set(ID, student({ locStatus: 'not_eligible', offerLetterStatus: 'issued', joiningDate: soon }));
        const mineNow = (await request(app).get('/a/mine').set('x-student', ID)).body.certificates.OFFER;
        expect(mineNow).toMatchObject({ canAppeal: false, appeal: null });
        expect((await appeal({ certificateType: 'OFFER' })).status).toBe(403);
        expect(mockState.appeals.size).toBe(0);
    });

    it('can appeal only a certificate they have, in enough words', async () => {
        expect((await appeal({ certificateType: 'LOR' })).status).toBe(409);
        expect((await appeal({ certificateType: 'GOLD' })).status).toBe(400);
        expect((await appeal({ message: 'name wrong' })).status).toBe(400);
        expect((await appeal({ message: 'x'.repeat(2001) })).status).toBe(400);
        expect(mockState.appeals.size).toBe(0);
    });

    it('appeals once per certificate, even with two clicks at once, and HR gets the certificate as it was', async () => {
        expect((await mine()).canAppeal).toBe(true);
        const both = await Promise.all([appeal(), appeal()]);
        expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
        await checked();
        expect(await mine()).toMatchObject({ canAppeal: false, appeal: { status: 'pending' } });

        mockState.pdf = 'a later certificate';
        expect((await appeal()).status).toBe(409);
        const copy = await hr('get', `/${LOC}/certificate`);
        expect(copy.headers['content-type']).toMatch(/pdf/);
        expect(copy.body.toString()).toBe('This is to certify that Pirya Sharm');
    });

    it('still reaches HR when the AI is down, marked as not checked', async () => {
        mockState.ai = null;
        expect((await appeal()).status).toBe(201);
        await checked();
        expect(await list()).toEqual([expect.objectContaining({ id: LOC, checked: false })]);
        expect((await hr('post', `/${LOC}/approve`, { acknowledged: true })).status).toBe(409);
        expect((await hr('post', `/${LOC}/check`)).status).toBe(503);

        mockState.ai = [NAME];
        expect((await hr('post', `/${LOC}/check`)).status).toBe(200);
        expect((await list())[0]).toMatchObject({ checked: true, matchPercent: 100 });
    });
});

describe('who may decide', () => {
    it('is HR level 7 and above, or an admin', async () => {
        await appealed(NAME);
        const get = (session) => hr('get', '', undefined, session).then((r) => r.status);
        expect(await get({ hr: { username: 'x', level: 6 } })).toBe(403);
        expect(await get({ hr: { username: 'x', level: 8 } })).toBe(200);
        expect(await get({ adminUser: { username: 'admin', role: 'admin' } })).toBe(200);
        expect(await get({ student: { employeeId: 'TEN/DATA/1' } })).toBe(401);
        for (const [method, url] of [['post', 'approve'], ['post', 'reject'], ['post', 'check'], ['get', 'certificate']]) {
            expect((await hr(method, `/${LOC}/${url}`, { reason: 'a reason' }, { hr: { username: 'x', level: 6 } })).status).toBe(403);
        }
        expect(mockState.appeals.get(LOC).status).toBe('pending');
    });

    it('takes only a real appeal id, because the id names a file', async () => {
        fs.mkdirSync(path.join(mockUploads, 'certificates', 'appeals'), { recursive: true });
        fs.writeFileSync(path.join(mockUploads, 'certificates', 'someone_loc.pdf'), 'another student');
        const res = await hr('get', `/${encodeURIComponent('../someone_loc')}/certificate`);
        expect([res.status, res.body.message]).toEqual([404, 'No such appeal.']);
    });
});

describe('approving', () => {
    it('makes a matching correction once, and keeps it on the record', async () => {
        await appealed(NAME, reads('endDate', '', '2026-02-15'));
        expect((await list())[0]).toMatchObject({ matchPercent: 100, mismatch: false, fixes: true });

        const both = await Promise.all([hr('post', `/${LOC}/approve`), hr('post', `/${LOC}/approve`)]);
        expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
        expect(mockState.printed).toEqual([['LOC', 'Priya Sharma', '2026-01-01', '2026-02-15', 'Test Director (Appeal)', '']]);
        expect(mockState.students.get(ID).certificateDates.LOC).toMatchObject({ name: 'Priya Sharma', corrected: true, setBy: 'Test Director', setByLevel: 7 });
        expect((await list('approved'))[0]).toMatchObject({ reviewedBy: 'Test Director', reviewedByLevel: 7, warningOverridden: false });
        expect(await mine()).toMatchObject({ canAppeal: false, appeal: { status: 'approved' } });
    });

    it('needs the warning confirmed when the record says otherwise, and keeps that it was', async () => {
        await appealed(reads('name', 'Pirya Sharm', 'Rahul Verma'));
        expect((await list())[0]).toMatchObject({ mismatch: true });

        const first = await hr('post', `/${LOC}/approve`);
        expect(first.status).toBe(409);
        expect(first.body.requiresConfirmation).toBe(true);
        expect(mockState.printed).toEqual([]);

        expect((await hr('post', `/${LOC}/approve`, { acknowledged: true })).status).toBe(200);
        expect(mockState.printed[0][1]).toBe('Rahul Verma');
        expect((await list('approved'))[0]).toMatchObject({ warningOverridden: true, mismatch: true, reviewedBy: 'Test Director' });
    });

    it('refuses when a new certificate would say the same, until the record is corrected', async () => {
        await appealed(reads('domain', '', 'Cyber Security'));
        expect((await hr('post', `/${LOC}/approve`, { acknowledged: true })).status).toBe(409);
        expect(mockState.printed).toEqual([]);

        mockState.students.get(ID).domain = 'Cyber Security';
        expect((await list())[0]).toMatchObject({ matchPercent: 100, mismatch: false, fixes: true });
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(200);
    });

    it('compares a course with the degree given at sign-up, and prints it', async () => {
        // Kept on the sign-up profile, which stores the email in small letters.
        mockState.students.get(ID).email = ' Priya@Example.com';
        mockState.profiles = [{ email: 'priya@example.com', degree: 'BCA (Bachelor of Computer Applications)' }];
        mockState.pdf = 'Priya Sharma Completed Course / Degree from ABC College';
        await appealed(reads('course', 'Course / Degree', 'BCA (Bachelor of Computer Applications)'));
        expect((await list())[0]).toMatchObject({ matchPercent: 100, mismatch: false, fixes: true });
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(200);
        expect(mockState.printed[0][5]).toBe('BCA (Bachelor of Computer Applications)');
    });

    it('prints what it showed HR for a detail they call wrong without a correction', async () => {
        // The mistake is something HR typed when issuing it, not the record.
        mockState.students.get(ID).certificateDates = { LOC: { name: 'Pirya Sharm', end: new Date('2026-03-01T00:00:00Z'), corrected: false } };
        await appealed(reads('name', 'Pirya Sharm', ''));
        expect((await list())[0].items[0].willPrint).toBe('Priya Sharma');
        expect((await hr('post', `/${LOC}/approve`, { acknowledged: true })).status).toBe(200);
        // The end date HR typed was not in the appeal, so it stays.
        expect(mockState.printed[0].slice(1, 4)).toEqual(['Priya Sharma', '2026-01-01', '2026-03-01']);
    });

    it('does not use up the correction when the certificate cannot be made', async () => {
        await appealed(NAME);
        mockState.failPrint = true;
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(500);
        expect(mockState.students.get(ID).certificateDates.LOC).toBeUndefined();
        expect(mockState.appeals.get(LOC).status).toBe('pending');

        mockState.failPrint = false;
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(200);
    });

    it('does not bring back a certificate that was revoked after the appeal', async () => {
        await appealed(NAME);
        mockState.students.get(ID).locStatus = 'not_eligible';
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(409);
        expect(mockState.printed).toEqual([]);
        expect((await hr('post', `/${LOC}/reject`, { reason: 'This certificate was revoked.' })).status).toBe(200);
    });

    it('only closes the appeal when HR has already corrected the certificate by hand', async () => {
        await appealed(NAME);
        mockState.students.get(ID).certificateDates = { LOC: { name: 'Priya S', corrected: true, setBy: 'Another HR', at: new Date() } };
        expect((await list())[0].correctedByHand).toMatchObject({ by: 'Another HR' });
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(200);
        expect(mockState.printed).toEqual([]);
        expect(mockState.students.get(ID).certificateDates.LOC.name).toBe('Priya S');
        expect((await list('approved'))[0].reviewNote).toBe('Already corrected by Another HR.');
    });
});

describe('rejecting', () => {
    it('needs a reason, which the student is told', async () => {
        await appealed(NAME);
        expect((await hr('post', `/${LOC}/reject`, {})).status).toBe(400);
        expect((await hr('post', `/${LOC}/reject`, { reason: 'Your record says otherwise.' })).status).toBe(200);
        expect(mockState.told).toEqual([['TEN/DATA/1', expect.stringContaining('Your record says otherwise.')]]);
        expect(await mine()).toMatchObject({ canAppeal: false, appeal: { status: 'rejected', reviewNote: 'Your record says otherwise.' } });
        expect((await hr('post', `/${LOC}/approve`)).status).toBe(409);
        expect(mockState.printed).toEqual([]);
    });
});

it.each(['cert-appeals', 'letters-check'])('shows the HR section %s at levels 7 and 8 only', (section) => {
    const page = fs.readFileSync(path.join(__dirname, '../../public/hr-portal.html'), 'utf8');
    const levels = [...page.matchAll(/title: "Level (\d):[\s\S]*?views: \[([^\]]*)\]/g)];
    expect(levels).toHaveLength(8);
    expect(levels.filter((m) => m[2].includes(`'${section}'`)).map((m) => m[1])).toEqual(['7', '8']);
    // Without its button in the menu, applyHRLevelPrivileges has nothing to hide or show.
    expect(page).toContain(`onclick="showView('${section}')" data-view="${section}"`);
});

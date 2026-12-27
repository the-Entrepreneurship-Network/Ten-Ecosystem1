'use strict';

/**
 * services/certificateAppeal.js: what a certificate appeal asks for, against
 * the student's registration data.
 *
 * HR decides on the percentage and the warning, so both come from plain code
 * that is checked here. The AI only reads the message, and what it says is
 * treated as untrusted.
 */

jest.mock('../../utils/gemini', () => ({
    Type: { OBJECT: 'OBJECT', ARRAY: 'ARRAY', STRING: 'STRING', BOOLEAN: 'BOOLEAN' },
    ask: jest.fn()
}));
jest.mock('../../services/v2/pdfText', () => ({ pdfText: async (buf) => buf.toString() }));

const gemini = require('../../utils/gemini');
const { compare, correctionFrom, tenureOver, readAppeal } = require('../../services/certificateAppeal');

const student = (over = {}) => ({
    name: 'Priya Sharma', domain: 'Data Science', tenure: '45 Days', collegeName: 'ABC College', gender: 'female',
    employeeId: 'TEN/DATA/1', joiningDate: new Date('2026-09-01T00:00:00Z'), ...over
});
const item = (field, asked, over = {}) => ({ field, asked, printed: '', asRegistered: false, ...over });
const result = (items, s = student()) => {
    const { matchPercent, mismatch, fixes } = compare(items, s);
    return { matchPercent, mismatch, fixes };
};

describe('compare', () => {
    it('is 100% with no warning when every detail is on the record', () => {
        expect(result([item('name', 'Priya Sharma'), item('endDate', '2026-10-16')]))
            .toEqual({ matchPercent: 100, mismatch: false, fixes: true });
        // Capitals, spaces and punctuation are not a difference.
        expect(result([item('name', ' PRIYA  sharma.')]).matchPercent).toBe(100);
        expect(result([item('tenure', '45 days'), item('domain', 'data science')]).matchPercent).toBe(100);
    });

    it('warns about a near-miss spelling, however close it is', () => {
        const r = result([item('name', 'Priya Sharmaa')]);
        expect(r.matchPercent).toBeGreaterThan(85);
        expect(r.matchPercent).toBeLessThan(100);
        expect(r.mismatch).toBe(true);
    });

    it('gives a wrong date, plan or domain nothing: those are never nearly right', () => {
        expect(result([item('endDate', '2026-10-17')])).toEqual({ matchPercent: 0, mismatch: true, fixes: true });
        expect(result([item('tenure', '3 Months')]).matchPercent).toBe(0);
        expect(result([item('domain', 'Cyber Security')]).matchPercent).toBe(0);
    });

    it('averages the details, and warns when only one of them is wrong', () => {
        expect(result([item('name', 'Priya Sharma'), item('endDate', '2026-12-31')]))
            .toEqual({ matchPercent: 50, mismatch: true, fixes: true });
    });

    it('is 0% with a warning when no correction was found', () => {
        expect(result([])).toEqual({ matchPercent: 0, mismatch: true, fixes: false });
        expect(result([item('other', 'the signature is missing')])).toEqual({ matchPercent: 0, mismatch: true, fixes: false });
    });

    it('takes "same as my registration" from the record', () => {
        const r = compare([item('name', '', { asRegistered: true })], student());
        expect(r).toMatchObject({ matchPercent: 100, mismatch: false, fixes: true });
        expect(correctionFrom(r.items)).toEqual({ name: 'Priya Sharma', startDate: '', endDate: '' });
    });

    it('says a new certificate cannot fix a detail the record itself has wrong', () => {
        // The domain is printed from the record, so the record comes first.
        expect(result([item('domain', 'Cyber Security')]).fixes).toBe(false);
        expect(result([item('domain', 'Cyber Security')], student({ domain: 'Cyber Security' })))
            .toEqual({ matchPercent: 100, mismatch: false, fixes: true });
    });
});

describe('tenureOver', () => {
    // 45 days from 1 September: the certificate prints 16 October as the last day.
    const at = (iso) => new Date(iso);

    it('starts the day after the last day, in India', () => {
        expect(tenureOver(student(), at('2026-10-16T12:00:00Z'))).toBe(false);
        expect(tenureOver(student(), at('2026-10-16T18:31:00Z'))).toBe(true); // 00:01 on the 17th in India
    });

    it('is over once the internship is marked complete or the completion letter is out', () => {
        const now = at('2026-09-05T00:00:00Z');
        expect(tenureOver(student(), now)).toBe(false);
        expect(tenureOver(student({ internshipCompleted: true }), now)).toBe(true);
        expect(tenureOver(student({ locStatus: 'issued' }), now)).toBe(true);
    });

    it('is not over when the record cannot say', () => {
        expect(tenureOver(student({ tenure: 'whenever' }), at('2030-01-01T00:00:00Z'))).toBe(false);
        expect(tenureOver(null)).toBe(false);
    });
});

describe('readAppeal', () => {
    const pdf = Buffer.from('This is to certify that Pirya Sharm ... from 01/09/2026 To 20/10/2026');
    const read = (items) => {
        gemini.ask.mockResolvedValueOnce({ items });
        return readAppeal({ type: 'LOC', message: 'My name is wrong.', pdf });
    };
    const ai = (field, printed, wanted, asRegistered = false) => ({ field, printed, wanted, asRegistered });

    it('gives the AI the message and the certificate', async () => {
        await read([]);
        const prompt = gemini.ask.mock.calls[0][0];
        expect(prompt).toContain('My name is wrong.');
        expect(prompt).toContain('Pirya Sharm');
    });

    it('keeps what the certificate really says, and drops what the AI made up', async () => {
        expect(await read([
            ai('name', 'Pirya Sharm', 'Priya Sharma'), ai('endDate', '31/12/2026', '2026-10-16'),
            ai('salary', '', '50000'), ai('name', '', 'Someone Else')
        ])).toEqual([
            { field: 'name', printed: 'Pirya Sharm', asked: 'Priya Sharma', asRegistered: false },
            { field: 'endDate', printed: '', asked: '2026-10-16', asRegistered: false }
        ]);
    });

    it('reads a day-first date as Indians write it, and drops one that is not a day', async () => {
        expect((await read([ai('startDate', '', '05/06/2026'), ai('endDate', '', '31/02/2026')])).map((i) => i.asked))
            .toEqual(['2026-06-05', '']);
    });

    it('fails when the AI does, so the appeal is marked as not checked', async () => {
        gemini.ask.mockRejectedValueOnce(new Error('busy'));
        await expect(readAppeal({ type: 'LOC', message: 'x', pdf: null })).rejects.toThrow('busy');
    });
});

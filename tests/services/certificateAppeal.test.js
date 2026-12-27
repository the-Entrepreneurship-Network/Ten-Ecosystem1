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
const { PRINTS, compare, willPrint, correctionFrom, correctionForm, correctionRow, tenureOver, readAppeal } = require('../../services/certificateAppeal');

const student = (over = {}) => ({
    name: 'Priya Sharma', domain: 'Data Science', tenure: '45 Days', collegeName: 'ABC College', gender: 'female',
    employeeId: 'TEN/DATA/1', joiningDate: new Date('2026-09-01T00:00:00Z'), ...over
});
const item = (field, asked, over = {}) => ({ field, asked, printed: '', asRegistered: false, ...over });
const result = (items, s = student(), type = 'LOC') => {
    const { matchPercent, mismatch, fixes } = compare(items, s, type);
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
        const r = compare([item('name', '', { asRegistered: true })], student(), 'LOC');
        expect(r).toMatchObject({ matchPercent: 100, mismatch: false, fixes: true });
        expect(correctionFrom(r.items)).toEqual({ name: 'Priya Sharma', startDate: '', endDate: '' });
        // "Wrong", without saying what it should be, prints the same. The dates are checked with it.
        expect(correctionFrom(compare([item('endDate', '')], student(), 'LOC').items).endDate).toBe('2026-10-16');
    });

    it('says a new certificate cannot fix a detail the record itself has wrong', () => {
        // The domain is printed from the record, so the record comes first.
        expect(result([item('domain', 'Cyber Security')]).fixes).toBe(false);
        expect(result([item('domain', 'Cyber Security')], student({ domain: 'Cyber Security' })))
            .toEqual({ matchPercent: 100, mismatch: false, fixes: true });
    });

    it.each([
        ['nothing, when it already says what they ask for', 'name', 'Priya Sharma', 'Priya Sharma', {}, false],
        ['nothing, when the date is already right', 'endDate', '16/10/2026', '2026-10-16', {}, false],
        ['a wrong date', 'endDate', '20/10/2026', '2026-10-16', {}, true],
        ['capital letters', 'name', 'priya sharma', 'Priya Sharma', { name: 'priya sharma' }, true],
        ['a name they only call wrong, from the record', 'name', 'Pirya Sharm', '', {}, true],
        ['a domain written another way', 'domain', 'Data Science', 'cyber-security', { domain: 'Cyber Security' }, true],
        ['nothing, when the record still says male', 'gender', 'his', 'female', { gender: 'male' }, false],
        ['the he/she wording, once the record is right', 'gender', 'his', 'female', {}, true],
        ['the words "Course / Degree"', 'course', 'Course / Degree', 'BCA', { degreeCourse: 'BCA' }, true],
        ['nothing, when it would print another course than they ask for', 'course', 'Course / Degree', 'MBA', { degreeCourse: 'BCA' }, false]
    ])('a new certificate puts right: %s', (_, field, printed, asked, record, fixes) => {
        expect(result([item(field, asked, { printed })], student(record)).fixes).toBe(fixes);
    });

    it.each([
        ['BCA', 100], ['B.C.A.', 100], ['BTech', 0], ['Bachelor of Computer Applications', 100], ['CA', 0]
    ])('reads "%s" beside the BCA they registered with', (asked, score) => {
        const [row] = compare([item('course', asked)], student({ degreeCourse: 'BCA (Bachelor of Computer Applications)' }), 'LOC').items;
        if (score === 100) expect(row.score).toBe(100); else expect(row.score).toBeLessThan(50);
    });

    it('takes "and" and "&" as the same word', () => {
        const btech = student({ degreeCourse: 'B.Tech Computer Science & Engineering', collegeName: 'ABC College of Arts and Science' });
        expect(result([item('course', 'BTech Computer Science and Engineering'), item('college', 'ABC College of Arts & Science')], btech).matchPercent).toBe(100);
    });

    it('does not promise a detail the certificate has no place for', () => {
        const college = item('college', 'ABC College');
        expect(result([college], student(), 'LOR')).toEqual({ matchPercent: 100, mismatch: false, fixes: false });
        expect(willPrint({ ...college, registered: 'ABC College' }, 'LOR')).toBe(null);
        expect(willPrint({ ...college, registered: 'ABC College' }, 'LOC')).toBe('ABC College');
    });
});

/* PRINTS decides what HR is told a new certificate will say, so it is checked
   against the certificates themselves. */
describe('PRINTS', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { pdfText } = jest.requireActual('../../services/v2/pdfText');
    const make = {
        OFFER: require('../../services/v2/offerLetterService').generateOfferLetterPDF,
        LOC: require('../../services/v2/locService').generateLOCPDF,
        LOR: require('../../services/v2/lorService').generateLORPDF,
        STAR: require('../../services/v2/certificateService').generateStarCertificate
    };
    const data = {
        studentName: 'Zname', startDate: '01/02/2031', endDate: '03/04/2032', employeeId: 'TEN/ZID/7', domain: 'Zdomain',
        durationText: 'Ztenure', mode: 'Zmode', degreeCourse: 'Zcourse', collegeName: 'Zcollege', universityName: 'Zcollege', gender: 'female', documentNumber: 'TEN-X-1'
    };
    const mark = {
        name: 'zname', startDate: '01/02/2031', endDate: '03/04/2032', employeeId: 'ten/zid/7', domain: 'zdomain',
        tenure: 'ztenure', mode: 'zmode', course: 'zcourse', college: 'zcollege', university: 'zcollege'
    };

    it.each(Object.keys(make))('is what the %s really prints', async (type) => {
        const file = path.join(os.tmpdir(), `prints-${process.pid}-${type}.pdf`);
        const text = async (gender) => {
            await make[type]({ ...data, gender }, file);
            return (await pdfText(fs.readFileSync(file))).toLowerCase().replace(/\s/g, '');
        };
        try {
            const [her, him] = [await text('female'), await text('male')];
            const found = Object.keys(mark).filter((field) => her.includes(mark[field]));
            if (her !== him) found.push('gender');
            expect(found.sort()).toEqual([...PRINTS[type]].sort());
        } finally { fs.rmSync(file, { force: true }); }
    });
});

/* The form behind the Correct button in Student Queries. */
describe('the correction', () => {
    const student = { name: 'Priya Sharma', domain: 'Data Science', tenure: '45 Days', joiningDate: new Date('2026-09-01T00:00:00Z'), gender: 'Female', certificateDates: {} };
    const asks = (...wanted) => wanted.map(([field, asked]) => ({ field, asked, printed: '' }));
    const fix = (type, items, values, over = {}) => { const s = { ...student, ...over }; return correctionRow(correctionForm(items, s, type), values, s, type); };

    it.each([
        ['stays when nothing about it is new', [], undefined, '2026-10-16'],
        ['follows the duration they ask for', [['tenure', '3 months']], undefined, '2026-11-30'],
        ['follows the start date they ask for', [['startDate', '2026-09-10']], undefined, '2026-10-25'],
        ['follows the duration HR types', [], { tenure: '3 Months' }, '2026-11-30'],
        ['follows it again when HR empties the date', [['tenure', '3 months']], { endDate: '' }, '2026-11-30'],
        ['is the one they ask for', [['tenure', '3 months'], ['endDate', '2026-12-15']], undefined, '2026-12-15'],
        ['is the one HR types', [['tenure', '3 months']], { endDate: '2026-12-20' }, '2026-12-20'],
        ['stays for a duration nobody can count', [['tenure', 'one semester']], undefined, '2026-10-16']
    ])('the last day on an offer letter %s', (_, wanted, values, day) => {
        const { problem, values: { endDate } } = fix('OFFER', asks(...wanted), values);
        expect([problem, endDate]).toEqual(['', day]);
    });

    it('keeps only what differs from the record, and warns only about what is new', () => {
        const asked = fix('LOC', asks(['domain', 'web development'], ['gender', 'Female'], ['name', 'priya sharma']));
        expect(asked.row).toMatchObject({ domain: 'Web Development', gender: '', name: 'priya sharma', start: null, end: null });
        expect([asked.mismatch, asked.changes]).toEqual([['domain'], [{ field: 'name', from: 'Priya Sharma', to: 'priya sharma' }, { field: 'domain', from: 'Data Science', to: 'Web Development' }]]);
        // Corrected already: the same again is not a new warning.
        expect(fix('LOC', [], undefined, { certificateDates: { LOC: { domain: 'Web Development', corrected: true } } })).toMatchObject({ mismatch: [], changes: [], row: { domain: 'Web Development' } });
    });

    it('never refuses what the record says, however odd it is', () => {
        const odd = { employeeId: 'TEN/HR & OPS/7', collegeName: `{${'College '.repeat(25)}}` };
        expect(fix('LOC', [], undefined, odd)).toMatchObject({ problem: '', row: { employeeId: '', college: '' } });
    });

    it.each([
        [{ name: 'Priya <b>' }, /name/], [{ gender: 'x' }, /wording/], [{ employeeId: 'TEN*1' }, /Employee ID/],
        [{ startDate: '31/02/2026' }, /start date is not a date/], [{ endDate: '2026-08-01' }, /before the start/]
    ])('refuses %p', (values, why) => expect(fix('LOC', [], values).problem).toMatch(why));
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

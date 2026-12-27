'use strict';

/**
 * What the completion letter says, read back from the real PDF.
 *
 * Every one printed "Completed Course / Degree", and the one the portal makes by
 * itself printed "University / Institute" as well. Words were stuck together too
 * ("Priya Sharmashowed"): PDFKit drops the space a `continued` run starts with
 * when it justifies a line. The promotion letter had the same fault.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

let mockProfiles = [];
jest.mock('../../models/StudentProfile', () => ({
    find: ({ email }) => ({ select: () => ({ lean: async () => mockProfiles.filter((p) => email.$in.includes(p.email)) }) })
}));

const { pdfText } = require('../../services/v2/pdfText');
const { generateLOCPDF } = require('../../services/v2/locService');
const { generateLetterOfPromotionPDF } = require('../../services/v2/promotionLetterService');
const { addDegrees } = require('../../services/certificateDates');

const file = path.join(os.tmpdir(), `completion-${process.pid}.pdf`);
const read = async (make, data) => {
    await make({ documentNumber: 'TEN-X-1', ...data }, file);
    // A line may break after the hyphen of "Data Science-Intern".
    return (await pdfText(fs.readFileSync(file))).replace(/\s+/g, ' ').replace(/- /g, '-');
};
afterAll(() => fs.rmSync(file, { force: true }));

const student = { studentName: 'Priya Sharma', gender: 'female', domain: 'Data Science', startDate: '01/09/2026', endDate: '16/10/2026' };

describe('the completion letter', () => {
    it.each([
        ['the course and the college', { degreeCourse: 'BCA', universityName: 'ABC College' }, 'Priya Sharma of BCA from ABC College has'],
        ['only the college, when the course is not known', { collegeName: 'ABC College' }, 'Priya Sharma from ABC College has'],
        ['only the course, when the college is not known', { degreeCourse: 'BCA' }, 'Priya Sharma of BCA has'],
        ['neither, and no placeholder words', {}, 'Priya Sharma has']
    ])('prints %s', async (_, known, words) => {
        expect(await read(generateLOCPDF, { ...student, ...known }))
            .toContain(`This is to certify that ${words} Successfully Completed her internship tenure with`);
    });

    // Where a line breaks depends on how long each detail is.
    const names = ['Om Das', 'Priya Sharma', 'Mohammed Imran Khan', 'Venkata Lakshmi Narasimhan'];
    const domains = ['Data Science', 'Human Resources', 'Artificial Intelligence and Machine Learning'];
    const courses = ['BCA', 'B.Tech Computer Science & Engineering'];
    it.each(names.flatMap((n) => domains.flatMap((d) => courses.map((c) => [n, d, c]))))('keeps every word apart: %s, %s, %s', async (studentName, domain, degreeCourse) => {
        const text = await read(generateLOCPDF, { ...student, studentName, domain, degreeCourse, universityName: 'ABC Institute of Technology' });
        expect(text).toContain(`This is to certify that ${studentName} of ${degreeCourse} from ABC Institute of Technology has Successfully Completed her internship tenure`
            + ` with The Entrepreneurship Network (Limitless Technologies LLP) from 01/09/2026 To 16/10/2026. During the period, she worked as a ${domain}-Intern.`
            + ` During the course of her tenure, ${studentName} showed considerable interest in fulfilling her roles and responsibilities and her conduct was professional throughout.`);
    });
});

it.each(['Intern', 'Data Science Intern', 'Human Resources Intern', 'Artificial Intelligence and Machine Learning Intern'])('the promotion letter keeps every word apart: %s', async (oldRole) => {
    const text = await read(generateLetterOfPromotionPDF, { fullName: 'Priya Sharma', oldRole, newRole: `Senior ${oldRole}`, effectiveDate: '16/10/2026', department: 'Data Science' });
    expect(text).toContain(`you have been promoted from ${oldRole} to Senior ${oldRole} in the organization, effective from 16/10/2026. Data Science congratulates you, for this achievement of yours.`);
});

it('the letter the portal makes by itself is given the same details', () => {
    const route = fs.readFileSync(path.join(__dirname, '../../routes/v2/documents.js'), 'utf8');
    const given = route.slice(route.indexOf('await generateLOCPDF({'), route.indexOf('}, outPath);'));
    for (const detail of ['degreeCourse:', 'collegeName:', 'gender:']) expect(given).toContain(detail);
});

it('takes the course from the sign-up form', async () => {
    // The sign-up profile stores the email in small letters. The record may not.
    mockProfiles = [{ email: 'priya@example.com', degree: 'BCA' }];
    const students = await addDegrees([{ email: ' Priya@Example.com' }, { email: 'rohan@example.com' }, {}]);
    expect(students.map((s) => s.degreeCourse)).toEqual(['BCA', '', '']);
});

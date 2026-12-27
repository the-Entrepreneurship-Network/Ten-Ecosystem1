'use strict';

/**
 * The live self-test's offer letter check. A letter that prints the wrong
 * plan must be caught, both on a new letter and on one already issued.
 * Real PDFs are made and read back.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const certDates = require('../../services/certificateDates');
const certFile = require('../../services/certificateFile');
const { generateOfferLetterPDF } = require('../../services/v2/offerLetterService');
const { checkEveryPlan, compareIssued } = require('../../scripts/server/offerLetterCheck');

afterEach(() => jest.restoreAllMocks());

async function letter(durationText) {
    const file = path.join(os.tmpdir(), `offer-check-${process.pid}.pdf`);
    await generateOfferLetterPDF({ studentName: 'Asha', durationText }, file);
    const pdf = fs.readFileSync(file);
    fs.unlinkSync(file);
    return pdf;
}

test('every plan passes when letters print the plan', async () => {
    await expect(checkEveryPlan()).resolves.toBe(6);
});

test('it fails when every letter says 45 Days, the bug it is here for', async () => {
    jest.spyOn(certDates, 'durationTextFor').mockReturnValue('45 Days');
    await expect(checkEveryPlan()).rejects.toThrow('letter prints "45 Days"');
});

test('issued letters are compared with the plan on the record', async () => {
    const pdfs = { A: await letter('3 Months'), B: await letter('45 Days'), C: null, D: await letter('6 Months') };
    jest.spyOn(certFile, 'read').mockImplementation((s) => pdfs[s.employeeId]);
    const at = new Date('2026-12-22T10:00:00Z');
    const rows = ['A', 'B', 'C'].map((employeeId) => ({ employeeId, tenure: '3 Months', offerLetterGeneratedAt: at }));
    // HR had another duration printed because the student asked: that letter is not wrong.
    rows.push({ employeeId: 'D', tenure: '3 Months', offerLetterGeneratedAt: at, certificateDates: { OFFER: { tenure: '6 Months' } } });

    const r = await compareIssued(rows);
    expect(r.read).toBe(3);
    expect(r.newestRead.employeeId).toBe('A');
    expect(r.wrong).toEqual([{ employeeId: 'B', printed: '45 Days', expected: '3 Months', issuedAt: at }]);
});

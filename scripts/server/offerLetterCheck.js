'use strict';
/**
 * Do offer letters print the plan the student is on? For the live self-test
 * (scripts/server/selftest.js). Letters once said "45 Days" for every plan.
 *
 * Read-only: practice letters go to the temp folder and are deleted, and
 * letters already issued are only read.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pdfText } = require('../../services/v2/pdfText');
const certDates = require('../../services/certificateDates');
const certFile = require('../../services/certificateFile');
const { TENURE_LABELS } = require('../../utils/tenure');

/** What a letter prints: the plan ("Duration 3 Months", "for a duration of 3 Months") and the domain, each null if not found. */
async function printedOn(buffer) {
    const text = String(await pdfText(buffer));
    const plan = text.match(/duration(?:\s+of)?\s*:?\s*(\d+\s+(?:Week|Day|Month)s?)/i);
    const domain = text.match(/^\s*Domain\s*:?\s*(\S.*?)\s*$/m);
    return { plan: plan && plan[1].replace(/\s+/g, ' '), domain: domain && domain[1] };
}

/** The rows of the box on a letter, { Duration: '3 Months', … }, each null if not found. The text has no space after the label: "Duration3 Months". */
async function rowsOn(buffer) {
    const text = String(await pdfText(buffer));
    return Object.fromEntries(['Intern Name', 'Domain', 'Duration', 'Start Date', 'End Date', 'Mode', 'Cohort'].map((label) => {
        const row = text.match(new RegExp(`^\\s*${label}\\s*(\\S.*?)\\s*$`, 'm'));
        return [label, row && row[1]];
    }));
}

/** Makes one letter for each plan and reads it back. Throws on a wrong one. */
async function checkEveryPlan() {
    const { generateOfferLetterPDF } = require('../../services/v2/offerLetterService');
    const plans = Object.values(TENURE_LABELS);
    for (const tenure of plans) {
        const student = { name: 'Self Test', tenure, internshipStartDate: new Date('2026-01-01') };
        const file = path.join(os.tmpdir(), `.selftest-offer-${process.pid}.pdf`);
        try {
            await generateOfferLetterPDF({ studentName: student.name, durationText: certDates.durationTextFor(student) }, file);
            const { plan: printed } = await printedOn(fs.readFileSync(file));
            if (printed !== tenure) throw new Error(`a ${tenure} letter prints "${printed}"`);
        } finally {
            fs.rmSync(file, { force: true });
        }
    }
    return plans.length;
}

/**
 * Reads the letters behind these student records (newest first) and compares
 * each with the plan on the record, or the one HR had printed for the student.
 */
async function compareIssued(students) {
    const out = { read: 0, wrong: [], newestRead: null };
    for (const s of students) {
        const expected = (certDates.overrideFor(s, 'OFFER') || {}).tenure || certDates.durationTextFor(s);
        const pdf = expected && certFile.read(s, 'OFFER');
        if (!pdf) continue;
        const { plan: printed } = await printedOn(pdf).catch(() => ({}));
        if (!printed) continue;
        out.read += 1;
        const row = { _id: s._id, employeeId: s.employeeId, printed, expected, issuedAt: new Date(s.offerLetterGeneratedAt) };
        if (!out.newestRead) out.newestRead = row;
        if (printed !== expected) out.wrong.push(row);
    }
    return out;
}

module.exports = { printedOn, rowsOn, checkEveryPlan, compareIssued };

'use strict';

/**
 * @jest-environment node
 *
 * Some old files in uploads/ belong to another system user. The app may replace
 * such a file but not write in it, so on 1 January 2027 HR could not correct an
 * offer letter: "EACCES: permission denied". Everything that saves under a name
 * that can already be taken has to put a new file in its place.
 *
 * The old file is read-only here. Tests may run as root, who can write anywhere,
 * so a second name for it shows whether it was replaced or written into.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');

const mockStudent = { _id: `zztest${process.pid}`, employeeId: `ZZTEST/OLD/${process.pid}` };
jest.mock('../../middleware/sessionAuth', () => ({ ...jest.requireActual('../../middleware/sessionAuth'), findSessionStudent: async () => mockStudent }));
jest.mock('../../models/new/StudentDocument', () => ({ findOne: async () => ({ uploadStatus: 'not_uploaded', save: async () => {} }) }));

const certFile = require('../../services/certificateFile');
const { generateOfferLetterPDF } = require('../../services/v2/offerLetterService');
const { generateExpertCertificate } = require('../../services/v2/certificateService');

const app = express().use(require('../../routes/v2/documents'));
const upload = () => request(app).post('/documents/upload-marksheet')
    .attach('file', Buffer.from('%PDF-1.4 the new one'), { filename: 'marks.pdf', contentType: 'application/pdf' }).expect(200);
const temp = (name) => path.join(os.tmpdir(), `${name}-${process.pid}.pdf`);

it.each([
    ['a letter HR corrects', certFile.pathFor(mockStudent, 'OFFER'), () => certFile.save(mockStudent, 'OFFER', Buffer.from('%PDF-1.4 the new one'))],
    ['an offer letter HR sends', temp('offer'), (file) => generateOfferLetterPDF({ studentName: 'Riya Sharma' }, file)],
    ['a paid certificate', temp('expert'), (file) => generateExpertCertificate({ studentName: 'Riya Sharma', domain: 'Web Development' }, file)],
    ['a document a student sends again', path.join(certFile.UPLOADS, 'documents', `${mockStudent._id}_marksheet.pdf`), upload]
])('%s replaces the old file', async (_, file, save) => {
    const before = `${file}.before`;
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, 'the old one', { mode: 0o444 });
        fs.linkSync(file, before);
        await save(file);
        expect(fs.readFileSync(file, 'latin1')).toMatch(/^%PDF-/);
        expect(fs.readFileSync(before, 'utf8')).toBe('the old one');
        expect(fs.readdirSync(path.dirname(file)).filter((name) => name.startsWith(`${path.basename(file)}.`))).toEqual([path.basename(before)]);   // nothing half-made stays
    } finally {
        for (const f of [file, before]) fs.rmSync(f, { force: true });
    }
});

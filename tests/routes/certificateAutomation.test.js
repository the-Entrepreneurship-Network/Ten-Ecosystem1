'use strict';

/**
 * The two automatic certificate senders apply the same rules as the student
 * portal and HR (services/certificateEligibility.js): a Star Performer
 * certificate only for a contribution HR accepted, and the completion and
 * recommendation letters only when the student qualifies.
 */
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');

describe('certificate cron (services/automationCron.js)', () => {
  const src = read('services/automationCron.js');
  const fn = src.slice(src.indexOf('async function autoGenerateCertificates'), src.indexOf('async function checkOverdueHRApprovals'));

  test('decides with the shared eligibility rules, not its own thresholds', () => {
    expect(fn).toMatch(/require\("\.\/certificateEligibility"\)\.evaluate\(student\)/);
    expect(fn).toMatch(/starPerformance: policy\.STAR\.eligible/);
    expect(fn).not.toMatch(/starPerformance:\s*true\s*[,}\n]/);   // the old code, not the comment about it
    expect(fn).not.toMatch(/stats\.attendance >= 75/);
  });

  test('leaves the completion letter to the one sender, unless HR declined it', () => {
    expect(fn).toMatch(/!declined\.loc && await require\("\.\.\/routes\/v2\/certificates"\)\.sendCompletionLetter\(student\)/);
    expect(src).not.toMatch(/generateLOCPDF/);   // it had a letter of its own
  });

  test('generates STAR only when eligible, and mails only when something is attached', () => {
    const gate = fn.indexOf('if (eligibility.starPerformance) {');
    expect(gate).toBeGreaterThan(-1);
    expect(fn.indexOf('generateStarPDF(')).toBeGreaterThan(gate);
    expect(fn).toMatch(/if \(attachments\.length\) try \{/);
  });
});

describe('end-of-tenure sender (server.js)', () => {
  const src = read('server.js');
  const loop = src.slice(src.indexOf('async function runAutoDocumentCheck'), src.indexOf('setTimeout(runAutoDocumentCheck'));

  test('sends the offer letter, and LOC/LOR only under the rules', () => {
    expect(loop).not.toMatch(/sendAutoDocumentsToStudent\(student, 'all'/);
    expect(loop).toMatch(/require\("\.\/services\/certificateEligibility"\)\.evaluate\(student\)/);
    expect(loop).toMatch(/await require\("\.\/routes\/v2\/certificates"\)\.sendCompletionLetter\(student\);/);
    expect(loop).not.toMatch(/sendAutoDocumentsToStudent\(student, 'loc'/);
    expect(loop).toMatch(/if \(policy\.LOR\.eligible\) await sendAutoDocumentsToStudent\(student, 'lor'/);
  });

  /*
   * The loop is inline in server.js, so these pin its source; the date rule
   * itself is exercised in tests/utils/internshipStatus.test.js.
   */
  const code = loop.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  test('counts the end of the internship from dates the student cannot set', () => {
    // The joiningDate the legacy /register stores as typed made a new
    // account look finished on its first pass.
    expect(code).toMatch(/const \{ hasEndedOnRecord \} = require\("\.\/utils\/internshipStatus"\);/);
    expect(code).toMatch(/if \(!hasEndedOnRecord\(student\)\) continue;/);
    expect(code).not.toMatch(/getInternshipEndDate\(student\.joiningDate/);
    expect(src).not.toMatch(/function tenureToDays\(/);      // its own tenure table is gone
  });

  test('takes each student in one conditional update before sending, and hands back only when nothing went out', () => {
    const claim = code.indexOf('if (!(await claimAutoDocuments(student._id))) continue;');
    expect(claim).toBeGreaterThan(-1);
    expect(code.indexOf('sendAutoDocumentsToStudent(')).toBeGreaterThan(claim);
    expect(src).toMatch(/\{ _id: studentId, documentsAutoSent: \{ \$ne: true \} \},\s*\{ \$set: \{ documentsAutoSent: true/);

    // LOC and LOR only once the offer letter was made; if it could not be,
    // nothing went out and the next pass may try again.
    expect(code).toMatch(/offered = await sendAutoDocumentsToStudent\(student, 'offer'/);
    expect(code).toMatch(/if \(offered\) \{\s*await require\("\.\/routes\/v2\/certificates"\)\.sendCompletionLetter/);
    expect(code).toMatch(/if \(!offered\) \{ await releaseAutoDocuments\(student\._id\); continue; \}/);
    expect(code).not.toMatch(/markAutoDocumentsSent\(student\._id\);\s*count\+\+/);
  });
});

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
    expect(loop).toMatch(/if \(policy\.LOC\.eligible\) await sendAutoDocumentsToStudent\(student, 'loc'/);
    expect(loop).toMatch(/if \(policy\.LOR\.eligible\) await sendAutoDocumentsToStudent\(student, 'lor'/);
  });
});

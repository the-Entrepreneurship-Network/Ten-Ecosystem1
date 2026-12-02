'use strict';

/**
 * Nothing the app writes under uploads/ can be committed.
 *
 * Students' resumes, a marksheet and certificates were committed from working
 * trees before .gitignore covered them, and removing them at the tip left them
 * in the history of a public repository. .gitignore then listed the folders one
 * by one and missed three the app writes to: multer's extensionless files in
 * uploads/ itself (server.js, `dest: "uploads/"`), uploads/chat (chat images,
 * server.js) and uploads/contributors (contributor photos, routes/v2/hr.js).
 * The whole directory is ignored now, and the repository tracks nothing in it.
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// One file of each kind the app writes, named the way the app names them.
const RUNTIME_UPLOADS = [
  'uploads/3f2a9c1b7d4e8f60a1b2c3d4e5f60718',                 // multer `dest: "uploads/"`: 32 hex, no extension
  'uploads/chat/chat-1764660000000-a1b2c3d4e5f6.png',        // chat images
  'uploads/contributors/c_1764660000000_ab12cd.pdf',         // contributor photos (any extension)
  'uploads/documents/resume-1764660000000-123456789.pdf',    // resumes, marksheets
  'uploads/certificates/64f0c0ffee0000000000abcd_completion.pdf',
  'uploads/offer-letters/64f0c0ffee0000000000abcd_offer_letter.pdf',
  'uploads/loc/64f0c0ffee0000000000abcd_loc.pdf',
  'uploads/local_db/db_Student.json',                        // the fallback database's old home
  'uploads/a-folder-added-later/anything.txt'
];

/** git's verdict on each path from the patterns alone: { path: 'source:line:pattern' }, '' when none matches. */
function verdicts(paths) {
  let out;
  try {
    out = git('check-ignore', '--no-index', '--verbose', '--non-matching', ...paths);
  } catch (e) {
    if (e.status !== 1) throw e; // 1: nothing matched, which the assertions report
    out = e.stdout;
  }
  const byPath = {};
  for (const line of out.split('\n').filter(Boolean)) {
    const tab = line.lastIndexOf('\t');
    byPath[line.slice(tab + 1)] = line.slice(0, tab) === '::' ? '' : line.slice(0, tab);
  }
  return byPath;
}

function insideGit() {
  try { return git('rev-parse', '--is-inside-work-tree').trim() === 'true'; } catch (_) { return false; }
}

describe('runtime uploads are never committable', () => {
  it('every path the app writes under uploads/ is ignored by .gitignore, and nothing there is tracked', () => {
    if (!insideGit()) {
      // An exported copy without git: hold the rule itself.
      const rules = fs.readFileSync(path.join(root, '.gitignore'), 'latin1').split('\n').map((l) => l.trim());
      expect(rules).toContain('/uploads/');
      expect(rules.filter((l) => /^!\/?uploads(\/|$)/.test(l))).toEqual([]);
      return;
    }
    const seen = verdicts(RUNTIME_UPLOADS);
    for (const p of RUNTIME_UPLOADS) {
      // From the repository's own .gitignore (not someone's global excludes), and not a "!" re-include.
      expect([p, seen[p]]).toEqual([p, expect.stringMatching(/^\.gitignore:\d+:[^!]/)]);
    }
    expect(git('ls-files', '--', 'uploads')).toBe('');
  });
});

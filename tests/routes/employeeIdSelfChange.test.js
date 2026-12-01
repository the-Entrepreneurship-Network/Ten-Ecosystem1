'use strict';

/**
 * A student's own change of Employee ID, through either door.
 *
 * The ID is the key a student's records are filed under: attendance,
 * submissions, tasks, badges, document history, certificates, and the PDFs in
 * uploads/ named after it. The onboarding wizard refused only an ID somebody
 * held at that moment, and an ID stops being held through ordinary use: its
 * holder changes away from it (which moves some records and never the PDFs) or
 * is deleted (which moves none). Whoever typed it next was shown what was left
 * under it as their own, another student's offer letter included.
 *
 * POST /save-employee-id-override, the second door onto the same change, had
 * that check and no once-only rule: the wizard refused a second change with
 * 409, and this door took it.
 *
 * Both now ask utils/employeeId.checkOwnEmployeeIdChange. These tests drive
 * that check, the wizard's real router, and the override handler lifted out of
 * server.js, over one small in-memory store.
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const iso = (t) => new Date(t).toISOString().slice(0, 10);

// ── One in-memory store behind every model the two doors touch ──────────────

const mockDb = {};
const mockMoved = [];
const mockFiles = new Set();   // generated PDFs "on disk", by the path certificateFile derives

function mockMatches(row, filter) {
  return Object.entries(filter || {}).every(([key, want]) => {
    if (want && typeof want === 'object' && '$ne' in want) {
      return row[key] == null || String(row[key]) !== String(want.$ne);
    }
    return row[key] != null && String(row[key]) === String(want);
  });
}

function mockQuery(result) {
  const p = Promise.resolve(result);
  const q = { select: () => q, lean: () => q, sort: () => q, limit: () => q,
              then: (a, b) => p.then(a, b), catch: (b) => p.catch(b) };
  return q;
}

/** What a read hands back: a copy, as a fresh read from the database is. save() writes it back. */
function mockDoc(row) {
  if (!row) return null;
  const doc = Object.assign({}, row);
  Object.defineProperty(doc, 'save', { value: async function () { Object.assign(row, this); return this; } });
  return doc;
}

function mockModel(name) {
  return {
    findOne: (filter) => mockQuery(mockDoc(mockDb[name].find((r) => mockMatches(r, filter)))),
    find: (filter) => mockQuery(mockDb[name].filter((r) => mockMatches(r, filter)).map(mockDoc)),
    countDocuments: async (filter) => mockDb[name].filter((r) => mockMatches(r, filter)).length,
    updateMany: async (filter, update) => {
      mockMoved.push(name);
      mockDb[name].filter((r) => mockMatches(r, filter)).forEach((r) => Object.assign(r, update.$set));
      return {};
    }
  };
}

jest.mock('../../models/Student', () => Object.assign(mockModel('Student'), {
  findOneAndUpdate: (filter, update) => {
    const row = mockDb.Student.find((r) => String(r._id) === String(filter._id));
    if (row) Object.assign(row, update.$set);
    return mockQuery(mockDoc(row));
  },
  updateOne: async () => ({}),
  schema: { path: () => true, add: () => {} }
}));
jest.mock('../../models/Attendance', () => mockModel('Attendance'));
jest.mock('../../models/Submission', () => mockModel('Submission'));
jest.mock('../../models/TaskAssignment', () => mockModel('TaskAssignment'));
jest.mock('../../models/BadgeAward', () => mockModel('BadgeAward'));
jest.mock('../../models/DocumentHistory', () => mockModel('DocumentHistory'));
jest.mock('../../models/CertificateOverride', () => mockModel('CertificateOverride'));
jest.mock('../../models/new/CertificateApplication', () => mockModel('CertificateApplication'));

// The real path derivation the download route uses, over files that exist only in mockFiles.
jest.mock('../../services/certificateFile', () => {
  const real = jest.requireActual('../../services/certificateFile');
  return Object.assign({}, real, {
    findFor: (student, type) => {
      const p = real.pathFor(student, type);
      return p && mockFiles.has(p) ? p : null;
    }
  });
});

// Signed in as whoever the session names, read afresh as the real middleware does.
jest.mock('../../middleware/sessionAuth', () => ({
  requireStudent: (req, res, next) => {
    req.student = mockDoc(mockDb.Student.find((s) => s.employeeId === req.session.student.employeeId));
    next();
  },
  requireHR: (req, res, next) => next(),
  requireStaff: (req, res, next) => next(),
  requireCoordinator: (req, res, next) => next()
}));
jest.mock('node-cron', () => ({ schedule: () => ({ stop() {}, start() {} }) }));

const { checkOwnEmployeeIdChange, moveEmployeeIdRecords } = require('../../utils/employeeId');
const certificateFile = require('../../services/certificateFile');

// ── The two doors ───────────────────────────────────────────────────────────

let lastSession = null;
function withSession(employeeId) {
  const a = express();
  a.use(express.json());
  a.use((req, res, next) => { req.session = lastSession = { student: { employeeId } }; next(); });
  return a;
}

/** The onboarding wizard's last card, through the real router. */
function wizard(signedInAs, body) {
  const a = withSession(signedInAs);
  a.use('/api/v2', require('../../routes/v2/studentPortal'));
  return request(a).post('/api/v2/student/complete-onboarding')
    .send(Object.assign({ joinerType: 'whatsapp', joiningDate: iso(NOW - 20 * DAY) }, body));
}

/** POST /save-employee-id-override is inline in server.js: lift the handler it actually runs. */
const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
function liftOverrideHandler() {
  const route = SERVER.indexOf('app.post(["/save-employee-id-override", "/api/v2/student/save-employee-id-override"]');
  expect(route).toBeGreaterThan(-1);
  const start = SERVER.indexOf('async (req, res) =>', route);
  let depth = 0, i = SERVER.indexOf('{', start);
  for (; i < SERVER.length; i++) {
    if (SERVER[i] === '{') depth++;
    else if (SERVER[i] === '}' && --depth === 0) break;
  }
  const utils = require('../../utils/employeeId');
  // eslint-disable-next-line no-new-func
  return new Function('Student', ...Object.keys(utils), `return (${SERVER.slice(start, i + 1)});`)(
    require('../../models/Student'), ...Object.values(utils));
}
function overrideDoor(signedInAs, employeeIdOverride) {
  const a = withSession(signedInAs);
  a.post('/api/v2/student/save-employee-id-override', liftOverrideHandler());
  return request(a).post('/api/v2/student/save-employee-id-override').send({ employeeIdOverride });
}

// ── Who is who ──────────────────────────────────────────────────────────────

const ME = '64b000000000000000000001';
const PREVIOUS_HOLDER = '64b000000000000000000002';
const SOMEONE = '64b000000000000000000003';
const TAKEN = 'TEN/WEB/1600';   // the ID the tests try to take

function addStudent(fields) {
  const row = Object.assign({
    firstName: 'Test', lastName: 'Intern', domain: 'Python Development', tenure: '1 Month',
    joiningDate: iso(NOW - 10 * DAY), createdAt: new Date(NOW - 10 * DAY), onboardingResets: []
  }, fields);
  mockDb.Student.push(row);
  return row;
}
const me = () => mockDb.Student.find((s) => String(s._id) === ME);
const docPath = (type, employeeId = TAKEN) => certificateFile.pathFor({ employeeId }, type);

beforeEach(() => {
  for (const name of ['Student', 'Attendance', 'Submission', 'TaskAssignment', 'BadgeAward',
                      'DocumentHistory', 'CertificateOverride', 'CertificateApplication']) {
    mockDb[name] = [];
  }
  mockMoved.length = 0;
  mockFiles.clear();
  lastSession = null;
  addStudent({ _id: ME, employeeId: 'TEN/PYD/1601' });
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const OTHERS_RECORDS = /already has another student's records/;
const HELD = /already registered by another student/;
const ONCE = /only change your Employee ID yourself once/;

// ── The check itself ────────────────────────────────────────────────────────

describe('an Employee ID that still carries somebody else\'s records is refused', () => {
  it.each([
    ['Attendance', { studentId: PREVIOUS_HOLDER }],
    ['Attendance', {}],                                  // an old row with no owner
    ['BadgeAward', { studentId: PREVIOUS_HOLDER }],
    ['CertificateOverride', { studentId: PREVIOUS_HOLDER }],
    ['CertificateApplication', { studentId: PREVIOUS_HOLDER }],
    ['Submission', {}],                                  // no owner field at all
    ['TaskAssignment', {}],
    ['DocumentHistory', { studentId: PREVIOUS_HOLDER }]
  ])('a %s row left under it (%j)', async (name, owner) => {
    mockDb[name].push(Object.assign({ employeeId: TAKEN }, owner));
    expect(await checkOwnEmployeeIdChange(me(), TAKEN)).toEqual({ ok: false, reason: expect.stringMatching(OTHERS_RECORDS) });
  });

  it.each(['OFFER', 'LOC', 'LOR', 'STAR', 'LOP'])('a generated %s still on disk under it', async (type) => {
    mockFiles.add(docPath(type));
    expect(await checkOwnEmployeeIdChange(me(), TAKEN)).toEqual({ ok: false, reason: expect.stringMatching(OTHERS_RECORDS) });
  });

  it('an ID another student changed away from: what a change leaves behind stays filed under it', async () => {
    addStudent({ _id: PREVIOUS_HOLDER, employeeId: 'TEN/WEB/0777', employeeIdBeforeOverride: TAKEN });
    expect(await checkOwnEmployeeIdChange(me(), TAKEN)).toEqual({ ok: false, reason: expect.stringMatching(OTHERS_RECORDS) });
  });

  it('an ID another student holds', async () => {
    addStudent({ _id: SOMEONE, employeeId: TAKEN });
    expect(await checkOwnEmployeeIdChange(me(), TAKEN)).toEqual({ ok: false, reason: expect.stringMatching(HELD) });
  });

  it('checks every collection a change of ID carries along, so the two lists cannot drift apart', async () => {
    await moveEmployeeIdRecords('TEN/X/1', 'TEN/X/2');
    const carried = [...mockMoved];
    expect(carried.length).toBeGreaterThan(0);
    for (const name of carried) {
      mockDb[name] = [{ employeeId: TAKEN, studentId: SOMEONE }];
      expect([name, (await checkOwnEmployeeIdChange(me(), TAKEN)).ok]).toEqual([name, false]);
      mockDb[name] = [];
    }
  });
});

describe('what stays allowed', () => {
  it('an ID with nothing filed under it: a WhatsApp joiner correcting a typo', async () => {
    expect(await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).toEqual({ ok: true });
  });

  it('rows under it that carry this student\'s own _id', async () => {
    for (const name of ['Attendance', 'BadgeAward', 'CertificateOverride', 'CertificateApplication', 'DocumentHistory']) {
      mockDb[name].push({ employeeId: TAKEN, studentId: ME });
    }
    expect(await checkOwnEmployeeIdChange(me(), TAKEN)).toEqual({ ok: true });
  });

  it('HR\'s log of an offer letter issued under it before the intern had an account', async () => {
    // The HR portal's manual letters log the ID they print, with no account
    // yet: exactly what a WhatsApp joiner's own letter leaves behind.
    mockDb.DocumentHistory.push({ employeeId: 'TEN/SDE/1266', studentId: null, documentKey: 'offer_letter' });
    expect(await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).toEqual({ ok: true });
  });
});

describe('one change of your own per opening of the joiner wizard', () => {
  it('is used once the joining questions are answered', async () => {
    me().joinerWizardCompletedAt = new Date(NOW - DAY);
    expect(await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).toEqual({ ok: false, reason: expect.stringMatching(ONCE) });
  });

  it('is used by a change through either door in the same opening', async () => {
    me().employeeIdChangedAt = new Date(NOW - DAY);
    expect((await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).reason).toMatch(ONCE);
  });

  it('counts a change from before the time was recorded against the first opening', async () => {
    me().employeeIdOverride = 'TEN/PYD/1601';
    expect((await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).ok).toBe(false);
    me().onboardingResets = [{ at: new Date(NOW - DAY) }];
    expect((await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).ok).toBe(true);
  });

  it('opens once more each time HR resets the wizard, and only once', async () => {
    me().employeeIdChangedAt = new Date(NOW - 5 * DAY);
    me().onboardingResets = [{ at: new Date(NOW - 9 * DAY) }, { at: new Date(NOW - 2 * DAY) }];
    expect((await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).ok).toBe(true);
    me().employeeIdChangedAt = new Date(NOW - DAY);
    expect((await checkOwnEmployeeIdChange(me(), 'TEN/SDE/1266')).ok).toBe(false);
  });

  it('the time is a field the Student schema keeps, not one Mongoose drops', () => {
    const RealStudent = jest.requireActual('../../models/Student');
    expect(RealStudent.schema.path('employeeIdChangedAt')).toBeTruthy();
    expect(RealStudent.schema.path('employeeIdChangedAt').instance).toBe('Date');
  });
});

// ── The wizard door ─────────────────────────────────────────────────────────

describe('the onboarding wizard (POST /api/v2/student/complete-onboarding)', () => {
  it('refuses an ID whose previous holder\'s offer letter is still on disk, and changes nothing', async () => {
    mockFiles.add(docPath('OFFER'));
    const res = await wizard('TEN/PYD/1601', { updatedEmployeeId: 'ten/web/1600' });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(OTHERS_RECORDS);
    expect(me().employeeId).toBe('TEN/PYD/1601');
    expect(me().joinerWizardCompletedAt).toBeUndefined();   // nothing saved: they can answer again
    expect(mockMoved).toEqual([]);
    expect(lastSession.student.employeeId).toBe('TEN/PYD/1601');
  });

  it('refuses a preview too, without working out figures from somebody else\'s attendance', async () => {
    // A deleted student's rows: the ID is held by nobody.
    mockDb.Attendance.push({ employeeId: TAKEN, studentId: PREVIOUS_HOLDER, status: 'Present',
                             dateKey: iso(NOW - 3 * DAY), markedBy: 'self', domain: 'Web Development' });
    const res = await wizard('TEN/PYD/1601', { updatedEmployeeId: TAKEN, preview: true });
    expect([res.status, res.body.message]).toEqual([409, expect.stringMatching(OTHERS_RECORDS)]);
    expect(res.body.student).toBeUndefined();
  });

  it('refuses an ID another student changed away from, and one another student holds', async () => {
    addStudent({ _id: PREVIOUS_HOLDER, employeeId: 'TEN/WEB/0777', employeeIdBeforeOverride: TAKEN });
    addStudent({ _id: SOMEONE, employeeId: 'TEN/WEB/1700' });
    const before = await wizard('TEN/PYD/1601', { updatedEmployeeId: TAKEN });
    expect([before.status, before.body.message]).toEqual([409, expect.stringMatching(OTHERS_RECORDS)]);
    const held = await wizard('TEN/PYD/1601', { updatedEmployeeId: 'TEN/WEB/1700' });
    expect([held.status, held.body.message]).toEqual([409, expect.stringMatching(HELD)]);
    expect(me().employeeId).toBe('TEN/PYD/1601');
  });

  it('still takes the ID on a WhatsApp joiner\'s offer letter, moves their records, and records when', async () => {
    mockDb.DocumentHistory.push({ employeeId: 'TEN/SDE/1266', studentId: null, documentKey: 'offer_letter' });
    mockDb.Attendance.push({ employeeId: 'TEN/PYD/1601', studentId: ME, status: 'Present',
                             dateKey: iso(NOW - DAY), markedBy: 'self', domain: 'Python Development' });
    const res = await wizard('TEN/PYD/1601', { updatedEmployeeId: ' ten/sde/1266 ' });
    expect(res.status).toBe(200);
    expect(me().employeeId).toBe('TEN/SDE/1266');
    expect(me().employeeIdBeforeOverride).toBe('TEN/PYD/1601');
    expect(me().employeeIdChangedAt).toBeInstanceOf(Date);
    expect(mockDb.Attendance[0].employeeId).toBe('TEN/SDE/1266');
    expect(lastSession.student.employeeId).toBe('TEN/SDE/1266');
  });

  it('refuses a second change in an opening where the other door made one, and still lets them finish', async () => {
    me().employeeIdChangedAt = new Date(NOW - 60 * 1000);
    const again = await wizard('TEN/PYD/1601', { updatedEmployeeId: 'TEN/PYD/1650' });
    expect([again.status, again.body.message]).toEqual([409, expect.stringMatching(ONCE)]);
    expect(again.body.alreadyCompleted).toBeUndefined();   // the page must not close the card as "done"

    const keep = await wizard('TEN/PYD/1601', { updatedEmployeeId: 'TEN/PYD/1601' });
    expect(keep.status).toBe(200);
    expect(me().joinerWizardCompletedAt).toBeInstanceOf(Date);
    expect(me().employeeId).toBe('TEN/PYD/1601');
  });
});

// ── The override door ───────────────────────────────────────────────────────

describe('the other door (POST /save-employee-id-override, inline in server.js)', () => {
  it('refuses once the joining questions are answered: the wizard\'s own once-only rule', async () => {
    // The reported sequence: a change in the wizard, a 409 for the second one
    // there, and then this door changed it again.
    Object.assign(me(), { joinerWizardCompletedAt: new Date(NOW - DAY), employeeIdChangedAt: new Date(NOW - DAY),
                          employeeIdOverride: 'TEN/PYD/1601', employeeIdBeforeOverride: 'TEN/PYD/1599' });
    const res = await overrideDoor('TEN/PYD/1601', 'TEN/WEB/1602');
    expect([res.status, res.body.success]).toEqual([409, false]);
    expect(res.body.message).toMatch(ONCE);
    expect(me().employeeId).toBe('TEN/PYD/1601');
    expect(mockMoved).toEqual([]);
  });

  it('takes one change, records when, and refuses the next', async () => {
    const first = await overrideDoor('TEN/PYD/1601', 'TEN/PYD/1650');
    expect([first.status, first.body.employeeId]).toEqual([200, 'TEN/PYD/1650']);
    expect(me().employeeId).toBe('TEN/PYD/1650');
    expect(me().employeeIdChangedAt).toBeInstanceOf(Date);
    expect(lastSession.student.employeeId).toBe('TEN/PYD/1650');

    const second = await overrideDoor('TEN/PYD/1650', 'TEN/PYD/1651');
    expect([second.status, second.body.message]).toEqual([409, expect.stringMatching(ONCE)]);
    expect(me().employeeId).toBe('TEN/PYD/1650');
  });

  it('refuses an ID with somebody else\'s records or documents under it, and changes nothing', async () => {
    mockDb.TaskAssignment.push({ employeeId: TAKEN, title: 'left by a deleted student' });
    const rows = await overrideDoor('TEN/PYD/1601', TAKEN);
    expect([rows.status, rows.body.message]).toEqual([409, expect.stringMatching(OTHERS_RECORDS)]);

    mockDb.TaskAssignment.length = 0;
    mockFiles.add(docPath('LOC'));
    const files = await overrideDoor('TEN/PYD/1601', TAKEN);
    expect([files.status, files.body.message]).toEqual([409, expect.stringMatching(OTHERS_RECORDS)]);
    expect(me().employeeId).toBe('TEN/PYD/1601');
    expect(mockMoved).toEqual([]);
  });

  it('after HR reopens the wizard, the two doors share one more change between them', async () => {
    Object.assign(me(), { joinerWizardCompletedAt: null, employeeIdChangedAt: new Date(NOW - 5 * DAY),
                          employeeIdOverride: 'TEN/PYD/1601', onboardingResets: [{ at: new Date(NOW - 2 * DAY) }] });
    const once = await overrideDoor('TEN/PYD/1601', 'TEN/PYD/1650');
    expect(once.status).toBe(200);
    const wizardAfter = await wizard('TEN/PYD/1650', { updatedEmployeeId: 'TEN/PYD/1651' });
    expect([wizardAfter.status, wizardAfter.body.message]).toEqual([409, expect.stringMatching(ONCE)]);
    expect(me().employeeId).toBe('TEN/PYD/1650');
  });
});

'use strict';

/**
 * The rules a student must meet to apply for a certificate:
 *
 *   LOC  — internship over and complete AND attendance above 75%
 *   LOR  — everything the LOC needs AND performance above 70%
 *   STAR — HR has accepted the student's contribution
 *
 * They live in one module so the student portal, the apply route and the HR
 * approval route cannot disagree — the tenure tables in this project once
 * existed in five places, drifted apart, and silently made every student a
 * 30-day intern.
 */

jest.mock('../../models/new/StudentTaskProgress', () => ({
  countDocuments: jest.fn()
}));
// What the attendance register adds up to today. The counting itself runs on a
// real database in tests/routes/completionLetterRule.test.js.
let mockCounted = 0;
jest.mock('../../models/Attendance', () => ({ find: () => ({ lean: async () => [] }) }));
jest.mock('../../utils/attendanceUtils', () => ({
  ...jest.requireActual('../../utils/attendanceUtils'),
  getAttendanceSummary: () => ({ percentage: mockCounted })
}));

// The number on the student's dashboard (tests/services/performance.test.js).
let mockPerformance = 0;
jest.mock('../../services/performance', () => ({ measurePerformance: async () => ({ score: mockPerformance }) }));

const StudentTaskProgress = require('../../models/new/StudentTaskProgress');
const { evaluate, evaluateOne, THRESHOLDS } = require('../../services/certificateEligibility');

/** total tasks, approved tasks */
function withTasks(total, approved) {
  StudentTaskProgress.countDocuments.mockImplementation((q) =>
    Promise.resolve(q && q.status === 'approved' ? approved : total));
}

beforeEach(() => {
  StudentTaskProgress.countDocuments.mockReset();
  withTasks(0, 0);
});

/**
 * A student whose internship ended on 31 January 2026. `attendancePercentage` is
 * what the register adds up to, and `performance` what the dashboard shows; the
 * numbers stored on the student are an old 100, and the 0 nothing ever changes.
 */
function student({ attendancePercentage = 0, performance = 0, ...over } = {}) {
  mockCounted = attendancePercentage;
  mockPerformance = performance;
  return { _id: 'stu1', employeeId: 'TEN/WEB/1', joiningDate: '2026-01-01', tenure: '1 Month', attendancePercentage: 100, performanceScore: 0, ...over };
}

describe('LOC — internship over and completed AND attendance above 75%', () => {
  it('waits for the last day the letter prints to be over, and names it', async () => {
    const s = student({ internshipCompleted: true, attendancePercentage: 90 });
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(new Date(2026, 0, 31, 20).getTime());
    expect((await evaluate(s)).LOC).toEqual({
      eligible: false,
      reason: 'Available after your internship ends on 31 January 2026, with attendance above 75% (currently 90%).'
    });
    now.mockReturnValue(new Date(2026, 1, 1, 1).getTime());
    expect((await evaluate(s)).LOC.eligible).toBe(true);
    now.mockRestore();
  });

  it('waits when no end date is on record: the letter has none to print', async () => {
    const r = await evaluate(student({ internshipCompleted: true, attendancePercentage: 90, tenure: undefined, joiningDate: undefined }));
    expect(r.LOC).toMatchObject({ eligible: false, reason: expect.stringMatching(/end date .* not on record/) });
  });

  it('is granted at 76% with the internship complete', async () => {
    const r = await evaluate(student({ internshipCompleted: true, attendancePercentage: 76 }));
    expect(r.LOC.eligible).toBe(true);
  });

  it('is refused at exactly 75% — the rule is ABOVE 75', async () => {
    const r = await evaluate(student({ internshipCompleted: true, attendancePercentage: 75 }));
    expect(r.LOC.eligible).toBe(false);
    expect(r.LOC.reason).toMatch(/75%/);
  });

  it('is refused when attendance is high but the internship is unfinished', async () => {
    const r = await evaluate(student({ internshipCompleted: false, attendancePercentage: 90 }));
    expect(r.LOC.eligible).toBe(false);
    expect(r.LOC.reason).toMatch(/complete/i);
  });

  it('names the actual attendance so the student knows the gap', async () => {
    const r = await evaluate(student({ internshipCompleted: true, attendancePercentage: 68 }));
    expect(r.LOC.reason).toContain('68%');
  });

  it('accepts a fully-approved task journey as completion evidence', async () => {
    // internshipCompleted exists twice on the schema, written by different
    // paths; a student who finished everything must not be blocked by a flag
    // nobody set.
    withTasks(10, 10);
    const r = await evaluate(student({ attendancePercentage: 90 }));
    expect(r.LOC.eligible).toBe(true);
  });

  it('accepts the milestones date form of completion', async () => {
    const r = await evaluate(student({ milestones: { internshipCompleted: new Date() }, attendancePercentage: 80 }));
    expect(r.LOC.eligible).toBe(true);
  });
});

describe('LOR — everything the LOC needs AND performance above 70%', () => {
  const finished = { internshipCompleted: true, attendancePercentage: 90 };

  it('is granted at 71% and refused at exactly 70%, naming the shortfall', async () => {
    expect((await evaluate(student({ ...finished, performance: 71 }))).LOR.eligible).toBe(true);
    expect((await evaluate(student({ ...finished, performance: 70 }))).LOR).toEqual({
      eligible: false, reason: 'Requires above 70% performance — yours is 70%.'
    });
  });

  it.each([
    ['the internship is not over', { joiningDate: new Date().toISOString().slice(0, 10) }, /^Available after your internship ends on/],
    ['attendance is 75%',          { attendancePercentage: 75 },                           /^Requires above 75% attendance — yours is 75%\./],
    ['a task is left',             { internshipCompleted: false },                         /^Available once your internship is complete/]
  ])('is refused when %s, however high the performance', async (why, over, reasonRe) => {
    const { LOR } = await evaluate(student({ ...finished, performance: 98.5, ...over }));
    expect(LOR.eligible).toBe(false);
    expect(LOR.reason).toMatch(reasonRe);
    expect(LOR.reason).toMatch(/ It also needs performance above 70% \(currently 98\.5%\)\.$/);
  });
});

describe('STAR — only after HR accepts the contribution', () => {
  it.each([
    ['not_submitted',  false, /submit a contribution/i],
    ['pending_review', false, /with HR/i],
    ['rejected',       false, /not accepted/i],
    ['approved',       true,  /accepted/i],
    ['issued',         true,  /accepted/i]
  ])('starStatus %p → eligible %p', async (starStatus, expected, reasonRe) => {
    const r = await evaluate(student({ starStatus }));
    expect(r.STAR.eligible).toBe(expected);
    expect(r.STAR.reason).toMatch(reasonRe);
  });
});

describe('measured values', () => {
  it('reports the figures the decision was made on', async () => {
    withTasks(4, 2);
    const r = await evaluate(student({ attendancePercentage: 80, performance: 65, internshipCompleted: true }));
    expect(r.measured).toMatchObject({
      attendancePercentage: 80,
      performanceScore: 65,
      internshipCompleted: true,
      taskCompletionPercent: 50
    });
  });
});

describe('evaluateOne', () => {
  it('returns the single verdict the apply route checks', async () => {
    const v = await evaluateOne(student({ internshipCompleted: true, attendancePercentage: 90, performance: 90 }), 'LOR');
    expect(v.eligible).toBe(true);
  });

  it('refuses an unknown certificate type rather than defaulting to allowed', async () => {
    const v = await evaluateOne(student(), 'SOMETHING');
    expect(v.eligible).toBe(false);
  });

  it('refuses when there is no student at all', async () => {
    const r = await evaluate(null);
    expect(r.LOC.eligible).toBe(false);
    expect(r.LOR.eligible).toBe(false);
    expect(r.STAR.eligible).toBe(false);
  });
});

describe('thresholds are stated once', () => {
  it('matches the specified rules', () => {
    expect(THRESHOLDS.LOC_MIN_ATTENDANCE).toBe(75);
    expect(THRESHOLDS.LOR_MIN_PERFORMANCE).toBe(70);
  });
});

'use strict';

/**
 * A student's performance out of 100. The dashboard shows it and the
 * recommendation letter is decided on it, so there is one place that counts it.
 * The letter used to read a stored copy that nothing ever wrote: 0% for everyone.
 */

const fs = require('fs');
const path = require('path');

let mockLegacy = [];
let mockV2 = [];
const mockRows = (rows) => ({ find: () => ({ select: () => ({ lean: async () => rows().map((status) => ({ status })) }) }) });
jest.mock('../../models/Submission', () => mockRows(() => mockLegacy));
jest.mock('../../models/new/StudentTaskProgress', () => mockRows(() => mockV2));

const { measurePerformance } = require('../../services/performance');

const DAY = 864e5;
const joined = new Date(2026, 0, 1);
const at = (day) => new Date(joined.getTime() + day * DAY + DAY / 2);
/** The number on that day, for a 28-day internship with a mark in each of its four weeks. */
async function on(day, percentage = 100) {
  jest.spyOn(Date, 'now').mockReturnValue(at(day).getTime());
  const marks = [0, 7, 14, 21].filter((d) => d <= day).map((d) => ({ date: at(d) }));
  return measurePerformance({ joiningDate: joined }, { percentage, endDate: new Date(2026, 0, 28) }, marks);
}
afterEach(() => jest.restoreAllMocks());

it('is attendance 30, tasks approved 35, quality 25 and active weeks 10', async () => {
  mockLegacy = ['Approved', 'Pending'];
  mockV2 = ['approved', 'approved', 'rejected', 'submitted', 'available', 'locked'];   // six submitted in all, three approved
  expect(await on(27, 80)).toEqual({
    score: 64,
    breakdown: {
      attendance: 24, task: 17.5, quality: 12.5, consistency: 10,
      combinedAttendancePct: 80, approved: 3, totalSubmitted: 6, legacySubmitted: 2, v2Submitted: 4
    }
  });
});

it('counts nothing for tasks when none is submitted, and is 100 at most', async () => {
  mockLegacy = [];
  mockV2 = ['available'];
  expect((await on(27)).score).toBe(40);
  mockV2 = ['approved'];
  expect((await on(27)).score).toBe(100);
});

it('stays what it was on the last day, however long ago that is', async () => {
  mockLegacy = [];
  mockV2 = ['approved', 'approved', 'rejected'];
  const last = (await on(27)).score;
  expect(last).toBe(80);
  expect((await on(200)).score).toBe(last);
});

it('is the number the dashboard shows', () => {
  const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
  const fn = server.slice(server.indexOf('async function calculatePerformance('), server.indexOf('app.get("/students/:id/performance"'));
  expect(fn).toMatch(/\.measurePerformance\(student, /);
  expect(fn).not.toMatch(/\* (30|35|25|10)\b/);   // it had its own copy of the sum
});

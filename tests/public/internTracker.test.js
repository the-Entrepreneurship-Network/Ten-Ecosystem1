'use strict';

/**
 * The Internship Tracker, one copy for the HR portal and the admin portal.
 *
 * Every count on it is a button that lists the interns behind it, so the
 * counts must split the interns the way the lists do: every intern in exactly
 * one status, and either with notifications on or without.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const src = fs.readFileSync(path.join(root, 'public/js/intern-tracker.js'), 'utf8');
const window = {};
vm.runInNewContext(src, { window });
const T = window.TenTracker;

const DAY = 864e5;
const ago = (d) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10);
const students = [
  { _id: 'a', employeeId: 'TEN/WEB/1', tenure: '1 Month', joiningDate: ago(60) },  // ended a month ago
  { _id: 'b', employeeId: 'TEN/WEB/2', tenure: '1 Month', joiningDate: ago(27) },  // ends in a few days
  { _id: 'c', employeeId: 'TEN/WEB/3', tenure: '3 Months', joiningDate: ago(10) }, // running
  { _id: 'd', employeeId: 'TEN/WEB/4', tenure: '' }                                // no tenure on record
];
const tracker = { students: [
  { student_id: 'a', notifications_on: true, stuck_at: '', steps: [true] },
  { student_id: 'c', notifications_on: false, stuck_at: 'Documents', steps: [true, false] }
] };

describe('the tracker', () => {
  const rows = T._merge(students, tracker);

  it('places each intern by where today falls in their tenure', () => {
    expect(rows.map((r) => r.status)).toEqual(['completed', 'expiring', 'active', 'unknown']);
  });

  it('knows where a plan counted in days ends, from the real start of a WhatsApp joiner', () => {
    const ends = T._merge([
      { _id: 'e', tenure: '45 Days', joiningDate: '2026-11-30' },
      { _id: 'f', tenure: '15 Days', joiningDate: '2026-12-26' },
      { _id: 'g', tenure: '45 Days', joiningDate: '2026-12-18', internshipStartDate: '2026-11-21T00:00:00.000Z' }
    ], {}).map((r) => r.endDate.toISOString().slice(0, 10));
    expect(ends).toEqual(['2027-01-14', '2027-01-10', '2027-01-05']);
    // The list the tracker reads has to carry that start.
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    expect(server.slice(server.indexOf('app.get("/hr/students"')).split('\n').slice(0, 8).join()).toMatch(/\.select\('[^']*\binternshipStartDate\b/);
  });

  it('marks notifications on only for interns the server says have them on', () => {
    expect(rows.map((r) => r.notifications_on)).toEqual([true, false, false, false]);
  });

  it('has counts that add up, so each list holds exactly its count', () => {
    const n = (k) => T._count(rows, k);
    expect(n('all')).toBe(4);
    expect(n('completed') + n('expiring') + n('active')).toBe(3); // the fourth has no end date
    expect(n('notif_on')).toBe(1);
    expect(n('notif_on') + n('notif_off')).toBe(n('all'));
  });

  it('keeps the record and the tracker figures together', () => {
    expect(rows[2]).toMatchObject({ employeeId: 'TEN/WEB/3', stuck_at: 'Documents', steps: [true, false] });
    expect(rows[1]).toMatchObject({ steps: [], stuck_at: '', coins: 0 }); // no tracker row: zeros, not undefined
  });
});

describe('one copy for both portals', () => {
  const hr = fs.readFileSync(path.join(root, 'public/hr-portal.html'), 'utf8');
  const admin = fs.readFileSync(path.join(root, 'public/ten-admin.html'), 'utf8');
  const api = fs.readFileSync(path.join(root, 'routes/v2/hr.js'), 'utf8');
  const TAG = /<script src="\/js\/intern-tracker\.js\?v=\d+"><\/script>/; // kept for a week by the browser: a new version, a new number

  it('is loaded by the HR portal, which no longer keeps its own', () => {
    expect(hr).toMatch(TAG);
    expect(hr).toMatch(/TenTracker\.mount\(document\.getElementById\('trackerHost'\)/);
    expect(hr).not.toMatch(/function parseTenureEndDate|function renderTracker/);
  });

  it('is in the admin portal too', () => {
    expect(admin).toMatch(TAG);
    expect(admin).toContain('<div class="section" id="section-tracker">');
    expect(admin).toMatch(/if \(name === 'tracker'\) TenTracker\.mount\(/);
  });

  it('gets each intern\'s notifications from the server', () => {
    expect(api).toMatch(/notifications_on: !!employeeId && subscribed\.has\(employeeId\)/);
  });
});

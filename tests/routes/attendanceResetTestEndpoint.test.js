'use strict';

/**
 * "🔄 Reset Today (Re-test Lock Flow)" was a developer's testing button that
 * shipped to every student. Its endpoint, POST /attendance/reset-test-today,
 * deleted today's self-attendance for whichever Employee ID the request body
 * named, with no sign-in check, so anyone could erase any student's
 * attendance for the day. Both are gone; this keeps them gone.
 */
const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

describe('the attendance reset testing tool is not on a production server', () => {
  it('nothing answers POST /attendance/reset-test-today', () => {
    expect(read('server.js')).not.toMatch(/reset-test-today/);
  });

  it('students are not offered the button', () => {
    expect(read('public/student-dashboard.html')).not.toMatch(/resetTodayAttendanceTest|Re-test Lock Flow/);
  });
});

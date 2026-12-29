"use strict";

/**
 * A student's performance out of 100: the number on their dashboard, and the
 * one the recommendation letter is decided on (services/certificateEligibility.js).
 *
 *   30  attendance
 *   35  tasks approved, out of those submitted
 *   25  the same share again, for quality
 *   10  weeks with an attendance mark, out of the weeks since joining
 *
 * Always counted. Student.performanceScore looks like this number, but nothing
 * has ever written it. The letter's rule read that field, so it saw 0% for
 * everyone and no student could have the letter.
 */

const StudentTaskProgress = require("../models/new/StudentTaskProgress");

const DAY = 24 * 60 * 60 * 1000;
const midnight = (value) => { const d = new Date(value); d.setHours(0, 0, 0, 0); return d; };

/**
 * @param {object} student
 * @param {{percentage: number, endDate: (Date|null|undefined)}} attendance as getAttendanceSummary gives them
 * @param {object[]} records the student's Attendance rows
 * @returns {Promise<{score: number, breakdown: object}>}
 */
async function measurePerformance(student, attendance, records) {
    // Loaded here: server.js defines this model itself, and cannot once somebody else has.
    const Submission = require("../models/Submission");
    const [legacy, v2] = await Promise.all([
        Submission.find({ employeeId: student.employeeId }).select("status").lean(),
        StudentTaskProgress.find({ studentId: student._id }).select("status").lean()
    ]);
    const v2Submitted = v2.filter((p) => ["submitted", "approved", "rejected"].includes(p.status)).length;
    const totalSubmitted = legacy.length + v2Submitted;
    const approved = legacy.filter((s) => s.status === "Approved").length + v2.filter((p) => p.status === "approved").length;
    const share = approved / Math.max(totalSubmitted, 1);

    const attendanceScore = (Math.min(100, attendance.percentage || 0) / 100) * 30;
    const taskScore = share * 35;
    const qualityScore = share * 25;

    let consistencyScore = 0;
    const joined = student.joiningDate && new Date(student.joiningDate);
    if (joined && !isNaN(joined)) {
        const start = midnight(joined);
        // The weeks stop at the last day of the internship. Counted up to today,
        // the number kept falling after a student had finished.
        const until = midnight(Math.min(Date.now(), attendance.endDate || Infinity));
        const totalWeeks = Math.max(1, Math.ceil((until - start) / (7 * DAY)));
        const activeWeeks = new Set();
        for (const r of records) {
            const day = Math.floor((new Date(r.date) - start) / DAY);
            if (day >= 0) activeWeeks.add(Math.floor(day / 7));
        }
        consistencyScore = (Math.min(activeWeeks.size, totalWeeks) / totalWeeks) * 10;
    }

    const round = (n) => Math.round(n * 10) / 10;
    return {
        score: round(attendanceScore + taskScore + qualityScore + consistencyScore),
        breakdown: {
            attendance:  round(attendanceScore),
            task:        round(taskScore),
            quality:     round(qualityScore),
            consistency: round(consistencyScore),
            combinedAttendancePct: attendance.percentage,
            approved,
            totalSubmitted,
            legacySubmitted: legacy.length,
            v2Submitted
        }
    };
}

module.exports = { measurePerformance };

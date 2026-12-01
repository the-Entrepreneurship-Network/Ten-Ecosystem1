// The length of an internship comes from utils/tenure, the one place that
// reads a tenure. This used to index the canonical-key table directly, but
// Student.tenure holds the label ("6 Months", "45 Days"), not the key
// ("6months"), so every lookup missed and fell back to 30 days: a 45-day,
// 3-month or 6-month internship counted as complete on day 30, and the
// completion job opened its certificate request months early.
const { getInternshipEndDate } = require('./tenure');
const { getAccountAnchorDate } = require('./attendanceUtils');

function isInternshipComplete(student) {
  if (!student || !student.joiningDate) return false;

  // The last day of the internship, inclusive of the start date. Complete
  // from the day after it.
  const end = getInternshipEndDate(student.joiningDate, student.tenure || student.v2DurationType);
  if (!end) return false;

  return Date.now() > end.getTime();
}

/**
 * When the internship began, from dates the student cannot set — for anything
 * that ISSUES a document because the internship has ended.
 *
 * joiningDate alone is not one: the legacy POST /register stores whatever the
 * request says, so a joiningDate months in the past made a brand-new account
 * look finished. The later of joiningDate and the account's creation is the
 * honest floor (utils/attendanceUtils getAccountAnchorDate): a back-dated
 * joiningDate is ignored, a later one is kept. A WhatsApp joiner's earlier
 * start counts once HR has confirmed it.
 *
 * @returns {Date|null}
 */
function recordedStartDate(student) {
  if (!student) return null;
  if (student.joinerType === 'whatsapp' && student.preportalCreditConfirmedAt && student.internshipStartDate) {
    const confirmed = new Date(student.internshipStartDate);
    if (!Number.isNaN(confirmed.getTime())) return confirmed;
  }
  return getAccountAnchorDate(student);
}

/** Has the internship run its full length, counted from recordedStartDate()? */
function hasEndedOnRecord(student) {
  const start = recordedStartDate(student);
  const end = start && getInternshipEndDate(start, student.tenure || student.v2DurationType);
  return !!end && Date.now() > end.getTime();
}

module.exports = {
  isInternshipComplete,
  recordedStartDate,
  hasEndedOnRecord
};

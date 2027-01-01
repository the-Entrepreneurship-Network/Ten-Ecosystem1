'use strict';

/**
 * A person's name, email and phone number: one correction, every record.
 *
 * They are kept in more than one place: the account, the sign-up form and, for
 * an intern, the internship record (two of them for two domains). The email
 * also finds things: sign-in the internship, a mentor their bookings. And a
 * meeting link is mailed to the intern's address on the booking.
 *
 * HR corrects them by account (TEN Ecosystem -> Users Directory) and by
 * internship (Students), the admin by internship as well. Each used to change
 * the record it had open and no other, which cost interns their sign-in or
 * their resume.
 */
const EcosystemUser = require('../models/EcosystemUser');
const Student = require('../models/Student');
const StudentProfile = require('../models/StudentProfile');
const ContractorProfile = require('../models/ContractorProfile');
const CoinRedemption = require('../models/new/CoinRedemption');
const { exactInsensitiveRegex } = require('./loginIdentity');
const { isStaffEmail } = require('../utils/staffEmail');
const { isUsableName } = require('../utils/studentName');

const low = (value) => String(value || '').trim().toLowerCase();
const digits = (value) => String(value || '').replace(/\D/g, '').slice(-10);
const alike = (a, b) => Boolean(a) && a === b;
const sameId = (a, b) => String(a) === String(b);

/**
 * The internship records behind an intern's account: two for two domains.
 *
 * Sign-up gives the account and the internship the same salted password hash,
 * so an equal hash is the same person, whatever the email says. An equal email
 * alone is not: two records can have one address by mistake. It needs the same
 * name or phone number too, or nobody else to choose from.
 */
async function internshipsOf(user) {
  const email = exactInsensitiveRegex(user.email);
  const sure = (s) => s.password === user.password
    || alike(low(s.name), low(user.fullName)) || alike(digits(s.whatsapp), digits(user.phone));
  // The second: the admin or the intern changed the email on the internship alone.
  for (const by of [{ $or: [{ password: user.password }, { email }] }, { previousEmail: email }]) {
    const found = await Student.find(by).select('name whatsapp email password').lean();
    const others = await EcosystemUser.distinct('password', { _id: { $ne: user._id }, password: { $in: found.map((s) => s.password) } });
    const rows = found.filter((s) => !others.includes(s.password));
    if (rows.some(sure)) return rows.filter(sure);
    if (new Set(rows.map((s) => s.password)).size === 1) return rows;
  }
  return [];
}

/** The account behind an internship record, with all the internships of that account. */
async function accountOf(intern) {
  const emails = [intern.email, intern.previousEmail].filter(Boolean).map(exactInsensitiveRegex);
  const users = await EcosystemUser.find({ role: 'student', $or: [{ password: intern.password }, { email: { $in: emails } }] })
    .select('role fullName email phone password').lean();
  for (const user of users) {
    const internships = await internshipsOf(user);
    if (internships.some((s) => sameId(s._id, intern._id))) return { user, internships };
  }
  // From before there were accounts. A second domain has the same email and password.
  const second = intern.email && intern.password ? await Student.find({
    _id: { $ne: intern._id }, email: exactInsensitiveRegex(intern.email), password: intern.password
  }).select('email password').lean() : [];
  return { user: null, internships: [intern, ...second] };
}

/**
 * Only what was changed. A name already corrected on another record must not go
 * back to the old one because a phone number is fixed here.
 */
function whatChanged(typed, onFile) {
  const changed = {};
  for (const key of ['fullName', 'email', 'phone']) {
    const clean = key === 'email' ? low : (value) => String(value || '').trim();
    if (typeof typed[key] === 'string' && clean(typed[key]) !== clean(onFile[key])) changed[key] = clean(typed[key]);
  }
  return changed;
}

/** Why this correction is refused, or null. Asked before anything is saved. */
async function refusal(app, { user, internships }, { fullName, email }) {
  if (fullName !== undefined && fullName.length < 2) return { status: 400, error: 'Please enter the full name (at least 2 characters).' };
  if (email === undefined) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, error: 'Please enter a valid email address.' };
  const same = exactInsensitiveRegex(email);
  const used = await EcosystemUser.exists({ _id: { $ne: user && user._id }, email: same })
    || await Student.exists({ _id: { $nin: internships.map((s) => s._id) }, email: same })
    || await isStaffEmail(app, email);
  return used ? { status: 409, error: 'That email is already used by another account. Nothing was changed.' } : null;
}

/** A reset link mailed to the old address must not open the account. */
const NO_RESET_LINK = { passwordResetToken: null, passwordResetExpiry: null };

/** What a correction changes on an internship record. */
function onInternship(intern, { fullName, email, phone }) {
  const [firstName, ...more] = (fullName || '').split(/\s+/);
  return {
    ...(fullName && { name: fullName, firstName, lastName: more.join(' ') }),
    whatsapp: phone,
    ...(email !== undefined && email !== low(intern.email) && { email, previousEmail: intern.email, ...NO_RESET_LINK })
  };
}

/** What it changes on the account. */
function onAccount({ user, internships }, changed) {
  if (changed.email === undefined) return changed;
  // An internship that had another email signed in with its own password, and
  // the intern may have changed that since. From now on sign-in asks the account.
  const apart = internships.find((s) => low(s.email) !== low(user.email) && /^\$2/.test(s.password));
  return { ...changed, ...NO_RESET_LINK, password: apart && apart.password };
}

/**
 * Save it on every record but the open one. That one the caller saves last:
 * while it has the old value, pressing Save again finishes a save that failed
 * half way. A field that is undefined was not changed; Mongoose leaves it alone.
 */
async function saveElsewhere({ user, internships, open }, asked) {
  const changed = { ...asked, phone: asked.phone || undefined };   // an emptied number is not deleted elsewhere
  const { fullName, email, phone } = changed;
  const inPlace = { timestamps: false };   // mentors see their bookings by the last change
  for (const s of internships) {
    if (!sameId(s._id, open)) await Student.updateOne({ _id: s._id }, { $set: onInternship(s, changed) });
  }
  await CoinRedemption.updateMany({ studentId: { $in: internships.map((s) => s._id) } }, { $set: { studentName: fullName, studentEmail: email } }, inPlace);
  if (!user) return;

  if (user.role === 'student') {
    await StudentProfile.updateOne({ userId: user._id }, { $set: { fullName, email, mobile: phone } });
  } else if (user.role === 'contractor') {
    await ContractorProfile.updateOne({ userId: user._id }, { $set: { name: fullName, email, mobile: phone } });
  } else if (user.role === 'mentor') {
    await CoinRedemption.updateMany({ mentorEmail: exactInsensitiveRegex(user.email) }, { $set: { mentorEmail: email, mentorName: fullName } }, inPlace);
  }
  if (!sameId(user._id, open)) await EcosystemUser.updateOne({ _id: user._id }, { $set: onAccount({ user, internships }, changed) });
}

/**
 * HR's Students page and the admin portal: `asked` is about to be saved on the
 * internship record `intern`. What it corrects goes to the other records first.
 *
 * @returns {Promise<{ patch?: object, status?: number, error?: string }>} what
 *   to save on the record itself, or why nothing may be saved
 */
async function carryFromInternship(app, intern, asked) {
  const patch = { ...asked };
  if (patch.email !== undefined) patch.email = low(patch.email);
  // The page sends both parts of the name every time. Untouched, they must not
  // undo a name the admin corrected: that window has the full name only.
  if (isUsableName(intern.name) && patch.firstName === (intern.firstName || '') && patch.lastName === (intern.lastName || '')) {
    for (const key of ['name', 'firstName', 'lastName']) delete patch[key];
  }
  const changed = whatChanged(
    { fullName: isUsableName(patch.name) ? patch.name : undefined, email: patch.email, phone: patch.whatsapp },
    { fullName: intern.name, email: intern.email, phone: intern.whatsapp });
  if (!Object.keys(changed).length) return { patch };

  const person = { ...await accountOf(intern), open: intern._id };
  const refused = await refusal(app, person, changed);
  if (refused) return refused;
  await saveElsewhere(person, changed);
  return { patch: { ...onInternship(intern, changed), ...patch, name: changed.fullName } };
}

/**
 * Interns whose email HR changed on the Students page while only the internship
 * followed: their account, sign-up form and bookings still have the old one.
 * Put right at start-up, and the old one kept as previousEmail, as a correction
 * does now. That also means nobody is done twice.
 */
async function repairMovedEmails() {
  try {
    const inUse = new Set((await Student.distinct('email')).map(low));
    const users = await EcosystemUser.find({ role: 'student', isActive: { $ne: false } }).select('role email password').lean();
    let count = 0;
    for (const user of users.filter((u) => !inUse.has(low(u.email)))) {
      const internships = await Student.find({ password: user.password, previousEmail: null }).select('email password').lean();
      const [email, another] = new Set(internships.map((s) => low(s.email)));
      if (!email || another || await refusal(null, { user, internships }, { email })) continue;
      // Only approved interns: this must not change whether anyone can sign in.
      if (!await StudentProfile.exists({ userId: user._id, verificationStatus: 'approved' })) continue;
      await saveElsewhere({ user, internships }, { email });
      await Student.updateMany({ _id: { $in: internships.map((s) => s._id) } }, { $set: { previousEmail: user.email } });
      count += 1;
    }
    if (count) console.log(`[emails] ${count} intern(s) whose email HR had changed still had the old one on their account: put right.`);
  } catch (err) {
    console.error('[emails] the accounts could not be checked:', err.message);
  }
}

module.exports = { internshipsOf, accountOf, whatChanged, refusal, saveElsewhere, onAccount, carryFromInternship, repairMovedEmails };

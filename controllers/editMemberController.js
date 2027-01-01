'use strict';

/**
 * HR's Edit window (TEN Ecosystem -> Users Directory): name, email and phone.
 *
 * All three are kept in more than one place: the account, the sign-up form and,
 * for an intern, the internship record. Sign-in finds the internship by the
 * account's email, and a mentor's bookings are found by the mentor's. So what
 * HR changes here changes everywhere, and nothing else is touched: this save
 * used to empty the person's skills and leave the internship on the old email.
 */
const EcosystemUser = require('../models/EcosystemUser');
const Student = require('../models/Student');
const StudentProfile = require('../models/StudentProfile');
const ContractorProfile = require('../models/ContractorProfile');
const CoinRedemption = require('../models/new/CoinRedemption');
const { exactInsensitiveRegex } = require('../services/loginIdentity');
const { isStaffEmail } = require('../utils/staffEmail');

/** The internship records behind an intern's account: two for two domains. */
async function internshipsOf(user) {
  const email = exactInsensitiveRegex(user.email);
  const rows = await Student.find({ email }).select('email').lean();
  if (rows.length) return rows;
  // Their email was changed on the internship alone: HR's Students page, the
  // admin portal, or the intern. Sign-up gives both records the same salted
  // password hash, so an equal hash is the same person; otherwise the old email
  // some of those changes keep, unless two people once had it.
  for (const by of [{ password: user.password }, { previousEmail: email }]) {
    const moved = await Student.find(by).select('email').lean();
    if (new Set(moved.map((s) => String(s.email).toLowerCase())).size === 1) return moved;
  }
  return [];
}

async function editMember(req, res) {
  const refuse = (status, error) => res.status(status).json({ success: false, error });
  try {
    const user = await EcosystemUser.findById(req.params.id).select('role fullName email phone password').lean();
    if (!user) return refuse(404, 'User not found');

    // Only what HR changed. A name already corrected on the internship record
    // must not go back to the old one because HR fixes a phone number here.
    const changed = {};
    for (const field of ['fullName', 'email', 'phone']) {
      const asked = (req.body || {})[field];
      const value = typeof asked !== 'string' ? null : field === 'email' ? asked.trim().toLowerCase() : asked.trim();
      if (value !== null && value !== (user[field] || '')) changed[field] = value;
    }
    const { fullName, email, phone } = changed;   // undefined: not changed, and Mongoose leaves the field alone
    if (fullName !== undefined && fullName.length < 2) return refuse(400, 'Please enter the full name (at least 2 characters).');
    if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return refuse(400, 'Please enter a valid email address.');

    const internships = user.role === 'student' ? await internshipsOf(user) : [];
    const ids = internships.map((s) => s._id);
    if (email !== undefined) {
      const same = exactInsensitiveRegex(email);
      if (await EcosystemUser.exists({ _id: { $ne: user._id }, email: same })
          || await Student.exists({ _id: { $nin: ids }, email: same })
          || await isStaffEmail(req.app, email)) {
        return refuse(409, 'That email is already used by another account. Nothing was changed.');
      }
    }

    // A reset link mailed to the old address must not open the account.
    const noResetLink = email === undefined ? {} : { passwordResetToken: null, passwordResetExpiry: null };

    // The account last: everything else is found through its email, so when one
    // of these fails, HR can press Save again and the rest still follows.
    if (user.role === 'student') {
      const [firstName, ...lastNames] = (fullName || '').split(/\s+/);
      const name = fullName && { name: fullName, firstName, lastName: lastNames.join(' ') };
      await Student.updateMany({ _id: { $in: ids } }, { $set: { ...name, whatsapp: phone, ...noResetLink } });
      if (email !== undefined && ids.length) {
        await Student.updateMany({ _id: { $in: ids }, email: { $ne: email } }, { $set: { email, previousEmail: internships[0].email } });
      }
      await StudentProfile.updateOne({ userId: user._id }, { $set: { fullName, email, mobile: phone } });
    } else if (user.role === 'contractor') {
      await ContractorProfile.updateOne({ userId: user._id }, { $set: { name: fullName, email, mobile: phone } });
    } else if (user.role === 'mentor') {
      await CoinRedemption.updateMany({ mentorEmail: exactInsensitiveRegex(user.email) }, { $set: { mentorEmail: email, mentorName: fullName } });
    }
    await EcosystemUser.updateOne({ _id: user._id }, { $set: { ...changed, ...noResetLink } });

    res.json({ success: true, message: 'User profile updated successfully.' });
  } catch (err) {
    console.error('[ecosystem] member edit failed:', err && err.message);
    refuse(500, 'Failed to update profile.');
  }
}

module.exports = { editMember };

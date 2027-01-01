'use strict';

/**
 * HR's Edit window (TEN Ecosystem -> Users Directory): name, email and phone.
 *
 * What HR changes here changes everywhere it is kept (services/personDetails.js),
 * and nothing else is touched: this save used to empty the person's skills and
 * leave the internship on the old email.
 */
const EcosystemUser = require('../models/EcosystemUser');
const { internshipsOf, whatChanged, refusal, saveElsewhere, onAccount } = require('../services/personDetails');

async function editMember(req, res) {
  const refuse = (status, error) => res.status(status).json({ success: false, error });
  try {
    const user = await EcosystemUser.findById(req.params.id).select('role fullName email phone password').lean();
    if (!user) return refuse(404, 'User not found');

    const changed = whatChanged(req.body || {}, user);
    const person = { user, internships: user.role === 'student' ? await internshipsOf(user) : [], open: user._id };
    const refused = await refusal(req.app, person, changed);
    if (refused) return refuse(refused.status, refused.error);

    await saveElsewhere(person, changed);
    await EcosystemUser.updateOne({ _id: user._id }, { $set: onAccount(person, changed) });
    res.json({ success: true, message: 'User profile updated successfully.' });
  } catch (err) {
    console.error('[ecosystem] member edit failed:', err && err.message);
    refuse(500, 'Failed to update profile.');
  }
}

module.exports = { editMember };

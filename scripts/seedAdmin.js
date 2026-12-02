'use strict';

/**
 * Four test ecosystem accounts for LOCAL development: founder@, mentor@,
 * investor@ and student@ten.com. seedPhase2.js and seedTalentProfiles.js build
 * on them.
 *
 *   SEED_FOUNDER_PASSWORD=… SEED_MENTOR_PASSWORD=… SEED_INVESTOR_PASSWORD=… \
 *   SEED_STUDENT_PASSWORD=… MONGODB_URI=mongodb://127.0.0.1:27017/ten \
 *   node scripts/seedAdmin.js
 *
 * Each account gets the password you set; none is written in this repository.
 * Refuses to run in production: see scripts/lib/seed-guard.js.
 */

const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');
const guard    = require('./lib/seed-guard');

async function main() {
  const users = [
    { fullName: 'Test Founder', email: 'founder@ten.com', passwordVar: 'SEED_FOUNDER_PASSWORD',  role: 'founder' },
    { fullName: 'Test Mentor',  email: 'mentor@ten.com',  passwordVar: 'SEED_MENTOR_PASSWORD',   role: 'mentor'  },
    { fullName: 'Test Investor',email: 'investor@ten.com',passwordVar: 'SEED_INVESTOR_PASSWORD', role: 'investor' },
    { fullName: 'Test Student', email: 'student@ten.com', passwordVar: 'SEED_STUDENT_PASSWORD',  role: 'student'  },
  ];

  // Both checks come before the connection, so a refused run writes nothing.
  guard.refuseProduction('seedAdmin');
  const passwords = guard.requirePasswords(users.map((u) => u.passwordVar));

  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('MONGODB_URI not set'); process.exit(1); }

  await mongoose.connect(uri, { useNewUrlParser: true, useUnifiedTopology: true });
  console.log('[seedAdmin] Connected to MongoDB');

  const EcosystemUser = require('../models/EcosystemUser');

  for (const { passwordVar, ...u } of users) {
    const existing = await EcosystemUser.findOne({ email: u.email });
    if (existing) {
      console.log(`[seedAdmin] Skipped (already exists): ${u.email}`);
    } else {
      const hashed = bcrypt.hashSync(passwords[passwordVar], 10);
      await EcosystemUser.create({ ...u, password: hashed });
      console.log(`[seedAdmin] Created: ${u.email} (role: ${u.role})`);
    }
  }

  await mongoose.disconnect();
  console.log('[seedAdmin] Done.');
}

main().catch(err => { console.error('[seedAdmin] Error:', err.message); process.exit(1); });

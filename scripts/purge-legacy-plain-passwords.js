#!/usr/bin/env node
'use strict';

/**
 * Remove the cleartext student passwords older versions stored beside the hash.
 *
 * Student.plainPassword was dropped from the schema, but the copies already
 * written stayed in the database. The server removes them itself each time it
 * starts (purgeLegacyPlainPasswords in utils/passwordStore.js); this runs the
 * same step by hand, to check the count or after restoring an old backup.
 *
 *   node scripts/purge-legacy-plain-passwords.js            # report only, changes nothing
 *   node scripts/purge-legacy-plain-passwords.js --apply    # remove them
 *
 * Prints counts only, never a password, an email or an ID.
 */

const mongoose = require('mongoose');
require('dotenv').config();

const Student = require('../models/Student');
const { purgeLegacyPlainPasswords } = require('../utils/passwordStore');

async function run() {
    const APPLY = process.argv.slice(2).includes('--apply');
    const uri = (process.env.MONGODB_URI || '').trim();
    if (!uri) {
        console.error('MONGODB_URI is not set. Run this on the server, beside the .env.');
        process.exit(1);
    }
    await mongoose.connect(uri);
    try {
        // The driver's collection: strict mode would drop a filter on a path the schema lacks.
        const holding = await Student.collection.countDocuments({ plainPassword: { $exists: true } });
        console.log(`${holding} student row(s) hold a stored cleartext password.`);
        if (!APPLY) {
            if (holding) console.log('Dry run. Re-run with --apply to remove them.');
        } else if (holding) {
            const cleared = await purgeLegacyPlainPasswords();
            console.log(`Removed it from ${cleared} row(s).`);
        }
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    run().catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = { run };

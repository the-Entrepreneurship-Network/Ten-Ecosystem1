#!/usr/bin/env node
'use strict';

/**
 * Set who leads a TEN venture project (routes/ventures.js). Leaders are
 * students, so their names live in the database and never in this public
 * repository. Run it in the app folder on the server, where .env is:
 *
 *   node scripts/venture-leader.js --list
 *   node scripts/venture-leader.js <venture> "<Full Name>" [email]
 *   node scripts/venture-leader.js <venture> --clear
 *
 * <venture> is a slug in config/ventures.js: resume-engine, news-aggregator,
 * book-engine or investing. The leader's own account is looked up by email
 * when one is given, else by their exact name. When exactly one account
 * matches, the leader can see their team on the project page; otherwise only
 * the name is saved, and the script says so.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { VENTURES } = require('../config/ventures');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Accounts that could be this leader: by email when given, else by exact name (any case or spacing). At most 2. */
function findAccounts(Student, name, email) {
    const query = email
        ? { email: String(email).toLowerCase().trim() }
        : { name: new RegExp(`^\\s*${escapeRe(name.trim()).replace(/\s+/g, '\\s+')}\\s*$`, 'i') };
    return Student.find(query).select('_id employeeId').limit(2).lean();
}

async function main(argv, log = console.log) {
    const [slug, nameOrFlag, email] = argv;
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set: run this in the app folder, where .env is.');
    if (slug && slug !== '--list' && !VENTURES.some((v) => v.slug === slug)) {
        throw new Error(`Unknown venture "${slug}". Use one of: ${VENTURES.map((v) => v.slug).join(', ')}.`);
    }
    const VentureLeader = require('../models/VentureLeader');
    const Student = require('../models/Student');
    await mongoose.connect(process.env.MONGODB_URI);
    try {
        if (!slug || slug === '--list') {
            const leaders = await VentureLeader.find({}).lean();
            for (const v of VENTURES) {
                const l = leaders.find((x) => x.venture === v.slug);
                log(`${v.slug.padEnd(16)} ${l ? `${l.name}${l.student ? '' : '  (no account linked: they cannot see the team)'}` : '(no leader yet)'}`);
            }
            return;
        }
        if (nameOrFlag === '--clear') {
            await VentureLeader.deleteOne({ venture: slug });
            log(`${slug}: leader removed.`);
            return;
        }
        const name = String(nameOrFlag || '').trim().replace(/\s+/g, ' ');
        if (!name) throw new Error('Give the leader\'s full name, in quotes.');
        const found = await findAccounts(Student, name, email);
        const student = found.length === 1 ? found[0]._id : null;
        await VentureLeader.updateOne({ venture: slug }, { $set: { name, student } }, { upsert: true });
        log(`${slug}: the leader is now ${name}. ${student
            ? `Linked to their account (${found[0].employeeId || found[0]._id}), so they can see their team.`
            : found.length
                ? 'More than one account has that name: run it again with their email to link the right one.'
                : 'No account has exactly that name: run it again with their email so they can see their team.'}`);
    } finally {
        await mongoose.disconnect();
    }
}

if (require.main === module) {
    main(process.argv.slice(2)).catch((err) => {
        console.error(err.message);
        process.exitCode = 1;
    });
}

module.exports = { main, findAccounts };

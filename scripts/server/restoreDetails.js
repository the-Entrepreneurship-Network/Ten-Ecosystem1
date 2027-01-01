'use strict';
/**
 * Puts back the WhatsApp number, gender and college that the admin portal had
 * deleted. Until 1 January 2027 its Edit window opened with these three empty,
 * and Save stored what the window showed.
 *
 * Only an empty field is filled, with the last value the admin history has for
 * it. A number that is not there comes from the intern's own account: before
 * 9 August 2026 the history did not keep what a Save replaced.
 *
 * Run on the production server by "Server ops" → restore-details
 * (scripts/server/ops.sh), which emails the report to the team inbox: it holds
 * Employee IDs. It has this one job, and can be deleted once that is done.
 */
const path = require('path');

const ROOT = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
const mongoose = require('mongoose');
const AuditLog = require('../../models/AuditLog');
const Student = require('../../models/Student');
const { accountOf } = require('../../services/personDetails');

const FIELDS = { whatsapp: 'WhatsApp number', gender: 'gender', college: 'college' };
const EMPTY = { $in: [null, ''] };

async function restore() {
    // The newest Save first, and of each what it stored before what it replaced: the first value found is the last one there was.
    const saves = await AuditLog.find({ actionType: 'student_updated' }).sort({ _id: -1 }).select('userId newState oldState').lean();
    const history = new Map();
    for (const { userId, newState, oldState } of saves) history.set(userId, [...(history.get(userId) || []), newState || {}, oldState || {}]);

    const restored = [], without = [];
    const students = await Student.find({ $or: Object.keys(FIELDS).map((field) => ({ [field]: EMPTY })) })
        .select('employeeId email previousEmail password whatsapp gender college').lean();
    for (const s of students) {
        const back = {};
        for (const field of Object.keys(FIELDS).filter((f) => !s[f])) {
            const state = (history.get(String(s._id)) || []).find((saved) => saved[field]);
            if (state) back[field] = state[field];
        }
        const account = !s.whatsapp && !back.whatsapp && (await accountOf(s)).user;
        if (account && account.phone) back.whatsapp = account.phone;
        if (!s.whatsapp && !back.whatsapp) without.push(`  ${s.employeeId}`);

        const fields = Object.keys(back);
        if (!fields.length) continue;
        const stillEmpty = Object.fromEntries(fields.map((field) => [field, EMPTY]));
        const { modifiedCount } = await Student.updateOne({ _id: s._id, ...stillEmpty }, { $set: back }, { timestamps: false });
        if (!modifiedCount) continue; // somebody has just typed one: the next run sees that
        await AuditLog.create({ userId: s._id, actionType: 'student_updated', performedBy: 'server', newState: back,
            description: `Put back on student ${s.employeeId} what an earlier Save had deleted: ${fields.join(', ')}` });
        restored.push({ fields, text: `  ${s.employeeId} | ${fields.map((field) => FIELDS[field]).join(', ')}${account && back.whatsapp ? ' (number from the account)' : ''}` });
    }
    return { restored, without };
}

async function main() {
    mongoose.set('strictQuery', true);
    // autoIndex and autoCreate off: a model loaded here would otherwise make its indexes, and some of those delete old records.
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, autoIndex: false, autoCreate: false });
    const { restored, without } = await restore();
    const each = Object.entries(FIELDS).map(([field, name]) => `${name} ${restored.filter((r) => r.fields.includes(field)).length}`);
    console.log([
        'Details that the Edit window of the admin portal had deleted.',
        '', `PUT BACK, students: ${restored.length} (${each.join(', ')})`, ...restored.map((r) => r.text),
        '', `STILL WITHOUT A WHATSAPP NUMBER, because none is kept anywhere: ${without.length}`, ...without, ''
    ].join('\n'));
}

main().catch((err) => {
    console.log('The details could not be put back: ' + String((err && err.stack) || err).slice(0, 600));
    process.exitCode = 1;
}).finally(() => process.exit());

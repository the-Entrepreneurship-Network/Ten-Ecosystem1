'use strict';
/**
 * Which "no duplicates" rules does the live database really have?
 *
 * The code declares them (`unique: true` in models/), but MongoDB enforces only
 * those that exist there as an index. This lists both, and counts the records
 * that already repeat where a rule is missing.
 *
 * Run on the production server by "Server ops" → duplicates
 * (scripts/server/ops.sh), which emails this report to the team inbox. stderr
 * gets one fixed line, for the workflow's public log.
 *
 * Read-only. A connected Mongoose creates missing indexes by itself, so the
 * models are loaded for their rules but never connected, and a plain client
 * does the reading. The report holds counts, never a record's values.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });
const mongoose = require('mongoose');

// server.js cannot be loaded without starting the portal.
const IN_SERVER_JS = [{ model: 'CoordinatorTask', collection: 'coordinatortasks', fields: ['domain'], sparse: false }];

const modelFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (
    f.isDirectory() ? modelFiles(path.join(dir, f.name)) : f.name.endsWith('.js') ? [path.join(dir, f.name)] : []));

/** Every "no duplicates" rule the code declares. */
function declaredRules() {
    modelFiles(path.join(ROOT, 'models')).forEach((file) => require(file));
    return mongoose.modelNames().flatMap((model) => {
        const { schema, collection } = mongoose.model(model);
        return schema.indexes().filter(([, options]) => options.unique)
            .map(([fields, options]) => ({ model, collection: collection.name, fields: Object.keys(fields), sparse: !!options.sparse, filter: options.partialFilterExpression }));
    }).concat(IN_SERVER_JS);
}

/** Is this rule in the database? If not, how many records already break it? */
async function look(db, rule) {
    const collection = db.collection(rule.collection);
    // 26: nothing has been stored there yet.
    const indexes = await collection.indexes().catch((err) => { if (err.code === 26) return []; throw err; });
    const same = (key) => Object.keys(key).sort().join() === [...rule.fields].sort().join();
    if (indexes.some((ix) => ix.unique && same(ix.key))) return { ...rule, on: true };

    const seen = new Map();
    let records = 0, blank = 0;
    const projection = Object.fromEntries([['_id', 0], ...rule.fields.map((f) => [f, 1])]);
    for await (const doc of collection.find(rule.filter || {}, { projection })) {
        records += 1;
        const values = rule.fields.map((f) => doc[f]);
        if (rule.sparse && values.every((v) => v === undefined)) continue;   // a sparse rule lets these repeat
        if (values.every((v) => v == null || v === '')) { blank += 1; continue; }
        const id = JSON.stringify(values);
        seen.set(id, (seen.get(id) || 0) + 1);
    }
    const repeats = [...seen.values()].filter((n) => n > 1);
    return { ...rule, on: false, records, blank, repeated: repeats.length, extra: repeats.reduce((sum, n) => sum + n - 1, 0) };
}

function report(rows) {
    const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    const name = (r) => `  ${r.model}, by ${r.fields.join(' + ')}`;
    const size = (r) => `(${n(r.records, 'record')}${r.blank > 1 ? `, ${r.blank} with no value` : ''})`;
    const on = rows.filter((r) => r.on);
    const off = rows.filter((r) => r.on === false);
    const repeated = off.filter((r) => r.repeated);
    const failed = rows.filter((r) => r.error);
    const part = (title, list, line) => (list.length ? ['', title, ...list.map(line)] : []);
    return [
        `"No duplicates" rules in the portal's code: ${rows.length}`,
        `  Switched on in the database: ${on.length}`,
        `  Off: ${off.length} (the database would store a second record with the same value)`,
        `  Off, and records already repeat: ${repeated.length}`,
        `  Could not be checked: ${failed.length}`,
        'This only reads the database. It changed nothing.',
        ...part('OFF, AND RECORDS ALREADY REPEAT', repeated, (r) => `${name(r)}: ${n(r.repeated, 'value')} repeated, ${n(r.extra, 'extra record')} ${size(r)}`),
        ...part('OFF, NOTHING REPEATS', off.filter((r) => !r.repeated), (r) => `${name(r)} ${size(r)}`),
        ...part('COULD NOT BE CHECKED', failed, (r) => `${name(r)}: ${r.error}`),
        ...part('ON', on, name),
        ''
    ].join('\n');
}

async function main() {
    const client = await mongoose.mongo.MongoClient.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    try {
        const rows = [];
        for (const rule of declaredRules()) {
            rows.push(await look(client.db(), rule).catch((err) => ({ ...rule, error: String(err.message).slice(0, 200) })));
        }
        console.log(report(rows));
        console.error('duplicate check: done');
    } finally {
        await client.close();
    }
}

module.exports = { declaredRules, look, report };

if (require.main === module) {
    main().catch((err) => {
        console.log('The duplicate check could not run: ' + String((err && err.message) || err).slice(0, 300));
        console.error('duplicate check: could not run');
        process.exitCode = 1;
    });
}

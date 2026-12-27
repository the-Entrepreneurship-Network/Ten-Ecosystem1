'use strict';

const mongoose = require('mongoose');

/**
 * Switches on the "no duplicates" rules the models declare (`unique: true`),
 * and the text search the saved job openings are read with.
 *
 * Mongoose makes a model's indexes while the model loads. server.js loads the
 * models before the database is connected, with command buffering off, so that
 * attempt fails without a word and the rule exists only in the code. server.js
 * runs this once the connection is open.
 *
 * A rule already in the database is left as it is. One that stored records
 * already break cannot go on: it stays off and is named in the log, and
 * "Server ops" → duplicates counts those records.
 *
 * Only those two kinds: some of the others delete records by age (`expires`),
 * which must not start as a side effect of a restart.
 */
module.exports = async function createUniqueIndexes() {
    for (const model of Object.values(mongoose.models)) {
        for (const [fields, options] of model.schema.indexes().filter(([f, o]) => o.unique || Object.values(f).includes('text'))) {
            try {
                await model.collection.createIndex(fields, options);
            } catch (err) {
                // MongoDB's own message for a repeat quotes the record's values.
                const why = err.code === 11000 ? 'stored records already repeat' : err.message;
                console.error(`[indexes] ${model.modelName} by ${Object.keys(fields).join(' + ')} was not made: ${why}`);
            }
        }
    }
};

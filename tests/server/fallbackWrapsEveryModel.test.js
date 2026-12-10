'use strict';

/**
 * Every model answers from the JSON fallback while MongoDB is down, whenever
 * it was made.
 *
 * server.js wraps models by patching mongoose.model, but the require of
 * services/studentPropagation above that patch makes Student (and three task
 * models) first. Those were never wrapped, so with MongoDB down every Student
 * query threw and no intern could sign in or register. The patch also wrapped
 * a model again on every mongoose.model('Name') lookup, one more layer per
 * call. And Mongoose's own exists() chains setOptions(), which the fallback
 * query lacked, so registration's staff-email check threw too.
 *
 * Runs FallbackQuery, wrapModelWithFileFallback and the mongoose.model patch
 * as server.js has them, on a Mongoose instance of its own.
 */

const fs = require('fs');
const path = require('path');
const { Mongoose } = require('mongoose');

const source = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

/** The source from `from` up to (not including) `until`, which must follow it. */
function between(from, until) {
  const start = source.indexOf(from);
  const end = source.indexOf(until, start);
  if (start === -1 || end === -1) throw new Error(`${from} not found in server.js`);
  return source.slice(start, end);
}

const code = between('class FallbackQuery {', 'const guardedExec = require(')
  + between('const fileFallbackModels = new WeakSet();', 'const originalSave = mongoose.Model.prototype.save;')
  + between('const originalModel = mongoose.model;', 'const multer = require(');

/** A model made before the patch runs, as Student is; then server.js's code; MongoDB down. */
function boot() {
  const mongoose = new Mongoose();
  mongoose.set('bufferCommands', false); // as server.js sets it: an unwrapped query throws at once
  const early = mongoose.model('Early', new mongoose.Schema({ email: String }));
  const plainFindOne = early.findOne;
  const store = {};
  // eslint-disable-next-line no-new-func
  new Function('mongoose', 'checkMongoStatus', 'markMongoUnhealthy', 'getCollectionData', 'matchQuery', 'guardedExec', code)(
    mongoose,
    () => false, // MongoDB is down: the JSON store answers
    () => {},
    (name) => (store[name] || []).slice(),
    (item, query) => Object.entries(query || {}).every(([k, v]) => String(item[k]) === String(v)),
    require('../../utils/guardedExec')
  );
  const row = (email) => ({ _id: new mongoose.Types.ObjectId().toString(), email });
  return { mongoose, early, plainFindOne, store, row };
}

describe('the JSON fallback covers every model', () => {
  it('answers for a model made before the patch, as Student is', async () => {
    const { early, plainFindOne, store, row } = boot();
    expect(early.findOne).not.toBe(plainFindOne);
    store.Early = [row('intern@mail.test')];
    await expect(early.findOne({ email: 'intern@mail.test' })).resolves.toMatchObject({ email: 'intern@mail.test' });
  });

  it('wraps a model once, however often it is looked up by name', () => {
    const { mongoose, early } = boot();
    const later = mongoose.model('Later', new mongoose.Schema({ email: String }));
    const wrapped = { early: early.findOne, later: later.findOne };
    expect(mongoose.model('Later')).toBe(later);
    expect(mongoose.model('Early')).toBe(early);
    expect(later.findOne).toBe(wrapped.later);
    expect(early.findOne).toBe(wrapped.early);
  });

  it("answers Mongoose's own exists(), which chains setOptions()", async () => {
    const { early, store, row } = boot();
    store.Early = [row('staff@mail.test')];
    const found = await early.exists({ email: 'staff@mail.test' });
    expect(Object.keys(found)).toEqual(['_id']);
    expect(String(found._id)).toBe(store.Early[0]._id);
    await expect(early.exists({ email: 'nobody@mail.test' })).resolves.toBeNull();
  });
});

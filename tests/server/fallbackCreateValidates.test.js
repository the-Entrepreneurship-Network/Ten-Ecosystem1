'use strict';

/**
 * The JSON fallback database validates a document before create() writes it,
 * as MongoDB does.
 *
 * While MongoDB is unreachable or marked unhealthy, the wrapped models write
 * to .data/local_db/db_<Model>.json. create() hydrated each document through
 * the model for its defaults but never validated it, so a value the schema
 * refuses was written anyway: EcosystemUser.create({ role: 'admin' }) stored
 * an admin row, although the role enum allows only the self-service roles.
 * The register hub's own allowlist (tests/routes/signInChecks.test.js, "the
 * register hub") is the first guard; this keeps the schema behind it holding
 * on both databases.
 *
 * Runs runCreateFallback and the create wrapper as server.js has them.
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const root = path.join(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

/** The source from `from` up to (not including) `until`, which must follow it. */
function between(from, until) {
  const start = source.indexOf(from);
  const end = source.indexOf(until, start);
  if (start === -1 || end === -1) throw new Error(`${from} not found in server.js`);
  return source.slice(start, end);
}

const engine = between('    function runCreateFallback(docOrDocs) {', '    function runDeleteOneFallback(')
  + between('    // create\n    const originalCreate = model.create;', '    // deleteOne');
const { schema } = require('../../models/EcosystemUser');

/** A model wired as server.js wires it, with MongoDB down and the store in memory. */
function offline() {
  const model = mongoose.model(`FallbackCreate${Math.random().toString(36).slice(2)}`, schema.clone());
  const store = { rows: [], writes: 0 };
  // eslint-disable-next-line no-new-func
  new Function('model', 'getCollectionData', 'saveCollectionData', 'assertNoDuplicate', 'generateId', 'checkMongoStatus', 'isNetworkError', engine)(
    model,
    () => store.rows.slice(),
    (_name, items) => { store.rows = items; store.writes += 1; },
    () => {},
    () => new mongoose.Types.ObjectId().toString(),
    () => false, // MongoDB is down: the JSON store answers
    () => false
  );
  return { model, store };
}

const person = (role) => ({ fullName: 'Sam Person', email: `sam-${role}@mail.test`, password: '$2a$10$notarealhash', role });

it('a rule that covers some records only lets a missing value repeat, and nothing else', () => {
  // eslint-disable-next-line no-new-func
  const assertNoDuplicate = new Function(`${between('function getUniqueIndexPaths(schema) {', 'function getCollectionData(')} return assertNoDuplicate;`)();
  const { schema: log } = require('../../models/AiCoordinatorLog');
  const rows = [{ _id: 1, kind: 'answer' }, { _id: 2, kind: 'reminder', key: 'inactive:TEST/1:2027-01-02' }];
  expect(() => assertNoDuplicate(log, rows, { kind: 'answer' })).not.toThrow();
  expect(() => assertNoDuplicate(log, rows, { key: 'inactive:TEST/1:2027-01-02' })).toThrow(/E11000/);
});

describe('create() on the JSON fallback database', () => {
  it.each(['admin', 'hr', 'coordinator'])('refuses role %s, which the schema does not allow, and writes nothing', async (role) => {
    const { model, store } = offline();
    await expect(model.create(person(role))).rejects.toMatchObject({ name: 'ValidationError' });
    expect(store.rows).toEqual([]);
    expect(store.writes).toBe(0);
  });

  it('refuses a document without a required field', async () => {
    const { model, store } = offline();
    const { password, ...withoutPassword } = person('founder');
    expect(password).toBeTruthy();
    await expect(model.create(withoutPassword)).rejects.toMatchObject({ name: 'ValidationError' });
    expect(store.rows).toEqual([]);
  });

  it('writes none of a batch that has one refused document in it', async () => {
    const { model, store } = offline();
    await expect(model.create([person('founder'), person('admin')])).rejects.toMatchObject({ name: 'ValidationError' });
    expect(store.rows).toEqual([]);
  });

  it('answers a refusal with a rejected promise, as Mongoose does, not a throw', async () => {
    const { model } = offline();
    let pending;
    expect(() => { pending = model.create(person('admin')); }).not.toThrow();
    await expect(pending).rejects.toMatchObject({ name: 'ValidationError' });
  });

  it('still writes a valid document, with its defaults', async () => {
    const { model, store } = offline();
    const doc = await model.create(person('founder'));
    expect(doc.role).toBe('founder');
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({ role: 'founder', email: 'sam-founder@mail.test', isVerified: false, isActive: true });
  });
});

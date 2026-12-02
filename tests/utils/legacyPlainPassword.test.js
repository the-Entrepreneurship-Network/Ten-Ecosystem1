'use strict';

/**
 * Older versions kept every student's password in cleartext in
 * Student.plainPassword, beside the hash. The field left the schema, but the
 * stored copies were never removed, a password change left them in place,
 * and Mongoose still loads and serializes stored paths the schema does not
 * know.
 *
 * These use the real Student model and stop at the database driver, so they
 * see the write Mongoose actually sends. That matters here: strict mode
 * silently drops an $unset of a path that is not in the schema, so checking
 * only what a caller passed would pass while nothing was removed.
 */

const mongoose = require('mongoose');
const Student = require('../../models/Student');
const EcosystemUser = require('../../models/EcosystemUser');
const { setStudentPassword, purgeLegacyPlainPasswords } = require('../../utils/passwordStore');

/** Stand in for the driver: record every write, answer as MongoDB would. */
function driver(model, writes, result = { acknowledged: true, matchedCount: 1, modifiedCount: 1 }) {
    for (const op of ['updateOne', 'updateMany']) {
        jest.spyOn(model.collection, op).mockImplementation((...args) => {
            const cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
            writes.push({ model: model.modelName, op, filter: args[0], update: args[1] });
            const r = typeof result === 'function' ? result() : result;
            return cb ? cb(null, r) : Promise.resolve(r);
        });
    }
}

/** A student row as an old version left it: a hash and the cleartext copy. */
const legacyRow = () => Student.hydrate({
    _id: new mongoose.Types.ObjectId(),
    name: 'Dummy Legacy', email: 'legacy@example.org', employeeId: 'TEN/WEB/9001',
    password: '$2b$04$legacyhashlegacyhashlegacyhashlegacyhashlegacyhashleg',
    plainPassword: 'LEGACY-CLEARTEXT-DUMMY'
});

let writes;
beforeEach(() => {
    writes = [];
    jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('a password write removes the stored cleartext copy', () => {
    it('setStudentPassword unsets plainPassword in the write that reaches the database', async () => {
        driver(Student, writes);
        driver(EcosystemUser, writes);

        const { hash } = await setStudentPassword('Legacy@Example.org', 'a-new-password');

        const student = writes.filter((w) => w.model === 'Student');
        expect(student).toHaveLength(1);
        expect(student[0].update.$set.password).toBe(hash);
        expect(student[0].update.$unset).toHaveProperty('plainPassword');
        expect(student[0].update.$unset).toHaveProperty('passwordResetToken');
    });

    it('saving a new password on a stored row unsets plainPassword in the same write', async () => {
        driver(Student, writes);

        const row = legacyRow();
        row.password = '$2b$04$newhashnewhashnewhashnewhashnewhashnewhashnewhashnew';
        await row.save();

        expect(writes).toHaveLength(1);
        expect(writes[0].update.$set.password).toBe(row.password);
        expect(writes[0].update.$unset).toHaveProperty('plainPassword');
        // ...and the document in hand no longer carries it either.
        expect(row.toJSON()).not.toHaveProperty('plainPassword');

        // Only a password write does this; any other save leaves the row's fields as they are.
        const other = legacyRow();
        other.whatsapp = '9000000000';
        await other.save();
        expect(JSON.stringify(writes[1].update)).not.toContain('plainPassword');
    });
});

describe('the stored copies are removed once', () => {
    it('purgeLegacyPlainPasswords unsets it on every row that has it, past strict mode, and is idempotent', async () => {
        const answers = [{ modifiedCount: 3 }, { modifiedCount: 0 }];
        driver(Student, writes, () => answers.shift());

        expect(await purgeLegacyPlainPasswords()).toBe(3);
        expect(await purgeLegacyPlainPasswords()).toBe(0);

        expect(writes[0]).toMatchObject({
            op: 'updateMany',
            filter: { plainPassword: { $exists: true } },
            update: { $unset: { plainPassword: '' } }
        });
    });

    it('the server runs it at start, once the database is connected', () => {
        const fs = require('fs');
        const path = require('path');
        const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
        const listen = src.slice(src.indexOf('server.listen(PORT'));
        expect(listen).toMatch(/require\("\.\/utils\/passwordStore"\)\.purgeLegacyPlainPasswords\(\)/);
        expect(listen).toMatch(/mongoose\.connection\.once\("connected", purgeLegacyPasswords\)/);
    });
});

describe('scripts/purge-legacy-plain-passwords.js', () => {
    const env = process.env.MONGODB_URI;
    const argv = process.argv;
    afterEach(() => {
        process.argv = argv;
        if (env === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = env;
        jest.resetModules();
    });

    /** Load the script with a fake database holding `holding` legacy rows. */
    function load(holding, args) {
        jest.resetModules();
        const updates = [];
        jest.doMock('mongoose', () => ({ connect: async () => {}, disconnect: async () => {} }));
        jest.doMock('dotenv', () => ({ config: () => {} }));
        jest.doMock('../../models/Student', () => ({
            collection: {
                countDocuments: async (filter) => (filter && filter.plainPassword ? holding : 0),
                updateMany: async (filter, update) => { updates.push({ filter, update }); return { modifiedCount: holding }; }
            }
        }));
        process.env.MONGODB_URI = 'mongodb://stub/none';
        process.argv = ['node', 'purge-legacy-plain-passwords.js', ...args];
        const out = [];
        console.log.mockImplementation((...a) => out.push(a.join(' ')));
        return { run: require('../../scripts/purge-legacy-plain-passwords').run, updates, out };
    }

    it('reports by default and changes nothing; --apply removes them', async () => {
        const dry = load(2, []);
        await dry.run();
        expect(dry.updates).toHaveLength(0);
        expect(dry.out.join('\n')).toMatch(/2 student row\(s\)/);
        expect(dry.out.join('\n')).toMatch(/--apply/);

        const apply = load(2, ['--apply']);
        await apply.run();
        expect(apply.updates).toEqual([{ filter: { plainPassword: { $exists: true } }, update: { $unset: { plainPassword: '' } } }]);
        expect(apply.out.join('\n')).not.toMatch(/LEGACY|@/);
    });
});

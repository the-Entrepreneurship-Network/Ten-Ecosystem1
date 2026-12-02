'use strict';

/**
 * The scripts that seed test sign-in accounts: seedAdmin.js, seedPhase2.js,
 * seedTalentProfiles.js and seed-dev-student.js.
 *
 * seedAdmin.js created four ecosystem accounts whose passwords were written in
 * its source, in a public repository, and nothing stopped it — or
 * seedPhase2.js, which approves the founder and mentor profiles — from running
 * against production. Each script runs here for real, with mongoose stubbed in
 * a preload, so the test sees what it would have written and whether it ever
 * reached for a database at all.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const bcrypt = require('bcryptjs');

const ROOT = path.join(__dirname, '../..');
const PASSWORD_VARS = ['SEED_FOUNDER_PASSWORD', 'SEED_MENTOR_PASSWORD', 'SEED_INVESTOR_PASSWORD', 'SEED_STUDENT_PASSWORD'];

let tmp;
let stub;
let runs = 0;

beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-scripts-'));
    stub = path.join(tmp, 'stub-mongoose.js');
    // The same mongoose instance the scripts load, with every database call
    // replaced by a note in STUB_LOG.
    fs.writeFileSync(stub, `
const fs = require('fs');
const mongoose = require(${JSON.stringify(require.resolve('mongoose'))});
const note = (o) => fs.appendFileSync(process.env.STUB_LOG, JSON.stringify(o) + '\\n');
mongoose.connect = async () => { note({ op: 'connect' }); return mongoose; };
mongoose.disconnect = async () => {};
mongoose.Model.findOne = function (q) { note({ op: 'findOne', model: this.modelName, q }); return Promise.resolve(null); };
mongoose.Model.create = async function (doc) { note({ op: 'create', model: this.modelName, doc }); return doc; };
mongoose.Model.countDocuments = async function () { return 0; };
`);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A fresh working directory, optionally holding a .env — the way an operator runs scripts on the server. */
function workdir(dotenv) {
    const dir = fs.mkdtempSync(path.join(tmp, 'cwd-'));
    if (dotenv) fs.writeFileSync(path.join(dir, '.env'), dotenv);
    return dir;
}

/** Run scripts/<name> with exactly `env` (plus PATH), from `cwd`. */
function run(name, env, cwd = workdir()) {
    const log = path.join(tmp, `calls-${++runs}.jsonl`);
    const r = spawnSync(process.execPath, ['-r', stub, path.join(ROOT, 'scripts', name)], {
        cwd, encoding: 'utf8', timeout: 60000,
        env: { PATH: process.env.PATH, STUB_LOG: log, ...env }
    });
    const calls = fs.existsSync(log)
        ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
        : [];
    return { status: r.status, out: `${r.stdout}${r.stderr}`, calls };
}

function passwords() {
    // Random per run, with characters that a careless shell or format string would mangle.
    return Object.fromEntries(PASSWORD_VARS.map((v) => [v, `pw-${v.slice(5, 9)}-${Math.random().toString(36).slice(2)}$"&\\x`]));
}

const DB = { MONGODB_URI: 'mongodb://127.0.0.1:9/seed-test' };

describe('no seed runs in production', () => {
    test.each(['seedAdmin.js', 'seedPhase2.js', 'seedTalentProfiles.js'])('%s refuses before it touches the database', (name) => {
        const r = run(name, { ...DB, NODE_ENV: 'production', ...passwords() });
        expect(r.status).toBe(1);
        expect(r.out).toMatch(/refusing to run: NODE_ENV is production/);
        expect(r.calls).toEqual([]);
    });

    test('NODE_ENV=production in .env counts: on the server that is where it is set', () => {
        const r = run('seedAdmin.js', { ...DB, ...passwords() }, workdir('NODE_ENV=production\n'));
        expect(r.status).toBe(1);
        expect(r.out).toMatch(/NODE_ENV is production/);
        expect(r.calls).toEqual([]);
    });

    test('a shell NODE_ENV does not outvote a .env that says production', () => {
        const r = run('seedPhase2.js', { ...DB, NODE_ENV: 'development' }, workdir('NODE_ENV=production\n'));
        expect(r.status).toBe(1);
        expect(r.calls).toEqual([]);
    });

    test('only ALLOW_SEED_IN_PRODUCTION=yes lets an operator seed such a database', () => {
        for (const almost of ['true', '1', 'YES ']) {
            const r = run('seedAdmin.js', { ...DB, NODE_ENV: 'production', ALLOW_SEED_IN_PRODUCTION: almost, ...passwords() });
            expect(r.status).toBe(1);
            expect(r.calls).toEqual([]);
        }
        const r = run('seedAdmin.js', { ...DB, NODE_ENV: 'production', ALLOW_SEED_IN_PRODUCTION: 'yes', ...passwords() });
        expect(r.status).toBe(0);
        expect(r.out).toMatch(/continuing only because ALLOW_SEED_IN_PRODUCTION=yes/);
        expect(r.calls.filter((c) => c.op === 'create')).toHaveLength(4);
    });
});

describe('seedAdmin.js passwords', () => {
    test('a missing password stops the run before anything is written, and is named', () => {
        const pw = passwords();
        const r = run('seedAdmin.js', { ...DB, NODE_ENV: 'development', SEED_FOUNDER_PASSWORD: pw.SEED_FOUNDER_PASSWORD, SEED_MENTOR_PASSWORD: '  ' });
        expect(r.status).toBe(1);
        expect(r.out).toMatch(/SEED_MENTOR_PASSWORD, SEED_INVESTOR_PASSWORD, SEED_STUDENT_PASSWORD are not set/);
        expect(r.out).not.toContain(pw.SEED_FOUNDER_PASSWORD);
        expect(r.calls).toEqual([]);
    });

    test('normal use: each account is created with exactly the password set for it, and none is printed', () => {
        const pw = passwords();
        const r = run('seedAdmin.js', { ...DB, NODE_ENV: 'development', ...pw });
        expect(r.status).toBe(0);

        const created = r.calls.filter((c) => c.op === 'create');
        expect(created.map((c) => [c.model, c.doc.email, c.doc.role, c.doc.fullName])).toEqual([
            ['EcosystemUser', 'founder@ten.com', 'founder', 'Test Founder'],
            ['EcosystemUser', 'mentor@ten.com', 'mentor', 'Test Mentor'],
            ['EcosystemUser', 'investor@ten.com', 'investor', 'Test Investor'],
            ['EcosystemUser', 'student@ten.com', 'student', 'Test Student']
        ]);
        created.forEach((c, i) => {
            expect(Object.keys(c.doc).sort()).toEqual(['email', 'fullName', 'password', 'role']);
            expect(c.doc.password).toMatch(/^\$2[aby]\$10\$/);
            expect(bcrypt.compareSync(pw[PASSWORD_VARS[i]], c.doc.password)).toBe(true);
        });
        for (const value of Object.values(pw)) expect(r.out).not.toContain(value);
    });
});

describe('seed-dev-student.js reads the same settings the server does', () => {
    const student = (env, dotenv) => {
        const dir = workdir(dotenv);
        const dbDir = path.join(dir, 'local_db');
        const r = run('seed-dev-student.js', { LOCAL_DB_DIR: dbDir, ...env }, dir);
        return { ...r, wrote: fs.existsSync(path.join(dbDir, 'db_Student.json')) };
    };

    test('refuses where .env says production, and still seeds a development checkout', () => {
        const prod = student({}, 'NODE_ENV=production\n');
        expect(prod.status).toBe(1);
        expect(prod.wrote).toBe(false);

        const dev = student({}, 'NODE_ENV=development\nMONGODB_URI=\n');
        expect(dev.status).toBe(0);
        expect(dev.wrote).toBe(true);
    });

    test('refuses when .env points the server at MongoDB', () => {
        const r = student({}, 'MONGODB_URI=mongodb://127.0.0.1:27017/ten\n');
        expect(r.status).toBe(1);
        expect(r.out).toMatch(/MONGODB_URI is set/);
        expect(r.wrote).toBe(false);
    });
});

describe('scripts/lib/seed-guard.js', () => {
    const guard = () => require('../../scripts/lib/seed-guard');

    test('reads .env without loading it, so a seed connects only where it is told', () => {
        const dir = workdir('NODE_ENV=production\nMONGODB_URI=mongodb://example.invalid/prod\n');
        const before = { ...process.env };
        const files = [path.join(dir, '.env')];
        expect(guard().isProduction({ env: {}, files })).toBe(true);
        expect(guard().valuesOf('MONGODB_URI', { env: {}, files })).toEqual(['mongodb://example.invalid/prod']);
        expect(process.env).toEqual(before);
    });

    test('looks at the checkout\'s own .env, wherever the script is run from', () => {
        expect(guard().envFiles()).toContain(path.join(ROOT, '.env'));
    });
});

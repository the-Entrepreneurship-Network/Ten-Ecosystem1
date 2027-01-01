'use strict';

/**
 * scripts/server/ops.sh, run by the "Server ops" workflow so the bug agent can
 * act on the production server without a login. What must hold: only the
 * fixed menu runs, and the app's logs (students' data) are emailed, never
 * printed into the workflow's public log.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '../..');
const OPS = path.join(root, 'scripts/server/ops.sh');
let tmp, bin, captured;

const stub = (name, body) => fs.writeFileSync(path.join(bin, name), '#!/usr/bin/env bash\n' + body + '\n', { mode: 0o755 });
const run = (...args) => spawnSync('bash', [OPS, ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, PATH: bin + ':' + process.env.PATH, CAPTURED: captured }
});

beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ten-ops-'));
    bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
    captured = path.join(tmp, 'mailed.txt');
    stub('pm2', 'echo "POST /submit-task 500 for asha@gmail.com TEN/WEB/1001"');
    stub('node', 'cat > "$CAPTURED"; echo "Emailed to the team inbox."');
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('logs are emailed to the team, never printed into the public job log', () => {
    const r = run('logs');
    expect(r.status).toBe(0);
    expect(fs.readFileSync(captured, 'utf8')).toContain('asha@gmail.com');
    expect(r.stdout + r.stderr).not.toContain('asha@gmail.com');
    expect(r.stdout).toContain('Emailed to the team inbox.');
});

test('only the menu runs: anything else is refused', () => {
    const r = run('rm -rf /');
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('Usage: ops.sh status|logs|restart|nginx');
    expect(fs.existsSync(captured)).toBe(false);
});

test('the workflow hands the choice over as data, never pasted into the script', () => {
    const wf = fs.readFileSync(path.join(root, '.github/workflows/server-ops.yml'), 'utf8');
    expect(wf).toContain('bash scripts/server/ops.sh "$OPS_ACTION"');
    expect(wf.split('script: |')[1]).not.toContain('${{');
    expect(spawnSync('bash', ['-n', OPS]).status).toBe(0);
});

/*
 * The live self-test names students (accounts with no internship record), so
 * like the logs it is emailed, and only the pass/fail count reaches the
 * public job log.
 */
test('the self-test report is emailed; the job log gets only the count', () => {
    stub('node', [
        'if [ "$1" = "scripts/server/selftest.js" ]; then',
        '  echo "PASS  half-made student accounts: 1 of 9 — ravi.k@gmail.com"',
        '  echo "self-test: 9 passed, 0 failed" >&2',
        'else cat > "$CAPTURED"; echo "Emailed to the team inbox."; fi'
    ].join('\n'));
    const r = run('selftest');
    expect(r.status).toBe(0);
    expect(fs.readFileSync(captured, 'utf8')).toContain('ravi.k@gmail.com');
    expect(r.stdout + r.stderr).not.toContain('ravi.k@gmail.com');
    expect(r.stderr).toContain('self-test: 9 passed, 0 failed');
    expect(fs.readFileSync(path.join(root, '.github/workflows/server-ops.yml'), 'utf8'))
        .toContain('options: [status, logs, restart, nginx, selftest, duplicates, old-letters, students, correct-letters, stop-staging]');
});

// Loading a model on a connected database makes the model's indexes, and some of those delete old records.
test('the self-test makes no indexes on the live database', () => {
    expect(fs.readFileSync(path.join(root, 'scripts/server/selftest.js'), 'utf8')).toMatch(/mongoose\.connect\([^;]*autoIndex: false/);
});

// It says which records the database does not protect, so not in a public log.
test('the duplicate check is emailed; the job log says only that it ran', () => {
    stub('node', [
        'if [ "$1" = "scripts/server/duplicateCheck.js" ]; then',
        '  echo "BlogPost, by slug"',
        '  echo "duplicate check: done" >&2',
        'else cat > "$CAPTURED"; echo "Emailed to the team inbox."; fi'
    ].join('\n'));
    const r = run('duplicates');
    expect(r.status).toBe(0);
    expect(fs.readFileSync(captured, 'utf8')).toContain('BlogPost, by slug');
    expect(r.stdout + r.stderr).not.toContain('BlogPost');
    expect(r.stderr).toContain('duplicate check: done');
});

test('the list of the old copy\'s letters is emailed; the job log says only that it ran', () => {
    stub('node', [
        'if [ "$1" = "scripts/server/oldCopyLetters.js" ]; then',
        '  echo "Completion | TEN/DATA/1003 | Asha Verma"',
        '  echo "old letters: done" >&2',
        'else cat > "$CAPTURED"; echo "Emailed to the team inbox."; fi'
    ].join('\n'));
    const r = run('old-letters');
    expect(r.status).toBe(0);
    expect(fs.readFileSync(captured, 'utf8')).toContain('Asha Verma');
    expect(r.stdout + r.stderr).not.toContain('Asha Verma');
    expect(r.stderr).toContain('old letters: done');
});

test('what is saved for each student is emailed; the job log says only that it ran', () => {
    stub('node', [
        'if [ "$1" = "scripts/server/studentRecords.js" ]; then',
        '  echo "TEN/WEB/1001 | Web Development | 3 Months"',
        '  echo "students: done" >&2',
        'else cat > "$CAPTURED"; echo "Emailed to the team inbox."; fi'
    ].join('\n'));
    const r = run('students');
    expect(r.status).toBe(0);
    expect(fs.readFileSync(captured, 'utf8')).toContain('TEN/WEB/1001');
    expect(r.stdout + r.stderr).not.toContain('TEN/WEB/1001');
    expect(r.stderr).toContain('students: done');
});

// The mail server's own errors carry the student's address, and they arrive on stderr.
test('correcting letters is emailed, errors too; the job log says only that it was', () => {
    stub('node', [
        'if [ "$1" = "scripts/server/correctOfferLetters.js" ]; then',
        '  echo "TEN/WEB/1001 | Duration: 45 Days → 3 Months"',
        '  echo "550 no such user asha@gmail.com" >&2; exit 1',
        'else cat > "$CAPTURED"; echo "Emailed to the team inbox."; fi'
    ].join('\n'));
    const r = run('correct-letters');
    expect(r.status).toBe(1);
    expect(fs.readFileSync(captured, 'utf8')).toMatch(/TEN\/WEB\/1001[^]*asha@gmail\.com/);
    expect(r.stdout + r.stderr).toBe('Emailed to the team inbox.\n');
});

/*
 * The old copy runs on the live database, so off has to mean off: taken from
 * pm2's list, and the list saved, or a reboot starts it again. The portal
 * itself is never touched.
 */
describe('stop-staging', () => {
    const APPS = ['ten-portal-production', 'ten-portal-staging'];
    let list, calls;
    // A pm2 that keeps its apps in a file. `refuse`: it says no to a delete.
    const pm2 = (apps, refuse = false) => {
        list = path.join(tmp, 'apps'); calls = path.join(tmp, 'calls');
        fs.writeFileSync(list, apps.map((a) => a + '\n').join('')); fs.writeFileSync(calls, '');
        stub('pm2', [
            `echo "$*" >> '${calls}'`,
            'case "$1" in',
            `  jlist) sed 's/.*/{"name":"&","pm2_env":{"status":"online","restart_time":0,"pm_uptime":0},"monit":{"memory":0}}/' '${list}' | paste -sd, - | sed 's/^/[/; s/$/]/' ;;`,
            `  delete) ${refuse ? 'exit 1' : `grep -qx "$2" '${list}' || exit 1; sed -i "/^$2\$/d" '${list}'`} ;;`,
            'esac'
        ].join('\n'));
        stub('node', `exec '${process.execPath}' "$@"`);
        stub('curl', 'echo \'{"mongo":"connected"}\'');
    };
    const asked = () => fs.readFileSync(calls, 'utf8').trim().split('\n').filter((c) => c !== 'jlist');

    test('takes the old copy off the list, saves the list, and leaves the portal alone', () => {
        pm2(APPS);
        const r = run('stop-staging');
        expect(r.status).toBe(0);
        expect(asked()).toEqual(['delete ten-portal-staging', 'save']);
        expect(fs.readFileSync(list, 'utf8')).toBe('ten-portal-production\n');
        expect(r.stdout).toContain('ten-portal-production');
        expect(r.stdout).not.toContain('ten-portal-staging');
    });

    test('a second time it says there was nothing to stop', () => {
        pm2(['ten-portal-production']);
        const r = run('stop-staging');
        expect(r.status).toBe(0);
        expect(r.stdout).toContain("ten-portal-staging was not on pm2's list.");
        expect(fs.readFileSync(list, 'utf8')).toBe('ten-portal-production\n');
    });

    test('still running afterwards is a failed run, not a green one', () => {
        pm2(APPS, true);
        const r = run('stop-staging');
        expect(r.status).toBe(1);
        expect(r.stderr).toContain('ten-portal-staging is still there.');
    });
});

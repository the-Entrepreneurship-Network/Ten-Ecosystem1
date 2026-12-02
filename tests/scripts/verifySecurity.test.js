'use strict';

/**
 * scripts/verify-security.sh signs in to a real HR account for its HR checks.
 * Those credentials come from the environment and the script has no default
 * for them: a password written into a public repository is a public password.
 * Driven against a stand-in curl that records every request and answers the
 * HR login only for the credentials the test hands the script.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '../../scripts/verify-security.sh');

let tmp;
let bin;

beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-security-'));
    bin = path.join(tmp, 'bin');
    fs.mkdirSync(bin);
    const fake = path.join(tmp, 'fake-curl.js');
    fs.writeFileSync(fake, `
const fs = require('fs');
const args = process.argv.slice(2);
const url = args.find((a) => /^https?:\\/\\//.test(a)) || '';
const at = args.findIndex((a) => ['-d', '--data', '--data-binary', '--data-raw'].includes(a));
const body = at === -1 ? null : (args[at + 1] === '@-' ? fs.readFileSync(0, 'utf8') : args[at + 1]);
fs.appendFileSync(process.env.CURL_LOG, JSON.stringify({ args, url, body }) + '\\n');
if (args.includes('-w')) { process.stdout.write('200'); process.exit(0); }
let ok = false;
try { const j = JSON.parse(body); ok = j.email === process.env.REAL_HR_EMAIL && j.password === process.env.REAL_HR_PASSWORD; } catch (_) {}
process.stdout.write(url.endsWith('/hr-login') && ok ? '{"success":true,"hr":{"role":"hr","level":7}}' : '{"success":false}');
`);
    fs.writeFileSync(path.join(bin, 'curl'), `#!/usr/bin/env bash\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fake)} "$@"\n`, { mode: 0o755 });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const REAL = { REAL_HR_EMAIL: 'hr.check@example.test', REAL_HR_PASSWORD: 'p w"q\\r$x&%s`y' };

function run(env) {
    const log = path.join(tmp, `curl-${Date.now()}-${Math.random()}.jsonl`);
    const r = spawnSync('bash', [SCRIPT], {
        encoding: 'utf8', input: '', timeout: 60000,
        env: { PATH: `${bin}:${process.env.PATH}`, BASE: 'http://verify.test', CURL_LOG: log, ...REAL, ...env }
    });
    const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    // eslint-disable-next-line no-control-regex
    return { out: r.stdout.replace(/\x1b\[[0-9;]*m/g, ''), calls, hrLogins: calls.filter((c) => c.url.endsWith('/hr-login')) };
}

test('without HR credentials in the environment the HR checks are skipped, and no password is tried', () => {
    const r = run({});
    expect(r.out).toMatch(/SKIP\s+HR login, level and session checks\s+set HR_EMAIL and HR_PASSWORD to run them/);
    expect(r.out).toMatch(/Total: \d+ passed, \d+ failed, 1 skipped/);
    // The one HR login left is the negative check that an old backdoor stays shut.
    expect(r.hrLogins).toHaveLength(1);
    expect(r.out).toMatch(/PASS\s+hrdirector \S+ backdoor/);
}, 60000);

test('with them, it signs in with exactly those credentials, sent on stdin rather than the command line', () => {
    const r = run({ HR_EMAIL: REAL.REAL_HR_EMAIL, HR_PASSWORD: REAL.REAL_HR_PASSWORD, HR_LEVEL: '7' });
    expect(r.hrLogins).toHaveLength(2);
    expect(JSON.parse(r.hrLogins[1].body)).toEqual({ email: REAL.REAL_HR_EMAIL, password: REAL.REAL_HR_PASSWORD });
    expect(r.calls.some((c) => c.args.join(' ').includes(REAL.REAL_HR_PASSWORD))).toBe(false);
    expect(r.out).toMatch(/PASS\s+HR login with env credentials/);
    expect(r.out).toMatch(/PASS\s+HR level preserved \(7\)/);
}, 60000);

test('the level check runs only when HR_LEVEL says what to expect', () => {
    const r = run({ HR_EMAIL: REAL.REAL_HR_EMAIL, HR_PASSWORD: REAL.REAL_HR_PASSWORD });
    expect(r.out).toMatch(/PASS\s+HR login with env credentials/);
    expect(r.out).toMatch(/SKIP\s+HR level preserved\s+set HR_LEVEL to check it/);
}, 60000);

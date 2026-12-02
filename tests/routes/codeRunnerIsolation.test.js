'use strict';

/**
 * The code runner starts a program only inside an isolation layer the owner
 * configured, and switches on only once a probe started through that layer
 * has failed to open this server's files and environment.
 *
 * The scrubbed environment (_sandboxEnv) empties only the child's own
 * process.env. A program started as a plain child of the server is the
 * server's own account, with its files and its /proc: it could open the .env
 * and /proc/<server pid>/environ. ENABLE_CODE_RUNNER=true alone switched that
 * on. Now the flag without CODE_RUNNER_SANDBOX, or with one that does not wall
 * the server off, leaves the runner off with the 503 the dashboard already
 * explains (public/student-dashboard.html, checkRunnerAvailability / runCode).
 *
 * Runs the runner section of server.js as it is, lifted out of the file.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const express = require('express');
const request = require('supertest');

const root = path.join(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const section = source.slice(
  source.indexOf('// ----- Local code runner (child_process) -----'),
  source.indexOf('async function evaluateCodeSubmission(')
);
const DB_DIR = path.join(os.tmpdir(), 'ten-code-runner-test-no-db');
const RUN = { code: 'console.log(6 * 7)', language: 'javascript' };

/** The runner section, evaluated with `env`, wired to a fresh app. */
function load(env, { spawn } = {}) {
  const app = express();
  app.use(express.json());
  const logs = [];
  const say = (...a) => logs.push(a.join(' '));
  const realCp = require('child_process');
  const cp = spawn ? { ...realCp, spawn } : realCp;
  const req = (m) => (m === 'child_process' ? cp : require(m));
  const passThrough = () => (q, s, next) => next();
  const student = (q, s, next) => (q.get('x-test-student') ? next() : s.status(401).json({ success: false }));

  const saved = {};
  for (const k of ['ENABLE_CODE_RUNNER', 'CODE_RUNNER_SANDBOX']) { saved[k] = process.env[k]; delete process.env[k]; }
  Object.assign(process.env, env);
  try {
    // eslint-disable-next-line no-new-func
    const out = new Function('app', 'fs', 'path', 'require', 'rateLimit', 'ipKeyGenerator', 'sessionEmployeeId',
      'requireStudentSession', '__dirname', 'DB_DIR', 'console',
      section + '\nreturn { ready: typeof codeRunnerCheck === "undefined" ? Promise.resolve() : codeRunnerCheck, run: runSourceCode };'
    )(app, fs, path, req, passThrough, (ip) => ip, () => '', student, root, DB_DIR, { log: say, warn: say, error: say, info: say });
    return { app, logs, ...out };
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

/** Stands in for a program run inside a jail: prints `stdout`, exits 0. */
function fakeChild(stdout) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = { write() {}, end() {} };
  child.kill = () => {};
  setImmediate(() => { child.stdout.emit('data', Buffer.from(stdout)); child.emit('close', 0); });
  return child;
}

async function answers(r) {
  const status = await request(r.app).get('/api/code-runner/status');
  const anonymous = await request(r.app).post('/code/run').send(RUN);
  const signedIn = await request(r.app).post('/code/run').set('x-test-student', '1').send(RUN);
  return { status: status.body, anonymous: anonymous.status, signedIn: signedIn.status, body: signedIn.body };
}

describe('ENABLE_CODE_RUNNER=true with no isolation layer', () => {
  it('leaves the runner off, answering exactly as when the flag is off', async () => {
    const off = load({});
    const on = load({ ENABLE_CODE_RUNNER: 'true' });
    await on.ready;
    const expected = await answers(off);
    expect(expected.status).toEqual({ success: true, enabled: false });
    expect([expected.anonymous, expected.signedIn]).toEqual([503, 503]);
    expect(await answers(on)).toEqual(expected);
  });

  it('says why in the log', async () => {
    const on = load({ ENABLE_CODE_RUNNER: 'true' });
    await on.ready;
    expect(on.logs.join('\n')).toContain("ENABLE_CODE_RUNNER is 'true' but CODE_RUNNER_SANDBOX is not set");
  });

  it('starts no program at all, whoever calls the runner', async () => {
    const spawn = jest.fn();
    const on = load({ ENABLE_CODE_RUNNER: 'true' }, { spawn });
    const result = await on.run(RUN);
    expect(spawn).not.toHaveBeenCalled();
    expect(result.success).toBe(false);
  });
});

describe('an isolation command that does not isolate', () => {
  it('is caught by the start-up probe, and the runner stays off', async () => {
    // `env` starts the program unchanged: this account, these files, this /proc.
    const on = load({ ENABLE_CODE_RUNNER: 'true', CODE_RUNNER_SANDBOX: 'env' });
    await on.ready;
    const a = await answers(on);
    expect(a.status.enabled).toBe(false);
    expect(a.signedIn).toBe(503);
    expect(on.logs.join('\n')).toMatch(/could open this server's files or environment, or did not run \(open:[1-9]\)/);
  });

  it('or one that cannot start a program at all', async () => {
    const on = load({ ENABLE_CODE_RUNNER: 'true', CODE_RUNNER_SANDBOX: path.join(DB_DIR, 'no-such-jail') + ' --' });
    await on.ready;
    expect((await answers(on)).status.enabled).toBe(false);
    expect(on.logs.join('\n')).toContain('Disabled: a program started through CODE_RUNNER_SANDBOX');
  });
});

describe('an isolation command that passes the probe', () => {
  const calls = [];
  let probe = '';
  const spawn = jest.fn((cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    if (calls.length === 1) probe = fs.readFileSync(args[args.length - 1], 'utf8');
    return fakeChild(calls.length === 1 ? 'open:0\n' : '42\n');
  });
  let on;
  beforeAll(async () => {
    on = load({ ENABLE_CODE_RUNNER: 'true', CODE_RUNNER_SANDBOX: 'jail --bind {dir} {dir} --chdir {dir} --' }, { spawn });
    await on.ready;
  });

  it('switches the runner on, and a signed-in student can run code', async () => {
    const a = await answers(on);
    expect(a.status).toEqual({ success: true, enabled: true });
    expect(a.anonymous).toBe(401);
    expect(a.signedIn).toBe(200);
    expect(a.body.output).toBe('42\n');
    expect(on.logs.join('\n')).toContain('[code-runner] On:');
  });

  it('starts every program through it, with {dir} as that run\'s own directory', () => {
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const { cmd, args, opts } of calls) {
      const dir = opts.cwd;
      expect(dir.startsWith(path.join(os.tmpdir(), 'ten-run-'))).toBe(true);
      expect(cmd).toBe('jail');
      expect(args).toEqual(['--bind', dir, dir, '--chdir', dir, '--', process.execPath, path.join(dir, 'program.js')]);
      expect(opts.shell).toBe(false);
      expect(Object.keys(opts.env).sort()).toEqual(['HOME', 'LANG', 'LC_ALL', 'NODE_OPTIONS', 'PATH', 'TMPDIR', 'USER']);
    }
  });

  it('probes the app directory, the .env, the fallback database and this process\'s environment', () => {
    for (const target of [path.join(root, 'server.js'), path.join(root, '.env'), DB_DIR, `/proc/${process.pid}/environ`]) {
      expect(probe).toContain(JSON.stringify(target).slice(1, -1));
    }
    // A count comes back, never a path or a byte of what was opened.
    expect(probe).toContain("console.log('open:' + open)");
    expect(probe).not.toMatch(/readFileSync|readSync/);
  });
});

'use strict';

/**
 * Jobs holding the production SSH key run only from `main` and through the
 * `production` environment gate. A push to another branch must not reach the
 * production machine.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const wf = (f) => fs.readFileSync(path.join(__dirname, '../../.github/workflows', f), 'utf8');

test('every workflow that uses the production SSH key declares the production environment', () => {
  const dir = path.join(__dirname, '../../.github/workflows');
  for (const f of fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
    const src = wf(f);
    if (src.includes('secrets.EC2_SSH_KEY')) expect([f, /environment: production/.test(src)]).toEqual([f, true]);
  }
});

test('staging deploys by hand from main, not on a push to develop', () => {
  const src = wf('deploy-staging.yml');
  expect(src).not.toMatch(/^\s*push:/m);
  expect(src).toMatch(/workflow_dispatch:/);
  expect(src).toMatch(/if: github\.ref == 'refs\/heads\/main'/);
});

test('server ops run from main only', () => {
  expect(wf('server-ops.yml')).toMatch(/if: github\.ref == 'refs\/heads\/main'\s*\n\s*runs-on: ubuntu-latest\s*\n\s*environment: production/);
});

/*
 * `develop` is July's code, and nothing switches its jobs off: on the live
 * database they mark letters as issued that nobody checked. So the staging
 * deploy starts it only on a database of its own.
 */
describe('Deploy to Staging, by the database its .env names', () => {
  const script = wf('deploy-staging.yml').split('script: |\n')[1];
  const LIVE = 'PORT=5000\nMONGODB_URI=mongodb://127.0.0.1:27017/live\n';

  test.each([
    ['the live one: refused', LIVE, LIVE, false],
    ['the live one, written differently: refused', 'MONGODB_URI="mongodb://127.0.0.1:27017/live" \r\n', LIVE, false],
    ['none: refused', 'PORT=5001\n', LIVE, false],
    ['its own, but the live one cannot be read: refused', 'MONGODB_URI=mongodb://127.0.0.1:27017/staging\n', '', false],
    ['its own: deployed', 'MONGODB_URI=mongodb://127.0.0.1:27017/staging\n', LIVE, true]
  ])('%s', (_, staging, live, deployed) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ten-staging-'));
    try {
      const calls = path.join(tmp, 'calls');
      fs.writeFileSync(calls, '');
      for (const [dir, env] of [['staging', staging], ['live', live]]) {
        fs.mkdirSync(path.join(tmp, dir));
        fs.writeFileSync(path.join(tmp, dir, '.env'), env);
      }
      for (const tool of ['git', 'npm', 'pm2']) fs.writeFileSync(path.join(tmp, tool), `#!/bin/sh\necho "${tool} $1" >> '${calls}'\n`, { mode: 0o755 });
      const r = spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: { PATH: tmp + ':' + process.env.PATH, STAGING_APP_DIR: path.join(tmp, 'staging'), PROD_APP_DIR: path.join(tmp, 'live') }
      });
      expect(fs.readFileSync(calls, 'utf8')).toBe(deployed ? 'git fetch\ngit reset\nnpm ci\npm2 restart\n' : '');
      expect(r.status).toBe(deployed ? 0 : 1);
      expect(r.stdout + r.stderr).not.toContain('mongodb://');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

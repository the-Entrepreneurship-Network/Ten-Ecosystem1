'use strict';

/**
 * Jobs holding the production SSH key run only from `main` and through the
 * `production` environment gate. A push to another branch must not reach the
 * production machine.
 */
const fs = require('fs');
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

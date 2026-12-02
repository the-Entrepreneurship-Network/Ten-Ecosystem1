'use strict';

/**
 * The checks every script that seeds test sign-in accounts makes before it
 * touches a database: seedAdmin.js, seedPhase2.js, seedTalentProfiles.js and
 * seed-dev-student.js.
 *
 * Those scripts exist so a developer has accounts to sign in with. seedAdmin.js
 * used to carry the accounts' passwords in its source, in a public repository,
 * and nothing stopped it — or seedPhase2.js after it, which marks the founder
 * and mentor profiles approved — from running against production, where every
 * one of those accounts would be a working login. HANDOVER said "local
 * development only"; nothing enforced it. Two rules do now:
 *
 *  1. Nothing is seeded where NODE_ENV is production, read from the
 *     environment AND from this checkout's .env: on the server NODE_ENV lives in
 *     .env (and pm2), not in the shell an operator runs a script from. Someone
 *     who really means to seed such a database sets ALLOW_SEED_IN_PRODUCTION=yes
 *     for that one run.
 *  2. Passwords come from the environment only. A missing one stops the run
 *     before anything is written, and none is ever printed.
 *
 * .env is only read here, never loaded into process.env, so a seed still
 * connects to exactly the MONGODB_URI it is given.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const OVERRIDE = 'ALLOW_SEED_IN_PRODUCTION';
const CHECKOUT_ENV = path.join(__dirname, '..', '..', '.env');

/** The .env files the server could be reading: the checkout's, and the one in the working directory. */
function envFiles() {
  return [...new Set([CHECKOUT_ENV, path.resolve(process.cwd(), '.env')])];
}

function readEnvFile(file) {
  try { return dotenv.parse(fs.readFileSync(file)); } catch (_) { return {}; }
}

/** Every value NAME has, in the environment first and then in each .env file. */
function valuesOf(name, { env = process.env, files = envFiles() } = {}) {
  return [env[name], ...files.map((f) => readEnvFile(f)[name])]
    .filter((v) => typeof v === 'string');
}

/** True when any source says NODE_ENV=production. One is enough: on the server, pm2 says so too. */
function isProduction(opts) {
  return valuesOf('NODE_ENV', opts).some((v) => v.trim().toLowerCase() === 'production');
}

/** Throws in production unless ALLOW_SEED_IN_PRODUCTION=yes was set for this run. */
function refuseProduction(script, opts = {}) {
  if (!isProduction(opts)) return;
  const env = opts.env || process.env;
  if (env[OVERRIDE] === 'yes') {
    console.warn(`[${script}] NODE_ENV is production; continuing only because ${OVERRIDE}=yes.`);
    return;
  }
  throw new Error(
    'refusing to run: NODE_ENV is production (in the environment or in .env). ' +
    'This script creates test accounts for local development. ' +
    `To seed this database anyway, run it again with ${OVERRIDE}=yes.`
  );
}

/** { NAME: value } for each variable, or an error naming every one that is missing. Values are never echoed. */
function requirePasswords(names, { env = process.env } = {}) {
  const missing = names.filter((n) => typeof env[n] !== 'string' || env[n].trim() === '');
  if (missing.length) {
    throw new Error(
      `refusing to run: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set. ` +
      'Set each to the password that test account should have; no password is kept in this repository.'
    );
  }
  return Object.fromEntries(names.map((n) => [n, env[n]]));
}

module.exports = { OVERRIDE, envFiles, valuesOf, isProduction, refuseProduction, requirePasswords };

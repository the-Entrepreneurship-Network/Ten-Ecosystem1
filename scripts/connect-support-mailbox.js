#!/usr/bin/env node
'use strict';

/**
 * Connect the complaints@ mailbox to the help desk. Run once, on the server:
 *
 *   node scripts/connect-support-mailbox.js
 *
 * Needs SUPPORT_GMAIL_CLIENT_ID and SUPPORT_GMAIL_CLIENT_SECRET in .env: a
 * "Desktop app" OAuth client from a Google Cloud project that has the Gmail API
 * switched on and its consent screen set to Internal. (External would work for
 * seven days and then stop: Google expires those tokens while an app is "in
 * testing".)
 *
 * It prints a link. Open it, sign in as complaints@ and press Allow. Google then
 * sends the browser to an address on 127.0.0.1 that does not load. That is
 * expected: copy that address from the address bar and paste it here.
 *
 * The result goes into .env as SUPPORT_GMAIL_REFRESH_TOKEN. It is never printed.
 */
require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');
const querystring = require('querystring');
const readline = require('readline');
const { COMPLAINTS_EMAIL } = require('../utils/mailer');

const ENV_FILE = path.join(process.cwd(), '.env');
const REDIRECT = 'http://127.0.0.1:8765/';
const SCOPE = 'https://www.googleapis.com/auth/gmail.modify';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function call(options, body) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { text += c; });
            res.on('end', () => {
                let json = {};
                try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
                if (res.statusCode >= 200 && res.statusCode < 300) return resolve(json);
                reject(new Error(`${res.statusCode} ${json.error_description || (json.error && (json.error.message || json.error)) || text.slice(0, 160)}`));
            });
        });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

function ask(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer); }));
}

/** Replace or add one KEY=value line, leaving the rest of .env exactly as it was. */
function saveToEnv(key, value) {
    const text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
    const lines = text.split('\n').filter((l) => !l.startsWith(key + '='));
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.push(key + '=' + value, '');
    fs.writeFileSync(ENV_FILE, lines.join('\n'), { mode: 0o600 });
}

/** The code in the link Google sent the browser to. Anything else throws what to do instead. */
function codeFrom(pasted, state) {
    let params = new URLSearchParams();
    try { params = new URL(pasted, REDIRECT).searchParams; } catch (_) { /* not a link at all */ }
    if (params.get('error')) throw new Error(`Google said "${params.get('error')}". Open the link above again and press Allow.`);
    if (!params.get('code')) {
        throw new Error('That is not the link. Open the link above, press Allow, then copy the address bar of the page ' +
            `that does not load. It starts with ${REDIRECT}`);
    }
    if (params.get('state') && params.get('state') !== state) throw new Error('That link is from an earlier try. Open the link above again.');
    return params.get('code');
}

/**
 * The sign-in both connect scripts share (connect-search-console.js is the
 * other): prints the link for `account`, takes the pasted address, and returns
 * Google's tokens for `scope`, or null when .env has no client yet. `client`
 * is the .env prefix of the Google client to sign in with.
 */
async function authorize(scope, account = COMPLAINTS_EMAIL, client = 'SUPPORT_GMAIL') {
    const clientId = String(process.env[client + '_CLIENT_ID'] || '').trim();
    const secret = String(process.env[client + '_CLIENT_SECRET'] || '').trim();
    if (!clientId || !secret) {
        console.log('\nAdd these two lines to .env first (from Google Cloud → Clients → your Desktop client):\n');
        console.log(`  ${client}_CLIENT_ID=...`);
        console.log(`  ${client}_CLIENT_SECRET=...\n`);
        return null;
    }

    const verifier = b64url(crypto.randomBytes(48));
    const state = crypto.randomBytes(12).toString('hex');
    const link = 'https://accounts.google.com/o/oauth2/v2/auth?' + querystring.stringify({
        client_id: clientId,
        redirect_uri: REDIRECT,
        response_type: 'code',
        scope,
        access_type: 'offline',
        prompt: 'consent',
        login_hint: account,
        state,
        code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()),
        code_challenge_method: 'S256'
    });

    console.log('\n1. Open this link in your browser:\n\n' + link + '\n');
    console.log(`2. Sign in as ${account} and press Allow.`);
    console.log('3. The browser then shows "This site can\'t be reached". That is expected.');
    console.log(`   Copy the whole link from the address bar. It starts with ${REDIRECT}\n`);

    // A wrong paste asks again: the link above stays valid, so nothing has to start over.
    let code = '';
    while (!code) {
        try {
            code = codeFrom(String(await ask('4. Paste that link here (not the email address) and press Enter: ')).trim(), state);
        } catch (err) {
            console.log('\n   ' + err.message + '\n');
        }
    }

    const form = querystring.stringify({
        code, client_id: clientId, client_secret: secret, redirect_uri: REDIRECT,
        grant_type: 'authorization_code', code_verifier: verifier
    });
    const tokens = await call({
        host: 'oauth2.googleapis.com', path: '/token', method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(form) }
    }, form);
    if (!tokens.refresh_token) throw new Error('Google sent no long-term permission. Run this again; the link asks for it.');
    return tokens;
}

async function main() {
    const tokens = await authorize(SCOPE);
    if (!tokens) {
        process.exitCode = 1;
        return;
    }

    const profile = await call({
        host: 'gmail.googleapis.com', path: '/gmail/v1/users/me/profile', method: 'GET',
        headers: { Authorization: 'Bearer ' + tokens.access_token }
    });
    saveToEnv('SUPPORT_GMAIL_REFRESH_TOKEN', tokens.refresh_token);

    console.log(`\n✓ Connected to ${profile.emailAddress}. The permission is saved in .env (not shown).`);
    if (String(profile.emailAddress).toLowerCase() !== COMPLAINTS_EMAIL) {
        console.log(`  Note: that is not ${COMPLAINTS_EMAIL}. If you signed in with the wrong account, run this again.`);
    }
    console.log('\nNow restart the portal so it picks this up:');
    console.log('  pm2 restart ecosystem.config.js --only ten-portal-production --update-env\n');
}

if (require.main === module) {
    main().catch((err) => {
        console.error('\n✗ ' + err.message + '\n');
        process.exitCode = 1;
    });
}

module.exports = { codeFrom, authorize, call, saveToEnv };

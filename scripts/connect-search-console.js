#!/usr/bin/env node
'use strict';

/**
 * Let the portal read Search Console for the SEO agent. Run once, on the server:
 *
 *   node scripts/connect-search-console.js
 *
 * It signs in with its own Google client, SEARCH_CONSOLE_CLIENT_ID and
 * _SECRET in .env: a "Desktop app" client in growth@'s Cloud project, with the
 * "Google Search Console API" switched on and the consent screen set to
 * Internal (External "in testing" would stop working after seven days). So the
 * account must be an @entrepreneurshipnetwork.net one: growth@, added first as
 * a user on the Search Console property (Settings → Users and permissions →
 * Add user → Restricted). The property itself belongs to a personal Gmail
 * account. The help desk keeps its own client, in another project.
 *
 * The same steps as the mailbox: open the link, press Allow, paste back the
 * address of the page that does not load. The result goes into .env as
 * SEARCH_CONSOLE_REFRESH_TOKEN. It is never printed.
 */
require('dotenv').config();
const { authorize, call, saveToEnv } = require('./connect-support-mailbox');
const { SITE_URL } = require('../services/seoSnapshot');

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
// The account added to the Search Console property for the portal to read with.
const ACCOUNT = 'growth@entrepreneurshipnetwork.net';

async function main() {
    const tokens = await authorize(SCOPE, ACCOUNT, 'SEARCH_CONSOLE');
    if (!tokens) {
        process.exitCode = 1;
        return;
    }

    const sites = await call({
        host: 'searchconsole.googleapis.com', path: '/webmasters/v3/sites', method: 'GET',
        headers: { Authorization: 'Bearer ' + tokens.access_token }
    });
    if (!(sites.siteEntry || []).some((s) => s.siteUrl === SITE_URL)) {
        console.log(`\n✗ This account cannot see ${SITE_URL} in Search Console, so nothing was saved.`);
        console.log('  Add the account you sign in with to Search Console: Settings → Users and permissions →');
        console.log(`  Add user → ${ACCOUNT}, permission Restricted. Then run this again and sign in as ${ACCOUNT}.\n`);
        process.exitCode = 1;
        return;
    }
    saveToEnv('SEARCH_CONSOLE_REFRESH_TOKEN', tokens.refresh_token);

    console.log(`\n✓ Connected to Search Console for ${SITE_URL}. The permission is saved in .env (not shown).`);
    console.log('\nNow restart the portal so it picks this up:');
    console.log('  pm2 restart ecosystem.config.js --only ten-portal-production --update-env');
    console.log('The first week of numbers is collected about two minutes after the restart.\n');
}

if (require.main === module) {
    main().catch((err) => {
        console.error('\n✗ ' + err.message + '\n');
        process.exitCode = 1;
    });
}

module.exports = { SCOPE, ACCOUNT };

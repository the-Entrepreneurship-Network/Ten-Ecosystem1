'use strict';

/**
 * scripts/setup-production-env.sh rebuilds .env on the production server. Its
 * first run there dropped every setting it did not write itself (the Claude
 * key, email, phone notifications...) and saved a pasted block as the admin
 * username. Run end to end in a scratch app directory: server.js and
 * package.json are all it looks for; node_modules and config come from the repo.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dotenv = require('dotenv');

const REPO = path.join(__dirname, '../..');
let app;

beforeEach(() => {
    app = fs.mkdtempSync(path.join(os.tmpdir(), 'ten-setup-env-'));
    fs.mkdirSync(path.join(app, 'scripts'));
    fs.copyFileSync(path.join(REPO, 'scripts/setup-production-env.sh'), path.join(app, 'scripts/setup-production-env.sh'));
    fs.writeFileSync(path.join(app, 'server.js'), '');
    fs.writeFileSync(path.join(app, 'package.json'), '{}');
    fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(app, 'node_modules'));
    fs.symlinkSync(path.join(REPO, 'config'), path.join(app, 'config'));
});
afterEach(() => fs.rmSync(app, { recursive: true, force: true }));

test('keeps every setting it does not manage, and refuses a pasted block as the username', () => {
    fs.writeFileSync(path.join(app, '.env'), [
        '# the old file',
        'MONGODB_URI=mongodb://localhost:27017/ten_test',
        'SESSION_SECRET=old-session-secret',
        'ANTHROPIC_API_KEY=sk-ant-first',
        'VAPID_PUBLIC_KEY=BPublicKey',
        'EMAIL_PASS="mail-secret # with hash"',
        'ADMIN_PASSWORD=TEN@Admin2024',
        'ANTHROPIC_API_KEY=sk-ant-last',
        ''
    ].join('\n'));

    // What reached the username prompt on the server: three pasted commands
    // joined by carriage returns. Then the real answers.
    const pasted = 'ls -la credentials-to-distribute.txt   # check it exists\rpm2 restart ecosystem.config.js --update-env\rcat x';
    const r = spawnSync('bash', ['scripts/setup-production-env.sh'], {
        cwd: app, encoding: 'utf8', timeout: 110000,
        input: [pasted, 'tenadmin2026', 'a-long-admin-password', 'a-long-admin-password', ''].join('\n')
    });
    expect(r.stderr).not.toMatch(/ERROR/);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Use 3-64 letters');

    const text = fs.readFileSync(path.join(app, '.env'), 'utf8');
    const env = dotenv.parse(text);
    expect(env.ADMIN_USERNAME).toBe('tenadmin2026');
    expect(env.ANTHROPIC_API_KEY).toBe('sk-ant-last');
    expect(env.VAPID_PUBLIC_KEY).toBe('BPublicKey');
    expect(env.EMAIL_PASS).toBe("mail-secret # with hash");
    expect(env.ADMIN_PASSWORD).toBeUndefined();
    expect(text.match(/^(SESSION_SECRET|MONGODB_URI)=/mg)).toHaveLength(2);
    expect(env.SESSION_SECRET).toMatch(/^[0-9a-f]{64}$/);
    expect(r.stdout + r.stderr).not.toMatch(/sk-ant|BPublicKey|mail-secret|TEN@Admin2024/);
}, 120000);

'use strict';

/**
 * Closing a domain to new sign-ups must not take it off the screens of the
 * people who look after its interns. /api/public-config sends both lists from
 * config/domains.js: `domains`, open to new sign-ups (the public forms), and
 * `activeDomains`, every domain interns are in (staff and founders).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { SELECTABLE_DOMAIN_NAMES, ACTIVE_DOMAIN_NAMES } = require('../../config/domains');

const read = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const server = read('server.js');

test('the public config sends the open domains and every domain interns are in', () => {
    const at = server.indexOf('app.get("/api/public-config"');
    const route = server.slice(at, server.indexOf('\n});', at));
    expect(route).toContain('domains: SELECTABLE_DOMAIN_NAMES,');
    expect(route).toContain('activeDomains: ACTIVE_DOMAIN_NAMES,');
    expect(SELECTABLE_DOMAIN_NAMES).toHaveLength(4);
    expect(ACTIVE_DOMAIN_NAMES).toHaveLength(15);
});

test.each([
    ['public/ten-admin.html', 'cfg.activeDomains || cfg.domains'],
    ['public/hr-portal.html', 'd.activeDomains||d.domains'],
    ['public/founder-os.html', 'dd.activeDomains || dd.domains']
])('%s lists every domain interns are in', (file, uses) => {
    expect(read(file)).toContain(uses);
});

test('Founder OS reads the domains from the public config, not the public domains page', () => {
    const page = read('public/founder-os.html');
    expect(page).toContain("fetch('/api/public-config'");
    expect(page).not.toContain("fetch('/api/public/domains'");
});

test('a Founder OS job keeps its domain on edit, even one the list no longer has', () => {
    const page = read('public/founder-os.html');
    const start = page.indexOf('function domainOptions(current){');
    const fn = page.slice(start, page.indexOf('\n}\n', start) + 2);
    const ctx = { DOMAINS: ['Data Science', 'Software Engineering'], esc: (s) => String(s) };
    vm.runInNewContext(fn + '; this.out = [domainOptions("Vibe Coding"), domainOptions("Data Science"), domainOptions("")];', ctx);
    const [legacy, listed, none] = ctx.out;
    expect(legacy).toContain('<option selected>Vibe Coding</option>');
    expect(listed).toContain('<option selected>Data Science</option>');
    expect(listed.match(/<option/g)).toHaveLength(3);
    expect(none).not.toContain('selected');
});

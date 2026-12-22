'use strict';

/**
 * New students and coordinators sign up only in the domains open to new
 * sign-ups (config/domains.js): Artificial Intelligence, Data Science, Cyber
 * Security and Software Engineering. The forms offer no other, and the server
 * refuses one sent by hand, since a request built without the form never sees
 * its cards. The interns already in a closed domain keep it; nobody new joins.
 */
const fs = require('fs');
const path = require('path');
const { registerUser } = require('../../controllers/registerHubController');

const signUp = async (domains) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await registerUser({
        body: { fullName: 'Test Person', email: 'person@mail.test', password: 'long-enough-1', role: 'student', roleSpecificData: { domains } },
        headers: {}, session: {}
    }, res);
    return res;
};

describe('a student signing up', () => {
    it.each(['Python Development', 'MERN Stack Development', 'Finance', 'HR Management'])('is refused %p, which takes no new interns', async (domain) => {
        const res = await signUp(domain);
        expect(res.code).toBe(400);
        expect(res.body.errors.domains).toBe(`${domain} is not open to new sign-ups. Please pick from Artificial Intelligence, Data Science, Cyber Security, Software Engineering.`);
    });

    it('is told about both, when both domains picked are closed', async () => {
        const res = await signUp('Web Development,Java Development');
        expect(res.body.errors.domains).toMatch(/^Web Development and Java Development are not open to new sign-ups\./);
    });

    it.each(['Software Engineering', 'artificial intelligence', 'Data Science,Cyber Security'])('may pick %p', async (domains) => {
        // The rest of this form is empty, so it is still refused: just not for its domain.
        const res = await signUp(domains);
        expect(res.code).toBe(400);
        expect(res.body.errors.domains).toBeUndefined();
    });
});

describe('a coordinator applying', () => {
    // The route lives inline in server.js, so this reads the source, like the other server.js route tests.
    const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
    const start = server.indexOf('app.post("/api/v2/coordinator/register"');
    const route = server.slice(start, server.indexOf('\napp.', start + 10));

    it('is refused any domain not open to new sign-ups, before anything is looked up or saved', () => {
        const check = route.indexOf('if (!SELECTABLE_DOMAIN_NAMES.includes(domain))');
        expect(route).toContain('const domain = normalizeDomain(req.body.domain);');
        expect(check).toBeGreaterThan(-1);
        expect(check).toBeLessThan(route.indexOf('Coordinator.findOne'));
        expect(check).toBeLessThan(route.indexOf('new Coordinator({'));
    });

    it('stores the domain as the config names it', () => {
        expect(route).not.toMatch(/const \{[^}]*\bdomain\b[^}]*\} = req\.body/);
        const created = route.slice(route.indexOf('new Coordinator({'));
        expect(created).toMatch(/^\s*domain,$/m);
    });
});

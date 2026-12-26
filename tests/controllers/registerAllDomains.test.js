'use strict';

/**
 * New students and coordinators can sign up in any of the 15 domains again
 * (config/domains.js). The four-domain cut of 22 December 2026 (#488–#490)
 * was reversed four days later. This keeps the server, the two sign-up forms
 * and the config in step, so a domain cannot quietly close to newcomers again
 * with nobody deciding it.
 */
const fs = require('fs');
const path = require('path');
const { SELECTABLE_DOMAIN_NAMES } = require('../../config/domains');
const { registerUser } = require('../../controllers/registerHubController');

const signUp = async (domains) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await registerUser({
        body: { fullName: 'Test Person', email: 'person@mail.test', password: 'long-enough-1', role: 'student', roleSpecificData: { domains } },
        headers: {}, session: {}
    }, res);
    return res;
};

// The domain names a form's cards pass to their click handler, e.g. selectDomainCard('Finance').
const cardsOn = (page, handler) => {
    const html = fs.readFileSync(path.join(__dirname, '../../public', page), 'utf8');
    return [...new Set([...html.matchAll(new RegExp(`${handler}\\('([^']+)'\\)`, 'g'))].map((m) => m[1]))].sort();
};

test('all 15 domains take new sign-ups', () => {
    expect(SELECTABLE_DOMAIN_NAMES).toHaveLength(15);
});

describe('a student signing up', () => {
    it.each(SELECTABLE_DOMAIN_NAMES)('may pick %s', async (domain) => {
        // The rest of this form is empty, so it is still refused: just not for its domain.
        const res = await signUp(domain);
        expect(res.code).toBe(400);
        expect(res.body.errors.domains).toBeUndefined();
    });

    it('may pick two of the eleven that had closed', async () => {
        const res = await signUp('Web Development,Finance');
        expect(res.body.errors.domains).toBeUndefined();
    });

    it('is still refused a domain that does not exist', async () => {
        const res = await signUp('Basket Weaving');
        expect(res.code).toBe(400);
        expect(res.body.errors.domains).toMatch(/^We do not recognise: Basket Weaving\./);
    });
});

describe('the sign-up forms', () => {
    it('the student form offers every domain that takes new sign-ups, and no other', () => {
        expect(cardsOn('register.html', 'selectDomainCard')).toEqual([...SELECTABLE_DOMAIN_NAMES].sort());
    });

    it('the coordinator form offers every domain that takes new sign-ups, and no other', () => {
        expect(cardsOn('coordinator-register.html', 'selectOnboardingDomain')).toEqual([...SELECTABLE_DOMAIN_NAMES].sort());
    });
});

'use strict';

/**
 * The welcome popup's goal must follow the student's own domain.
 *
 * Reported: a student who registered for a technical domain was shown
 * "Goal: Support HR & Operations!" on the first dashboard screen. The popup
 * treated every domain that was not web or software as HR.
 */

const fs = require('fs');
const path = require('path');
const { DOMAIN_NAMES } = require('../../config/domains');

const PAGE = fs.readFileSync(path.join(__dirname, '../../public/student-dashboard.html'), 'utf8');
const src = (() => {
    const start = PAGE.indexOf('function welcomeRecommendation(');
    expect(start).toBeGreaterThan(-1);
    return PAGE.slice(start, PAGE.indexOf('\n}\n', start) + 2);
})();
// eslint-disable-next-line no-new-func
const welcomeRecommendation = new Function(src + '\nreturn welcomeRecommendation;')();

const HR_DOMAINS = ['HR', 'HR Management'];

describe('welcome popup goal', () => {
    it.each(DOMAIN_NAMES.filter((d) => !HR_DOMAINS.includes(d)))('%s is not told it joined HR', (domain) => {
        const rec = welcomeRecommendation(domain);
        expect(rec.title).not.toMatch(/HR/);
        expect(rec.title).toContain(domain);
    });

    it.each(HR_DOMAINS)('%s gets the HR goal', (domain) => {
        expect(welcomeRecommendation(domain).title).toMatch(/HR & Operations/);
    });

    it('a missing domain is not shown as HR', () => {
        expect(welcomeRecommendation('').title).not.toMatch(/HR/);
        expect(welcomeRecommendation(undefined).title).not.toMatch(/HR/);
    });

    it('the popup uses it', () => {
        const start = PAGE.indexOf('function showWelcomeModalIfNeeded(');
        const body = PAGE.slice(start, PAGE.indexOf('\n}\n', start));
        expect(body).toContain('welcomeRecommendation(stu.domain)');
        expect(body).not.toContain('Support HR');
    });
});

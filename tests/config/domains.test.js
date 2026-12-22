'use strict';

const fs = require('fs');
const path = require('path');
const {
  DOMAINS,
  DOMAIN_NAMES,
  SELECTABLE_DOMAIN_NAMES,
  ACTIVE_DOMAIN_NAMES,
  normalizeDomain,
  isValidDomain,
  getDomainShortCode
} = require('../../config/domains');

// Open to new students and coordinators since December 2026.
const OPEN_DOMAINS = ['Artificial Intelligence', 'Data Science', 'Cyber Security', 'Software Engineering'];

// Closed to new sign-ups; the interns already in them carry on.
const CLOSED_DOMAINS = [
  'DevOps with AWS', 'Python Development', 'Java Development', 'Web Development',
  'MERN Stack Development', 'Flutter Development', 'Business Development', 'HR',
  'Space Intern', 'Venture Capital', 'Finance'
];

// Domains held by existing students, from the old validator list.
const LEGACY_DOMAINS = ['HR Management', 'Vibe Coding', 'Space Research', 'Business Analyst'];

/** The domain cards a public form offers, in order: the names its card handler is called with. */
const cardsOn = (file, handler) => [...fs.readFileSync(path.join(__dirname, '..', '..', 'public', file), 'utf8')
  .matchAll(new RegExp(handler + "\\('([^']+)'\\)", 'g'))].map((m) => m[1]);

describe('config/domains', () => {
  it('offers new sign-ups exactly the four open domains', () => {
    expect(SELECTABLE_DOMAIN_NAMES).toEqual(OPEN_DOMAINS);
  });

  // The forms are written by hand; the server refuses any other domain from a new sign-up.
  it('the student form offers exactly the open domains', () => {
    expect(cardsOn('register.html', 'selectDomainCard')).toEqual(SELECTABLE_DOMAIN_NAMES);
  });

  it('the coordinator form offers exactly the open domains', () => {
    expect(cardsOn('coordinator-register.html', 'selectOnboardingDomain')).toEqual(SELECTABLE_DOMAIN_NAMES);
  });

  // Existing students must not become invalid.
  it.each([...CLOSED_DOMAINS, ...LEGACY_DOMAINS])('still accepts %p, which existing interns hold, but offers it to nobody new', (domain) => {
    expect(isValidDomain(domain)).toBe(true);
    expect(SELECTABLE_DOMAIN_NAMES).not.toContain(domain);
  });

  it('staff screens list every domain interns are in: the open and the closed, not the older spellings', () => {
    expect([...ACTIVE_DOMAIN_NAMES].sort()).toEqual([...OPEN_DOMAINS, ...CLOSED_DOMAINS].sort());
  });

  it('a closed technology domain points its old page at Software Engineering; the others at none', () => {
    expect(DOMAINS.filter((d) => d.nearest).map((d) => d.name)).toEqual(CLOSED_DOMAINS.slice(0, 6));
    for (const d of DOMAINS.filter((x) => x.nearest)) expect(d.nearest).toBe('Software Engineering');
    for (const d of DOMAINS.filter((x) => x.nearest)) expect(d.closed).toBe(true);
  });

  describe('normalizeDomain', () => {
    it('is case- and whitespace-insensitive', () => {
      expect(normalizeDomain('  web development ')).toBe('Web Development');
      expect(normalizeDomain('CYBER SECURITY')).toBe('Cyber Security');
    });
    it.each([null, undefined, '', '   ', 'Underwater Basket Weaving', 42, {}])(
      'returns null for %p',
      (value) => { expect(normalizeDomain(value)).toBeNull(); }
    );
  });

  describe('getDomainShortCode', () => {
    it('returns the employee-ID prefix', () => {
      expect(getDomainShortCode('Web Development')).toBe('WEB');
      expect(getDomainShortCode('MERN Stack Development')).toBe('MERN');
    });

    // TEN/SPACE/1005 used to be ambiguous — two domains shared the prefix.
    it('gives Space Intern and Space Research distinct prefixes', () => {
      expect(getDomainShortCode('Space Intern')).not.toBe(getDomainShortCode('Space Research'));
    });

    it('every domain has a prefix, and no two domains collide', () => {
      const codes = DOMAIN_NAMES.map(getDomainShortCode);
      expect(codes.every(Boolean)).toBe(true);
      expect(new Set(codes).size).toBe(codes.length);
    });

    // An arbitrary request body used to become part of the employee ID via
    // `domain.toUpperCase()`.
    it('falls back to GEN rather than echoing unknown input', () => {
      expect(getDomainShortCode('../../etc/passwd')).toBe('GEN');
      expect(getDomainShortCode(null)).toBe('GEN');
    });
  });

  it('has no duplicate domain names', () => {
    expect(new Set(DOMAIN_NAMES).size).toBe(DOMAIN_NAMES.length);
  });
});

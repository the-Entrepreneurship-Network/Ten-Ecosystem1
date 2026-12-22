'use strict';

/**
 * The single list of internship domains.
 *
 * Three lists used to exist and none of them agreed:
 *
 *   - DOMAINS_ENUM in middleware/validationSchemas.js (the validator)
 *   - the domain cards in public/register.html (what a student can pick)
 *   - domainShortCodes in server.js and a second copy in
 *     controllers/registerHubController.js (employee-ID prefixes)
 *
 * The register form offered "Business Development", "Space Intern" and
 * "Finance", none of which were in the validator — so switching the validator
 * on would have rejected valid choices. Meanwhile the validator listed
 * "HR Management", "Vibe Coding", "Space Research" and "Business Analyst",
 * which the form never offered but existing students are enrolled in.
 *
 * This file is the union, so enabling validation cannot lock anybody out.
 * `selectable: false` marks a domain that existing students hold but which is
 * no longer offered to new registrations.
 *
 * `closed: true` marks a domain closed to new sign-ups (December 2026: only
 * the four selectable domains take new students and coordinators). Interns
 * already in it carry on as before: tasks, groups, coordinator, attendance,
 * certificate and employee ID. Staff screens and Learn still list it, unlike
 * the older spellings below. `nearest` is the open domain its old public page
 * now sends visitors to; without one they go to /domains.
 */

const DOMAINS = [
  { name: 'DevOps with AWS',         shortCode: 'DEVOPS',  selectable: false, closed: true, nearest: 'Software Engineering' },
  { name: 'Python Development',      shortCode: 'PY',      selectable: false, closed: true, nearest: 'Software Engineering' },
  { name: 'Java Development',        shortCode: 'JAVA',    selectable: false, closed: true, nearest: 'Software Engineering' },
  { name: 'Web Development',         shortCode: 'WEB',     selectable: false, closed: true, nearest: 'Software Engineering' },
  { name: 'MERN Stack Development',  shortCode: 'MERN',    selectable: false, closed: true, nearest: 'Software Engineering' },
  { name: 'Artificial Intelligence', shortCode: 'AI',      selectable: true },
  { name: 'Data Science',            shortCode: 'DS',      selectable: true },
  { name: 'Cyber Security',          shortCode: 'CYBER',   selectable: true },
  { name: 'Software Engineering',    shortCode: 'SDE',     selectable: true },
  { name: 'Flutter Development',     shortCode: 'FLUTTER', selectable: false, closed: true, nearest: 'Software Engineering' },
  { name: 'Business Development',    shortCode: 'BD',      selectable: false, closed: true },
  { name: 'HR',                      shortCode: 'HR',      selectable: false, closed: true },
  { name: 'Space Intern',            shortCode: 'SPACE',   selectable: false, closed: true },
  { name: 'Venture Capital',         shortCode: 'VC',      selectable: false, closed: true },
  { name: 'Finance',                 shortCode: 'FIN',     selectable: false, closed: true },

  // Held by existing students; not offered on the registration form.
  { name: 'HR Management',           shortCode: 'HRMGMT',  selectable: false },
  { name: 'Vibe Coding',             shortCode: 'VIBE',    selectable: false },
  { name: 'Space Research',          shortCode: 'SPACERES', selectable: false },
  { name: 'Business Analyst',        shortCode: 'BA',      selectable: false }
];

/** Every valid domain name — what the validator accepts. */
const DOMAIN_NAMES = DOMAINS.map((d) => d.name);

/** Only the domains a new student or coordinator may choose. */
const SELECTABLE_DOMAIN_NAMES = DOMAINS.filter((d) => d.selectable).map((d) => d.name);

/** Every domain interns are working in: the open ones and those closed to new sign-ups. Staff screens list these. */
const ACTIVE_DOMAIN_NAMES = DOMAINS.filter((d) => d.selectable || d.closed).map((d) => d.name);

/** name → employee-ID prefix. */
const DOMAIN_SHORT_CODES = DOMAINS.reduce((acc, d) => {
  acc[d.name] = d.shortCode;
  return acc;
}, {});

const _BY_LOWER_NAME = DOMAINS.reduce((acc, d) => {
  acc[d.name.toLowerCase()] = d;
  return acc;
}, {});

/**
 * Resolve a domain name case-insensitively, tolerating extra whitespace.
 * @returns {string|null} the canonical name, or null if unrecognised
 */
function normalizeDomain(value) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  if (!key) return null;
  const found = _BY_LOWER_NAME[key];
  return found ? found.name : null;
}

function isValidDomain(value) {
  return normalizeDomain(value) !== null;
}

/**
 * Employee-ID prefix for a domain.
 *
 * NOTE: "Space Research" and "Space Intern" both used to map to "SPACE",
 * making TEN/SPACE/1005 ambiguous. Space Research is now SPACERES.
 * Unknown domains fall back to "GEN" rather than an uppercased free-text value,
 * which previously let an arbitrary request body become part of an employee ID.
 */
function getDomainShortCode(domain) {
  const canonical = normalizeDomain(domain);
  return canonical ? DOMAIN_SHORT_CODES[canonical] : 'GEN';
}

module.exports = {
  DOMAINS,
  DOMAIN_NAMES,
  SELECTABLE_DOMAIN_NAMES,
  ACTIVE_DOMAIN_NAMES,
  DOMAIN_SHORT_CODES,
  normalizeDomain,
  isValidDomain,
  getDomainShortCode
};

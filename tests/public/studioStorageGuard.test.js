'use strict';

/**
 * The Resume and Job portals open with the signed-in student's own work only.
 *
 * Their saved work (the agent's memory of the resume, name, e-mail and phone,
 * past conversations, the resume or job handed between the two portals, the
 * old tracker rows) sits in localStorage, which belongs to the browser. On a
 * shared machine the next student to sign in opened the portal onto the
 * previous student's work. public/js/studio-storage.js runs before the portal
 * and removes work saved under any account other than the one the studio gate
 * says is signed in.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '../..');
const SCRIPT = fs.readFileSync(path.join(root, 'public/js/studio-storage.js'), 'utf8');

const KEYS = ['ten_resume_agent_session', 'ten_resume_agent_archives', 'ten_handoff_resume', 'ten_handoff_job', 'ten_job_tracker'];
const A = 'tagForStudentA00000000';
const B = 'tagForStudentB00000000';

function fakeStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

/* Runs the script as the browser would, on a portal page with this cookie. */
function openPortal(storage, cookie) {
  const window = { localStorage: storage };
  vm.runInNewContext(SCRIPT, { window, document: { cookie: cookie || '' } });
  return storage.map;
}

const workOf = (tag) => ({
  ten_studio_owner: tag,
  ten_resume_agent_session: JSON.stringify({ owner: tag, resumeText: 'Previous Student\nprev@example.test', details: { name: 'Previous Student' } }),
  ten_resume_agent_archives: JSON.stringify([{ title: 'My resume', at: 1, msgs: [{ role: 'user', text: 'hi' }], session: { owner: tag, resumeText: 'x' } }]),
  ten_handoff_resume: 'Previous Student resume text',
  ten_handoff_job: JSON.stringify({ title: 'Backend Developer', url: 'https://jobs.example.test/1' }),
  ten_job_tracker: JSON.stringify([{ url: 'https://jobs.example.test/1', company: 'Example', status: 'applied' }]),
});

describe('opening a portal as somebody else', () => {
  it('removes the previous student\'s work before the portal reads it', () => {
    const left = openPortal(fakeStorage(workOf(A)), `theme=dark; ten_studio_owner=${B}`);
    KEYS.forEach((k) => expect(left.has(k)).toBe(false));
    expect(left.get('ten_studio_owner')).toBe(B);
  });

  it('removes work saved before it named an owner, which cannot be attributed', () => {
    const legacy = workOf(A);
    delete legacy.ten_studio_owner;
    legacy.ten_resume_agent_session = JSON.stringify({ resumeText: 'Previous Student' });
    const left = openPortal(fakeStorage(legacy), `ten_studio_owner=${A}`);
    KEYS.forEach((k) => expect(left.has(k)).toBe(false));
    expect(left.get('ten_studio_owner')).toBe(A);
  });

  it('removes it when the page does not say who is signed in', () => {
    const left = openPortal(fakeStorage(workOf(A)), '');
    KEYS.forEach((k) => expect(left.has(k)).toBe(false));
    expect(left.has('ten_studio_owner')).toBe(false);
  });

  /* A tab the previous student left open can write after the mark moved on. */
  it('removes a session or a past conversation that names another owner', () => {
    const session = { ...workOf(B), ten_resume_agent_session: JSON.stringify({ owner: A, resumeText: 'Previous Student' }) };
    expect(openPortal(fakeStorage(session), `ten_studio_owner=${B}`).has('ten_resume_agent_session')).toBe(false);

    const archived = { ...workOf(B), ten_resume_agent_archives: JSON.stringify([{ title: 't', msgs: [], session: { owner: A } }]) };
    expect(openPortal(fakeStorage(archived), `ten_studio_owner=${B}`).has('ten_resume_agent_archives')).toBe(false);
  });

  it('removes unreadable saved work rather than guessing whose it is', () => {
    const broken = { ...workOf(A), ten_resume_agent_session: '{not json' };
    const left = openPortal(fakeStorage(broken), `ten_studio_owner=${A}`);
    KEYS.forEach((k) => expect(left.has(k)).toBe(false));
  });
});

describe('opening a portal as the same student', () => {
  it('keeps their work exactly as it was', () => {
    const mine = workOf(A);
    const left = openPortal(fakeStorage(mine), `other=1; ten_studio_owner=${A}`);
    Object.entries(mine).forEach(([k, v]) => expect(left.get(k)).toBe(v));
  });

  it('leaves everything that is not portal work alone', () => {
    const left = openPortal(fakeStorage({ ...workOf(A), 'ten-theme': 'dark', student: '{"name":"x"}' }), `ten_studio_owner=${B}`);
    expect(left.get('ten-theme')).toBe('dark');
    expect(left.get('student')).toBe('{"name":"x"}');
  });

  it('does not break the page when storage is blocked', () => {
    const window = {};
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
    expect(() => vm.runInNewContext(SCRIPT, { window, document: { cookie: `ten_studio_owner=${A}` } })).not.toThrow();
  });
});

describe('both portals run it before they read their storage', () => {
  const TAG = /<script\s+src="\/js\/studio-storage\.js"><\/script>/;

  it.each(['public/resume-portal/index.html', 'public/job-portal/index.html'])(
    'the built page %s loads it as a plain script ahead of the bundle', (rel) => {
      const html = fs.readFileSync(path.join(root, rel), 'utf8');
      const guard = html.search(TAG);
      const bundle = html.search(/<script type="module"[^>]*src="\.\/assets\/index-/);
      expect(guard).toBeGreaterThan(-1);
      expect(bundle).toBeGreaterThan(guard);
    });

  /* The built page is rewritten from the template by `vite build`. */
  it.each(['resume-portal-app/index.html', 'job-portal-app/index.html'])(
    'the template %s carries it too, so a rebuild keeps it', (rel) => {
      expect(fs.readFileSync(path.join(root, rel), 'utf8')).toMatch(TAG);
    });

  it('covers every key either portal\'s shipped code reads', () => {
    const read = new Set();
    for (const dir of ['public/resume-portal/assets', 'public/job-portal/assets']) {
      for (const f of fs.readdirSync(path.join(root, dir)).filter((n) => n.endsWith('.js'))) {
        (fs.readFileSync(path.join(root, dir, f), 'utf8').match(/\bten_[a-z_]+\b/g) || []).forEach((k) => read.add(k));
      }
    }
    expect(read.size).toBeGreaterThan(0);
    [...read].forEach((k) => expect(SCRIPT).toContain(`'${k}'`));
  });
});

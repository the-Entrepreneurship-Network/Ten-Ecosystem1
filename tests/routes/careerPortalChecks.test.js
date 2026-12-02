'use strict';

/**
 * Job and Resume portal checks:
 *   - addresses a student, a board or a page chose are fetched only when public,
 *     at every hop;
 *   - the career AI's daily limits hold under a burst, and failed calls count;
 *   - a learner account on an intern's address needs the intern's password.
 */
const http = require('http');
const express = require('express');
const request = require('supertest');

describe('untrusted addresses', () => {
  const { httpFetch } = require('../../services/v2/httpFetch');
  let server, port;
  beforeAll((done) => {
    server = http.createServer((req, res) => res.end('internal')).listen(0, '127.0.0.1', () => { port = server.address().port; done(); });
  });
  // Braces: on Node 20+ close() returns the server, and a hook given `done` must return nothing.
  afterAll((done) => { server.close(done); });

  test('a normal fetch can reach the local test server (the guard is what stops it)', async () => {
    const r = await httpFetch(`http://127.0.0.1:${port}/`, {});
    expect(await r.text()).toBe('internal');
  });

  test.each([
    () => `http://127.0.0.1:${port}/`,
    () => `http://localhost:${port}/`,
    () => 'http://[::1]/',
    () => 'http://169.254.169.254/latest/meta-data/',
    () => 'file:///etc/passwd',
  ])('refuses %#', async (url) => {
    await expect(httpFetch(url(), { untrusted: true })).rejects.toMatchObject({ code: 'EBLOCKED' });
  });

  test('the job agent asks for the guard on the link resolver and the link check', async () => {
    const { resolveDirectUrl } = require('../../services/v2/jobDirectLink');
    const seen = [];
    await resolveDirectUrl({ url: 'https://www.linkedin.com/jobs/view/1' }, { fetch: async (u, o) => { seen.push(o); return { ok: false, url: u }; } });
    expect(seen[0]).toMatchObject({ untrusted: true });
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../routes/v2/jobAgent.js'), 'utf8');
    expect(src).toMatch(/method: 'HEAD', headers: UA, redirect: 'follow',\s*timeoutMs: 3000,\s*untrusted: true/);
  });
});

describe('career AI limits', () => {
  let rows;
  beforeEach(() => {
    jest.resetModules();
    rows = [];
    jest.doMock('../../models/CareerAiCall', () => ({
      findOne: () => ({ lean: async () => null }),
      countDocuments: async (q) => rows.filter((r) => (q.subject === undefined || r.subject === q.subject)).length,
      create: async (doc) => { rows.push(doc); return doc; },
    }));
    process.env.CAREER_AI_PER_STUDENT = '2';
    process.env.CAREER_AI_PER_DAY = '100';
  });
  afterEach(() => { delete process.env.CAREER_AI_PER_STUDENT; delete process.env.CAREER_AI_PER_DAY; });

  test('a burst of different questions from one student stops at the limit', async () => {
    const ask = jest.fn(() => new Promise((r) => setTimeout(() => r({ ok: 1 }), 30)));
    jest.doMock('../../utils/gemini', () => ({ ready: () => true, ask }));
    const careerAi = require('../../services/v2/careerAi');
    const out = await Promise.all([1, 2, 3, 4, 5].map((n) => careerAi.ask('k', 'stu1', { n }, 'p', {})));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(out.filter((o) => o.from === 'limit')).toHaveLength(3);
  });

  test('a failed call counts against the limit too', async () => {
    const ask = jest.fn(async () => { throw Object.assign(new Error('bad request'), { status: 400 }); });
    jest.doMock('../../utils/gemini', () => ({ ready: () => true, ask }));
    const careerAi = require('../../services/v2/careerAi');
    for (const n of [1, 2, 3]) await careerAi.ask('k', 'stu1', { n }, 'p', {});
    expect(ask).toHaveBeenCalledTimes(2);
    expect(rows.every((r) => r.key.startsWith('failed:'))).toBe(true);
  });
});

describe('learner sign-up on an intern address', () => {
  const bcrypt = require('bcryptjs');
  let created;
  beforeAll(() => {
    jest.resetModules();
    created = [];
    const hash = bcrypt.hashSync('intern-pass-1', 4);
    jest.doMock('../../models/EcosystemUser', () => ({
      findOne: () => ({ select: () => ({ lean: async () => null }) }),
      create: async (doc) => { created.push(doc); return { _id: 'a'.repeat(24), ...doc }; },
    }));
    jest.doMock('../../models/Student', () => ({
      find: (q) => ({ select: () => ({ lean: async () => (q.email.test('intern@college.in') ? [{ password: hash }] : []) }) }),
    }));
    // Sign-up also refuses a staff address (utils/staffEmail checks HR and
    // coordinator accounts). None of these addresses is staff.
    jest.doMock('../../models/HR', () => ({ exists: async () => null }));
    jest.doMock('../../models/Coordinator', () => ({ exists: async () => null }));
  });

  function app() {
    const a = express();
    a.use(express.json());
    a.use((req, _res, next) => { req.session = {}; next(); });
    a.use('/api/learn', require('../../routes/v2/learn'));
    return a;
  }

  test('someone else cannot open one on it', async () => {
    const r = await request(app()).post('/api/learn/signup').send({ name: 'Someone', email: 'Intern@College.in', password: 'guess-pass-1' });
    expect(r.status).toBe(409);
    expect(created).toHaveLength(0);
  });

  test('the intern can, with their own password', async () => {
    const r = await request(app()).post('/api/learn/signup').send({ name: 'Intern', email: 'intern@college.in', password: 'intern-pass-1' });
    expect(r.status).toBe(201);
    expect(created).toHaveLength(1);
  });

  test('a new address is unaffected', async () => {
    const r = await request(app()).post('/api/learn/signup').send({ name: 'New', email: 'new@college.in', password: 'whatever-1' });
    expect(r.status).toBe(201);
  });
});

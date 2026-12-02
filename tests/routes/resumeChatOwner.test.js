'use strict';

/**
 * A resume-agent session continues only for the account it was handed to.
 *
 * The agent's session — the resume text, name, e-mail, phone, tailored
 * versions — lives in the browser and is echoed back on every turn. A browser
 * is not an account: on a shared machine the next student's page sent the
 * previous student's session, and "what does the ats see" answered with the
 * previous student's name and e-mail, "my best bullets" with their experience.
 */

const express = require('express');
const request = require('supertest');

/* No job boards in this file (see resumeChat.test.js for why). */
jest.mock('../../routes/v2/jobAgent', () => {
  const router = jest.requireActual('../../routes/v2/jobAgent');
  router.findJobs = jest.fn().mockRejectedValue(new Error('boards not reached in this suite'));
  return router;
});

const { ownerTag } = require('../../middleware/studioGate');

const SUBJECTS = {
  A: { _id: '64b0000000000000000000a1', employeeId: 'TEN/TST/A' },
  B: { _id: '64b0000000000000000000b2', employeeId: 'TEN/TST/B' },
};

/* What studioApi('resume') does in server.js: the signed-in, entitled student. */
function app() {
  const a = express();
  a.use(express.json());
  a.use('/api/v2/resume', (req, res, next) => {
    const who = req.get('x-test-subject');
    if (who) req.studioSubject = SUBJECTS[who];
    next();
  }, require('../../routes/v2/resumeAgent'));
  return a;
}

async function turn(a, who, message, session) {
  const r = request(a).post('/api/v2/resume/chat');
  if (who) r.set('x-test-subject', who);
  const res = await r.field('message', message).field('session', session ? JSON.stringify(session) : '');
  expect(res.status).toBe(200);
  return res.body;
}

const NAME = 'ALPHA TESTSTUDENT';
const EMAIL = 'alpha.teststudent@example.test';
const BULLET = 'Reduced query latency by 30% with MongoDB indexes';
const RESUME_A = [
  NAME,
  'Backend Developer',
  `${EMAIL} | +91 90000 00001 | Pune`,
  '',
  'SUMMARY',
  'Backend developer building REST APIs with Node.js and MongoDB.',
  '',
  'EXPERIENCE',
  'Backend Intern | Example Labs | Jan 2025 - Jun 2025',
  '- Built REST APIs in Node.js serving 2,000 requests per day',
  `- ${BULLET}`,
  '',
  'EDUCATION',
  'B.Tech Computer Science, Example Institute, 2025',
  '',
  'SKILLS',
  'Node.js, Express, MongoDB, JavaScript, Docker, Git',
].join('\n');

const carries = (body, needle) => JSON.stringify(body).includes(needle);

let a;
let sessionA;
beforeAll(async () => {
  a = app();
  const first = await turn(a, 'A', RESUME_A, null);
  sessionA = first.session;
});

describe('the session names its owner', () => {
  it('is handed back stamped with the account it belongs to', () => {
    expect(sessionA.owner).toBe(ownerTag(SUBJECTS.A));
    expect(carries(sessionA, EMAIL)).toBe(true);
  });

  it('keeps working for its owner, turn after turn', async () => {
    const r = await turn(a, 'A', 'what does the ats see', sessionA);
    expect(r.reply).toContain(NAME);
    expect(r.session.owner).toBe(ownerTag(SUBJECTS.A));
    const bullets = await turn(a, 'A', 'my best bullets', r.session);
    expect(bullets.reply).toContain(BULLET);
  });
});

describe('another account sending it gets nothing of it', () => {
  it.each(['what does the ats see', 'my best bullets', 'make it 98', 'list my versions'])(
    '"%s" with the previous student\'s session answers from a fresh one', async (message) => {
      const r = await turn(a, 'B', message, sessionA);
      expect(carries(r, NAME)).toBe(false);
      expect(carries(r, EMAIL)).toBe(false);
      expect(carries(r, BULLET)).toBe(false);
      expect(carries(r, '90000 00001')).toBe(false);
      if (r.session) expect(r.session.owner).toBe(ownerTag(SUBJECTS.B));
    });

  /* Sessions saved before sessions named their owner cannot be told apart. */
  it('does not continue a session that names no owner', async () => {
    const legacy = { ...sessionA };
    delete legacy.owner;
    const r = await turn(a, 'B', 'what does the ats see', legacy);
    expect(carries(r, NAME)).toBe(false);
    expect(carries(r, EMAIL)).toBe(false);
  });

  it('cannot be relabelled by the account that receives it', async () => {
    const r1 = await turn(a, 'B', 'what does the ats see', sessionA);
    // B's next turn echoes what B was given: a session of B's own, with nothing of A.
    expect(r1.session.owner).toBe(ownerTag(SUBJECTS.B));
    expect(carries(r1.session, EMAIL)).toBe(false);
  });
});

describe('without the studio gate in front', () => {
  /* The unit tests mount the router bare; there is no account to bind to. */
  it('continues the echoed session as before', async () => {
    const r = await turn(a, null, 'what does the ats see', sessionA);
    expect(r.reply).toContain(NAME);
  });
});

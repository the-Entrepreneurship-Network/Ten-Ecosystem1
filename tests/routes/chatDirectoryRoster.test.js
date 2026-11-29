'use strict';

/**
 * Messages → "Start a conversation" must find the roster's coordinators and HR.
 *
 * Most staff are roster accounts in server.js with no database record. The
 * directory searched only the database, so a student who looked for their
 * coordinator, or for HR, was told "Nobody matches."
 *
 * The real route handler runs here against stubbed models and a roster shaped
 * like the one server.js hands over.
 */
const chain = (rows) => {
  const q = { select: () => q, limit: () => q, lean: () => Promise.resolve(rows) };
  return q;
};
jest.mock('../../models/Student', () => ({ find: () => chain([]), findOne: () => chain(null) }));
jest.mock('../../models/Coordinator', () => ({ find: () => chain([]), findOne: () => chain(null) }));
jest.mock('../../models/HR', () => ({ find: () => chain([]), findOne: () => chain(null) }));
jest.mock('../../models/Message', () => ({}));
jest.mock('../../models/UserBlock', () => ({ hiddenFor: async () => new Set() }));
jest.mock('../../models/ChatReport', () => ({}));
jest.mock('../../models/ChatRead', () => ({}));

const fs = require('fs');
const path = require('path');
const router = require('../../routes/chatModeration');

const ROSTER = [
  { id: 'web_admin', username: 'web_admin', role: 'coordinator', domain: 'Web Development', name: 'Web Development coordinator' },
  { id: 'ai_admin', username: 'ai_admin', role: 'coordinator', domain: 'Artificial Intelligence', name: 'Artificial Intelligence coordinator' },
  { id: 'srmanager@ten.com', username: 'srmanager@ten.com', role: 'hr', domain: '', name: 'Sr HR Manager' }
];
const student = { role: 'student', id: 'TEN/WEB/1001', aliases: ['TEN/WEB/1001'], domain: 'Web Development' };

async function directory(q, me = student) {
  const layer = router.stack.find((l) => l.route && l.route.path === '/directory');
  const handlers = layer.route.stack.map((s) => s.handle);
  let body;
  await handlers[handlers.length - 1](
    { me, query: { q }, app: { get: (k) => (k === 'rosterStaff' ? ROSTER : undefined) } },
    { json: (b) => { body = b; }, status() { return this; } });
  return body;
}

test('a student searching "web" finds the Web Development coordinator', async () => {
  const d = await directory('web');
  expect(d.success).toBe(true);
  expect(d.people.map((p) => p.id)).toEqual(['web_admin']);
  expect(d.people[0]).toEqual({ id: 'web_admin', name: 'Web Development coordinator', role: 'coordinator', domain: 'Web Development' });
});

test('HR is found by name', async () => {
  expect((await directory('manager')).people.map((p) => p.id)).toEqual(['srmanager@ten.com']);
});

test('with no search, every roster account is offered, but not yourself', async () => {
  const coordinator = { role: 'coordinator', id: 'web_admin', aliases: ['web_admin'], domain: 'Web Development' };
  expect((await directory('')).people.length).toBe(3);
  expect((await directory('', coordinator)).people.map((p) => p.id)).not.toContain('web_admin');
});

test('the AI Coordinator is not someone to chat with: no AI in the directory, whatever is searched', async () => {
  for (const q of ['', 'ai', 'coordinator', 'ten-ai']) {
    expect((await directory(q)).people.map((p) => p.id)).not.toContain('ten-ai');
  }
});

test('server.js hands over ids, names and domains only, never password material', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
  const block = src.slice(src.indexOf("app.set('rosterStaff'"), src.indexOf(']);', src.indexOf("app.set('rosterStaff'")));
  expect(block).toMatch(/Object\.entries\(COORDINATORS\)/);
  expect(block).toMatch(/Object\.entries\(HR_ACCOUNTS\)/);
  expect(block).not.toMatch(/password/i);
});

async function profile(userId) {
  const layer = router.stack.find((l) => l.route && l.route.path === '/profile/:userId');
  const handlers = layer.route.stack.map((s) => s.handle);
  let body, status = 200;
  await handlers[handlers.length - 1](
    { me: student, params: { userId }, app: { get: (k) => (k === 'rosterStaff' ? ROSTER : undefined) } },
    { json: (b) => { body = b; }, status(c) { status = c; return this; } });
  return { status, body };
}

test('General Chat: tapping a roster HR or coordinator name opens their profile', async () => {
  expect((await profile('SRmanager@ten.com')).body.profile).toEqual(
    { id: 'srmanager@ten.com', name: 'Sr HR Manager', role: 'hr', online: false, domain: '', email: 'srmanager@ten.com' });
  expect((await profile('web_admin')).body.profile).toMatchObject({ role: 'coordinator', domain: 'Web Development', email: '' });
  expect((await profile('nobody')).status).toBe(404);
});

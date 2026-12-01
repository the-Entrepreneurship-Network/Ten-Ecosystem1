'use strict';

/**
 * Chat identifies people by email, and nothing checks that a sign-up owns its
 * address. So a free account made under a staff member's email was read as
 * that staff member, and a page on any site could drive a signed-in user's
 * chat socket. These pin the three fixes.
 */
const fs = require('fs');
const path = require('path');

jest.mock('../../models/HR', () => ({ exists: jest.fn() }));
jest.mock('../../models/Coordinator', () => ({ exists: jest.fn() }));
const HR = require('../../models/HR');
const Coordinator = require('../../models/Coordinator');
const { isStaffEmail } = require('../../utils/staffEmail');

const root = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const app = (roster) => ({ get: (k) => (k === 'rosterStaff' ? roster : undefined) });

describe('isStaffEmail', () => {
    beforeEach(() => { HR.exists.mockResolvedValue(null); Coordinator.exists.mockResolvedValue(null); });

    it('knows roster staff, who have no database row', async () => {
        expect(await isStaffEmail(app([{ id: 'Coord@TEN.example' }]), 'coord@ten.example')).toBe(true);
    });

    it('knows HR and coordinators in the database', async () => {
        HR.exists.mockResolvedValue({ _id: 1 });
        expect(await isStaffEmail(app([]), 'hr@ten.example')).toBe(true);
        HR.exists.mockResolvedValue(null);
        Coordinator.exists.mockResolvedValue({ _id: 2 });
        expect(await isStaffEmail(app([]), 'c@ten.example')).toBe(true);
    });

    it('is false for anyone else, and for nothing', async () => {
        expect(await isStaffEmail(app([]), 'student@example.org')).toBe(false);
        expect(await isStaffEmail(app([]), '')).toBe(false);
    });
});

test('both sign-up paths refuse a staff address', () => {
    expect(read('routes/v2/learn.js')).toMatch(/if \(existing \|\| await require\('\.\.\/\.\.\/utils\/staffEmail'\)\.isStaffEmail\(req\.app, email\)\)/);
    expect(read('controllers/registerHubController.js')).toMatch(/isStaffEmail\(req\.app, trimmedEmail\)\) \{\s*return res\.status\(409\)/);
});

test('the chat socket checks the page origin', () => {
    const server = read('server.js');
    expect(server).not.toMatch(/cors: \{ origin: "\*"/);
    expect(server).toMatch(/allowRequest: \(req, cb\) => cb\(null, socketOriginAllowed\(req\)\)/);
});

test('a free learner gets no intern roster or intern profile', () => {
    const chat = read('routes/chatModeration.js');
    expect(chat).toMatch(/const students = me\.role === "learner" \? \[\] : await Student\.find/);
    expect(chat).toMatch(/if \(req\.me\.role === "learner"\) \{\s*return res\.status\(403\)/);
});

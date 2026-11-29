'use strict';

/**
 * @jest-environment node
 *
 * An intern answering "why did you stop?" from the reminder email
 * (routes/whyStopped.js). No sign-in, so the signed link is the only thing
 * that says whose answer it is.
 */

process.env.SESSION_SECRET = 'test-secret-for-why';

const express = require('express');
const request = require('supertest');

const mockSaved = [];
jest.mock('../../models/Student', () => ({
    updateOne: async (filter, update) => {
        if (filter.employeeId !== 'TEN/WEB/1005') return { matchedCount: 0 };
        mockSaved.push(update.$set.stopReason);
        return { matchedCount: 1 };
    }
}));

const { sign } = require('../../services/growthTracking');
const app = express();
app.use(express.json());
app.use('/api/why', require('../../routes/whyStopped'));
const post = (body) => request(app).post('/api/why').send(body);

const ID = 'TEN/WEB/1005';
beforeEach(() => { mockSaved.length = 0; });

it('saves the answer for the intern the link was made for', async () => {
    await post({ id: ID, s: sign('why', ID), code: 'stuck', note: '  Week 2 quiz will not open  ' }).expect(200);
    expect(mockSaved).toEqual([expect.objectContaining({ code: 'stuck', note: 'Week 2 quiz will not open', at: expect.any(Date) })]);
});

it('refuses a link signed for someone else, or not signed at all', async () => {
    await post({ id: ID, s: sign('why', 'TEN/WEB/9999'), code: 'busy' }).expect(403);
    await post({ id: ID, code: 'busy' }).expect(403);
    expect(mockSaved).toHaveLength(0);
});

it('takes only the five answers on the page', async () => {
    await post({ id: ID, s: sign('why', ID), code: 'hacked' }).expect(400);
    expect(mockSaved).toHaveLength(0);
});

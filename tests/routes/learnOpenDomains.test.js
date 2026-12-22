'use strict';

/**
 * Learn offers only the domains open to new sign-ups.
 *
 * Since December 2026 a new intern can pick four domains (config/domains.js),
 * and Learn's course chooser follows. A learner who already chose a closed
 * domain's course keeps it, exams and certificate included; nobody new starts
 * one. These run the real learn router against in-memory accounts.
 */

const request = require('supertest');
const { SELECTABLE_DOMAIN_NAMES } = require('../../config/domains');

const LEARNER = { id: 'learner-0002', name: 'Test Learner', email: 'learner@example.test' };
const mockDb = { domain: '', twin: null, saved: [] };

jest.mock('../../models/EcosystemUser', () => ({
    findById: () => ({ select: () => ({ lean: async () => ({ learnDomain: mockDb.domain }) }) }),
    updateOne: async (_q, update) => {
        mockDb.saved.push(update.$set.learnDomain);
        return { modifiedCount: 1 };
    }
}));
// Nothing earned yet, so every choice is still open to change.
jest.mock('../../models/LearnProgress', () => ({
    findOne: () => ({ lean: async () => null })
}));
// The learner's internship account, if they have one: it sets the suggestion.
jest.mock('../../models/Student', () => ({
    findOne: () => ({ select: () => ({ lean: async () => mockDb.twin }) })
}));
jest.mock('../../services/studioAccess', () => ({
    getStudioAccessForEither: async () => ({ portals: { course: { granted: true, via: 'purchase' } }, feeDue: null })
}));

const express = require('express');
const app = express();
app.use(express.json());
app.use((req, res, next) => { req.session = { learner: LEARNER }; next(); });
app.use('/api/v2/learn', require('../../routes/v2/learn'));

const curriculum = (query = '') => request(app).get('/api/v2/learn/curriculum' + query);
const choose = (slug) => request(app).post('/api/v2/learn/domain').send({ slug });

beforeEach(() => { mockDb.domain = ''; mockDb.twin = null; mockDb.saved = []; });

describe('a learner who has not chosen yet', () => {
    test('is offered only the domains open to new sign-ups, in their usual order', async () => {
        const res = await curriculum();
        expect(res.status).toBe(200);
        expect(res.body.chosen).toBe('');
        expect(res.body.modules.map((m) => m.name)).toEqual(SELECTABLE_DOMAIN_NAMES);
    });

    test('cannot choose a closed domain by sending it anyway', async () => {
        const res = await choose('python-development');
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Python Development is not open to new learners. Pick a domain from the list.');
        expect(mockDb.saved).toEqual([]);
    });

    test('can choose an open one', async () => {
        const res = await choose('data-science');
        expect(res.status).toBe(200);
        expect(mockDb.saved).toEqual(['data-science']);
    });

    /* The chooser says "we have started you on your internship domain" when it
       has a suggestion, so it must never suggest a course it does not offer. */
    test('is started on their internship domain only when that domain is still offered', async () => {
        mockDb.twin = { domain: 'Data Science' };
        expect((await curriculum()).body.suggested).toBe('data-science');
        mockDb.twin = { domain: 'Python Development' };
        expect((await curriculum()).body.suggested).toBe('');
    });
});

describe('a learner who already chose a closed domain', () => {
    beforeEach(() => { mockDb.domain = 'python-development'; });

    test('keeps it: the portal is still that course', async () => {
        const res = await curriculum();
        expect(res.body.chosen).toBe('python-development');
        expect(res.body.modules.map((m) => m.slug)).toEqual(['python-development']);
    });

    test('can send the same choice again', async () => {
        expect((await choose('python-development')).status).toBe(200);
    });

    test('is offered only the open domains under Change domain, and is not pointed back at the closed one', async () => {
        const res = await curriculum('?choose=1');
        expect(res.body.modules.map((m) => m.name)).toEqual(SELECTABLE_DOMAIN_NAMES);
        expect(res.body.suggested).toBe('');
    });
});

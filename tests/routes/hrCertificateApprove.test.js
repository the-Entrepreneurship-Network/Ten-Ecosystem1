'use strict';

/**
 * @jest-environment node
 *
 * POST /api/v2/hr/admin/certificates/approve records HR's decision on a
 * certificate request in one conditional update.
 *
 * It read the request, changed it in memory and saved it. Two clicks, or a
 * click while the 24-hour fallback took the same request, both passed the
 * read: certificates were generated twice, and a decline could be written
 * onto a request the fallback was already issuing without it.
 *
 * The real router is mounted with its guard and the request model stubbed.
 * The stub's reads wait at a barrier until both requests have arrived, so
 * they overlap the way two real requests can; its conditional update matches
 * and writes without yielding, as MongoDB does.
 */

const express = require('express');
const request = require('supertest');

const mockState = { requests: new Map(), arrivals: 2, waiting: [] };

/** Hold each read until `arrivals` of them are waiting, then release all. */
function mockBarrier() {
    return new Promise((resolve) => {
        mockState.waiting.push(resolve);
        if (mockState.waiting.length >= mockState.arrivals) {
            mockState.waiting.splice(0).forEach((r) => r());
        }
    });
}
function mockMatches(doc, filter) {
    return Object.entries(filter).every(([k, v]) => String(doc[k]) === String(v));
}
function mockFind(filter) {
    for (const d of mockState.requests.values()) if (mockMatches(d, filter)) return d;
    return null;
}

jest.mock('../../models/CertificateRequest', () => ({
    findOneAndUpdate: async (filter, update) => {
        await mockBarrier();
        const doc = mockFind(filter);
        if (!doc) return null;
        Object.assign(doc, update.$set);
        return { ...doc };
    },
    // What the route used before: a read, then save() of the copy.
    findOne: async (filter) => {
        await mockBarrier();
        const doc = mockFind(filter);
        if (!doc) return null;
        const copy = { ...doc };
        copy.save = async function save() {
            const { save: _s, ...fields } = this;
            Object.assign(mockState.requests.get(this._id), fields);
            return this;
        };
        return copy;
    },
    find: () => ({ populate: () => ({ sort: () => ({ lean: async () => [] }) }) })
}));
jest.mock('../../services/automationCron', () => ({ autoGenerateCertificates: jest.fn() }));
jest.mock('../../middleware/sessionAuth', () => ({
    ...jest.requireActual('../../middleware/sessionAuth'),
    requireHR: (req, res, next) => { req.hrUser = { username: 'hr-test' }; next(); }
}));
jest.mock('../../models/Student', () => ({
    schema: { path: () => true, add: () => {} },
    findByIdAndUpdate: async () => null
}));

const { autoGenerateCertificates } = require('../../services/automationCron');

function app() {
    const a = express();
    a.use(express.json());
    a.use('/api/v2/hr', require('../../routes/v2/hr'));
    return a;
}
const approve = (body) => request(app()).post('/api/v2/hr/admin/certificates/approve').send(body);

const SID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SID_TAKEN = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function pending(id, studentId, over = {}) {
    mockState.requests.set(id, {
        _id: id, studentId, status: 'awaiting_hr', processed: false, hrApproved: false,
        approveLoC: null, approveLor: null, approveStarPerformance: null, ...over
    });
}

beforeEach(() => {
    mockState.requests.clear();
    mockState.waiting = [];
    autoGenerateCertificates.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('HR approving a certificate request', () => {
    it('one decision per request: of two at once one is recorded, and none lands once the fallback has it', async () => {
        pending('r1', SID);
        mockState.arrivals = 2;
        const [a, b] = await Promise.all([
            approve({ studentId: SID, approveStarPerformance: false }),
            approve({ studentId: SID, approveLoC: false })
        ]);
        await new Promise((r) => setImmediate(r));          // the route starts generating on setImmediate

        expect([a.status, b.status].sort()).toEqual([200, 404]);
        expect(autoGenerateCertificates).toHaveBeenCalledTimes(1);
        const decided = mockState.requests.get('r1');
        expect(decided).toMatchObject({ status: 'generating', hrApproved: true });
        // Exactly one click's decision, whole.
        const winner = a.status === 200 ? { approveStarPerformance: false, approveLoC: true } : { approveLoC: false, approveStarPerformance: true };
        expect(decided).toMatchObject(winner);

        // And a decision arriving after the fallback took a request is
        // refused, not written onto the request it is already issuing.
        autoGenerateCertificates.mockClear();
        pending('r2', SID_TAKEN, { status: 'generating', processed: true });
        mockState.arrivals = 1;
        const late = await approve({ studentId: SID_TAKEN, approveLoC: false, approveLor: false, approveStarPerformance: false });
        await new Promise((r) => setImmediate(r));

        expect(late.status).toBe(404);
        expect(autoGenerateCertificates).not.toHaveBeenCalled();
        expect(mockState.requests.get('r2')).toMatchObject({ hrApproved: false, approveLoC: null, approveStarPerformance: null });
    });
});

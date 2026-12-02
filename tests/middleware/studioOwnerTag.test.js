'use strict';

/**
 * The studio gate tells the portal page whose work it may show.
 *
 * The Resume and Job portals keep a student's work in localStorage, which is
 * per browser, not per account: on a shared machine the next student was
 * handed the previous student's resume. The page cannot see who is signed in
 * (the session cookie is HttpOnly), so the gate, which has just looked the
 * student up, sets an opaque per-account tag with the page it lets through.
 */

jest.mock('../../services/studioAccess', () => ({ canOpen: jest.fn() }));
jest.mock('../../models/Student', () => ({ findOne: jest.fn(), findById: jest.fn() }));

const studioAccess = require('../../services/studioAccess');
const Student = require('../../models/Student');
const gate = require('../../middleware/studioGate');

const lean = (v) => ({ lean: () => Promise.resolve(v) });
const STUDENTS = {
  'TEN/WEB/1': { _id: '64b000000000000000000001', employeeId: 'TEN/WEB/1' },
  'TEN/WEB/2': { _id: '64b000000000000000000002', employeeId: 'TEN/WEB/2' },
};

function visit(pathname, session, reqOver = {}) {
  const req = { method: 'GET', path: pathname, originalUrl: pathname, session, ...reqOver };
  const res = { redirect: jest.fn(), cookie: jest.fn() };
  const next = jest.fn();
  return gate.studioGate(req, res, next).then(() => ({ res, next }));
}
const as = (employeeId) => ({ student: { employeeId } });

beforeEach(() => {
  studioAccess.canOpen.mockReset().mockResolvedValue(true);
  Student.findOne.mockReset().mockImplementation((q) => lean(STUDENTS[q.employeeId] || null));
  Student.findById.mockReset().mockReturnValue(lean(null));
});

describe('the owner tag', () => {
  it('is the same for one account every time, and different for another', () => {
    const a = gate.ownerTag(STUDENTS['TEN/WEB/1']);
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(gate.ownerTag({ _id: '64b000000000000000000001' })).toBe(a);
    expect(gate.ownerTag(STUDENTS['TEN/WEB/2'])).not.toBe(a);
  });

  it('does not put the account id itself in the page', () => {
    expect(gate.ownerTag(STUDENTS['TEN/WEB/1'])).not.toContain('64b0');
  });

  it('has nothing to say about nobody', () => {
    expect(gate.ownerTag(null)).toBeNull();
    expect(gate.ownerTag({})).toBeNull();
  });
});

describe('the page the gate lets through carries it', () => {
  it('sets it for the job portal, readable by the page, on that portal only', async () => {
    const { res, next } = await visit('/job-portal/', as('TEN/WEB/1'));
    expect(next).toHaveBeenCalled();
    expect(res.cookie).toHaveBeenCalledWith(gate.OWNER_COOKIE, gate.ownerTag(STUDENTS['TEN/WEB/1']),
      expect.objectContaining({ path: '/job-portal', httpOnly: false, sameSite: 'lax' }));
  });

  it('sets it for the resume portal, and it names whoever is signed in now', async () => {
    const a = await visit('/resume-portal/', as('TEN/WEB/1'));
    const b = await visit('/resume-portal/', as('TEN/WEB/2'));
    expect(a.res.cookie.mock.calls[0][2]).toMatchObject({ path: '/resume-portal' });
    expect(a.res.cookie.mock.calls[0][1]).toBe(gate.ownerTag(STUDENTS['TEN/WEB/1']));
    expect(b.res.cookie.mock.calls[0][1]).toBe(gate.ownerTag(STUDENTS['TEN/WEB/2']));
    expect(b.res.cookie.mock.calls[0][1]).not.toBe(a.res.cookie.mock.calls[0][1]);
  });

  it('marks it Secure when the request came over HTTPS', async () => {
    const { res } = await visit('/resume-portal/', as('TEN/WEB/1'), { secure: true });
    expect(res.cookie.mock.calls[0][2]).toMatchObject({ secure: true });
  });

  it('tags an Academic Portal learner by their learner account', async () => {
    const { res } = await visit('/job-portal/', { learner: { id: 'L1', email: 'l@example.test', name: 'L' } });
    expect(res.cookie.mock.calls[0][1]).toBe(gate.ownerTag({ _id: 'L1' }));
  });

  it('sets nothing for someone turned away', async () => {
    studioAccess.canOpen.mockResolvedValue(false);
    const unpaid = await visit('/resume-portal/', as('TEN/WEB/1'));
    const signedOut = await visit('/resume-portal/', {});
    expect(unpaid.res.cookie).not.toHaveBeenCalled();
    expect(signedOut.res.cookie).not.toHaveBeenCalled();
  });
});

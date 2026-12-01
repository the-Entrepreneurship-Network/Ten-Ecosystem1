'use strict';

/**
 * @jest-environment node
 *
 * The Career Studio sign-up mail spends the marketing allowance, not the
 * portal's reserve.
 *
 * The box that sends it is public: anybody can ask for one, at any address, as
 * fast as the API rate limit lets them. The only sending budget in the app,
 * services/growthQuota.js, counts MailHistory rows of a marketing type — and
 * this mail wrote none and never asked. So a burst of invented addresses came
 * straight out of the provider allowance that certificates and offer letters
 * rely on, and the Growth OS meter never saw it.
 *
 * Now each one is a 'studio-lead' MailHistory row (a marketing type), waits for
 * room in the marketing allowance, and at most LEAD_MAILS_PER_DAY go out in any
 * 24 hours. Portal mail (certificates, offer letters, resets) is untouched.
 */

// A live database: the counts can be asked.
jest.mock('mongoose', () => ({ connection: { readyState: 1 }, get: () => undefined }));
jest.mock('../../models/StudioLead', () => ({ findOne: jest.fn(), create: jest.fn() }));
jest.mock('../../models/MailHistory', () => ({ countDocuments: jest.fn(), create: jest.fn() }));
jest.mock('../../models/GrowthQuotaGrant', () => ({ aggregate: jest.fn(async () => []) }));
jest.mock('../../services/growthQuota', () => ({ canSend: jest.fn() }));
jest.mock('../../utils/mailer', () => ({
  ...jest.requireActual('../../utils/mailer'),
  mailerReady: jest.fn(() => true),
  isSendableAddress: jest.fn(() => true),
  createEmailTransporter: jest.fn()
}));

const StudioLead = require('../../models/StudioLead');
const MailHistory = require('../../models/MailHistory');
const growthQuota = require('../../services/growthQuota');
const mailer = require('../../utils/mailer');
const Q = require('../../config/growthQuota');
const { captureLead, MAIL_TYPE, LEAD_MAILS_PER_DAY } = require('../../services/studioLead');

let sendMail;
beforeEach(() => {
  StudioLead.findOne.mockReset().mockReturnValue({ select: () => ({ lean: () => Promise.resolve(null) }) });
  StudioLead.create.mockReset().mockResolvedValue({});
  MailHistory.countDocuments.mockReset().mockResolvedValue(0);
  MailHistory.create.mockReset().mockResolvedValue({});
  growthQuota.canSend.mockReset().mockResolvedValue({ allowed: true, remaining: 7500 });
  sendMail = jest.fn(() => Promise.resolve({ messageId: '1' }));
  mailer.createEmailTransporter.mockReset().mockReturnValue({ sendMail });
});

describe('the mail is counted as marketing', () => {
  it('is a marketing type, so the Growth OS meter and ceiling include it', () => {
    expect(MAIL_TYPE).toBe('studio-lead');
    expect(Q.MARKETING_TYPES).toContain('studio-lead');
  });

  it('each one sent is a MailHistory row of that type', async () => {
    const r = await captureLead('New.Person@Example.com');
    expect(r).toEqual({ ok: true, fresh: true, mail: 'sent' });
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(MailHistory.create).toHaveBeenCalledTimes(1);
    expect(MailHistory.create.mock.calls[0][0]).toMatchObject({
      recipientEmail: 'new.person@example.com', mailType: 'studio-lead', status: 'sent'
    });
  });

  it('a failed send is counted too — the provider may have taken it first', async () => {
    sendMail.mockRejectedValue(new Error('451 try later'));
    const r = await captureLead('a@example.com');
    expect(r.mail).toBe('failed');
    expect(MailHistory.create.mock.calls[0][0]).toMatchObject({ mailType: 'studio-lead', status: 'failed' });
  });

  it('the meter really counts those rows', async () => {
    const { usedThisPeriod } = jest.requireActual('../../services/growthQuota');
    MailHistory.countDocuments.mockResolvedValue(3);
    await expect(usedThisPeriod(new Date(2026, 11, 1))).resolves.toBe(3);
    expect(MailHistory.countDocuments.mock.calls[0][0].mailType.$in).toContain('studio-lead');
  });
});

describe('it waits for room', () => {
  it('sends nothing once the marketing allowance is spent, and records the lead', async () => {
    growthQuota.canSend.mockResolvedValue({ allowed: false, remaining: 0 });
    const r = await captureLead('late@example.com');
    expect(r).toEqual({ ok: true, fresh: true, mail: 'skipped' });
    expect(sendMail).not.toHaveBeenCalled();
    expect(MailHistory.create).not.toHaveBeenCalled();
    expect(StudioLead.create.mock.calls[0][0]).toMatchObject({ email: 'late@example.com', mailStatus: 'skipped' });
    expect(StudioLead.create.mock.calls[0][0].mailError).toMatch(/allowance/);
  });

  it('sends at most LEAD_MAILS_PER_DAY (200) in any 24 hours', async () => {
    expect(LEAD_MAILS_PER_DAY).toBe(200);
    MailHistory.countDocuments.mockResolvedValue(LEAD_MAILS_PER_DAY);
    const r = await captureLead('burst@example.com');
    expect(r.mail).toBe('skipped');
    expect(sendMail).not.toHaveBeenCalled();
    const filter = MailHistory.countDocuments.mock.calls[0][0];
    expect(filter.mailType).toBe('studio-lead');
    const ago = Date.now() - filter.sentAt.$gte.getTime();
    expect(ago).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000 - 1000);
    expect(ago).toBeLessThanOrEqual(24 * 60 * 60 * 1000 + 1000);
  });

  it('below the daily limit and with allowance left, it sends as before', async () => {
    MailHistory.countDocuments.mockResolvedValue(LEAD_MAILS_PER_DAY - 1);
    await expect(captureLead('ok@example.com')).resolves.toMatchObject({ mail: 'sent' });
    expect(growthQuota.canSend).toHaveBeenCalledWith(1, expect.any(Date));
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('a count that cannot be read sends nothing — uncounted mail is what ate the reserve', async () => {
    MailHistory.countDocuments.mockRejectedValue(new Error('read timed out'));
    const r = await captureLead('x@example.com');
    expect(r.mail).toBe('skipped');
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('an address already on the list still gets nothing and costs nothing', async () => {
    StudioLead.findOne.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ _id: 'l1' }) }) });
    await expect(captureLead('old@example.com')).resolves.toMatchObject({ fresh: false, mail: 'already' });
    expect(MailHistory.countDocuments).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe('portal mail is not marketing', () => {
  // These come out of the reserve and never wait for the marketing allowance.
  it.each(['offer', 'loc', 'lor', 'star', 'welcome', 'password_reset', 'document_submission'])(
    '%s is not counted against it', (t) => {
      expect(Q.MARKETING_TYPES).not.toContain(t);
    });
});

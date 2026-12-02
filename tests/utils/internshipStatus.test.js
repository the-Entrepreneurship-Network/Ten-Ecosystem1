'use strict';

/**
 * utils/internshipStatus.js
 *
 * isInternshipComplete decides when the daily completion job opens a
 * certificate request. It looked the stored tenure up as a table key, but the
 * portal stores the label ("6 Months") and the table is keyed "6months", so
 * every label fell back to 30 days: 45-day, 3-month and 6-month internships
 * were "complete" on day 30.
 *
 * recordedStartDate / hasEndedOnRecord decide when the end-of-tenure sender
 * mails letters. They count from dates the student cannot set: a joiningDate
 * typed into the legacy /register cannot make a new account look finished.
 *
 * Dates are built in local time and the clock is pinned to local noon, so the
 * answers do not depend on the machine's time zone.
 */

const { isInternshipComplete, recordedStartDate, hasEndedOnRecord } = require('../../utils/internshipStatus');

const JOINED = new Date(2026, 0, 1);                       // 1 January 2026, local midnight
const dayOf = (n) => new Date(2026, 0, 1 + n, 12, 0, 0);   // local noon, n days after joining
const at = (when) => jest.useFakeTimers({ now: when });

afterEach(() => jest.useRealTimers());

describe('isInternshipComplete reads every tenure the portal stores', () => {
    // The labels the registration form offers and utils/tenure.getTenureLabel
    // stores, with their real lengths. Day `days - 1` is the last day of the
    // internship; it is complete from day `days`.
    const LABELS = [
        ['1 Week', 7],
        ['15 Days', 15],
        ['1 Month', 30],
        ['45 Days', 45],
        ['3 Months', 90],
        ['6 Months', 180]
    ];

    // "1 Month" was right before only because 30 days was the fallback.
    it.each(LABELS)('"%s" ends after %i days', (tenure, days) => {
        const student = { joiningDate: JOINED, tenure };
        at(dayOf(days - 1));
        expect(isInternshipComplete(student)).toBe(false);
        at(dayOf(days));
        expect(isInternshipComplete(student)).toBe(true);
        if (days > 31) {
            at(dayOf(31));                                   // where every label used to end
            expect(isInternshipComplete(student)).toBe(false);
        }
    });

    // Student.v2DurationType holds the canonical key; it is read when there
    // is no tenure label.
    it.each([
        ['45days', 45],
        ['3months', 90],
        ['6months', 180]
    ])('the stored key "%s" runs %i days', (v2DurationType, days) => {
        const student = { joiningDate: JOINED, v2DurationType };
        at(dayOf(days - 1));
        expect(isInternshipComplete(student)).toBe(false);
        at(dayOf(days));
        expect(isInternshipComplete(student)).toBe(true);
    });

    it('takes the joining date as stored (a YYYY-MM-DD string); an unreadable tenure means one month', () => {
        const student = { joiningDate: '2026-01-01', tenure: '6 Months' };
        at(dayOf(40));
        expect(isInternshipComplete(student)).toBe(false);
        at(dayOf(200));
        expect(isInternshipComplete(student)).toBe(true);

        // utils/tenure's own fallback, unchanged.
        const unreadable = { joiningDate: JOINED, tenure: '2 Months' };
        at(dayOf(29));
        expect(isInternshipComplete(unreadable)).toBe(false);
        at(dayOf(30));
        expect(isInternshipComplete(unreadable)).toBe(true);
        expect(isInternshipComplete({ tenure: '1 Month' })).toBe(false);
        expect(isInternshipComplete({ joiningDate: 'not a date', tenure: '1 Month' })).toBe(false);
    });
});

describe('the end of an internship, counted from dates the student cannot set', () => {
    it('ignores a joiningDate typed back before the account existed', () => {
        // Created today, "joined" six months ago, on a 3-month tenure.
        const created = dayOf(200);
        const student = { createdAt: created, joiningDate: '2026-01-01', tenure: '3 Months' };
        at(dayOf(200));
        expect(recordedStartDate(student).getTime()).toBe(created.getTime());
        expect(hasEndedOnRecord(student)).toBe(false);
        at(dayOf(200 + 90));
        expect(hasEndedOnRecord(student)).toBe(true);
    });

    it('keeps a joiningDate later than the account, and a real start in the past', () => {
        const later = { createdAt: dayOf(0), joiningDate: new Date(2026, 0, 11), tenure: '1 Month' };
        at(dayOf(35));
        expect(hasEndedOnRecord(later)).toBe(false);                 // ends on day 40, not 30
        at(dayOf(40));
        expect(hasEndedOnRecord(later)).toBe(true);

        const finished = { createdAt: dayOf(0), joiningDate: '2026-01-01', tenure: '1 Month' };
        at(dayOf(31));
        expect(hasEndedOnRecord(finished)).toBe(true);
    });

    it('counts a WhatsApp start only once HR has confirmed it', () => {
        const joiner = {
            joinerType: 'whatsapp', createdAt: dayOf(20), joiningDate: '2026-01-21',
            internshipStartDate: JOINED, tenure: '1 Month', preportalCreditConfirmedAt: null
        };
        at(dayOf(35));
        expect(hasEndedOnRecord(joiner)).toBe(false);               // the student's word alone
        joiner.preportalCreditConfirmedAt = dayOf(22);
        expect(recordedStartDate(joiner).getTime()).toBe(JOINED.getTime());
        expect(hasEndedOnRecord(joiner)).toBe(true);
    });

    it('falls back to joiningDate on a record with no creation date', () => {
        const old = { joiningDate: '2026-01-01', tenure: '1 Month' };
        at(dayOf(31));
        expect(hasEndedOnRecord(old)).toBe(true);
        expect(hasEndedOnRecord({ tenure: '1 Month' })).toBe(false);
        expect(recordedStartDate(null)).toBeNull();
    });
});

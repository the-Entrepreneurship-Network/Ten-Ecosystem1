'use strict';

/**
 * Where an intern stopped and the likely reason (services/internFunnel.js),
 * as HR's Internship Tracker shows it.
 */

const { STEPS, progressOf, saidOf } = require('../../services/internFunnel');

const NOW = new Date('2026-11-29T10:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 24 * 3600 * 1000);
// Everything done up to and including the tasks; change one thing per case.
const allDone = {
    signedIn: true, joinerChosen: true, docs: 'approved', offerLetter: true, attendanceDays: 20,
    tasksStarted: true, weekDone: true, halfDone: true, allDone: true, loc: true, lastActivity: daysAgo(1)
};
const where = (over) => progressOf({ ...allDone, ...over }, NOW);

describe('where they stopped', () => {
    it('is the first step not done, with a reason for that step', () => {
        expect(where({ signedIn: false, lastActivity: null })).toMatchObject({ stuckAt: 'Signed in', reason: 'Never signed in' });
        expect(where({ docs: 'not_uploaded' })).toMatchObject({ stuckAt: 'Uploaded documents', reason: 'Documents not uploaded' });
        expect(where({ attendanceDays: 0 })).toMatchObject({ stuckAt: 'Marked attendance', reason: 'Never marked attendance' });
    });

    it('tells HR when the intern is waiting on HR, not the other way round', () => {
        expect(where({ docs: 'pending', offerLetter: false }).reason).toBe('Waiting for HR to check documents');
        expect(where({ docs: 'rejected', docsRejectedFor: 'Marksheet unreadable', offerLetter: false }).reason)
            .toBe('Documents rejected: Marksheet unreadable');
        expect(where({ offerLetter: false }).reason).toBe('Documents approved; offer letter not sent yet');
    });

    it('names what is blocking the tasks, most specific first', () => {
        const week = { weekDone: false, halfDone: false, allDone: false, loc: false };
        expect(where({ ...week, quizLocked: true, tasksRejected: true })).toMatchObject({ stuckAt: 'Finished Week 1', reason: 'Quiz locked after 3 failed tries' });
        expect(where({ ...week, tasksRejected: true }).reason).toBe('Changes asked on a task; not resubmitted');
        expect(where({ ...week, tasksWaiting: true }).reason).toBe('Waiting for the coordinator to review a task');
        expect(where({ ...week, videoUnfinished: true }).reason).toBe('Video not finished (80% needed)');
        expect(where({ ...week, noTasks: true }).reason).toBe('No tasks set up for this domain yet');
        expect(where({ ...week, myTaskRejected: true }).reason).toBe('No task progress · Changes asked on a My Tasks submission');
    });

    it('says how long they have been quiet once it is two weeks or more', () => {
        expect(where({ attendanceDays: 0, lastActivity: daysAgo(20) }).reason).toBe('No activity for 20 days · Never marked attendance');
        expect(where({ attendanceDays: 0, lastActivity: daysAgo(13) }).reason).toBe('Never marked attendance');
    });

    it('counts every step for the funnel, and nothing is stuck when all are done', () => {
        expect(where({})).toEqual({ steps: STEPS.map(() => 1), stuckAt: '', reason: '' });
        expect(where({ joinerChosen: false }).steps[2]).toBe(0);
        expect(where({ loc: false })).toMatchObject({ stuckAt: 'Letter of Completion', reason: 'All tasks done; Letter of Completion not issued yet' });
    });
});

describe('their own answer', () => {
    it('reads as the answer, any note, and the date', () => {
        expect(saidOf({ code: 'busy', note: 'exams till 10 Dec', at: new Date('2026-11-12T08:00:00Z') }))
            .toBe('Too busy (college, exams or work) · exams till 10 Dec · 12 Nov');
        expect(saidOf({ code: 'made-up' })).toBe('');
        expect(saidOf(undefined)).toBe('');
    });
});

'use strict';

/**
 * A WhatsApp joiner's dashboard and onboarding questions.
 *
 * Reported: a new intern picks "WhatsApp joiner", types their Employee ID and
 * a joining date, and the attendance then reads wrong for good. Three causes
 * on this page, each held here:
 *
 *   - the attendance percentage was student.calculatedAttendance, which is a
 *     DAY COUNT taken once at onboarding (17 days read as "17%", "Below 75%"
 *     beside a real 94%) and never moved however many days they attended;
 *   - a typed Employee ID replaced the real one with no check of its shape and
 *     no "are you sure";
 *   - a joining date on or after registering saved silently, crediting none of
 *     their WhatsApp days, and the question cannot be answered again.
 *
 * Checked in a browser against the real server as well; these hold the shape.
 */

const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '../../public/student-dashboard.html'), 'utf8');
const fn = (name) => {
    const start = PAGE.indexOf('function ' + name + '(');
    expect(start).toBeGreaterThan(-1);
    return PAGE.slice(start, PAGE.indexOf('\n}\n', start));
};

describe('the attendance panel', () => {
    it('shows the server\'s percentage for a WhatsApp joiner, not the onboarding day count', () => {
        const body = fn('loadAttendance').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        expect(body).not.toMatch(/calculatedAttendance/);
        expect(body).toContain('const finalCombinedPct = s.combinedPct || 0;');
        expect(body).toContain('const finalSelfPct = s.selfPct || 0;');
    });
});

describe('the Employee ID question', () => {
    const body = () => fn('wizardUpdateEmpId');

    it('tidies the ID and refuses one that is not shaped like a TEN ID before asking the server', () => {
        const b = body();
        expect(b).toContain(".toUpperCase().replace(/\\s+/g, '')");
        const shape = b.indexOf('/^TEN\\/[A-Z]{2,10}\\/\\d{3,10}$/');
        expect(shape).toBeGreaterThan(-1);
        expect(shape).toBeLessThan(b.indexOf("fetch('/api/employee-id/available"));
    });

    it('asks before the typed ID replaces the real one', () => {
        const b = body();
        const ask = b.indexOf("title: 'Change your Employee ID to '");
        expect(ask).toBeGreaterThan(-1);
        expect(b).toContain('if (!sure || !sure.isConfirmed)');
        expect(ask).toBeLessThan(b.indexOf('_onboardingState.updatedEmployeeId = newId;'));
    });

    it('matches the server\'s rule', () => {
        const { typedEmployeeId } = require('../../utils/employeeId');
        expect(typedEmployeeId(' ten/sde/1266 ')).toEqual({ ok: true, id: 'TEN/SDE/1266' });
        expect(typedEmployeeId('TEN/SDE/12A6').ok).toBe(false);
        expect(body()).toContain(String(/^TEN\/[A-Z]{2,10}\/\d{3,10}$/));
    });
});

/*
 * Leaving the questions half-way used to lose every answer: the next sign-in
 * began again at question one, or, after Confirm, skipped the guidelines.
 */
describe('where an intern left the questions', () => {
    const helpers = () => {
        const src = PAGE.slice(PAGE.indexOf('var WIZARD_DRAFT_DAYS'), PAGE.indexOf('function wizardResume('));
        const store = { student: JSON.stringify({ employeeId: 'TEN/WEB/1005' }) };
        const localStorage = {
            getItem: (k) => (k in store ? store[k] : null),
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: (k) => { delete store[k]; }
        };
        let now = Date.UTC(2026, 10, 29);
        const D = { now: () => now };
        const api = new Function('localStorage', 'Date', src + '; return { wizardDraft, saveWizardDraft, clearWizardDraft };')(localStorage, D);
        return Object.assign(api, { store, later: (days) => { now += days * 864e5; } });
    };

    it('keeps each answer for 7 days, under the intern\'s own Employee ID', () => {
        const h = helpers();
        h.saveWizardDraft({ step: 3, joinerType: 'whatsapp' });
        h.saveWizardDraft({ joiningDate: '2026-11-04' });
        expect(h.wizardDraft()).toMatchObject({ step: 3, joinerType: 'whatsapp', joiningDate: '2026-11-04' });
        expect(Object.keys(h.store)).toContain('tenWizardDraft_TEN/WEB/1005');
        h.later(6);
        expect(h.wizardDraft()).not.toBeNull();
        h.later(1.1);
        expect(h.wizardDraft()).toBeNull();
        h.saveWizardDraft({ step: 2 });
        h.clearWizardDraft();
        expect(h.wizardDraft()).toBeNull();
    });

    it('records every step, reopens it, and forgets it once the guidelines are read', () => {
        expect(fn('wizardSelectType')).toContain("saveWizardDraft({ step: type === 'new' ? 'guidelines' : 2");
        expect(fn('wizardGoToStep3')).toContain('saveWizardDraft({ step: 3');
        expect(fn('wizardConfirmJoiningDate')).toContain("saveWizardDraft({ step: 'guidelines'");
        expect(fn('acknowledgeInstructions')).toContain('clearWizardDraft();');
        expect(fn('showJoinerTypeModalIfNeeded')).toContain('if (draft) wizardResume(draft);');
        expect(PAGE).toContain("if (left && left.step === 'guidelines' && seen.onboardingPopupSeen === true) wizardResume(left);");
        expect(PAGE.match(/onclick="wizardStartOver\(\)"/g)).toHaveLength(2);
    });
});

describe('the joining date question', () => {
    it('warns before saving a date that credits no WhatsApp days', () => {
        const b = fn('wizardConfirmJoiningDate');
        const warn = b.indexOf("title: 'No WhatsApp days will be counted'");
        expect(warn).toBeGreaterThan(-1);
        expect(b).toContain('dateVal >= registeredOn');
        expect(b).toContain('if (!keep || !keep.isConfirmed) return;');
        expect(warn).toBeLessThan(b.indexOf('wizardOnboardingPost('));
    });

    it('works the numbers out again each time the date changes, saving nothing until Confirm', () => {
        expect(PAGE).toMatch(/id="wizardJoiningDateInput" oninput="wizardPreviewAttendance\(\)" onchange="wizardPreviewAttendance\(\)"/);
        const b = fn('wizardPreviewAttendance');
        expect(b).toContain('wizardOnboardingPost(dateVal, true)');
        expect(b).toContain('if (mine !== _previewSeq) return;'); // an older date's answer never lands last
        expect(fn('wizardConfirmJoiningDate')).toContain('wizardOnboardingPost(_onboardingState.joiningDate, false)');
    });
});

'use strict';

/*
 * public/student-dashboard.html: a task the coordinator (or the AI check)
 * rejected must offer "Resubmit Task", because /submit-task accepts the
 * second attempt. The card used to show a disabled "Submitted (Rejected)"
 * button, so students had no way to send the corrected work.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../public/student-dashboard.html'), 'utf8');

function loadRenderTaskCards() {
    const start = html.indexOf('function renderTaskCards(tasks)');
    const end = html.indexOf('// Updated openSubmissionModal for backend tasks', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const container = { innerHTML: '' };
    const sandbox = { document: { getElementById: () => container } };
    vm.createContext(sandbox);
    // The card escapes stored text with the page's own one-line helpers.
    const helpers = ['_cmEsc', '_cmArg'].map((n) => html.match(new RegExp('^function ' + n + '\\(.*$', 'm'))[0]).join('\n');
    vm.runInContext(helpers + '\n' + html.slice(start, end) + '\nthis.renderTaskCards = renderTaskCards;', sandbox);
    return (tasks) => { sandbox.renderTaskCards(tasks); return container.innerHTML; };
}

const task = (status) => ({ _id: 'a1', title: "Day 2: Data's Story", description: 'd', dayNumber: 2, taskNumber: 1, status });

test('a rejected task can be submitted again', () => {
    const out = loadRenderTaskCards()([task('Rejected')]);
    expect(out).toContain('Resubmit Task');
    expect(out).toContain("openSubmissionModalForTask('a1'");
    expect(out).not.toMatch(/<button[^>]*disabled/);
});

test('a submitted or approved task stays locked, a pending one can be submitted', () => {
    const render = loadRenderTaskCards();
    expect(render([task('Submitted')])).toMatch(/<button[^>]*disabled/);
    expect(render([task('Approved')])).toMatch(/<button[^>]*disabled/);
    expect(render([task('Pending')])).toContain('Submit Task');
});

/*
 * The Submitted Tasks card: work asked for changes is sent again, never
 * deleted. Deleting it took the task off the student's list, so it was
 * skipped instead of redone. The review reads as the coordinator team's.
 */
function loadSubmissionsCard() {
    const start = html.indexOf('function aiPrecheckLine(sub, reviewed){');
    const end = html.indexOf('function updateAttendanceButton(', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const container = { innerHTML: '' };
    const opened = [];
    const sandbox = {
        document: { getElementById: () => container },
        getStatusClass: () => '',
        openSubmissionModalForTask: (...a) => opened.push(['task', ...a]),
        openSubmissionModalForCaseStudy: (...a) => opened.push(['caseStudy', ...a]),
    };
    vm.createContext(sandbox);
    const helpers = ['_cmEsc', '_cmArg', '_cmUrl'].map((n) => html.match(new RegExp('^function ' + n + '\\(.*$', 'm'))[0]).join('\n');
    vm.runInContext(helpers + '\n' + html.slice(start, end)
        + '\nthis.renderSubmissions = renderSubmissions; this.resubmitSubmission = resubmitSubmission;', sandbox);
    return {
        render: (subs) => { sandbox.renderSubmissions(subs); return container.innerHTML; },
        resubmit: (...a) => sandbox.resubmitSubmission(...a),
        opened,
    };
}

const sub = (status, extra) => Object.assign({
    _id: 's1', task: "Day 2: Data's Story", domain: 'Data Science', status,
    feedback: 'Add a README that says how to run it.', reviewedBy: 'ai',
}, extra);

test('work asked for changes can be resubmitted from Submitted Tasks, and nothing can be deleted', () => {
    const card = loadSubmissionsCard();
    const rejected = card.render([sub('Rejected')]);
    expect(rejected).toContain('Resubmit Task');
    expect(rejected).toContain('onclick="resubmitSubmission(&quot;Day 2: Data&#39;s Story&quot;,false)"');
    expect(rejected).toContain('COORDINATOR FEEDBACK');
    expect(rejected).not.toMatch(/delete/i);
    expect(rejected).not.toMatch(/\bAI\b|AI-assisted/);

    const approved = card.render([sub('Approved', { reviewedBy: '' })]);
    expect(approved).not.toContain('Resubmit');
    expect(approved).not.toMatch(/delete/i);

    const pending = card.render([sub('Pending', { feedback: 'No Feedback Yet', aiCheck: { problems: ['No screenshot is attached.'] } })]);
    expect(pending).not.toContain('Resubmit');
    expect(pending).toContain('<b>Quick check</b>');
    expect(pending).not.toMatch(/\bAI\b|[Aa]utomatic/);
});

test('Resubmit opens the form the task was first handed in with', () => {
    const card = loadSubmissionsCard();
    card.resubmit("Day 2: Data's Story", false);
    card.resubmit('Case Study: Pricing', true);
    expect(card.opened).toEqual([
        ['task', null, "Day 2: Data's Story"],
        ['caseStudy', 'Case Study: Pricing'],
    ]);
});

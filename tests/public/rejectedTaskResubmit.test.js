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

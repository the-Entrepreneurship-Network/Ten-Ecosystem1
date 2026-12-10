'use strict';

/*
 * public/student-dashboard.html: "Your Domain Tasks" lists every day from
 * Day 1, so a student far into the internship had to scroll past all their
 * finished tasks each time they opened it. The first task still to hand in
 * is now marked and scrolled into view when the list renders.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../public/student-dashboard.html'), 'utf8');

function load() {
    const start = html.indexOf('function renderTaskCards(tasks)');
    const end = html.indexOf('// Updated openSubmissionModal for backend tasks', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const scrolled = [];
    const container = {
        innerHTML: '',
        querySelector(sel) {
            if (sel !== '[data-next-task="1"]') return null;
            const m = this.innerHTML.match(/<div class="task-card" data-next-task="1"[^>]*>[\s\S]*?<span class="task-number">([^<]*)</);
            return m ? { label: m[1], scrollIntoView: (opts) => scrolled.push({ label: m[1], opts }) } : null;
        },
    };
    const sandbox = { document: { getElementById: () => container }, setTimeout: (fn) => fn() };
    vm.createContext(sandbox);
    const helpers = ['_cmEsc', '_cmArg'].map((n) => html.match(new RegExp('^function ' + n + '\\(.*$', 'm'))[0]).join('\n');
    vm.runInContext(helpers + '\n' + html.slice(start, end) + '\nthis.renderTaskCards = renderTaskCards;', sandbox);
    return (tasks) => { scrolled.length = 0; sandbox.renderTaskCards(tasks); return { out: container.innerHTML, scrolled: scrolled.slice() }; };
}

const t = (day, status) => ({ _id: 'd' + day, title: 'Task ' + day, description: 'x', dayNumber: day, taskNumber: 1, status });

test('opens at the first task still to hand in, not at Day 1', () => {
    const tasks = [];
    for (let d = 1; d <= 23; d++) tasks.push(t(d, d % 2 ? 'Approved' : 'Submitted'));
    tasks.push(t(24, 'Pending'), t(25, 'Pending'));
    const { out, scrolled } = load()(tasks);
    expect((out.match(/data-next-task="1"/g) || []).length).toBe(1);
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0].label).toContain('Day 24');
});

test('a rejected task counts as still to hand in', () => {
    const { scrolled } = load()([t(1, 'Approved'), t(2, 'Rejected'), t(3, 'Pending')]);
    expect(scrolled[0].label).toContain('Day 2');
});

test('when every task is handed in nothing is marked or scrolled', () => {
    const { out, scrolled } = load()([t(1, 'Approved'), t(2, 'Submitted')]);
    expect(out).not.toContain('data-next-task');
    expect(scrolled).toHaveLength(0);
});

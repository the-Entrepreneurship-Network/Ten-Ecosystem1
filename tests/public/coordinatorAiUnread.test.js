'use strict';

/**
 * public/coordinator-dashboard.html: the AI decides only work it read (a
 * public repository whose files it was shown). For any other link it was
 * told the intern's own title and note, so the coordinator's card and the AI
 * Assistant tab must not present its "matches the task" or "approve" as if it
 * had looked: they say it did not read the work, and the coordinator opens it.
 *
 * The card's function is run as the page defines it.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../public/coordinator-dashboard.html'), 'utf8');
const start = html.indexOf('function aiEsc(x)');
const end = html.indexOf('async function aiRecheck(', start);
const page = { _escArg: (x) => JSON.stringify(String(x)) };
vm.runInNewContext(html.slice(start, end), page);

const answered = { by: 'ai', match: 'yes', reason: 'A landing page.', decision: 'approve', problems: [], draft: 'Nice.', link: { verdict: 'opens' } };
const card = (aiCheck) => page.aiCheckBlock({ _id: 's1', reviewedOnce: false, aiCheck });

describe("the coordinator's card", () => {
    it('a link the AI could not read: no "matches the task", no "approve", and the coordinator is told to open it', () => {
        const out = card(Object.assign({}, answered, { repo: null }));
        expect(out).not.toMatch(/Matches the task|Suggested: approve/);
        expect(out).toContain('The AI could not read the work behind this link, so it did not compare it with the task');
        expect(out).toContain('The AI did not read the work: open it before you decide.');
        // Nor a repository whose files GitHub would not list.
        const unread = card(Object.assign({}, answered, { repo: { public: true, empty: false, filesUnread: true, fullName: 'priya/landing' } }));
        expect(unread).not.toMatch(/Matches the task|Suggested: approve/);
    });

    it('a public repository the AI read keeps its match and suggestion', () => {
        const out = card(Object.assign({}, answered, { repo: { public: true, empty: false, filesUnread: false, fullName: 'priya/landing', language: 'HTML' } }));
        expect(out).toContain('✓ Matches the task — A landing page.');
        expect(out).toContain('Suggested: approve.');
    });

    it('a failed check still suggests asking for changes', () => {
        const out = card({ by: 'rules', match: 'unclear', decision: 'changes', problems: ['No screenshot is attached.'], link: { verdict: 'opens' }, repo: null, screenshot: { expected: true, present: false } });
        expect(out).toContain('Suggested: ask for changes.');
        expect(out).not.toContain('could not read the work');
    });
});

test('the AI Assistant tab names a submission the AI did not read', () => {
    const tab = html.slice(html.indexOf('async function loadAiSummary('), html.indexOf('function renderSubmissions('));
    expect(tab).toContain('i.ai === "unread" ? "AI: nothing missing, but it did not read the work: please open it"');
});

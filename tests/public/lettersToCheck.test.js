'use strict';

/**
 * The "Letters to Check" screen of the HR portal: it loads the list a step at a
 * time, and sends only what HR picked, a few students at a time, saying what
 * happened to each. The page's own code runs here with a made-up server; the
 * server's side is in tests/services/letterReview.test.js.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '../../public/hr-portal.html'), 'utf8');
const between = (from, to) => {
    const at = html.indexOf(from);
    return html.slice(at, html.indexOf(to, at));
};

const letter = (type, group = 'unearned') => ({ type, group, label: type, reason: 'Finish your internship.', givenAt: '2026-09-15', shown: true });
const student = (id, attendance, letters, more) => ({ id, name: 'Student ' + id, employeeId: 'TEN/TEST/' + id, domain: 'Web Development', start: '2026-08-01', end: '2026-09-15', attendance, tasks: 50, performance: 30, letters, ...more });

/** The page, with a server that answers `server(url, body)`, and HR pressing the dialog's button with `reason`. */
function open(server, reason = 'Did it on WhatsApp') {
    const els = {};
    const el = (id) => (els[id] = els[id] || { value: '', innerHTML: '', textContent: '', querySelectorAll: () => [] });
    const page = { el, asked: [], popups: [], signedOut: 0 };
    const sandbox = {
        document: { getElementById: el, querySelectorAll: () => [] }, Intl,
        handleHRSessionExpired: () => { page.signedOut += 1; },
        Swal: { fire: async (o) => { page.popups.push(o); return { isConfirmed: true, value: reason }; }, showLoading() {} },
        fetch: async (url, options = {}) => {
            const body = options.body && JSON.parse(options.body);
            const call = url.replace('/api/v2/certificate-appeals/hr/letters', '');
            page.asked.push(body ? [call, body.items.map((i) => i.id + ':' + i.types.join('+'))] : call);
            const { status = 200, ...answer } = await server(call, body);
            return { status, json: async () => (status === 504 ? JSON.parse('<html>') : answer) };
        }
    };
    vm.runInNewContext(between('function _hrEsc(', '/* ── Certificate appeals') + '\n' + between('async function certAppealPost(', '/** What the student asks for')
        + '\n' + between('/* ── Letters to Check', '/**\n * Put a piece of intern feedback')
        + '\nthis.page = { loadLetters, showLetterTab, renderLetters, decideLetters, pickLetters };', sandbox);
    Object.assign(page, sandbox.page);
    page.pick = (...keys) => page.pickLetters(true, { querySelectorAll: () => keys.map((k) => ({ dataset: { letter: k } })) });
    page.tabs = () => [...el('letterTabs').innerHTML.matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1]);
    page.names = () => [...el('lettersBox').innerHTML.matchAll(/> (Student \w+)</g)].map((m) => m[1]);
    return page;
}

/** Everything goes well, on this list. */
const good = (students, withdrawn = []) => (call, body) => {
    if (body) return { success: true, results: body.items.flatMap((i) => i.types.map((type) => ({ id: i.id, type, ok: true, message: '' }))) };
    return { success: true, students: call === '/withdrawn' ? withdrawn : students, next: null };
};

test('asks for the list step by step, and shows the lowest attendance first', async () => {
    const page = open((call) => {
        if (call === '/withdrawn') return { success: true, students: [student('z', 0, [letter('LOC', 'withdrawn')])] };
        if (call === '?after=') return { success: true, students: [student('b', 40, [letter('LOC'), letter('LOR')])], next: 'step2' };
        return { success: true, students: [student('a', 3, [letter('LOR')]), student('c', 90, [letter('LOR', 'unsent')])], next: null };
    });
    await page.loadLetters();
    expect(page.asked).toEqual(['?after=', '?after=step2', '/withdrawn']);
    expect(page.tabs()).toEqual(['Not earned (2)', 'Earned, never emailed (1)', 'Withdrawn (1)']);
    expect(page.names()).toEqual(['Student a', 'Student b']);
});

test('filters by name, attendance, month and letter', async () => {
    const page = open(good([student('a', 0, [letter('LOC')]), student('b', 5, [letter('LOR')]), student('c', undefined, [letter('LOC')], { end: null }), student('d', 60, [letter('LOC'), letter('LOR')], { end: '2026-11-02' })]));
    await page.loadLetters();
    const shown = (id, value) => { page.el(id).value = value; page.renderLetters(); const names = page.names().map((n) => n.slice(8)).sort().join(''); page.el(id).value = ''; return names; };
    expect(shown('letterSearch', ' TEST/B ')).toBe('b');
    expect(shown('letterBelow', '1')).toBe('ac');
    expect(shown('letterBelow', '10')).toBe('abc');
    expect(shown('letterEnded', 'Nov 2026')).toBe('d');
    expect(shown('letterEnded', 'No end date')).toBe('c');
    expect(shown('letterType', 'LOR')).toBe('bd');
});

test('Keep sends only what is picked, also what a search hides, two students at a time', async () => {
    const page = open(good(['a', 'b', 'c', 'd'].map((id) => student(id, 5, [letter('LOC'), letter('LOR')]))));
    await page.loadLetters();
    page.pick('a|LOC', 'a|LOR', 'b|LOR', 'c|LOC');
    page.el('letterSearch').value = 'nobody';
    page.asked.length = 0;
    await page.decideLetters('keep');
    expect(page.asked).toEqual([['/keep', ['a:LOC+LOR', 'b:LOR']], ['/keep', ['c:LOC']], '/withdrawn']);
    expect(page.popups[0]).toMatchObject({ title: 'Keep 4 letters?', html: expect.stringContaining('Student a, Student b, Student c') });
    expect(page.popups.at(-1)).toMatchObject({ title: '4 of 4 letters kept', icon: 'success' });
    // What was decided is off the list, and nothing stays picked.
    page.el('letterSearch').value = '';
    page.renderLetters();
    expect(page.names()).toEqual(['Student b', 'Student c', 'Student d']);
    expect(page.el('letterPicked').textContent).toBe('');
});

test('names each student something went wrong for, and checks the list again', async () => {
    const gone = 'This letter is not on the list any more.';
    const page = open((call, body) => (!body ? good([student('a', 5, [letter('LOC'), letter('LOR')], { name: '<img src=x>' }), student('b', 5, [letter('LOC')])])(call)
        : { success: true, results: [{ id: 'a', type: 'LOC', ok: false, message: gone }, { id: 'a', type: 'LOR', ok: false, message: gone }, { id: 'b', type: 'LOC', ok: true, message: 'The email did not go out.' }] }));
    await page.loadLetters();
    expect(page.el('lettersBox').innerHTML).toContain('&lt;img src=x&gt;');
    page.pick('a|LOC', 'a|LOR', 'b|LOC');
    page.asked.length = 0;
    await page.decideLetters('keep');
    expect(page.asked[1]).toBe('?after=');
    expect(page.popups.at(-1)).toMatchObject({ title: '1 of 3 letters kept', icon: 'warning',
        html: `<b>&lt;img src=x&gt;</b>: ${gone}<br><br><b>Student b</b>: The email did not go out.` });
    expect(page.popups.map((o) => o.html).join('')).not.toContain('<img');
});

test('stops when the server does not answer or HR is signed out', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => 'n' + i);
    const page = open((call, body) => (!body ? good(ids.map((id) => student(id, 5, [letter('LOC')])))(call)
        : body.items[0].id === 'n0' ? good()(call, body) : { status: 504 }), 'Issued by mistake.');
    await page.loadLetters();
    page.pick(...ids.map((id) => id + '|LOC'));
    page.asked.length = 0;
    await page.decideLetters('withdraw');
    expect(page.asked.filter((c) => Array.isArray(c)).map(([call, items]) => [call, items.length])).toEqual([['/withdraw', 25], ['/withdraw', 25]]);
    expect(page.popups.at(-1)).toMatchObject({ title: '25 of 60 letters withdrawn', icon: 'warning', html: 'It stopped before the end: The server did not answer. Check the list, then try the rest again.' });

    const out = open((call, body) => (body ? { status: 401, success: false } : good([student('a', 5, [letter('LOC')])])(call)));
    await out.loadLetters();
    out.pick('a|LOC');
    await out.decideLetters('withdraw');
    expect(out.signedOut).toBe(1);
    expect(out.popups.at(-1).html).toContain('Your HR session has expired. Please sign in again.');
});

test('Withdraw needs a reason, Keep does not', async () => {
    const page = open(good([student('a', 5, [letter('LOC')])]));
    await page.loadLetters();
    for (const act of ['withdraw', 'keep']) { page.pick('a|LOC'); await page.decideLetters(act); }
    const [withdraw, keep] = page.popups.filter((o) => o.inputValidator);
    expect(withdraw.inputValidator(' no ')).toBe('Write a reason. The student will see it.');
    expect(withdraw.inputValidator(withdraw.inputValue)).toBeUndefined();
    expect(keep.inputValidator('')).toBeUndefined();
});

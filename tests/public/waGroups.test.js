'use strict';

/*
 * public/js/wa-groups.js: the one list of TEN's WhatsApp groups. A student's
 * domain finds its group; a domain with none yet goes to the Founders' Office
 * SWAT tech team with the reason; the Leaders group explains itself before it
 * opens; and the old-link guard lets every current link through.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const pub = path.join(__dirname, '../../public');
const SRC = fs.readFileSync(path.join(pub, 'js/wa-groups.js'), 'utf8');

function load() {
    const win = { open: jest.fn(), confirm: jest.fn(() => true) };
    vm.runInNewContext(SRC, { window: win, document: {} });
    return win;
}

test('each domain finds its own group, and the rest get none (the SWAT tech team)', () => {
    const G = load().TEN_GROUPS;
    const name = (d) => (G.forDomain(d) || { name: null }).name;
    expect(name('Software Engineering')).toBe('Software Engineering');
    expect(G.forDomain('Software Engineering').link).toContain('ErfE0GBj6Bu7jNpHMldEKC');
    expect(name('Artificial Intelligence')).toBe('AI / ML');
    expect(name('Data Science')).toBe('Data Science');
    expect(name('MERN Stack Development')).toBe('Web Development');
    expect(name('Java Development')).toBe('Java Development');
    expect(name('JavaScript')).toBeNull();
    expect(name('Business Analyst')).toBe('Business & Strategy');
    expect(name('HR Management')).toBe('Human Resources');
    expect(name('Finance and Accounts')).toBe('Finance');
    expect(name('Space Intern')).toBe('Space Research');
    for (const d of ['Python Development', 'DevOps with AWS', 'Flutter Development', 'Vibe Coding', '']) expect(name(d)).toBeNull();
    expect(G.swat.link).toContain('FOWSnaeYPF5CEJzFiMMxzt');
    expect(G.noGroupText).toMatch(/fewer interns, or its link was reset[\s\S]*SWAT tech team for your daily scrum meeting/);
});

test('the Leaders group explains itself, with its benefits, before it opens', () => {
    const win = load();
    win.TEN_GROUPS.showLeaders();
    const text = win.confirm.mock.calls[0][0];
    expect(text).toMatch(/Domain Leaders and Sub-leaders/);
    expect(text).toMatch(/send your resume there/);
    expect(text).toMatch(/Letter of Recommendation[\s\S]*mentor[\s\S]*AI Interviewer[\s\S]*Terms and conditions apply/);
    expect(win.open).toHaveBeenCalledWith('https://chat.whatsapp.com/J6Vl0y1KxTm6zN1NFPUvMH', '_blank', 'noopener');
});

test('the old-link guard lets every current group through, and still stops an old one', () => {
    const win = load();
    let onClick = null;
    const document = { addEventListener: (t, fn, capture) => { if (t === 'click' && capture) onClick = fn; } };
    vm.runInNewContext(fs.readFileSync(path.join(pub, 'js/wa-links-paused.js'), 'utf8'), { document, window: win });
    const click = (href) => {
        const e = { target: { closest: () => ({ href }) }, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn() };
        onClick(e);
        return e.preventDefault.mock.calls.length > 0;
    };
    for (const g of win.TEN_GROUPS.groups) expect([g.name, click(g.link)]).toEqual([g.name, false]);
    expect(click(win.TEN_GROUPS.swat.link)).toBe(false);
    expect(click(win.TEN_GROUPS.leaders)).toBe(false);
    expect(click('https://chat.whatsapp.com/C1JSKfIJgLlHAn8D5kZF6o?mode=gi_t')).toBe(true);   // the old Python group
});

test('the dashboard and /groups take their links from the one list', () => {
    const dash = fs.readFileSync(path.join(pub, 'student-dashboard.html'), 'utf8');
    const groups = fs.readFileSync(path.join(pub, 'groups.html'), 'utf8');
    for (const src of [dash, groups]) {
        expect(src).toContain('<script src="/js/wa-groups.js"></script>');
        expect(src).toContain('TEN_GROUPS.showLeaders()');
        expect(src).not.toMatch(/chat\.whatsapp\.com\/(LStta1|C1JSKf|F2aHmM|GCycOH|HczXKU|BoKiGA|D5pz7B)/);   // old reset links
    }
    expect(dash.indexOf('/js/wa-groups.js')).toBeLessThan(dash.indexOf('/js/wa-links-paused.js'));
});

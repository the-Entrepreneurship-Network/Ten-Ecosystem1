'use strict';

/**
 * poster-kit: render_poster.py puts a job file into template.html's inline
 * script, and the template builds the poster with innerHTML. Job files carry
 * text copied from other people's postings, so every field has to arrive as
 * text: it must not be able to end the script element, and it must not become
 * markup on the page Chrome screenshots — except the <em> and <b> highlights
 * the kit documents for three fields.
 *
 * render_poster.py runs for real (Python, with a stand-in browser and Pillow
 * stubbed, so nothing is launched), and the page script it produced is then
 * run against a document stub that keeps what was assigned to innerHTML.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const KIT = path.join(__dirname, '../../poster-kit');
const EXAMPLE = JSON.parse(fs.readFileSync(path.join(KIT, 'job.example.json'), 'utf8'));

// Pillow is only used to crop the screenshot, and the browser is a stand-in
// that writes an empty file where the screenshot would go.
const PY = `
import runpy, sys, types
pil = types.ModuleType("PIL")
class _Size:
    def __eq__(self, other): return True
    def __ne__(self, other): return False
class Image:
    @staticmethod
    def open(path):
        return types.SimpleNamespace(size=_Size())
pil.Image = Image
sys.modules["PIL"] = pil
script, sys.argv = sys.argv[1], sys.argv[1:]
runpy.run_path(script, run_name="__main__")
`;

let tmp;
let browser;
beforeAll(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-kit-'));
    browser = path.join(tmp, 'fake-browser');
    fs.writeFileSync(browser, '#!/usr/bin/env bash\nfor a in "$@"; do case "$a" in --screenshot=*) : > "${a#--screenshot=}";; esac; done\n', { mode: 0o755 });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** The HTML page render_poster.py hands the browser for this job. */
function page(job) {
    const dir = fs.mkdtempSync(path.join(tmp, 'job-'));
    const jobFile = path.join(dir, 'job.json');
    fs.writeFileSync(jobFile, JSON.stringify(job));
    const out = path.join(dir, 'poster.png');
    const r = spawnSync('python3', ['-I', '-c', PY, path.join(KIT, 'render_poster.py'), jobFile, '-o', out, '--keep-html', '--browser', browser],
        { encoding: 'utf8', timeout: 60000 });
    if (r.status !== 0) throw new Error(`render_poster.py failed: ${r.stderr}`);
    return fs.readFileSync(path.join(dir, 'poster.html'), 'utf8');
}

/** Run the page's script as a browser would delimit it: from <script> to the first </script. */
function render(html) {
    const open = html.indexOf('<script>') + '<script>'.length;
    const close = html.toLowerCase().indexOf('</script', open);
    let markup = null;
    const poster = { set innerHTML(v) { markup = String(v); }, get innerHTML() { return markup; } };
    const ctx = {
        document: {
            getElementById: (id) => (id === 'poster' ? poster : null),
            documentElement: { style: { setProperty() {} } },
            querySelector: () => null
        },
        window: {}
    };
    vm.createContext(ctx);
    vm.runInContext(html.slice(open, close), ctx, { timeout: 5000 });
    return { markup, ctx, rest: html.slice(close) };
}

const tagsIn = (markup) => [...markup.matchAll(/<([a-z0-9]+)\b/gi)].map((m) => m[1].toLowerCase());
const TEMPLATE_TAGS = ['div', 'span', 'h1', 'h3', 'p', 'img', 'svg', 'path', 'rect', 'circle', 'br', 'em', 'b'];
const clone = (o) => JSON.parse(JSON.stringify(o));

test('no field can end the template\'s script element', () => {
    const job = clone(EXAMPLE);
    job.footer.follow_name = '</script><script>window.__INJECTED__ = 1</script>';
    job.headline.role = 'Analyst </SCRIPT ><!-- & -->';
    const html = page(job);
    const { ctx, markup, rest } = render(html);

    // The first </script the parser meets is the template's own closing tag…
    expect(rest).toBe(fs.readFileSync(path.join(KIT, 'template.html'), 'utf8').slice(
        fs.readFileSync(path.join(KIT, 'template.html'), 'utf8').toLowerCase().lastIndexOf('</script')));
    // …so the script saw every value exactly as written, and ran to the end.
    expect(JSON.parse(JSON.stringify(ctx.DATA.footer))).toEqual(job.footer);
    expect(ctx.DATA.headline.role).toBe(job.headline.role);
    expect(ctx.window.__RENDERED__).toBe(true);
    expect(ctx.window.__INJECTED__).toBeUndefined();
    expect(markup).toContain('&lt;/script&gt;&lt;script&gt;window.__INJECTED__ = 1&lt;/script&gt;');
});

test('job text is shown as text, not obeyed as markup', () => {
    const job = clone(EXAMPLE);
    job.headline.role = '<iframe src="file:///etc/hostname"></iframe>';
    job.hero.caption = 'Hi <img src=x onerror="window.__X=1"> <em onclick="x()">there</em>';
    job.headline.blurb = '<object data="file:///etc/hostname"></object><em>kept</em>';
    job.footer.left = '<b style="color:red">styled</b> <B>loud</B>';
    job.brand.primary = '"><iframe src="file:///etc/hostname">';
    job.brand.tagline = ['<svg onload="window.__X=1">'];
    job.facts[0] = { icon: '__proto__', label: '<i>R&D</i>', value: 'a"b\'c' };
    job.why = { items: [{ icon: 'constructor', text: '<marquee>x</marquee>' }] };
    const { markup, ctx } = render(page(job));

    expect([...new Set(tagsIn(markup))].filter((t) => !TEMPLATE_TAGS.includes(t))).toEqual([]);
    expect(markup).not.toMatch(/<[^>]+\son[a-z]+\s*=/i);
    expect(markup).not.toMatch(/<img[^>]*src="x"/);
    expect(markup).toContain('<div class="rolebadge">&lt;iframe src=&quot;file:///etc/hostname&quot;&gt;&lt;/iframe&gt;</div>');
    expect(markup).toContain('&lt;em onclick=&quot;x()&quot;&gt;there</em>');
    expect(markup).toContain('<div class="blurb">&lt;object data=&quot;file:///etc/hostname&quot;&gt;&lt;/object&gt;<em>kept</em></div>');
    expect(markup).toContain('&lt;b style=&quot;color:red&quot;&gt;styled</b> <B>loud</B>');
    expect(markup).toContain('stroke="&quot;&gt;&lt;iframe src=&quot;file:///etc/hostname&quot;&gt;"');
    expect(markup).toContain('<div class="lb">&lt;I&gt;R&amp;D&lt;/I&gt;</div>');
    expect(markup).toContain('<div class="vl">a&quot;b&#39;c</div>');
    expect(ctx.window.__X).toBeUndefined();
});

test('a normal job keeps its text, line breaks and documented highlights, with quotes escaped', () => {
    const { markup } = render(page(clone(EXAMPLE)));
    expect(markup).toContain('<div class="blurb">Work alongside a product analytics team on live consumer data and ship dashboards that <em>real teams use</em> every single day.</div>');
    expect(markup).toContain('<div class="hero-cap">Solving today&#39;s problems for a <em>brighter tomorrow.</em></div>');
    expect(markup).toContain('<p>I post verified <b>fresher jobs, internships</b> and <b>early-career opportunities</b> every day.</p>');
    expect(markup).toContain('<div class="rolebadge">Data Analyst Intern</div>');
    expect(markup).toContain('<div class="vl">Data<br>Analytics</div>');
    expect(markup).toContain('<div class="lb">COMPANY</div>');
    expect(markup).toContain('<div class="accent-note">Freshers<br>Are Welcome<span class="u"></span></div>');
    expect(markup).toContain('<div class="vl">₹25,000 / mo</div>');
    expect(markup).toContain('B.E. &nbsp;|&nbsp; B.Tech');
    expect(markup).toContain('stroke="#0A66C2"');
    expect([...new Set(tagsIn(markup))].filter((t) => !TEMPLATE_TAGS.includes(t))).toEqual([]);
});

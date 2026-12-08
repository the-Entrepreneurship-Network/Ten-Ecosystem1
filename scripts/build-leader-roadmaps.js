#!/usr/bin/env node
// Builds one A4 PDF per leader roadmap in docs/leader-roadmaps/, with the
// domain's team (from the owner's Excel) on the cover. With --excel it also
// lists the domains that have a leader but no roadmap yet: make those next.
//
//   node scripts/build-leader-roadmaps.js --excel <TEN-Domain-Leaders.xlsx> --out <folder>
//
// Names come only from the Excel, at build time: the repository is public, so
// no names go in docs/leader-roadmaps/. Read docs/leader-roadmaps/README.md first.

const fs = require("fs");
const os = require("os");
const path = require("path");

const DIR = path.join(__dirname, "..", "docs", "leader-roadmaps");
const LOGO = path.join(__dirname, "..", "public", "ten-logo.png");

/** The roadmap files: every .md in the folder except README.md and _partials. */
function roadmapFiles() {
  return fs.readdirSync(DIR).filter((f) => f.endsWith(".md") && f !== "README.md" && !f.startsWith("_")).sort();
}

/** The domain a roadmap is for: its "# " line, spelled as in the Excel. */
const titleOf = (md) => ((md.match(/^# (.+)$/m) || [])[1] || "").trim();

/** "lakshyaditya kardam" -> "Lakshyaditya Kardam"; a word with any capital is left alone. */
const nameCase = (s) => s.replace(/\S+/g, (w) => (w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w));

/** Each domain's team from the Excel's Leaders tab, keyed by lower-case domain. */
function teamsFromExcel(file) {
  const XLSX = require("xlsx");
  const wb = XLSX.readFile(file, { sheetStubs: true }); // keep formula cells that were never calculated
  const ws = wb.Sheets.Leaders;
  if (!ws) throw new Error(`${file} has no "Leaders" tab`);
  const val = (sheet, ref) => {
    const c = sheet && sheet[ref];
    if (!c) return "";
    if (c.t !== "z" && c.v !== undefined && c.v !== null && c.v !== "") return String(c.v).trim();
    // A formula the spreadsheet never calculated, such as =Domains!B15.
    const m = /^(\w+)!\$?([A-Z]+)\$?(\d+)$/.exec(c.f || "");
    return m ? val(wb.Sheets[m[1]], m[2] + m[3]) : "";
  };
  const last = XLSX.utils.decode_range(ws["!ref"]).e.r + 1;
  let header = 1;
  while (header <= last && val(ws, "B" + header) !== "Domain") header++;
  if (header > last) throw new Error('No "Domain" heading in column B of the Leaders tab');
  const teams = {};
  for (let r = header + 1; r <= last; r++) {
    const domain = val(ws, "B" + r);
    if (domain) teams[domain.toLowerCase()] = { domain, leader: val(ws, "D" + r), sub1: val(ws, "F" + r), sub2: val(ws, "H" + r) };
  }
  return teams;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline Markdown: `code`, **bold** and [text](https://link); everything else is escaped text. */
function inline(text) {
  const codes = []; // set aside first, so **bold** can span code and `**kwargs` stays as typed
  return esc(text.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`))
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${esc(codes[n])}</code>`);
}

/**
 * Block Markdown, only the subset the roadmaps use: # ## ### headings,
 * paragraphs, "- " lists, "- [ ] " checklists, "1. " lists and | tables |.
 */
function render(md) {
  const lines = md.replace(/\r/g, "").split("\n");
  const out = [];
  const isList = (l) => /^(- |\d+\. )/.test(l);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) {
      i++;
    } else if ((m = /^(#{1,3}) (.+)$/.exec(line))) {
      const week = m[1] === "##" && /^Week (\d+): (.+)$/.exec(m[2].trim());
      const id = m[1] === "##" ? ` id="${m[2].trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}"` : "";
      out.push(week ? `<h2 class="week"><span class="wk">Week ${week[1]}</span>${inline(week[2])}</h2>` : `<h${m[1].length}${id}>${inline(m[2].trim())}</h${m[1].length}>`);
      i++;
    } else if (line.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const [head, , ...body] = rows; // the second row is the |---| separator
      out.push(
        `<table><thead><tr>${cells(head).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>` +
          body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") +
          "</tbody></table>"
      );
    } else if (isList(line)) {
      const ordered = /^\d/.test(line);
      const items = [];
      while (i < lines.length && isList(lines[i]) && /^\d/.test(lines[i]) === ordered) {
        let item = lines[i++].replace(/^(- |\d+\. )/, "");
        while (i < lines.length && /^\s{2,}\S/.test(lines[i])) item += " " + lines[i++].trim(); // a wrapped item
        items.push(item);
      }
      const li = (t) => (t.startsWith("[ ] ") ? `<li class="check">${inline(t.slice(4))}</li>` : `<li>${inline(t)}</li>`);
      out.push(`<${ordered ? "ol" : "ul"}>${items.map(li).join("")}</${ordered ? "ol" : "ul"}>`);
    } else {
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,3} |\|)/.test(lines[i]) && !isList(lines[i])) para.push(lines[i++].trim());
      // A line that is only a bold label ("**Topics**") is a small heading.
      if (/^\*\*[^*]+\*\*$/.test(para[0])) out.push(`<h3>${inline(para.shift().slice(2, -2))}</h3>`);
      if (!para.length) continue;
      const html = inline(para.join(" "));
      out.push(`<p${html.startsWith("<strong>Goal:</strong>") ? ' class="goal"' : ""}>${html}</p>`);
    }
  }
  return out.join("\n");
}

const CSS = `
@page {
  size: A4; margin: 16mm 15mm 18mm;
  @bottom-left { font: 7pt "JetBrains Mono", monospace; letter-spacing: .06em; text-transform: uppercase; color: #6B675E; }
  @bottom-right { content: counter(page) " / " counter(pages); font: 7pt "JetBrains Mono", monospace; color: #6B675E; }
}
@page :first { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
:root { --navy: #0A1F3C; --gold: #C9A25D; --wash: #F6F0E2; --ink: #1B2230; --muted: #6B675E; --rule: #E3DAC6; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; background: #fff; color: var(--ink); font: 9.9pt/1.45 Charter, "Bitstream Charter", "DejaVu Serif", serif; }
a { color: var(--navy); text-decoration: underline; text-decoration-color: var(--gold); text-underline-offset: 1.5pt; }
code { font: 8.6pt "JetBrains Mono", "DejaVu Sans Mono", monospace; font-feature-settings: "liga" 0, "calt" 0; background: var(--wash); padding: 0 1mm; border-radius: 1.5px; }
strong { color: var(--navy); }

.cover { height: 296mm; overflow: hidden; break-after: page; background: var(--navy); color: #EFE8D8; padding: 26mm 22mm 22mm; display: flex; flex-direction: column; }
.cover .brand { display: flex; align-items: center; gap: 5mm; font: 600 8.5pt "JetBrains Mono", monospace; letter-spacing: .14em; text-transform: uppercase; color: var(--gold); }
.cover .brand img { width: 24mm; height: 24mm; border-radius: 4mm; box-shadow: 0 0 0 0.7pt rgba(201,162,93,.5); }
.cover h1 { font: 700 40pt/1.05 Charter, "Bitstream Charter", serif; color: #fff; margin: 34mm 0 6mm; text-wrap: balance; }
.cover .lede { font-size: 13pt; line-height: 1.45; max-width: 140mm; color: #D9D1BF; margin: 0; }
.cover .facts { display: flex; gap: 8mm; margin-top: 14mm; padding-top: 6mm; border-top: 0.8pt solid rgba(201,162,93,.55); }
.cover .facts div { font: 8pt/1.4 "JetBrains Mono", monospace; letter-spacing: .06em; text-transform: uppercase; color: #BDB4A0; }
.cover .facts b { display: block; font: 700 16pt Charter, serif; letter-spacing: 0; text-transform: none; color: var(--gold); }
.cover .team { margin-top: auto; display: grid; grid-template-columns: 34mm 1fr; row-gap: 2.5mm; font-size: 12pt; }
.cover .team dt { font: 8pt/2.1 "JetBrains Mono", monospace; letter-spacing: .1em; text-transform: uppercase; color: var(--gold); }
.cover .team dd { margin: 0; color: #fff; }
.cover .team dd.open { color: #8F8B80; font-style: italic; }
.cover .made { margin-top: 10mm; font: 8pt "JetBrains Mono", monospace; color: #8F8B80; letter-spacing: .04em; }

h2 { font: 700 17pt/1.2 Charter, serif; color: var(--navy); margin: 9mm 0 3mm; padding-bottom: 2mm; border-bottom: 1.2pt solid var(--gold); break-after: avoid; }
.intro > h2:first-child, .intro > p:first-child { margin-top: 0; }
h2.week { break-before: page; border: 0; margin: 0 0 4mm; padding: 0; font-size: 20pt; text-wrap: balance; }
h2.week .wk { display: block; width: max-content; margin-bottom: 2.5mm; padding: 1mm 2.5mm; background: var(--navy); color: var(--gold); font: 600 8.5pt "JetBrains Mono", monospace; letter-spacing: .14em; text-transform: uppercase; }
h2#fresher-interview-checklist { break-before: page; }
h3 { font: 700 8pt "JetBrains Mono", monospace; letter-spacing: .1em; text-transform: uppercase; color: var(--navy); margin: 4.5mm 0 1.5mm; break-after: avoid; }
p { margin: 0 0 2.5mm; }
p.goal { background: var(--wash); border-left: 2pt solid var(--gold); padding: 2mm 3mm; }
ul, ol { margin: 0 0 2.5mm; padding-left: 5.5mm; }
li { margin: 0.5mm 0; break-inside: avoid; }
li::marker { color: var(--gold); font-weight: 700; }
ol li { margin-bottom: 1.6mm; }
ol li strong { display: block; }
li.check { list-style: none; margin-left: -5.5mm; padding-left: 6.5mm; text-indent: -6.5mm; }
li.check::before { content: ""; display: inline-block; width: 3.1mm; height: 3.1mm; border: 0.9pt solid var(--navy); border-radius: 0.6mm; margin-right: 3.4mm; vertical-align: -0.4mm; }
table { width: 100%; border-collapse: collapse; margin: 1mm 0 3mm; font-size: 9.3pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th { text-align: left; font: 600 7.6pt "JetBrains Mono", monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); padding: 1.6mm 2mm; border-bottom: 1pt solid var(--navy); }
td { padding: 1.5mm 2mm; border-bottom: 0.6pt solid var(--rule); vertical-align: top; }
td:first-child { width: 12mm; font: 600 8.6pt/1.9 "JetBrains Mono", monospace; color: var(--navy); }
td:last-child { width: 27mm; color: var(--muted); font-size: 9pt; }
.howto { columns: 2; column-gap: 8mm; font-size: 9.6pt; }
.howto h3:first-child { margin-top: 1mm; }
.howto ol, .howto ul { break-inside: avoid; }
`;

/** The whole HTML page for one roadmap: cover, intro, how to use, then the weeks. */
function htmlFor(md, howTo, team, made = new Date()) {
  const domain = titleOf(md);
  const body = md.replace(/^# .+\n/m, "");
  const cut = body.search(/^## /m);
  const intro = cut < 0 ? body : body.slice(0, cut);
  const rest = cut < 0 ? "" : body.slice(cut);
  const person = (label, name) => `<dt>${label}</dt><dd${name ? "" : ' class="open"'}>${name ? esc(nameCase(name)) : "To be chosen"}</dd>`;
  const logo = fs.existsSync(LOGO) ? `<img src="data:image/png;base64,${fs.readFileSync(LOGO).toString("base64")}" alt="">` : "";
  const month = made.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  // "How to use": its opening paragraph across the page, the rest in two columns.
  const how = render(howTo);
  const split = how.indexOf("<h3>");
  const howHtml = split < 0 ? how : `${how.slice(0, split)}<div class="howto">${how.slice(split)}</div>`;
  const pageFooter = `@page { @bottom-left { content: ${JSON.stringify(`TEN · ${domain} · leader roadmap`)}; } }`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(domain)}: leader roadmap</title><style>${CSS}${pageFooter}</style></head><body>
<section class="cover">
  <div class="brand">${logo}<span>The Entrepreneurship Network<br>Domain leader roadmap</span></div>
  <h1>${esc(domain)}</h1>
  <p class="lede">A 12-week path from basic to advanced, for the domain leader, the sub-leaders and the interns they teach. Learn it, teach it, and be ready for fresher interviews.</p>
  <div class="facts"><div><b>12 weeks</b>basic to advanced</div><div><b>5 classes</b>a week, Mon to Fri</div><div><b>8 questions</b>interview drill each week</div></div>
  ${team ? `<dl class="team">${person("Leader", team.leader)}${person("Sub-leader 1", team.sub1)}${person("Sub-leader 2", team.sub2)}</dl>` : ""}
  <p class="made">Made ${esc(month)}</p>
</section>
<section class="intro">${render(intro)}${howHtml}</section>
${render(rest)}
</body></html>`;
}

async function main(argv) {
  const arg = (name) => {
    const at = argv.indexOf(name);
    return at >= 0 ? argv[at + 1] : undefined;
  };
  const out = path.resolve(arg("--out") || path.join(os.tmpdir(), "leader-roadmaps"));
  const excel = arg("--excel");
  const teams = excel ? teamsFromExcel(excel) : {};
  const howTo = fs.readFileSync(path.join(DIR, "_how-to-use.md"), "utf8");
  fs.mkdirSync(out, { recursive: true });

  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  const made = new Set();
  try {
    for (const file of roadmapFiles()) {
      const md = fs.readFileSync(path.join(DIR, file), "utf8");
      const domain = titleOf(md);
      const team = excel ? teams[domain.toLowerCase()] || { leader: "", sub1: "", sub2: "" } : null;
      made.add(domain.toLowerCase());
      const pdf = path.join(out, `TEN-Roadmap-${domain.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`);
      const page = await browser.newPage();
      await page.setContent(htmlFor(md, howTo, team), { waitUntil: "load" });
      await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
      await page.close();
      console.log(`Built ${pdf}${team && !team.leader ? "   (the Excel names no leader for this domain)" : ""}`);
    }
  } finally {
    await browser.close();
  }
  if (excel) {
    const next = Object.values(teams).filter((t) => t.leader && !made.has(t.domain.toLowerCase()));
    console.log(next.length ? `\nThese domains have a leader but no roadmap yet. Make them next:\n${next.map((t) => `- ${t.domain}`).join("\n")}` : "\nEvery domain with a leader has a roadmap.");
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { render, inline, htmlFor, teamsFromExcel, titleOf, roadmapFiles, nameCase, DIR };

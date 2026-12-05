// Every leader roadmap keeps the layout the PDF builder and the leaders rely
// on: 12 weeks, the same six parts each week, five classes with the agreed
// rota, eight interview questions. See docs/leader-roadmaps/README.md.
const fs = require("fs");
const os = require("os");
const path = require("path");
const XLSX = require("xlsx");
const { render, inline, roadmapFiles, titleOf, teamsFromExcel, nameCase, DIR } = require("../../scripts/build-leader-roadmaps");

const PARTS = ["**Goal:**", "**Topics**", "**Learn first (free)**", "**Evening classes**", "**Hands-on task**", "**Interview questions**"];
const rota = (week) => ({ Mon: "Leader", Tue: "Sub-leader 1", Wed: "Sub-leader 2", Thu: week % 2 ? "Sub-leader 1" : "Sub-leader 2", Fri: "Leader" });
/** The lines of one part of a week: from its label to the next bold label. */
const part = (week, label) => {
  const from = week.indexOf(label) + label.length;
  const to = week.slice(from).search(/^\*\*/m);
  return week.slice(from, to < 0 ? undefined : from + to).split("\n");
};

const files = roadmapFiles();

test("there are roadmaps", () => {
  expect(files.length).toBeGreaterThan(0);
});

for (const file of files) describe(file, () => {
  const md = fs.readFileSync(path.join(DIR, file), "utf8");
  const weeks = md.split(/^## /m).filter((s) => s.startsWith("Week "));

  test("has its title, Before week 1, twelve weeks in order and the checklist", () => {
    expect(titleOf(md)).not.toBe("");
    expect(md).toMatch(/^## Before week 1$/m);
    expect(weeks.map((w) => Number((/^Week (\d+): \S/.exec(w) || [])[1]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const checklist = md.split(/^## Fresher interview checklist$/m)[1] || "";
    expect((checklist.match(/^- \[ \] \S/gm) || []).length).toBeGreaterThanOrEqual(10);
  });

  test.each(weeks.map((w, i) => [i + 1, w]))("week %i has its six parts in order", (n, week) => {
    const at = PARTS.map((label) => week.indexOf(label));
    expect([n, at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1]))]).toEqual([n, true]);
  });

  test.each(weeks.map((w, i) => [i + 1, w]))("week %i has five classes with the agreed rota", (n, week) => {
    const rows = part(week, "**Evening classes**")
      .filter((l) => /^\| *(Mon|Tue|Wed|Thu|Fri) *\|/.test(l))
      .map((l) => l.replace(/^\||\|\s*$/g, "").split("|").map((c) => c.trim()));
    expect(rows.map((r) => r[0])).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri"]);
    expect(rows.map((r) => r[2])).toEqual(Object.values(rota(n)));
    expect(rows[4][1]).toMatch(/^Review and interview drill: \S/);
  });

  test.each(weeks.map((w, i) => [i + 1, w]))("week %i has 2 to 5 free resources and 8 interview questions", (n, week) => {
    const resources = part(week, "**Learn first (free)**").filter((l) => /^- \[[^\]]+\]\(https:\/\/[^)\s]+\) \(/.test(l));
    expect(resources.length).toBeGreaterThanOrEqual(2);
    expect(resources.length).toBeLessThanOrEqual(5);
    const questions = part(week, "**Interview questions**").filter((l) => /^\d+\. \*\*.+?\*\* \S/.test(l));
    expect(questions.map((q) => Number(q.split(".")[0]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  test("uses only https links, and keeps TEN's wording rules", () => {
    const links = [...md.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
    expect(links.filter((u) => !/^https:\/\/[^\s]+$/.test(u))).toEqual([]);
    // Never promise a job (database "guarantees" such as ACID are fine).
    expect(md).not.toMatch(/guaranteed? (a )?(job|placement|internship|stipend|selection)|(job|placement)s? (is |are )?guaranteed|100% (job|placement)|assured (job|placement)/i);
    // The repository is public: no phone numbers or email addresses here.
    expect(md).not.toMatch(/[\w.+-]+@(?!example\.(com|org)\b)[\w-]+\.[a-z]{2,}|\b\d{5} ?\d{5}\b/i);
  });
});

describe("the PDF builder", () => {
  test("renders the Markdown the roadmaps use, and nothing unsafe", () => {
    expect(inline("**What does `==` do?** It compares values.")).toBe("<strong>What does <code>==</code> do?</strong> It compares values.");
    expect(inline("`**kwargs` and [docs](https://docs.python.org/3/)")).toBe('<code>**kwargs</code> and <a href="https://docs.python.org/3/">docs</a>');
    expect(inline("[x](javascript:alert(1)) <script>")).toBe("[x](javascript:alert(1)) &lt;script&gt;");
    expect(render("**Hands-on task**\nBuild it. Done when:\n- it runs\n- [ ] ticked")).toBe(
      '<h3>Hands-on task</h3>\n<p>Build it. Done when:</p>\n<ul><li>it runs</li><li class="check">ticked</li></ul>'
    );
    expect(render("## Week 3: Loops\n\n| Day | Class | Teaches |\n|---|---|---|\n| Mon | Loops | Leader |")).toBe(
      '<h2 class="week"><span class="wk">Week 3</span>Loops</h2>\n<table><thead><tr><th>Day</th><th>Class</th><th>Teaches</th></tr></thead><tbody><tr><td>Mon</td><td>Loops</td><td>Leader</td></tr></tbody></table>'
    );
  });

  test("reads each domain's team from the owner's Excel, even a formula the spreadsheet never calculated", () => {
    const file = path.join(os.tmpdir(), `leaders-${process.pid}.xlsx`);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, { "!ref": "A1:B2", B2: { t: "s", v: "Python Development" } }, "Domains");
    XLSX.utils.book_append_sheet(
      wb,
      {
        "!ref": "A1:H4",
        B2: { t: "s", v: "Domain" },
        B3: { t: "s", f: "Domains!B2" },
        D3: { t: "s", v: "asha rao " },
        F3: { t: "s", v: "Ravi" },
        B4: { t: "s", v: "Web Development" },
      },
      "Leaders"
    );
    XLSX.writeFile(wb, file);
    try {
      const teams = teamsFromExcel(file);
      expect(teams["python development"]).toEqual({ domain: "Python Development", leader: "asha rao", sub1: "Ravi", sub2: "" });
      expect(teams["web development"].leader).toBe("");
    } finally {
      fs.unlinkSync(file);
    }
    expect(nameCase("asha rao")).toBe("Asha Rao");
    expect(nameCase("Mohammed McKay")).toBe("Mohammed McKay");
  });
});

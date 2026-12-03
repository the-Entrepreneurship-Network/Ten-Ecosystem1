const fs = require("fs");
const path = require("path");
const { buildDayTasks, barFor, tasksForDay, nextExtraDay } = require("../../utils/autoTaskCurriculum");
const { DOMAINS_TECH, DOMAINS_BUSINESS, DOMAIN_TEMPLATES } = require("../../utils/autoTaskTemplates");

const pool = Array.from({ length: 8 }, (_, i) => ({ t1: `Skill ${i + 1}`, d1: `Do skill ${i + 1}.` }));
const strip = (title) => title.replace(/^\[Day \d+\] /, "");

describe("domain task curriculum", () => {
  test("the first four days teach the eight skills as written", () => {
    const titles = [1, 2, 3, 4].flatMap((d) => buildDayTasks(pool, d, true).map((t) => strip(t.title)));
    expect(titles).toEqual(pool.map((p) => p.t1));
  });

  test.each([true, false])("no task repeats over a 3-month internship (tech=%s)", (isTech) => {
    const seen = new Set();
    for (let day = 1; day <= 90; day++) {
      for (const t of buildDayTasks(pool, day, isTech)) {
        const key = strip(t.title);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });

  test("later tasks are harder than early ones", () => {
    expect(buildDayTasks(pool, 3, true)[0].difficulty).toBe("Beginner");
    expect(buildDayTasks(pool, 17, true)[0].difficulty).toBe("Intermediate");
    expect(buildDayTasks(pool, 40, true)[0].description).toMatch(/production-ready/);
  });

  test.each([true, false])("every day asks for more than the day before, with no last day (tech=%s)", (isTech) => {
    for (let day = 1; day < 400; day++) {
      const today = barFor(day, isTech), next = barFor(day + 1, isTech);
      const more = next.keep.length > today.keep.length || next.workload > today.workload;
      expect([day, more]).toEqual([day, true]);
      expect(next.keep.length).toBeGreaterThanOrEqual(today.keep.length);
    }
    expect(buildDayTasks(pool, 250, isTech)[0].description).toContain("Level 250.");
  });

  test("a day shows what is new and what to keep doing", () => {
    expect(buildDayTasks(pool, 1, true)[0].description).toBe("Do skill 1. Level 1. New today: Put your code on GitHub with a README that says how to run it.");
    expect(buildDayTasks(pool, 3, true)[0].description).toContain("New today: Add automated tests for the main cases. Keep doing: README, input checks.");
    expect(buildDayTasks(pool, 14, true)[0].description).toContain("New today: Make it handle 10,000 records");
    expect(buildDayTasks(pool, 14, false)[0].description).toContain("New today: Size it for 10,000 people");
  });
});

describe("tasks for any day of a student's domain", () => {
  test("every domain has its eight skill templates", () => {
    for (const d of DOMAINS_TECH.concat(DOMAINS_BUSINESS)) {
      expect([d, DOMAIN_TEMPLATES[d] && DOMAIN_TEMPLATES[d].length]).toEqual([d, 8]);
    }
  });

  test("builds two tasks for any day, matching the domain in any case", () => {
    const [a, b] = tasksForDay("python development", 400);
    expect(a.title).toMatch(/^\[Day 400\] /);
    expect(b.description).toContain("Level 400.");
    expect(tasksForDay("Human Resources", 2)).toHaveLength(2);
  });

  test("a domain with no templates gets none, as before", () => {
    expect(tasksForDay("Underwater Basket Weaving", 3)).toEqual([]);
  });
});

describe("after the internship period, one more day once everything is handed in", () => {
  const today = new Date(2026, 11, 3);
  const yesterday = new Date(2026, 11, 2, 15);
  const row = (dayNumber, status, unlockedAt = yesterday) => ({ dayNumber, status, unlockedAt });
  const plan = [row(29, "Approved"), row(30, "Auto-Approved"), row(30, "Submitted")];

  test("opens the next day when every task is handed in", () => {
    expect(nextExtraDay(plan, 30, today)).toBe(31);
    expect(nextExtraDay(plan.concat(row(31, "Submitted"), row(31, "Approved")), 30, today)).toBe(32);
  });

  test.each(["Pending", "Rejected"])("waits while a task is %s", (status) => {
    expect(nextExtraDay(plan.concat(row(31, status)), 30, today)).toBeNull();
  });

  test("opens at most one day a day", () => {
    expect(nextExtraDay(plan.concat(row(31, "Submitted", new Date(2026, 11, 3, 9))), 30, today)).toBeNull();
  });

  test("not while the plan's own days are still opening, nor with nothing assigned", () => {
    expect(nextExtraDay([row(12, "Approved")], 30, today)).toBeNull();
    expect(nextExtraDay([], 30, today)).toBeNull();
  });
});

describe("/my-tasks uses it", () => {
  const server = fs.readFileSync(path.join(__dirname, "../../server.js"), "utf8");
  const at = server.indexOf('app.get("/my-tasks/:employeeId"');
  const route = server.slice(at, server.indexOf("\n});", at));

  test("builds each opened day from the curriculum and adds days after the plan", () => {
    expect(route).toContain("tasksForDay(student.domain, day)");
    expect(route).toContain("const next = nextExtraDay(assigned.concat(fresh), maxDays, d2);");
    expect(route).not.toContain("AutoTask");
  });

  test("no longer seeds AutoTask at start-up", () => {
    expect(server).not.toContain("AutoTask.deleteMany");
    expect(server).toContain("seedCodingQuestions: try {");
  });
});

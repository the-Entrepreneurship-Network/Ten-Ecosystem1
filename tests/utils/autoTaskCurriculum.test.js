const { buildDayTasks } = require("../../utils/autoTaskCurriculum");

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
});

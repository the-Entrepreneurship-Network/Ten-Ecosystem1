// The two daily "Your Domain Tasks" for a domain, built for any day.
//
// Each domain has 8 skill templates (utils/autoTaskTemplates.js). Days 1-4
// teach the 8 skills as written; every later 4-day block applies them to a new
// project brief, so no task repeats (before, Day 5 onward repeated Days 1-4).
//
// Every day is one level harder than the day before. Day N is Level N: it asks
// for the first N steps of BAR, one new step a day with the earlier ones kept,
// and once the steps run out the workload grows by the same amount each day.
// There is no last day: after the internship period, /my-tasks opens one more
// day at a time once everything so far is handed in (nextExtraDay).
// ponytail: 22 projects give unique briefs up to Day 92; later days reuse a
// project with a higher bar. Add projects to go further.

const { DOMAINS_TECH, DOMAINS_BUSINESS, DOMAIN_TEMPLATES } = require("./autoTaskTemplates");

const TECH_PROJECTS = [
  "Library Management System", "Hospital Appointment Booking", "E-commerce Product Catalogue",
  "Food Delivery Tracker", "Student Attendance Portal", "Personal Finance Tracker",
  "Job Board Platform", "Event Ticket Booking", "Movie Recommendation App",
  "Weather Insights Dashboard", "Inventory Management for a Shop", "Online Quiz Platform",
  "Ride Sharing Fare Estimator", "Fitness and Habit Tracker", "Real Estate Listings Portal",
  "Customer Support Ticket System", "Crop Yield and Farming Advisor", "News Aggregator",
  "Bus and Train Schedule Planner", "Restaurant Table Reservation", "Expense Splitting App",
  "Smart Parking Finder"
];

const BUSINESS_PROJECTS = [
  "a local café chain", "an ed-tech startup", "a D2C clothing brand", "a SaaS invoicing tool",
  "a hospital network", "a logistics startup", "a fintech payments app", "a co-working space",
  "an organic food brand", "a travel booking startup", "a fitness studio chain",
  "an electric scooter rental", "a recruitment agency", "a solar energy installer",
  "a mobile gaming studio", "a pharmacy chain", "a real estate developer",
  "a cloud kitchen", "a used-car marketplace", "an agritech startup",
  "a skincare brand", "a regional bank"
];

// [its name once it is a habit, what to do on the day it is new]
const BAR = {
  tech: [
    ["README", "Put your code on GitHub with a README that says how to run it."],
    ["input checks", "Check the input and show a clear message when it is wrong."],
    ["tests", "Add automated tests for the main cases."],
    ["design notes", "Explain your design choices in the README."],
    ["error handling", "Handle errors without crashing, and log what went wrong."],
    ["edge-case tests", "Add tests for edge cases: empty, very large and wrong-type input."],
    ["settings outside the code", "Move settings out of the code into a config file or environment variables."],
    ["tests on every push", "Run your tests automatically on every push, for example with GitHub Actions."],
    ["timings", "Measure how long it takes and put the numbers in the README."],
    ["production-ready one-command run", "Make it production-ready: package or deploy it so anyone can run it with one command."],
    ["security check", "Check it for security mistakes: secrets in the code, unsafe input, open permissions."],
    ["trade-offs report", "Write a short report on the trade-offs, the limits and what you would improve next."]
  ],
  business: [
    ["one-page summary", "Submit a one-page summary."],
    ["sources", "Back every point with data or a cited source."],
    ["a competitor", "Compare it with at least one competitor."],
    ["table or chart", "Put the key numbers in a table or chart."],
    ["risks", "List the main risks and how you would reduce them."],
    ["success metrics", "Pick three metrics that would show it is working."],
    ["three competitors", "Compare it with two more competitors."],
    ["budget", "Add a cost or budget estimate."],
    ["customer view", "Add the customer's or stakeholder's view, from interview notes or a short survey."],
    ["slide deck", "Present it as a short slide deck."],
    ["tested assumption", "Test one assumption with real data and say what you found."],
    ["recommendation", "End with a one-page recommendation a decision-maker could act on."]
  ]
};
const WORKLOAD_STEP = 5000;

function difficultyFor(day) {
  return day <= 7 ? "Beginner" : (day <= 20 ? "Intermediate" : "Advanced");
}

/** Day N's bar: what is new today, what is kept from earlier days, and the workload once the steps run out. */
function barFor(day, isTech) {
  const steps = BAR[isTech ? "tech" : "business"];
  const n = Math.min(day, steps.length);
  const workload = Math.max(0, day - steps.length) * WORKLOAD_STEP;
  const size = workload.toLocaleString("en-IN");
  const today = !workload ? steps[n - 1][1]
    : isTech ? `Make it handle ${size} records and note how long it takes.`
    : `Size it for ${size} people: customers, users or employees, whichever fits.`;
  return { level: day, today, keep: steps.slice(0, workload ? n : n - 1).map((s) => s[0]), workload };
}

// Returns [taskA, taskB] for one day: { title, description, difficulty }.
function buildDayTasks(pool, day, isTech) {
  const difficulty = difficultyFor(day);
  const daysPerRound = Math.ceil(pool.length / 2);
  const round = Math.floor((day - 1) / daysPerRound); // 0 = learn the skills
  const projects = isTech ? TECH_PROJECTS : BUSINESS_PROJECTS;
  const project = round > 0 ? projects[(round - 1) % projects.length] : null;
  const bar = barFor(day, isTech);
  const asks = ` Level ${day}. New today: ${bar.today}` + (bar.keep.length ? ` Keep doing: ${bar.keep.join(", ")}.` : "");

  return [0, 1].map((n) => {
    const t = pool[(day * 2 - 2 + n) % pool.length];
    if (!project) {
      return { title: `[Day ${day}] ${t.t1}`, description: t.d1 + asks, difficulty };
    }
    const brief = isTech
      ? `Apply this skill to a ${project} project.`
      : `Do this for ${project}.`;
    return {
      title: `[Day ${day}] ${t.t1}: ${isTech ? project : "for " + project}`,
      description: `${brief} ${t.d1}${asks}`,
      difficulty
    };
  });
}

/** Day `day`'s two tasks for a student's domain, or [] for a domain with no templates. */
function tasksForDay(domain, day) {
  const want = String(domain || "").trim().toLowerCase();
  const tech = DOMAINS_TECH.find((d) => d.toLowerCase() === want);
  const name = tech || DOMAINS_BUSINESS.find((d) => d.toLowerCase() === want);
  if (!name) return [];
  const pool = DOMAIN_TEMPLATES[name] || DOMAIN_TEMPLATES[tech ? "Web Development" : "Business Development"];
  return buildDayTasks(pool, day, !!tech);
}

const HANDED_IN = ["Submitted", "Approved", "Auto-Approved"];

/**
 * After the internship period: the next day to open, or null. A day opens only
 * once every task so far is handed in, and at most one a day.
 * assigned: the student's assignments ({ dayNumber, status, unlockedAt }).
 */
function nextExtraDay(assigned, lastPlanDay, startOfToday) {
  if (!assigned.length) return null;
  const last = Math.max(...assigned.map((a) => a.dayNumber || 0));
  if (last < lastPlanDay) return null;
  if (assigned.some((a) => !HANDED_IN.includes(a.status))) return null;
  if (assigned.some((a) => new Date(a.unlockedAt) >= startOfToday)) return null;
  return last + 1;
}

module.exports = { buildDayTasks, barFor, difficultyFor, tasksForDay, nextExtraDay, HANDED_IN };

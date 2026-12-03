// Builds the two daily "Your Domain Tasks" for a domain.
//
// Each domain has 8 skill templates (4 days x 2). Before this, day N used
// template (N*2-2) % 8, so Day 5 onward repeated Days 1-4 word for word for
// the whole internship. Now the first 4 days teach the 8 skills, and every
// later 4-day block applies the same skills to a new project brief, with the
// requirements growing with the difficulty level.
// ponytail: 22 projects give unique tasks up to Day 92; a 6-month tenure
// reuses projects (at Advanced level). Add projects or skills to go further.

// Bump when the generated tasks change, so server start reseeds AutoTask.
const AUTOTASK_SEED_VERSION = 2;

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

const LEVEL_STEPS = {
  Beginner: {
    tech: "Complete the core exercise and share your code or notebook with a short README.",
    business: "Complete the core exercise and submit a one-page summary."
  },
  Intermediate: {
    tech: "Add input validation, at least three test cases or checks, and a README explaining your design choices.",
    business: "Back every point with data or a cited source, and add a comparison with one competitor."
  },
  Advanced: {
    tech: "Make it production-ready: handle errors, measure performance, deploy or package it, and write a short report on what you would improve next.",
    business: "Add risks, metrics to track, and a 90-day action plan, and present it as a short slide deck."
  }
};

function difficultyFor(day) {
  return day <= 7 ? "Beginner" : (day <= 20 ? "Intermediate" : "Advanced");
}

// Returns [taskA, taskB] for one day: { title, description, difficulty }.
function buildDayTasks(pool, day, isTech) {
  const difficulty = difficultyFor(day);
  const daysPerRound = Math.ceil(pool.length / 2);
  const round = Math.floor((day - 1) / daysPerRound); // 0 = learn the skills
  const projects = isTech ? TECH_PROJECTS : BUSINESS_PROJECTS;
  const project = round > 0 ? projects[(round - 1) % projects.length] : null;
  const step = LEVEL_STEPS[difficulty][isTech ? "tech" : "business"];

  return [0, 1].map((n) => {
    const t = pool[(day * 2 - 2 + n) % pool.length];
    if (!project) {
      return { title: `[Day ${day}] ${t.t1}`, description: t.d1, difficulty };
    }
    const brief = isTech
      ? `Apply this skill to a ${project} project.`
      : `Do this for ${project}.`;
    return {
      title: `[Day ${day}] ${t.t1}: ${isTech ? project : "for " + project}`,
      description: `${brief} ${t.d1} ${step}`,
      difficulty
    };
  });
}

module.exports = { AUTOTASK_SEED_VERSION, buildDayTasks, difficultyFor };

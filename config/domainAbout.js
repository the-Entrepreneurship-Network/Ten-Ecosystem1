'use strict';

/**
 * What each internship domain is about, for the pages that describe it:
 *   ABOUT     one sentence, shown on the portal's /internships/<slug> page and
 *             on the internship aggregator (aggregator/build.js);
 *   SKILLS    the skills that sentence names, word for word, for the
 *             aggregator's listing cards and its skill search;
 *   INDUSTRY  the aggregator's industry for the domain.
 * A domain added to config/domains.js needs an entry in all three: the tests
 * in tests/routes/internshipPages.test.js and aggregator/build.test.js fail
 * until it has one.
 */

/** What the intern works on, in a sentence. Each one is a summary of that domain's task ladder. */
const ABOUT = {
    'DevOps with AWS': 'Learn to ship software the way teams run it in production: Linux, shell scripting and Git, then CI/CD pipelines, Docker, AWS, Kubernetes and Terraform.',
    'Python Development': 'Go from Python basics to working back-end code: data structures, files and object-oriented programming, then databases, web scraping, Flask and REST APIs.',
    'Java Development': 'Learn Java from the ground up: object-oriented programming, collections, files and JDBC, then Spring Boot services with CRUD, authentication and tests.',
    'Web Development': 'Build real websites: HTML, CSS and JavaScript, responsive design and deployment, then React with hooks, routing and APIs, ending in a project of your own.',
    'MERN Stack Development': 'Build full-stack apps with MongoDB, Express, React and Node: APIs, authentication, state management, file uploads, real-time features and testing.',
    'Artificial Intelligence': 'Build machine-learning models in Python: prepare and explore data, train and evaluate classifiers, engineer features and work with text through NLP.',
    'Data Science': 'Work with data in Python: cleaning, exploratory analysis, visualisation and statistics, then machine-learning models and how to evaluate them.',
    'Cyber Security': 'Learn to defend systems by understanding attacks: networking and Linux, the OWASP Top 10, cryptography, ethical hacking, malware analysis and incident response.',
    'Software Engineering': 'Learn how software is designed and built in teams: requirements, system design, design patterns, clean code, testing, and database and API design.',
    'Flutter Development': 'Build mobile apps with Flutter: widgets, layouts and navigation, state management, APIs and Firebase, animations, local storage and push notifications.',
    'Business Development': 'Analyse a real business: stakeholders, market and competitor research, Excel analysis and dashboards, revenue and financial models, ending in a strategy presentation.',
    'HR': 'Run the people side of a company: recruitment, job descriptions, interviews and onboarding, engagement and performance, HR analytics, labour law and policy writing.',
    'Space Intern': 'Study how space missions work: orbital mechanics, spacecraft systems, remote sensing and satellite data, astrophysics and mission planning, ending in a research proposal.',
    'Venture Capital': 'See how investors back startups: deal sourcing, market sizing, valuation, due diligence, term sheets and portfolio strategy, ending in a mock investment committee.',
    'Finance': 'Learn startup finance from the investor\'s side: business models, market sizing, valuation methods, due diligence, term sheets and exit strategies.'
};

/** The skills each ABOUT sentence names, in its own words. */
const SKILLS = {
    'DevOps with AWS': ['Linux', 'Shell scripting', 'Git', 'CI/CD', 'Docker', 'AWS', 'Kubernetes', 'Terraform'],
    'Python Development': ['Python', 'Data structures', 'Object-oriented programming', 'Databases', 'Web scraping', 'Flask', 'REST APIs'],
    'Java Development': ['Java', 'Object-oriented programming', 'Collections', 'JDBC', 'Spring Boot', 'Authentication', 'Testing'],
    'Web Development': ['HTML', 'CSS', 'JavaScript', 'Responsive design', 'React', 'APIs'],
    'MERN Stack Development': ['MongoDB', 'Express', 'React', 'Node', 'APIs', 'Authentication', 'State management', 'Testing'],
    'Artificial Intelligence': ['Python', 'Machine learning', 'Classifiers', 'Feature engineering', 'NLP'],
    'Data Science': ['Python', 'Data cleaning', 'Exploratory analysis', 'Visualisation', 'Statistics', 'Machine learning'],
    'Cyber Security': ['Networking', 'Linux', 'OWASP Top 10', 'Cryptography', 'Ethical hacking', 'Malware analysis', 'Incident response'],
    'Software Engineering': ['Requirements', 'System design', 'Design patterns', 'Clean code', 'Testing', 'Database design', 'API design'],
    'Flutter Development': ['Flutter', 'Navigation', 'State management', 'APIs', 'Firebase', 'Animations', 'Push notifications'],
    'Business Development': ['Market research', 'Competitor research', 'Excel', 'Dashboards', 'Financial models', 'Strategy presentation'],
    'HR': ['Recruitment', 'Job descriptions', 'Interviews', 'Onboarding', 'HR analytics', 'Labour law', 'Policy writing'],
    'Space Intern': ['Orbital mechanics', 'Spacecraft systems', 'Remote sensing', 'Satellite data', 'Astrophysics', 'Mission planning'],
    'Venture Capital': ['Deal sourcing', 'Market sizing', 'Valuation', 'Due diligence', 'Term sheets', 'Portfolio strategy'],
    'Finance': ['Business models', 'Market sizing', 'Valuation', 'Due diligence', 'Term sheets', 'Exit strategies']
};

/** The aggregator's industry for each domain: one of the industries in the aggregator PRD. */
const INDUSTRY = {
    'DevOps with AWS': 'Technology',
    'Python Development': 'Technology',
    'Java Development': 'Technology',
    'Web Development': 'Technology',
    'MERN Stack Development': 'Technology',
    'Artificial Intelligence': 'Artificial Intelligence',
    'Data Science': 'Artificial Intelligence',
    'Cyber Security': 'Technology',
    'Software Engineering': 'Technology',
    'Flutter Development': 'Technology',
    'Business Development': 'Consulting',
    'HR': 'Human Resources',
    'Space Intern': 'Space Research',
    'Venture Capital': 'Finance',
    'Finance': 'Finance'
};

module.exports = { ABOUT, SKILLS, INDUSTRY };

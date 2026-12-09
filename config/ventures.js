'use strict';

/**
 * TEN venture projects (routes/ventures.js): a real project on one of TEN's own
 * ventures, which interns in the matching domains may choose to join on top of
 * their internship. Joining changes none of their internship tasks.
 *
 * Only what may be public is here. This repository is public, so the leaders'
 * names are not: they are kept in the database (models/VentureLeader.js), set
 * on the server with scripts/venture-leader.js, and shown only to signed-in
 * interns and staff.
 *
 *   domains      the internship domains whose interns may join (shown publicly)
 *   alsoAccepts  older spellings of those domains still on some student records
 *   leadDomain   the domain whose leader leads the project
 *   summary      one line for the list of ventures and the domain pages
 *   tagline      the page's meta description (50 to 160 characters, with "TEN")
 */
const VENTURES = [
    {
        slug: 'resume-engine',
        summary: 'Build a scorer that rates how well a resume fits a job and lists the skills it is missing.',
        name: 'TEN Resume Engine',
        leadDomain: 'Artificial Intelligence',
        domains: ['Artificial Intelligence', 'Data Science'],
        alsoAccepts: ['AI'],
        tagline: 'Join TEN Resume Engine as an intern: build a resume and job-description match scorer in Python, alongside your TEN internship. Free.',
        about: 'TEN Resume Engine is one of TEN\'s own ventures: tools that help students build and improve their resumes.',
        project: 'Build a match scorer. Given a resume and a job description, it scores how well they fit, lists the skills the job asks for that the resume does not show, and explains the score in plain words.',
        skills: ['Python', 'pandas', 'NLP', 'scikit-learn'],
        milestones: [
            { title: 'Collect the data', about: 'Gather 50 or more public job descriptions and a set of sample resumes that you write or are allowed to use. Never use another person\'s real resume.' },
            { title: 'Find the skills', about: 'Pull the skills out of both texts: start with a keyword list, then improve it with NLP so that "JS" and "JavaScript" count as one skill.' },
            { title: 'Score the match', about: 'Score each resume against each job, first with TF-IDF and cosine similarity, then with sentence embeddings, and compare the two.' },
            { title: 'Explain and present', about: 'Show the score and the missing skills in a small notebook or API, write down where it goes wrong, and present it to your team.' }
        ]
    },
    {
        slug: 'news-aggregator',
        summary: 'Build a Python service that collects, de-duplicates and tags startup and tech news, served through a Flask API.',
        name: 'TEN News Aggregator',
        leadDomain: 'Python Development',
        domains: ['Python Development'],
        alsoAccepts: [],
        tagline: 'Join TEN News Aggregator as an intern: build a Python news collector with RSS feeds, SQLite and a Flask API, alongside your TEN internship.',
        about: 'TEN News Aggregator is one of TEN\'s own ventures: startup and technology news gathered in one place.',
        project: 'Build the collector: a Python service that reads public news feeds, removes duplicate stories, tags each one by topic and serves the results through a small Flask API.',
        skills: ['Python', 'RSS and APIs', 'SQLite', 'Flask'],
        milestones: [
            { title: 'Read the feeds', about: 'Fetch articles from at least five public RSS feeds and keep the title, link, source and date. Use only feeds that allow it, and pause between requests.' },
            { title: 'Store and de-duplicate', about: 'Save the articles in SQLite and skip a story that is already saved, even when two sites word its title a little differently.' },
            { title: 'Tag by topic', about: 'Tag each article with topics such as funding, AI or startups, using keyword rules that you can test.' },
            { title: 'Serve it', about: 'Build a Flask API for the latest stories, stories by topic and a search, with a README that explains how to run it.' }
        ]
    },
    {
        slug: 'book-engine',
        summary: 'Build the first TEN Book Engine website, with book search from the free Open Library API.',
        name: 'TEN Book Engine',
        leadDomain: 'Web Development',
        domains: ['Web Development', 'MERN Stack Development'],
        alsoAccepts: [],
        tagline: 'Join TEN Book Engine as an intern: build its first website, with book search from the Open Library API, alongside your TEN internship.',
        about: 'TEN Book Engine is a TEN venture for finding and sharing books. It does not have a website yet: this project builds the first one.',
        project: 'Build the first version of the TEN Book Engine website: a fast, responsive site where readers search for books, open a book\'s page and keep a reading list in their browser.',
        skills: ['HTML and CSS', 'JavaScript or React', 'REST APIs', 'Accessibility'],
        milestones: [
            { title: 'Plan the pages', about: 'Sketch the home, search and book pages for a phone and a desktop, and agree on the design with your team.' },
            { title: 'Build the pages', about: 'Build them with HTML, CSS and JavaScript, or with React, so that they work on a phone first.' },
            { title: 'Connect real data', about: 'Search for books and show their details with the free Open Library API, and keep a reading list in the browser\'s storage.' },
            { title: 'Polish and publish', about: 'Check keyboard use, colour contrast and loading speed, publish a demo on a free host, and write a README.' }
        ]
    },
    {
        slug: 'investing',
        summary: 'Research an Indian startup sector from public sources and write an investment memo.',
        name: 'TEN Investing',
        leadDomain: 'Finance',
        domains: ['Finance', 'Venture Capital', 'Business Development'],
        alsoAccepts: ['Finance and Accounts', 'Finance & Accounts', 'Business Analyst'],
        tagline: 'Join TEN Investing as an intern: research an Indian startup sector from public sources and write an investment memo, alongside your TEN internship.',
        about: 'TEN Investing is one of TEN\'s own ventures: it studies startups and how investors back them.',
        project: 'Write a sector report: choose one Indian startup sector, map its startups from public sources, size the market, compare three companies and finish with an investment memo.',
        skills: ['Market research', 'Excel or Google Sheets', 'Valuation basics', 'Report writing'],
        milestones: [
            { title: 'Map the sector', about: 'Choose a sector and list 15 to 20 startups in it, each with its source: news, company websites and public filings.' },
            { title: 'Size the market', about: 'Estimate the market from the top down and from the bottom up, and give the source of every number.' },
            { title: 'Compare three startups', about: 'Compare three of them on business model, traction, competition and risks, using public information only.' },
            { title: 'Write the memo', about: 'Write a 5 to 8 page investment memo with a clear recommendation, and present it to your team. It is a learning exercise, not investment advice.' }
        ]
    }
];

module.exports = { VENTURES };

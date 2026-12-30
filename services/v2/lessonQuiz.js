'use strict';

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../../seeds/lessonQuizzes');
let courses;

/** Every file in seeds/lessonQuizzes, by course and lesson title. A file that cannot be read costs its own course only. */
function load() {
    const all = {};
    for (const file of fs.readdirSync(DIR)) {
        try {
            Object.assign(all, JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')));
        } catch (err) {
            console.error(`[quiz] ${file} cannot be read: ${err.message}`);
        }
    }
    return all;
}

/**
 * The quiz questions of a Task Journey lesson. A lesson that several plans
 * share has one set.
 *
 * In the files the right answer comes first. Students get the options in
 * alphabetical order (numbers by size), so its place says nothing, and marking
 * works out the same order again.
 *
 * @param {{ domain: string, taskTitle: string }} lesson
 * @returns {{ question: string, options: string[], answer: number }[]} [] when the lesson has none
 */
function questionsFor(lesson) {
    courses = courses || load();
    const own = (courses[lesson.domain] || {})[lesson.taskTitle] || [];
    return own.map(([question, right, ...wrong]) => {
        const options = [right, ...wrong].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
        return { question, options, answer: options.indexOf(right) };
    });
}

module.exports = { questionsFor };

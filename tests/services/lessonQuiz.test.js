'use strict';

/**
 * Every Task Journey lesson has a quiz of its own (seeds/lessonQuizzes), which
 * is found by the lesson's course and title. Until December 2026 the later
 * lessons of nine courses asked the first lesson's questions again, and all
 * lessons of the other five the same five.
 *
 * This is also the check for anyone who edits a question on GitHub.
 */

process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/not-used';
const { ALL_TASKS, deriveTrackWeeks } = require('../../seeds/domainTasks.seed');
const { questionsFor } = require('../../services/v2/lessonQuiz');

const lessons = ALL_TASKS.concat(deriveTrackWeeks(ALL_TASKS));
const courses = [...new Set(lessons.map((t) => t.domain))];
const titles = (course) => [...new Set(lessons.filter((t) => t.domain === course).map((t) => t.taskTitle))];

describe.each(courses)('the quizzes of %s', (course) => {
    const quizzes = titles(course).map((taskTitle) => ({ taskTitle, questions: questionsFor({ domain: course, taskTitle }) }));
    const all = quizzes.flatMap((q) => q.questions);

    it('every lesson has five questions, each with four different options', () => {
        const wrong = quizzes.filter(({ questions }) => questions.length !== 5 || questions.some((q) =>
            typeof q.question !== 'string' || !q.question.trim() || q.options.length !== 4
            || q.options.some((o) => typeof o !== 'string' || !o.trim())
            || new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4));
        expect(wrong.map((q) => q.taskTitle)).toEqual([]);
    });

    it('no question is asked in two lessons', () => {
        const asked = all.map((q) => q.question.toLowerCase());
        expect(asked.filter((q, i) => asked.indexOf(q) !== i)).toEqual([]);
    });

    it('the place of the right answer gives nothing away', () => {
        const places = [0, 1, 2, 3].map((n) => all.filter((q) => q.answer === n).length / all.length);
        expect(Math.max(...places)).toBeLessThan(0.4);
        expect(Math.min(...places)).toBeGreaterThan(0.1);
    });
});

it('a lesson nobody wrote questions for has none', () => {
    expect(questionsFor({ domain: 'HR Management', taskTitle: 'No such lesson' })).toEqual([]);
    expect(questionsFor({ domain: 'No such course', taskTitle: 'HR Fundamentals' })).toEqual([]);
});

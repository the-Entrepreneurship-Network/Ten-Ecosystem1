'use strict';

/**
 * The next coding problem is harder than the hardest one the student solved.
 *
 * Levels: Easy 1, Medium 2, Hard 3, then 4, 5, ... for problems the AI wrote
 * past Hard. "Today's challenge" is the next unsolved problems above the level
 * of the hardest problem the student has solved, easiest first, at most two.
 * Going back to an easier problem for practice never lowers it.
 *
 * When nothing harder is left, the AI writes one for that student only: a
 * CodingQuestion with forEmployeeId set, which no other student and no
 * coordinator list sees. It is kept only when its own reference solution,
 * run through the code runner's sandbox, passes every test it came with, so a
 * student is never marked wrong by a broken test. That needs the runner on;
 * while it is off nothing is written (no student can submit code then anyway).
 * Nothing a student wrote goes into the prompt: only the solved problem's text.
 * A try that fails is not repeated for RETRY_MS, so a bad answer is neither
 * run again on every visit nor re-asked from the shared daily AI quota.
 */

const careerAi = require('./careerAi');

const LEVELS = { Easy: 1, Medium: 2, Hard: 3 };
const levelOf = (q) => (q && q.level) || LEVELS[q && q.difficulty] || 1;
const difficultyFor = (level) => (level <= 1 ? 'Easy' : level === 2 ? 'Medium' : 'Hard');
const byLevel = (a, b) => (levelOf(a) - levelOf(b)) || (new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

/** The hardest problem the student has solved (the latest of those), or null. */
function hardestSolved(questions, submissions) {
    let best = null, bestAt = 0;
    for (const s of submissions || []) {
        if (s.status !== 'Accepted') continue;
        const q = questions.find((x) => String(x._id) === String(s.questionId));
        const at = new Date(s.submittedAt || 0).getTime();
        if (q && (!best || levelOf(q) > levelOf(best) || (levelOf(q) === levelOf(best) && at > bestAt))) { best = q; bestAt = at; }
    }
    return best;
}

/** Ids of the problems to work on now: unsolved, above lastLevel, easiest first. */
function nextUp(questions, solvedIds, lastLevel, count = 2) {
    return questions.filter((q) => !solvedIds.has(String(q._id)) && levelOf(q) > lastLevel)
        .sort(byLevel).slice(0, count).map((q) => String(q._id));
}

const schema = () => {
    const { Type } = require('../../utils/gemini');
    const S = { type: Type.STRING };
    return {
        type: Type.OBJECT,
        properties: {
            title: S, description: S, inputFormat: S, outputFormat: S, solution: S,
            tests: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { input: S, output: S }, required: ['input', 'output'] } }
        },
        required: ['title', 'description', 'inputFormat', 'outputFormat', 'tests', 'solution']
    };
};

function promptFor(domain, prev) {
    return [
        `You set coding practice problems for interns in TEN's ${domain} virtual internship.`,
        'The intern has solved this problem:',
        `Title: ${prev.title}`,
        String(prev.description || '').slice(0, 1500),
        '',
        'Write a new problem on a related idea that is clearly harder than that one: more cases to handle,',
        'a smarter approach needed, or a larger input to process efficiently. An intern must be able to solve it in under an hour.',
        'The program reads all of standard input and prints only the answer to standard output.',
        '"title": under 60 characters, plain text.',
        '"description": the problem in 3 to 8 plain sentences with the exact rules. No markdown.',
        '"inputFormat" and "outputFormat": one or two sentences each.',
        '"tests": 6 to 8 cases of {"input", "output"}. Each input under 300 characters. Cover the edge cases.',
        '"solution": a complete Node.js program that reads stdin with require("fs").readFileSync(0, "utf8")',
        'and prints the exact expected output for every test.'
    ].join('\n');
}

const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const same = (a, b) => String(a || '').trim() === String(b || '').trim();

/**
 * A problem from the AI's answer, or null unless its solution passes all of
 * its tests in the sandbox. runSource(code, stdin) → { success, output }.
 */
async function checked(answer, runSource) {
    const tests = Array.isArray(answer && answer.tests) ? answer.tests.slice(0, 10) : [];
    if (tests.length < 4 || !clip(answer.title, 80) || clip(answer.description, 3000).length < 40 || !answer.solution) return null;
    if (tests.some((t) => typeof t.input !== 'string' || typeof t.output !== 'string' || t.input.length > 2000 || t.output.length > 2000)) return null;
    for (const t of tests) {
        const r = await runSource(String(answer.solution), t.input);
        if (!r || !r.success || !same(r.output, t.output)) return null;
    }
    return {
        title: clip(answer.title, 80),
        description: clip(answer.description, 3000),
        inputFormat: clip(answer.inputFormat, 600),
        outputFormat: clip(answer.outputFormat, 600),
        sampleInput: tests[0].input,
        sampleOutput: tests[0].output.trim(),
        testCases: tests.map((t, i) => ({ input: t.input, expectedOutput: t.output.trim(), isHidden: i >= 2 }))
    };
}

// ponytail: both in memory, so a restart may retry early; one server process (ecosystem.config.js) keeps them whole.
const making = new Set();
const failedAt = new Map();
const RETRY_MS = 6 * 60 * 60 * 1000;

/** 'making' while this student's problem is being written, 'failed' for RETRY_MS after a try failed, else null. */
function stateOf(employeeId) {
    const id = String(employeeId);
    if (making.has(id)) return 'making';
    return Date.now() - (failedAt.get(id) || 0) < RETRY_MS ? 'failed' : null;
}

/**
 * Make sure this student has a problem harder than the hardest one they
 * solved, writing one with the AI when the list has none left.
 *
 * deps: { CodingQuestion, CodingSubmission, runSource(code, stdin), runnerOn() }
 * Returns { ready } when one is there, { made } when one was written, or
 * { pending | off | failed } otherwise. Never throws.
 */
async function prepare(employeeId, domainMatch, deps) {
    const id = String(employeeId || '');
    const state = id ? stateOf(id) : 'failed';
    if (state) return state === 'making' ? { pending: true } : { failed: 'recent' };
    making.add(id);
    const fail = (why) => { failedAt.set(id, Date.now()); return { failed: why }; };
    try {
        const { CodingQuestion, CodingSubmission } = deps;
        const questions = await CodingQuestion.find({ domain: domainMatch, $or: [{ forEmployeeId: null }, { forEmployeeId: id }] }).lean();
        const subs = await CodingSubmission.find({ employeeId: id, status: 'Accepted' }).lean();
        const prev = hardestSolved(questions, subs);
        if (!prev) return { ready: true };                 // nothing solved yet: the easiest ones come first
        const solved = new Set(subs.map((s) => String(s.questionId)));
        if (nextUp(questions, solved, levelOf(prev), 1).length) return { ready: true };
        if (!deps.runnerOn()) return { off: true };

        const level = levelOf(prev) + 1;
        // The round is in the cache key, so a retry after RETRY_MS asks afresh
        // instead of re-reading an answer whose tests failed.
        const round = Math.floor(Date.now() / RETRY_MS);
        for (const attempt of [1, 2]) {
            const out = await careerAi.ask('harder-code', id,
                { prev: String(prev._id), level, attempt, round }, promptFor(prev.domain, prev), schema());
            if (out.from === 'slow') return { pending: true };   // saved when it lands; the next visit picks it up
            if (!out.result) return fail(out.from);
            const problem = await checked(out.result, deps.runSource);
            if (!problem) continue;
            const made = await CodingQuestion.create(Object.assign(problem, {
                domain: prev.domain, difficulty: difficultyFor(level), level, forEmployeeId: id, source: 'ai'
            }));
            failedAt.delete(id);
            return { made: String(made._id) };
        }
        return fail('unchecked');
    } catch (err) {
        console.warn('[adaptive-coding] ' + String((err && err.message) || err).slice(0, 160));
        return fail('error');
    } finally {
        making.delete(id);
    }
}

module.exports = { prepare, stateOf, nextUp, hardestSolved, levelOf, difficultyFor, checked, promptFor, LEVELS, RETRY_MS };

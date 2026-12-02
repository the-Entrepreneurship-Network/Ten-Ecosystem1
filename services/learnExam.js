'use strict';

/**
 * Question generation and grading for the LLM portal.
 *
 * Both jobs go to Gemini — the same model, key and client this codebase
 * already uses in production for task generation (routes/v2/studentPortal.js).
 * Questions are generated fresh from the topic's own module text at the start
 * of every attempt, which is what makes a retake's paper different from the
 * first sitting's without anybody maintaining a question bank. Written answers
 * are graded by the model against the question and the module text, with a
 * one-line reason the learner sees.
 *
 * Without a GEMINI_API_KEY the exam does not degrade into something that only
 * looks like an exam — it refuses to start, politely. The user asked for AI
 * review by name; a keyword matcher wearing its clothes is worse than an
 * honest "try again shortly".
 *
 * ponytail: grading trusts one model pass per paper. If disputed marks become
 * a support burden, add a second pass on the failures only.
 */

const TOPIC_WRITTEN = 10;   // section 1, as specified
const TOPIC_MCQ     = 10;   // section 2
const FINAL_WRITTEN = 20;   // the final is the same shape, only bigger
const FINAL_MCQ     = 30;

const TOPIC_MINUTES = 40;
const FINAL_MINUTES = 120;  // two hours, as specified

const PASS_WRITTEN = 0.6;   // 6 of 10 written answers accepted
const PASS_MCQ     = 0.6;

/**
 * The key, under whichever name this deployment set it.
 *
 * The exam was answering "the examiner is offline" on a server that had a
 * working Gemini key — under a different one of these three names. Reading one
 * name and calling the feature broken is a support ticket, not a check.
 */
function apiKey() {
    return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GEMINI_KEY || '';
}

function ready() {
    return !!apiKey();
}

/**
 * Why the examiner is unavailable, in words a person can act on. Returned to
 * HR and the admin, never to the learner — it names environment variables.
 */
function diagnose() {
    if (!apiKey()) {
        return { ok: false, reason: 'no-key',
                 detail: 'No Gemini key on this server. Set GEMINI_API_KEY (or GOOGLE_API_KEY) and restart.' };
    }
    return { ok: true, reason: 'ready', detail: 'A key is present. Run the live check to confirm the model answers.' };
}

/** One real round trip, so "it should work" can be replaced with "it does". */
async function selfTest() {
    if (!ready()) return diagnose();
    try {
        const out = await gemini('Reply with {"ok":true}. Nothing else.',
            { type: Type.OBJECT, properties: { ok: { type: Type.BOOLEAN } }, required: ['ok'] });
        return { ok: !!(out && out.ok), reason: 'live', detail: 'The model answered.' };
    } catch (err) {
        return { ok: false, reason: 'call-failed', detail: String((err && err.message) || err).slice(0, 300) };
    }
}

/**
 * Schema field types.
 *
 * These came from the Google SDK, whose only role here was to hold five
 * uppercase strings and wrap one HTTPS POST. That SDK needs the fetch API and
 * ReadableStream as globals, which this server's Node 16 does not have, so
 * loading it threw before a request was ever made. The REST API takes the same
 * strings, so every existing `Type.OBJECT` call site is unchanged.
 */
/**
 * The Gemini client now lives in utils/gemini.js.
 *
 * It was private to this file (exported as `__gemini`, "not part of the public
 * surface") until the idea agent needed the same call. Two copies would have
 * meant two retry policies and two places to edit when Google retires a model,
 * which has already taken this exam down once. Same code, one home.
 */
const { ask: gemini, Type } = require('../utils/gemini');
const { istDateKey } = require('../utils/dateKey');

/*
 * Papers and markings one learner may cause in a day (IST).
 *
 * Each is a Gemini call on the key the whole portal shares — the Career
 * Studio and the AI Coordinator's pre-checks ration their own calls because
 * of it — and the exam counted nothing: one learner could start an exam,
 * hand it in blank and start again all day, a new paper and a marking every
 * time. So the calls are counted per learner per IST day, the way the Career
 * Studio counts its own (services/v2/careerAi.js): one LearnAiCall row per
 * call, and today's rows are the count.
 *
 * The row is written BEFORE the count is read, so requests arriving together
 * cannot all pass a count none of them has added to yet; one that finds itself
 * over the allowance takes its row back out and is refused. A call that fails
 * still counts: it used the key all the same.
 *
 * Far above what anybody sits: a topic exam takes up to 40 minutes, so 20
 * papers is a very long day of exams, and marking has room for a second try
 * at every paper. LEARN_PAPERS_PER_DAY and LEARN_MARKINGS_PER_DAY change them.
 */
const intEnv = (name, fallback) => {
    const n = parseInt(process.env[name], 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const ALLOWANCE = {
    paper:   () => intEnv('LEARN_PAPERS_PER_DAY', 20),
    marking: () => intEnv('LEARN_MARKINGS_PER_DAY', 40)
};

/** Count one call against the learner's day, or refuse it: the error carries `limit` (the kind). */
async function spend(learner, kind) {
    const Call = require('../models/LearnAiCall');
    const who = String(learner);
    const since = new Date(`${istDateKey()}T00:00:00+05:30`);
    const row = await Call.create({ learner: who, kind });
    const used = await Call.countDocuments({ learner: who, kind, createdAt: { $gte: since } });
    const allowance = ALLOWANCE[kind]();
    if (used <= allowance) return;
    await Call.deleteOne({ _id: row._id }).catch(() => {});
    throw Object.assign(new Error(`today's ${kind} allowance (${allowance}) is used up`),
        { limit: kind, allowance, resetsAt: new Date(since.getTime() + 24 * 3600 * 1000) });
}

/**
 * A fresh paper for one topic (or the final, topicN = 0).
 *
 * @param {object} mod    the module from config/learnCurriculum
 * @param {number} topicN 1-based topic, or 0 for the final over every topic
 * @returns {Promise<Array<{kind, prompt, options?, answerIndex?}>>}
 */
async function generatePaper(mod, topicN) {
    const isFinal = topicN === 0;
    const wanted = { written: isFinal ? FINAL_WRITTEN : TOPIC_WRITTEN,
                     mcq:     isFinal ? FINAL_MCQ     : TOPIC_MCQ };

    const source = isFinal
        ? mod.topics.map((t) => `### ${t.title} (difficulty ${t.difficulty}/5)\n${t.technical}`).join('\n\n')
        : (() => { const t = mod.topics[topicN - 1];
                   return `### ${t.title} (difficulty ${t.difficulty}/5)\n${t.technical}\n\nIn simple terms: ${t.simple}`; })();

    const prompt = `You are setting an exam for the "${mod.name}" course.
Set questions ONLY on the material below. Difficulty should match the stated level${isFinal ? 's, mixing easy early topics with hard late ones' : ''}.
Generate exactly ${wanted.written} open written questions (each answerable in 2-6 sentences, testing understanding, not recall of exact wording) and exactly ${wanted.mcq} multiple-choice questions (4 options each, exactly one correct, plausible distractors).
Number nothing; no answer text inside prompts.

MATERIAL:
${source.slice(0, 24000)}`;

    const schema = {
        type: Type.OBJECT,
        properties: {
            written: { type: Type.ARRAY, items: { type: Type.STRING } },
            mcq: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        prompt: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        answerIndex: { type: Type.INTEGER }
                    },
                    required: ['prompt', 'options', 'answerIndex']
                }
            }
        },
        required: ['written', 'mcq']
    };

    const out = await gemini(prompt, schema);
    const written = (out.written || []).slice(0, wanted.written)
        .map((q) => ({ kind: 'written', prompt: String(q) }));
    const mcq = (out.mcq || []).slice(0, wanted.mcq)
        .filter((m) => Array.isArray(m.options) && m.options.length === 4
            && m.answerIndex >= 0 && m.answerIndex < 4)
        .map((m) => ({ kind: 'mcq', prompt: String(m.prompt),
                       options: m.options.map(String), answerIndex: m.answerIndex }));

    // A paper missing most of itself is a failed generation, not a short exam.
    if (written.length < wanted.written * 0.8 || mcq.length < wanted.mcq * 0.8) {
        throw new Error(`generation came back short (${written.length} written, ${mcq.length} mcq)`);
    }
    return [...written, ...mcq];
}

/*
 * Papers written before the click.
 *
 * A paper is one Gemini call, and under load that call has taken a full minute
 * and then failed (2026-11-26, 19:11: a 60 s timeout, then a 503 "high
 * demand") with the learner looking at "Setting your paper…" the whole time.
 * So the paper is started as soon as the exam unlocks (the topic page opening
 * after the video, the module page once the final is open) and Start only
 * collects it. Each paper is handed out once, so a retake still gets new
 * questions.
 *
 * ponytail: an in-process Map, because pm2 runs one instance. A restart only
 * means the next Start writes its paper live, as it always did.
 */
const PREPARED_TTL_MS = 30 * 60 * 1000;
const prepared = new Map();

async function writePaper(mod, topicN, learner) {
    // Charged to the learner's day before the model is asked (see spend above).
    if (learner) await spend(learner, 'paper');
    // One retry: a short or malformed paper usually comes right the next time.
    try {
        return await generatePaper(mod, topicN);
    } catch (err) {
        console.error('[learn] paper generation failed (try 1):', err.message);
        return generatePaper(mod, topicN);
    }
}

/**
 * Start writing this learner's next paper, unless one is already on its way.
 * `learner` is whose day a new paper is charged to; routes/v2/learn.js names
 * the signed-in learner on every call.
 */
function preparePaper(key, mod, topicN, learner) {
    if (!prepared.has(key)) {
        const paper = writePaper(mod, topicN, learner);
        const forget = () => { if (prepared.get(key) === paper) prepared.delete(key); };
        prepared.set(key, paper);
        paper.catch(forget);                       // a failed paper is never handed out
        const t = setTimeout(forget, PREPARED_TTL_MS);
        if (t && t.unref) t.unref();
    }
    return prepared.get(key);
}

/** The paper for the attempt starting now: the prepared one, or a fresh write. */
function takePaper(key, mod, topicN, learner) {
    const paper = preparePaper(key, mod, topicN, learner);
    prepared.delete(key);
    return paper;
}

/**
 * Grade the written section. MCQs are graded by index comparison in the route;
 * only prose needs a reader.
 *
 * @param {object} mod
 * @param {number} topicN
 * @param {Array<{prompt, answer}>} pairs
 * @param {string} [learner] whose day the marking is charged to (see spend)
 * @returns {Promise<Array<{correct: boolean, feedback: string}>>}
 */
async function gradeWritten(mod, topicN, pairs, learner) {
    if (learner) await spend(learner, 'marking');
    const topic = topicN > 0 ? mod.topics[topicN - 1] : null;
    const context = topic
        ? `${topic.title}\n${topic.technical}`
        : mod.topics.map((t) => `${t.title}: ${t.technical}`).join('\n').slice(0, 20000);

    const prompt = `You are marking a student's written exam for "${mod.name}".
For each question/answer pair, decide if the answer genuinely addresses THIS question and is substantially correct against the course material. An answer that is off-topic, empty, copied from the question, or wrong is incorrect. Be fair to imperfect wording from a learner; be unforgiving to irrelevance.
Give one short sentence of feedback each.

COURSE MATERIAL:
${context}

ANSWERS:
${pairs.map((p, i) => `Q${i + 1}: ${p.prompt}\nA${i + 1}: ${String(p.answer || '(blank)').slice(0, 1500)}`).join('\n\n')}`;

    const schema = {
        type: Type.OBJECT,
        properties: {
            results: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        correct: { type: Type.BOOLEAN },
                        feedback: { type: Type.STRING }
                    },
                    required: ['correct', 'feedback']
                }
            }
        },
        required: ['results']
    };

    const out = await gemini(prompt, schema);
    const results = (out.results || []).slice(0, pairs.length)
        .map((r) => ({ correct: !!r.correct, feedback: String(r.feedback || '').slice(0, 300) }));
    // Grade every answer or grade none — a half-marked paper is a dispute factory.
    if (results.length !== pairs.length) throw new Error('grader returned the wrong number of results');
    return results;
}

module.exports = {
    ready, diagnose, selfTest, generatePaper, gradeWritten, preparePaper, takePaper,
    TOPIC_WRITTEN, TOPIC_MCQ, FINAL_WRITTEN, FINAL_MCQ,
    TOPIC_MINUTES, FINAL_MINUTES, PASS_WRITTEN, PASS_MCQ,
    __gemini: gemini   // for the retry tests; not part of the public surface
};

'use strict';

/**
 * Claude, through Anthropic's API, for the Interview Room and the
 * coordinator's submission reviews when the admin portal picks it
 * (services/aiMeeting.js, services/aiCoordinator.js). ask() mirrors
 * utils/gemini.js: a prompt and a JSON schema in, the parsed object out.
 *
 * Needs ANTHROPIC_API_KEY in .env. Paid per token, unlike Gemini's free tier:
 * the admin portal shows the cost of each model and caps the Claude
 * interviews and reviews a month.
 *
 * Anthropic's package (@anthropic-ai/sdk) is deliberately not used, for the
 * reason utils/gemini.js gives for Google's: it needs fetch, Headers and
 * ReadableStream (Node 20), and this server runs Node 16. It threw before a
 * request was ever made, so Gemini answered every Claude interview and review.
 */

const https = require('https');

const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'];

/**
 * How long Claude may take in all, a second try included. nginx gives a page
 * 60 seconds, and when Claude does not answer, Gemini still has to within
 * them: up to 25 seconds, then its backup model.
 */
const LIMIT_MS = 30000;
const RETRY_WAIT_MS = 1000;

const apiKey = () => String(process.env.ANTHROPIC_API_KEY || '').trim();
const ready = () => !!apiKey();

/**
 * One POST to Claude, returning the parsed JSON body. A failure is reported by
 * its status and a short excerpt of the reply, never by anything that saw the
 * key. err.again: busy, or the line dropped, so asking once more can help.
 */
function post(body, headers, ms) {
    const payload = JSON.stringify(body);
    let timer;
    return new Promise((resolve, reject) => {
        const fail = (message, again) => reject(Object.assign(new Error(message), { again: !!again }));
        const req = https.request({
            host: 'api.anthropic.com',
            path: '/v1/messages',
            method: 'POST',
            headers: Object.assign({
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
                'x-api-key': apiKey(),
                'anthropic-version': '2026-10-21'
            }, headers)
        }, (res) => {
            const status = res.statusCode;
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { text += c; });
            res.on('error', (err) => fail(`Claude's reply was cut off: ${err.message}`));
            res.on('end', () => {
                if (status !== 200) return fail(`Claude returned ${status}: ${text.slice(0, 200)}`, [408, 409, 429].includes(status) || status >= 500);
                try { resolve(JSON.parse(text)); } catch (_) { fail('Claude sent a reply that was not JSON.'); }
            });
        });
        req.on('error', (err) => fail(`Claude could not be reached: ${err.message}`, true));
        timer = setTimeout(() => {
            fail(`Claude did not answer within ${LIMIT_MS / 1000} seconds.`);
            req.destroy();
        }, ms);
        req.end(payload);
    }).finally(() => clearTimeout(timer));
}

/**
 * One request; resolves to the object the schema describes. Throws when
 * Claude declines, stops early, or returns something that is not JSON,
 * so the caller can fall back.
 */
async function ask(prompt, schema, model) {
    if (!MODELS.includes(model)) throw new Error('Unknown Claude model: ' + model);
    const body = {
        model,
        max_tokens: 16000,
        // Low effort: a short question or a mark, wanted in seconds.
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: prompt }]
    };
    const headers = {};
    // Opus and Sonnet: if a safety check declines, the API retries on a model
    // that can answer. Haiku has no server-side fallback; the caller falls back to Gemini.
    if (model !== 'claude-haiku-5-5') {
        headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
        body.fallbacks = 'default';
    }
    const until = Date.now() + LIMIT_MS;
    const res = await post(body, headers, LIMIT_MS).catch(async (err) => {
        if (!err.again) throw err;
        await new Promise((r) => setTimeout(r, RETRY_WAIT_MS));
        return post(body, headers, until - Date.now());
    });
    if (res.stop_reason === 'refusal') throw new Error('Claude declined (' + ((res.stop_details && res.stop_details.category) || 'no category') + ')');
    if (res.stop_reason !== 'end_turn') throw new Error('Claude stopped early (' + res.stop_reason + ')');
    // The JSON is the last text part of the reply.
    return JSON.parse((res.content || []).filter((b) => b.type === 'text').map((b) => b.text).pop());
}

module.exports = { ask, ready, MODELS };

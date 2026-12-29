'use strict';

/**
 * @jest-environment node
 *
 * utils/claude.js against a stand-in for api.anthropic.com on this machine:
 * what it sends (the chosen model, structured JSON output, low effort, the
 * server-side fallback on Opus and Sonnet), what it asks a second time, and
 * that a decline, a stall or a cut-off answer throws, so the Interview Room
 * and the submission reviews fall back to Gemini.
 */

const http = require('http');
const https = require('https');

const SCHEMA = { type: 'object', properties: { question: { type: 'string' } }, required: ['question'], additionalProperties: false };
const KEY = 'SECRET-KEY-DO-NOT-LEAK';

let server, asked, replies, claude;
const json = (status, body) => (res) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const says = (text, extra) => json(200, Object.assign({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] }, extra));
const fails = (status, message) => json(status, { type: 'error', error: { type: 'some_error', message } });
const PROMPT = 'the prompt, with a ₹ in it';
const ask = (model = 'claude-haiku-5-5') => claude.ask(PROMPT, SCHEMA, model);
// Fake clocks for the time limit; the connection to the stand-in stays real.
const FAKE = { doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'setInterval', 'clearInterval'] };
const realTimeout = setTimeout;
const moment = () => new Promise((r) => { realTimeout(r, 30); });

beforeAll((done) => {
    server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
            asked.push({ method: req.method, url: req.url, headers: req.headers, body: JSON.parse(body) });
            replies.shift()(res, req);
        });
    }).listen(0, '127.0.0.1', done);
});
afterAll((done) => { server.close(done); });

beforeEach(() => {
    asked = []; replies = [];
    process.env.ANTHROPIC_API_KEY = KEY;
    jest.spyOn(https, 'request').mockImplementation((opts, cb) => {
        expect(opts.host).toBe('api.anthropic.com');
        return http.request(Object.assign({}, opts, { host: '127.0.0.1', port: server.address().port, agent: false }), cb);
    });
    jest.resetModules();
    claude = require('../../utils/claude');
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); delete process.env.ANTHROPIC_API_KEY; });

it('is ready only with ANTHROPIC_API_KEY', () => {
    expect(claude.ready()).toBe(true);
    process.env.ANTHROPIC_API_KEY = '  ';
    expect(claude.ready()).toBe(false);
});

it("answers on the live server's Node 16, which has no fetch, Headers or ReadableStream", async () => {
    const had = {};
    for (const name of ['fetch', 'Headers', 'Request', 'Response', 'ReadableStream']) {
        had[name] = Object.getOwnPropertyDescriptor(global, name);
        delete global[name];
        expect(typeof global[name]).toBe('undefined');
    }
    try {
        jest.resetModules();
        claude = require('../../utils/claude');
        replies = [says('{"question":"q"}')];
        expect(await ask()).toEqual({ question: 'q' });
    } finally {
        for (const name of Object.keys(had)) if (had[name]) Object.defineProperty(global, name, had[name]);
    }
});

it('asks Opus with the server-side fallback, structured output and low effort, and parses the JSON', async () => {
    // The JSON is the last text part, whatever came before it.
    const parts = [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Here it is.' }, { type: 'text', text: '{"question":"What breaks at ₹1?"}' }];
    replies = [says('', { content: parts })];
    expect(await ask('claude-opus-5-5')).toEqual({ question: 'What breaks at ₹1?' });
    expect(asked[0]).toMatchObject({ method: 'POST', url: '/v1/messages', headers: {
        'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01'
    } });
    expect(asked[0].body).toEqual({
        model: 'claude-opus-5-5', max_tokens: 16000, fallbacks: 'default',
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: PROMPT }]
    });
});

it('asks Haiku without a fallback model, which it does not have', async () => {
    replies = [says('{"question":"q"}')];
    await ask('claude-haiku-5-5');
    expect(asked[0].body.model).toBe('claude-haiku-5-5');
    expect(asked[0].body).not.toHaveProperty('fallbacks');
    expect(asked[0].headers).not.toHaveProperty('anthropic-beta');
});

it('throws on a decline, an answer that stopped early, broken JSON or an unknown model', async () => {
    replies = [
        says('', { stop_reason: 'refusal', stop_details: { category: 'cyber' } }),
        says('{"question":"half an ans"}', { stop_reason: 'max_tokens' }),
        says('not json'),
        json(200, { stop_reason: 'end_turn', content: [] }),
        (res) => res.end('<html>not even a reply</html>')
    ];
    await expect(ask('claude-sonnet-5-5')).rejects.toThrow('Claude declined (cyber)');
    await expect(ask()).rejects.toThrow('stopped early (max_tokens)');
    await expect(ask()).rejects.toThrow();
    await expect(ask()).rejects.toThrow();
    await expect(ask()).rejects.toThrow('not JSON');
    await expect(ask('gpt-5')).rejects.toThrow('Unknown Claude model');
    expect(asked).toHaveLength(5);
});

it('asks a second time when Claude is busy or the line drops, and no more than that', async () => {
    replies = [fails(529, 'Overloaded'), says('{"question":"after busy"}')];
    expect(await ask()).toEqual({ question: 'after busy' });
    replies = [(res, req) => req.socket.destroy(), says('{"question":"after a drop"}')];
    expect(await ask()).toEqual({ question: 'after a drop' });
    expect(asked).toHaveLength(4);
    replies = [fails(429, 'rate limit'), fails(503, 'try later'), says('{"question":"never asked for"}')];
    await expect(ask()).rejects.toThrow('Claude returned 503');
    expect(asked).toHaveLength(6);
});

it('does not repeat a request that will fail again, and gives the reason without the key', async () => {
    for (const [status, reason] of [[400, 'Your credit balance is too low'], [401, 'invalid x-api-key'], [404, 'model: claude-haiku-5-5']]) {
        replies = [fails(status, reason)];
        const err = await ask().catch((e) => e);
        expect(err.message).toContain(`Claude returned ${status}`);
        expect(err.message).toContain(reason);
        expect(err.message).not.toContain(KEY);
    }
    expect(asked).toHaveLength(3);
});

it('throws when the reply is cut off half-way, instead of waiting for the rest', async () => {
    replies = [(res) => { res.writeHead(200, { 'Content-Length': 500 }); res.write('{"stop_reason":"end_tu', () => res.socket.destroy()); }];
    await expect(ask()).rejects.toThrow('cut off');
});

it('gives up after 30 seconds, so Gemini can still answer within the 60 a page gets, and pays for no second try', async () => {
    let hungUp;
    const gone = new Promise((r) => { hungUp = r; });
    const reached = new Promise((r) => { replies = [(res, req) => { req.socket.on('close', hungUp); r(); }]; });
    jest.useFakeTimers(FAKE);
    let over = false;
    const answer = ask().catch((e) => e).finally(() => { over = true; });
    await reached;
    jest.advanceTimersByTime(29999);
    await moment();
    expect(over).toBe(false);
    jest.advanceTimersByTime(1);
    expect((await answer).message).toBe('Claude did not answer within 30 seconds.');
    await gone;
    expect(asked).toHaveLength(1);
});

it('gives the second try only what is left of the 30 seconds', async () => {
    let breakFirst, askedAgain;
    const second = new Promise((r) => { askedAgain = r; });
    const first = new Promise((r) => { replies = [(res) => { breakFirst = () => fails(500, 'broken')(res); r(); }, () => askedAgain()]; });
    jest.useFakeTimers(FAKE);
    let over = false;
    const answer = ask().catch((e) => e).finally(() => { over = true; });
    await first;
    jest.advanceTimersByTime(20000);
    breakFirst();
    await moment();
    jest.advanceTimersByTime(1000);   // the pause before asking again
    await second;
    jest.advanceTimersByTime(8999);
    await moment();
    expect(over).toBe(false);
    jest.advanceTimersByTime(1);
    expect((await answer).message).toBe('Claude did not answer within 30 seconds.');
});

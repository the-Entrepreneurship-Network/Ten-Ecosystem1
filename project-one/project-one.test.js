'use strict';

const { LANGUAGES, parseCommand, languageOf } = require('./app/languages');
const { createServer, validate } = require('./server');

describe('offline commands', () => {
  test.each([
    ['Remember that I like tea.', { action: 'remember', text: 'I like tea' }],
    ['note buy milk', { action: 'note', text: 'buy milk' }],
    ['Remind me in 10 minutes to call home', { action: 'remind', text: 'call home', minutes: 10 }],
    ['remind me to call home in an hour', { action: 'remind', text: 'call home', minutes: 60 }],
    ['remind me to call home', { action: 'remindNoTime' }],
    ['show my notes', { action: 'list:notes' }],
    ['یاد رکھو کہ مجھے چائے پسند ہے۔', { action: 'remember', text: 'مجھے چائے پسند ہے' }],
    ['نوٹ دکھاؤ', { action: 'list:notes' }],
    ['مجھے ۱۰ منٹ بعد گھر فون کرنا یاد دلانا', { action: 'remind', text: 'گھر فون کرنا', minutes: 10 }],
    ['مجھے 2 گھنٹے بعد meeting یاد دلانا', { action: 'remind', text: 'meeting', minutes: 120 }],
    ['mujhe 5 minute baad call karna yaad dilana', { action: 'remind', text: 'call karna', minutes: 5 }],
    ['मुझे १० मिनट बाद घर फ़ोन करना याद दिलाना।', { action: 'remind', text: 'घर फ़ोन करना', minutes: 10 }],
    ['मुझे 2 घंटे बाद meeting याद दिलाना', { action: 'remind', text: 'meeting', minutes: 120 }],
    ['मेरे नोट्स दिखाओ', { action: 'list:notes' }],
    ['नोट दिखाओ', { action: 'list:notes' }],
    ['रिमाइंडर दिखाओ', { action: 'list:reminders' }],
    ['हालचाल क्या है भाई', null],
    ['What is the capital of Japan?', null]
  ])('%s', (said, expected) => expect(parseCommand(said)).toEqual(expected));

  test('28 languages, each with a valid voice tag and letters, and no unknown text', () => {
    expect(Object.keys(LANGUAGES)).toHaveLength(28);
    for (const [code, { speech, script, text }] of Object.entries(LANGUAGES)) {
      expect(new Intl.Locale(speech).language).toBe(code);
      expect(script).toBeInstanceOf(RegExp);
      expect(Object.keys(LANGUAGES.en.text)).toEqual(expect.arrayContaining(Object.keys(text)));
    }
  });

  test('a fully translated language has every text, and its own help examples work', () => {
    for (const { text } of [LANGUAGES.en, LANGUAGES.hi, LANGUAGES.ur]) {
      expect(Object.keys(text).sort()).toEqual(Object.keys(LANGUAGES.en.text).sort());
      const examples = text.help.split('\n').filter((l) => l.startsWith('• ')).slice(0, 3);
      expect(examples.map((l) => parseCommand(l.slice(2)).action)).toEqual(['remember', 'note', 'remind']);
    }
  });

  test('the voice follows the reply, not the menu', () => {
    expect(languageOf('آپ کیسے ہیں', 'en')).toBe('ur');
    expect(languageOf('सब बढ़िया है भाई', 'en')).toBe('hi');
    expect(languageOf('नमस्कार', 'mr')).toBe('mr');
    expect(languageOf('வணக்கம்', 'en')).toBe('ta');
    expect(languageOf('Hello', 'ur')).toBe('en');
    expect(languageOf('123', 'ur')).toBe('ur');
  });
});

test('validate refuses anything but a well-formed conversation', () => {
  const user = { role: 'user', text: 'hi' };
  expect(validate({ messages: [user] })).toEqual({ messages: [user], memory: [], lang: 'en' });
  const bad = [
    null, {}, { messages: [] }, { messages: [user, user, user] },
    { messages: [{ role: 'system', text: 'x' }] },
    { messages: [{ role: 'user', text: 'x'.repeat(8001) }] },
    { messages: [user], memory: [{}] },
    { messages: [user], lang: 'constructor' }
  ];
  for (const body of bad) expect(validate(body)).toBeNull();
});

describe('server', () => {
  const realFetch = global.fetch;
  const question = JSON.stringify({ messages: [{ role: 'user', text: 'hi' }], memory: ['likes tea'] });
  let server, base;

  const start = (env) => new Promise((done) => {
    server = createServer(env).listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; done(); });
  });
  const ask = (body, type = 'application/json', to = 'chat') => realFetch(base + '/api/' + to, { method: 'POST', headers: { 'content-type': type }, body });

  afterEach(() => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
    return new Promise((done) => { server.close(done); server.closeAllConnections(); });
  });

  test('serves only the app, and checks requests', async () => {
    await start({});
    expect((await realFetch(base + '/')).status).toBe(200);
    for (const p of ['/.env', '/server.js', '/..%2fserver.js', '/constructor']) expect((await realFetch(base + p)).status).toBe(404);
    expect((await ask(question, 'text/plain')).status).toBe(415);
    expect((await ask('{bad')).status).toBe(400);
    expect((await ask(question)).status).toBe(503);
    expect((await ask('{"audio":"not base64!"}', undefined, 'listen')).status).toBe(400);
    expect((await ask('{"text":""}', undefined, 'speak')).status).toBe(400);
    expect((await ask('{"text":"hi"}', undefined, 'speak')).status).toBe(503);
  });

  test('voice: hears the language, and returns the reply as audio', async () => {
    await start({ GEMINI_API_KEY: 'test-key' });
    const answer = (part) => { global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [part] } }] }) })); };
    answer({ text: '{"text":" হ্যালো ","language":"bn-IN"}' });
    expect(await (await ask('{"audio":"UklGRg=="}', undefined, 'listen')).json()).toEqual({ text: 'হ্যালো', lang: 'bn' });
    answer({ text: '{"text":"Bonjour","language":"fr"}' });
    expect(await (await ask('{"audio":"UklGRg=="}', undefined, 'listen')).json()).toEqual({ text: 'Bonjour', lang: null });
    answer({ inlineData: { mimeType: 'audio/wav', data: 'UklGRg==' } });
    const spoken = await ask('{"text":"হ্যালো"}', undefined, 'speak');
    expect(spoken.headers.get('content-type')).toBe('audio/wav');
    expect(await spoken.text()).toBe('RIFF');
  });

  test.each([
    ['GEMINI_API_KEY', { candidates: [{ content: { parts: [{ text: 'Hello' }] } }] }],
    ['ANTHROPIC_API_KEY', { content: [{ type: 'text', text: 'Hello' }] }]
  ])('%s: returns the reply, and an error without the key', async (name, answer) => {
    await start({ [name]: 'test-key' });
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => answer }));
    expect(await (await ask(question)).json()).toEqual({ reply: 'Hello' });
    expect(global.fetch.mock.calls[0][1].body).toContain('likes tea');

    jest.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = jest.fn(async () => ({ ok: false, status: 401 }));
    const failed = await ask(question);
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain('test-key');
  });
});

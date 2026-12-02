'use strict';

/**
 * POST /submit-task had no rate limit of its own (the /api limiter does not
 * cover it), and every hand-in stores up to two 25 MB files, opens the link,
 * asks GitHub with the server's token and may ask the AI. One student could
 * send them as fast as the connection allowed.
 *
 * The route lives inline in server.js, so its limiter's options are read from
 * the source and run with the real express-rate-limit behind a stand-in route.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');
const rateLimit = require('express-rate-limit');

const SERVER = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

function limiterOptions(scope) {
    const head = 'const submitTaskLimiter = rateLimit(';
    const at = SERVER.indexOf(head);
    if (at < 0) throw new Error('no submitTaskLimiter in server.js');
    const src = SERVER.slice(at + head.length, SERVER.indexOf('\n});', at) + 2);
    // eslint-disable-next-line no-new-func
    return new Function(...Object.keys(scope), `"use strict"; return (${src});`)(...Object.values(scope));
}

test('the limiter runs first, before the upload is stored and before anything else', () => {
    const line = SERVER.slice(SERVER.indexOf('app.post("/submit-task"'), SERVER.indexOf('\n', SERVER.indexOf('app.post("/submit-task"')));
    expect(line).toBe('app.post("/submit-task", submitTaskLimiter, requireStudentSession, (req, res, next) => {');
    expect(SERVER.indexOf('const submitTaskLimiter = rateLimit(')).toBeLessThan(SERVER.indexOf('app.post("/submit-task"'));
});

test('20 hand-ins in 15 minutes per signed-in student; the 21st gets a message the dashboard shows', async () => {
    // rateLimitKey in server.js keys a signed-in student by their Employee ID.
    const options = limiterOptions({ rateLimitKey: (req) => 'u:' + req.get('x-student') });
    expect(options).toMatchObject({ windowMs: 15 * 60 * 1000, max: 20 });

    const app = express();
    app.post('/submit-task', rateLimit(options), (req, res) => res.json({ success: true, message: 'Task Submitted Successfully' }));
    const send = (who) => request(app).post('/submit-task').set('x-student', who);

    for (let i = 0; i < 20; i++) expect((await send('TEN/WEB/1005')).status).toBe(200);
    const r = await send('TEN/WEB/1005');
    expect(r.status).toBe(429);
    // public/student-dashboard.html shows data.message when success is false.
    expect(r.body).toEqual({ success: false, message: expect.stringMatching(/wait a few minutes/) });
    // Another student is not held up by the first one's count.
    expect((await send('TEN/WEB/1006')).status).toBe(200);
});

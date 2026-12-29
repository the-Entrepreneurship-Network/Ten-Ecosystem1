'use strict';

/**
 * The production server runs Node 16, which has no fetch, Headers or
 * ReadableStream. Every feature built on the @google/genai SDK failed there
 * with "ReadableStream is not defined" (AI task feedback, task, quiz, coding
 * and daily-learning generation), and every Claude interview and review built
 * on @anthropic-ai/sdk with "`fetch` is not defined as a global". CI's newer
 * Node has them all, so no other test notices. utils/gemini.js and
 * utils/claude.js talk to the REST APIs instead. Nothing may load either SDK.
 */
const { execSync } = require('child_process');
const path = require('path');

test.each(['@google/genai', '@anthropic-ai/sdk'])('no server code loads the %s SDK', (sdk) => {
    const hits = execSync(
        `grep -rln --include=*.js -e 'require("${sdk}")' -e "require('${sdk}')" server.js routes services utils models middleware || true`,
        { cwd: path.join(__dirname, '../..'), encoding: 'utf8' }
    ).trim();
    expect(hits).toBe('');
});

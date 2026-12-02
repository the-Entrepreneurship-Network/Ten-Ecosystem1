'use strict';

/**
 * The deploy and server-ops workflows hand the production SSH key to a
 * third-party action. A tag can be moved to different code by whoever controls
 * that repository, so every action from outside GitHub's own `actions/` is
 * pinned to a full commit SHA.
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '../../.github/workflows');
const files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

describe('workflow actions', () => {
    it.each(files)('%s pins every third-party action to a commit', (file) => {
        const text = fs.readFileSync(path.join(dir, file), 'utf8');
        const uses = [...text.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)].map((m) => m[1]);
        for (const ref of uses) {
            if (ref.startsWith('actions/') || ref.startsWith('./')) continue;
            expect(ref).toMatch(/@[0-9a-f]{40}$/);
        }
    });
});

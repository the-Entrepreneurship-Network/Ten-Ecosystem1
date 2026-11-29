'use strict';

/**
 * The Interview Room's "is this face turned to the screen?" check
 * (public/meeting.html), run on landmark positions shaped like MediaPipe's.
 *
 * It used fixed limits for a webcam at eye level, and read pitch in units that
 * shrink on a tall frame, so a student holding a phone upright and below their
 * face was told to look at the camera the whole time. It now measures in the
 * frame's real proportions, from where the student sat facing the screen in
 * the lobby.
 */

const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '../../public/meeting.html'), 'utf8');
const ATT = new Function(PAGE.match(/var ATT = \{[^}]*\};/)[0] + ' return ATT;')();
const SRC = PAGE.slice(PAGE.indexOf('function pose('), PAGE.indexOf('function classify('));

function room(aspect = 1) {
    const cam = { poses: [], base: null, aspect };
    return new Function('cam', 'ATT', 'var running = false;\n' + SRC +
        '; return { attentive: attentive, pose: pose, start: function () { running = true; } };')(cam, ATT);
}

// Landmarks for a head and eyes pointing this way, as fractions of a frame
// `aspect` times as wide as it is tall (an eye line 0.4 of the height wide).
function face({ yaw = 0, pitch = 0.52, lr = 0.5, rr = 0.5 } = {}, aspect = 1) {
    const X = (v) => 0.5 + (v - 0.5) / aspect;
    const lm = [];
    lm[33] = { x: X(0.3), y: 0.4 }; lm[133] = { x: X(0.4), y: 0.4 };
    lm[263] = { x: X(0.7), y: 0.4 }; lm[362] = { x: X(0.6), y: 0.4 };
    lm[1] = { x: X(0.5 + yaw * 0.4), y: 0.4 + pitch * 0.4 };
    lm[468] = { x: X(0.4 - lr * 0.1), y: 0.4 };
    lm[473] = { x: X(0.6 + rr * 0.1), y: 0.4 };
    return lm;
}

describe('the frame\'s shape', () => {
    it('gives the same head the same pitch on a tall phone frame and a wide laptop one', () => {
        const head = { pitch: 0.45, yaw: 0.1 };
        const phone = room(480 / 640).pose(face(head, 480 / 640));
        const laptop = room(640 / 480).pose(face(head, 640 / 480));
        expect(phone.pitch).toBeCloseTo(0.45, 5);
        expect(laptop.pitch).toBeCloseTo(0.45, 5);
        expect(phone.yaw).toBeCloseTo(laptop.yaw, 5);
    });
});

const lobby = (r, pose, frames = 12) => { for (let i = 0; i < frames; i++) r.attentive(face(pose)); };

describe('a phone held below the face', () => {
    const phone = { pitch: 0.2 };

    it('counts as facing the screen once the lobby has seen how they sit', () => {
        const r = room();
        lobby(r, phone);
        expect(r.attentive(face(phone))).toBe(true);
        r.start();
        expect(r.attentive(face(phone))).toBe(true);
        expect(r.attentive(face({ pitch: 0.3 }))).toBe(true); // shifting the phone a little
    });

    it('still catches looking away during the interview', () => {
        const r = room();
        lobby(r, phone);
        r.start();
        expect(r.attentive(face({ pitch: 0.2 + 0.4 }))).toBe(false); // down at notes
        expect(r.attentive(face({ pitch: 0.2, yaw: 0.4 }))).toBe(false); // head turned
        expect(r.attentive(face({ pitch: 0.2, lr: 0.85, rr: 0.85 }))).toBe(false); // eyes to the side
    });
});

describe('a laptop webcam at eye level', () => {
    it('works as before', () => {
        const r = room();
        lobby(r, {});
        r.start();
        expect(r.attentive(face())).toBe(true);
        expect(r.attentive(face({ yaw: 0.35 }))).toBe(false);
        expect(r.attentive(face({ pitch: 0.2 }))).toBe(false);
        expect(r.attentive(face({ pitch: 0.85 }))).toBe(false);
    });

    it('uses the old limits until it has seen a few frames', () => {
        const r = room();
        expect(r.attentive(face({ pitch: 0.2 }))).toBe(false);
        expect(r.attentive(face())).toBe(true);
    });
});

describe('the centre', () => {
    it('is fixed when the interview starts, so drifting off the screen is not learnt', () => {
        const r = room();
        lobby(r, {});
        r.start();
        for (let i = 0; i < 40; i++) r.attentive(face({ pitch: 1.0 }));
        expect(r.attentive(face({ pitch: 1.0 }))).toBe(false);
        expect(r.attentive(face())).toBe(true);
    });

    it('is learnt again for the next interview', () => {
        expect(PAGE).toMatch(/function endInterview\(report, line\) \{\n\s+running = false; session = null; started = false; pending = null; cam\.base = null;/);
    });
});

'use strict';

/**
 * @jest-environment node
 *
 * The installed app shows a count on its icon, like any app: the same unread
 * number as the notification orb. And it offers notifications once, from a
 * button, only inside the installed app.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '../../public', f), 'utf8');

/** Run the service worker's push handler against stand-ins for the browser. */
async function pushWith({ unread, fetchFails = false, status = 200 }) {
    const listeners = {};
    const badge = [];
    const shown = [];
    const self = {
        addEventListener: (type, fn) => { listeners[type] = fn; },
        location: { origin: 'https://portal.example' },
        registration: { showNotification: async (t, o) => { shown.push({ t, o }); } },
        navigator: {
            setAppBadge: async (n) => { badge.push(n === undefined ? 'dot' : n); },
            clearAppBadge: async () => { badge.push('clear'); },
        },
        clients: {},
    };
    const fetch = async (url, opts) => {
        if (fetchFails) throw new Error('offline');
        expect(url).toBe('/api/notifications/unread-count');
        expect(opts.credentials).toBe('include');
        return { ok: status === 200, json: async () => ({ success: true, unread }) };
    };
    vm.runInNewContext(read('sw.js'), { self, fetch, caches: {}, URL, Promise, console });
    let done;
    listeners.push({ data: { json: () => ({ title: 'Task approved', body: 'Well done' }) }, waitUntil: (p) => { done = p; } });
    await done;
    return { badge, shown };
}

describe('when a notification arrives with the app closed', () => {
    it('shows it and puts the unread count on the icon', async () => {
        const { badge, shown } = await pushWith({ unread: 3 });
        expect(shown[0].t).toBe('Task approved');
        expect(badge).toEqual([3]);
    });

    it('clears the icon when nothing is unread any more', async () => {
        expect((await pushWith({ unread: 0 })).badge).toEqual(['clear']);
    });

    it('offline or signed out, still marks the icon with a dot', async () => {
        expect((await pushWith({ fetchFails: true })).badge).toEqual(['dot']);
        expect((await pushWith({ status: 401 })).badge).toEqual(['dot']);
    });
});

describe('while the app is open', () => {
    const orb = read('notify-orb.js');

    it('the icon follows the orb\'s own count, cleared at zero', () => {
        expect(orb).toContain('(total ? navigator.setAppBadge(total) : navigator.clearAppBadge())');
    });

    describe('the "Turn on notifications" bar', () => {
        // The bar's own code, run with a stand-in page: does it appear?
        const src = orb.slice(orb.indexOf('var OFFER_KEY'), orb.indexOf('function onOwnPage'));
        const DAY = 24 * 3600 * 1000;
        const NOW = Date.parse('2026-11-29T10:00:00Z');
        async function shows({ permission = 'default', stored = null, serverEnabled = true, subscribed = false } = {}) {
            const shown = [];
            const Notification = { permission };
            const window = { Notification, TenPush: { status: async () => ({ serverEnabled, subscribed }) } };
            const document = {
                getElementById: () => null,
                createElement: () => ({ setAttribute() {}, addEventListener() {}, style: {} }),
                body: { appendChild: (el) => shown.push(el) }
            };
            const localStorage = { getItem: () => stored, setItem() {} };
            const DateStub = { now: () => NOW };
            // eslint-disable-next-line no-new-func
            const offerPush = new Function('window', 'document', 'localStorage', 'Notification', 'Date', 'onOwnPage',
                src + '; return offerPush;')(window, document, localStorage, Notification, DateStub, () => false);
            offerPush();
            await new Promise((r) => setTimeout(r, 0));
            return shown.length === 1;
        }

        it('appears in the browser too, not only in the installed app', async () => {
            expect(await shows()).toBe(true);
            expect(src).not.toContain('display-mode: standalone');
        });

        it('after "Not now", stays away for 3 days, then asks again', async () => {
            expect(await shows({ stored: String(NOW - 1 * DAY) })).toBe(false);
            expect(await shows({ stored: String(NOW - 4 * DAY) })).toBe(true);
            // Before this change "Not now" was stored as a word and meant never.
            expect(await shows({ stored: 'later' })).toBe(true);
        });

        it('never once they have allowed or blocked, or where push cannot work', async () => {
            expect(await shows({ permission: 'granted' })).toBe(false);
            expect(await shows({ permission: 'denied' })).toBe(false);
            expect(await shows({ serverEnabled: false })).toBe(false);
            expect(await shows({ subscribed: true })).toBe(false);
        });
    });

    it('never sits over the outage warning bar', () => {
        expect(orb).toContain("getElementById('ten-db-banner')");
    });

    it('asks the browser only from the reader\'s click, never on load', () => {
        const offer = orb.slice(orb.indexOf('function offerPush'), orb.indexOf('function onOwnPage'));
        const click = offer.indexOf("addEventListener('click'");
        expect(click).toBeGreaterThan(-1);
        expect(offer.indexOf('TenPush.enable()')).toBeGreaterThan(click);
    });
});

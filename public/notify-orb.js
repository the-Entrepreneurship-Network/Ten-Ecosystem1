/**
 * The notification orb.
 *
 * A round badge that docks against the right edge of the portal and answers one
 * question without the reader going looking: is there anything waiting for me?
 *
 * How it behaves, and why:
 *
 *   - It appears once at sign-in. With something pending it enters EXPANDED —
 *     "2 new messages · 1 update" — so the first look needs no click, then
 *     settles to a plain circle a few seconds later. With nothing pending it
 *     appears quietly, no badge and no greeting: it is the way into the
 *     notification centre, and one that only ever materialises on a busy day
 *     reads as a feature that was never built.
 *
 *   - While the portal is already open and something arrives, it BUZZES —
 *     once per item. Two messages shake it twice, three shake it three times,
 *     and the phone's own vibration carries the same count where the browser
 *     allows it. A badge that silently ticks from 1 to 2 is not noticed by
 *     someone reading the middle of the page.
 *
 *   - Clicking it goes where the newest thing is — straight into the
 *     conversation if it is a message, the notification centre otherwise.
 *
 * It docks at the right edge, vertically centred, deliberately: the chat
 * launcher lives in the bottom-right corner at a similar z-index, and two
 * floating circles fighting over one corner is how the mobile layout broke last
 * time.
 *
 *   - And it can be MOVED. A fixed circle will always end up on top of
 *     something on some screen — in the admin console it lands squarely on the
 *     row-actions column — so it is draggable with a pointer or a finger, snaps
 *     to the nearer side, and remembers where it was put. The position is kept
 *     per browser and shared by every portal page, so moving it once moves it
 *     everywhere. Double-click (or the Reset item on long-press) puts it back.
 *
 * Include on any signed-in portal page. It works for students, coordinators, HR
 * and admin — the feed behind it is scoped by session on the server.
 */
(function () {
  'use strict';

  if (typeof document === 'undefined') return;
  if (window.__tenNotifyOrb) return;
  window.__tenNotifyOrb = true;

  var POLL_MS = 45000;           // portal notifications have no live channel
  var SETTLE_MS = 4600;          // how long the expanded label stays up
  var STORAGE_KEY = 'ten-orb-greeted';
  var POS_KEY = 'ten-orb-pos';   // where the reader dragged it to, per browser
  var DRAG_SLOP = 6;             // px of movement before a tap becomes a drag
  var EDGE_GAP = 12;             // keep it off the very edge of the viewport

  var state = { unread: 0, url: '/notifications', label: '', ready: false };
  var el = null, labelEl = null, countEl = null;
  var settleTimer = null, buzzTimer = null;
  var dismissed = false;
  var drag = null;               // live drag, or null
  var suppressClick = false;     // set by a drag so the release does not navigate

  /* ── styles ──────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('ten-orb-styles')) return;
    var css = [
      '#ten-orb{position:fixed;right:16px;top:50%;transform:translateY(-50%) scale(0);',
      'z-index:9997;display:flex;align-items:center;gap:0;cursor:pointer;',
      'background:linear-gradient(135deg,#1a2540,#0e1628);border:1px solid rgba(245,197,66,.45);',
      'border-radius:999px;padding:0;height:56px;min-width:56px;',
      'box-shadow:0 10px 30px rgba(0,0,0,.55),0 0 0 4px rgba(245,197,66,.10);',
      "font-family:'Plus Jakarta Sans','Segoe UI',system-ui,sans-serif;color:#e8edf7;",
      'opacity:0;pointer-events:none;',
      'transition:transform .42s cubic-bezier(.2,1.5,.4,1),opacity .3s ease,min-width .35s ease;}',

      // `.in` is the settled state: a circle at the edge.
      '#ten-orb.in{transform:translateY(-50%) scale(1);opacity:1;pointer-events:auto;}',
      // `.open` is the arrival state: wide enough to read.
      '#ten-orb.open{min-width:0;}',

      '#ten-orb-face{position:relative;width:56px;height:56px;flex:0 0 56px;',
      'display:flex;align-items:center;justify-content:center;font-size:22px;line-height:1;}',
      '#ten-orb-count{position:absolute;top:6px;right:6px;min-width:20px;height:20px;padding:0 5px;',
      'border-radius:999px;background:#f43f5e;color:#fff;font-size:11px;font-weight:800;',
      'display:none;align-items:center;justify-content:center;box-shadow:0 0 0 2px #0e1628;}',
      '#ten-orb-count.on{display:flex;}',

      '#ten-orb-label{max-width:0;overflow:hidden;white-space:nowrap;font-size:13px;font-weight:700;',
      'opacity:0;transition:max-width .38s ease,opacity .28s ease,padding .38s ease;padding:0;}',
      '#ten-orb.open #ten-orb-label{max-width:min(46vw,230px);opacity:1;padding:0 18px 0 2px;text-overflow:ellipsis;}',

      '#ten-orb-x{display:none;position:absolute;top:-7px;left:-7px;width:22px;height:22px;',
      'border-radius:50%;background:#111a2e;border:1px solid rgba(255,255,255,.18);color:#94a3b8;',
      'font-size:12px;line-height:1;align-items:center;justify-content:center;cursor:pointer;padding:0;}',
      '#ten-orb.in:hover #ten-orb-x,#ten-orb.open #ten-orb-x{display:flex;}',

      // The resting pulse: a slow gold ring, so a settled orb still reads as live.
      '#ten-orb::after{content:"";position:absolute;inset:-3px;border-radius:999px;',
      'border:2px solid rgba(245,197,66,.55);opacity:0;pointer-events:none;}',
      '#ten-orb.in::after{animation:ten-orb-pulse 2.8s ease-out infinite;}',
      '@keyframes ten-orb-pulse{0%{opacity:.65;transform:scale(1);}70%{opacity:0;transform:scale(1.35);}100%{opacity:0;transform:scale(1.35);}}',

      // The buzz: something arrived while you were looking elsewhere.
      '#ten-orb.buzz{animation:ten-orb-buzz .82s cubic-bezier(.36,.07,.19,.97) var(--ten-orb-shakes,2);}',
      '@keyframes ten-orb-buzz{',
      '10%,90%{transform:translateY(-50%) scale(1) translateX(-2px) rotate(-6deg);}',
      '20%,80%{transform:translateY(-50%) scale(1.06) translateX(4px) rotate(7deg);}',
      '30%,50%,70%{transform:translateY(-50%) scale(1.08) translateX(-6px) rotate(-9deg);}',
      '40%,60%{transform:translateY(-50%) scale(1.08) translateX(6px) rotate(9deg);}',
      '100%{transform:translateY(-50%) scale(1);}}',

      // A phone has less room and a thumb reaches the lower half more easily.
      '@media (max-width:820px){',
      '#ten-orb{right:12px;top:auto;bottom:calc(128px + env(safe-area-inset-bottom));transform:translateY(0) scale(0);}',
      '#ten-orb.in{transform:translateY(0) scale(1);}',
      '#ten-orb.buzz{animation:ten-orb-buzz-m .82s cubic-bezier(.36,.07,.19,.97) var(--ten-orb-shakes,2);}',
      '@keyframes ten-orb-buzz-m{',
      '10%,90%{transform:translateX(-2px) rotate(-6deg);}',
      '20%,80%{transform:translateX(4px) rotate(7deg);}',
      '30%,50%,70%{transform:translateX(-6px) rotate(-9deg) scale(1.06);}',
      '40%,60%{transform:translateX(6px) rotate(9deg) scale(1.06);}',
      '100%{transform:translateX(0) scale(1);}}}',

      /* ── moved ──────────────────────────────────────────────────────────
         Once the reader has dragged it, `left`/`top` are set inline and the
         docking rules above have to stop applying. `#ten-orb.moved` is one
         class more specific than every rule it overrides -- including the ones
         inside the phone media query -- so this wins without !important.

         The transform drops translateY(-50%) here, because the inline `top` is
         already the real top edge, and it borrows the phone's buzz keyframes
         for the same reason: they are the ones with no vertical offset baked
         into them. */
      '#ten-orb.moved{right:auto;bottom:auto;transform:scale(0);}',
      '#ten-orb.moved.in{transform:scale(1);}',
      '#ten-orb.moved.buzz{animation:ten-orb-buzz-m .82s cubic-bezier(.36,.07,.19,.97) var(--ten-orb-shakes,2);}',
      // Dragging: no easing, or the orb lags a finger by a third of a second.
      '#ten-orb.dragging{transition:none !important;animation:none !important;cursor:grabbing;}',
      '#ten-orb.dragging::after{display:none;}',
      '#ten-orb.dragging #ten-orb-label{display:none;}',
      // touch-action tells the browser this gesture is ours, so dragging the
      // orb on a phone does not scroll the page underneath it.
      '#ten-orb{touch-action:none;}',
      // The grab handle reads as draggable before anyone tries.
      '#ten-orb:hover{cursor:grab;}',

      // Buzz keyframes for a moved orb are needed even on desktop, where the
      // -m variant would otherwise only exist inside the phone media query.
      '@keyframes ten-orb-buzz-m{',
      '10%,90%{transform:translateX(-2px) rotate(-6deg);}',
      '20%,80%{transform:translateX(4px) rotate(7deg);}',
      '30%,50%,70%{transform:translateX(-6px) rotate(-9deg) scale(1.06);}',
      '40%,60%{transform:translateX(6px) rotate(9deg) scale(1.06);}',
      '100%{transform:translateX(0) scale(1);}}',

      // Respect a reader who has asked the system for less movement: they still
      // get the orb and the count, just no shaking.
      '@media (prefers-reduced-motion:reduce){',
      '#ten-orb,#ten-orb.buzz{animation:none !important;transition:opacity .2s ease;}',
      '#ten-orb.in::after{animation:none;}}',

      // The one-time "turn on notifications" offer inside the installed app.
      '#ten-push-offer{position:fixed;left:12px;right:12px;top:calc(12px + env(safe-area-inset-top));',
      'max-width:520px;margin:0 auto;z-index:9998;display:flex;flex-wrap:wrap;align-items:center;gap:10px;',
      'padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,#1a2540,#0e1628);',
      'border:1px solid rgba(245,197,66,.45);box-shadow:0 10px 30px rgba(0,0,0,.35);',
      "font-family:'Plus Jakarta Sans','Segoe UI',system-ui,sans-serif;font-size:14px;color:#e8edf7;}",
      '#ten-push-offer span{flex:1 1 200px;}',
      '#ten-push-offer button{min-height:40px;padding:0 14px;border-radius:10px;font:inherit;font-weight:700;',
      'cursor:pointer;background:transparent;color:#e8edf7;border:1px solid rgba(245,197,66,.45);}',
      '#ten-push-offer button[data-a="on"]{background:#f5c542;border-color:#f5c542;color:#0e1628;}'
    ].join('');
    var tag = document.createElement('style');
    tag.id = 'ten-orb-styles';
    tag.textContent = css;
    document.head.appendChild(tag);
  }

  /* ── the element ─────────────────────────────────────────────────────── */
  function build() {
    if (el) return;
    injectStyles();
    el = document.createElement('div');
    el.id = 'ten-orb';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.innerHTML =
      '<div id="ten-orb-face">\uD83D\uDD14<span id="ten-orb-count"></span>' +
        '<button id="ten-orb-x" type="button" aria-label="Hide until something new arrives">\u2715</button>' +
      '</div>' +
      '<span id="ten-orb-label"></span>';
    document.body.appendChild(el);
    labelEl = document.getElementById('ten-orb-label');
    countEl = document.getElementById('ten-orb-count');

    el.addEventListener('click', function (e) {
      if (e.target && e.target.id === 'ten-orb-x') return;
      // A drag that ends over the orb also fires a click. Swallow that one.
      if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); return; }
      go();
    });
    el.addEventListener('keydown', onKeydown);
    // Put it back where it started.
    el.addEventListener('dblclick', function (e) {
      if (e.target && e.target.id === 'ten-orb-x') return;
      e.preventDefault();
      resetPosition();
    });
    document.getElementById('ten-orb-x').addEventListener('click', function (e) {
      e.stopPropagation();
      hide();
      // Dismissed, not silenced: the next arrival brings it straight back,
      // which is the whole point of the thing.
      dismissed = true;
    });

    enableDrag();
    applySavedPosition();
    window.addEventListener('resize', clampIntoView);
  }

  /* ── moving it ───────────────────────────────────────────────────────────
     A fixed circle covers something on somebody's screen. In the admin console
     it sits on the row-actions column; on a short laptop it lands on the chat
     launcher. Rather than pick a new corner and move the problem, let the
     reader put it where it suits them and remember that.

     The position is stored per browser and read by every portal page, so it is
     moved once, not once per portal.
     ---------------------------------------------------------------------- */

  function savedPosition() {
    try {
      var raw = localStorage.getItem(POS_KEY);
      if (!raw) return null;
      var p = JSON.parse(raw);
      if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return null;
      return p;
    } catch (e) { return null; }
  }

  function savePosition(x, y) {
    try { localStorage.setItem(POS_KEY, JSON.stringify({ x: x, y: y })); } catch (e) {}
  }

  /** Keep the orb fully on screen whatever the window has since done. */
  function clamp(x, y) {
    var w = el ? el.offsetWidth : 56;
    var h = el ? el.offsetHeight : 56;
    var maxX = Math.max(EDGE_GAP, window.innerWidth - w - EDGE_GAP);
    var maxY = Math.max(EDGE_GAP, window.innerHeight - h - EDGE_GAP);
    return {
      x: Math.min(Math.max(EDGE_GAP, x), maxX),
      y: Math.min(Math.max(EDGE_GAP, y), maxY)
    };
  }

  function placeAt(x, y) {
    if (!el) return;
    var p = clamp(x, y);
    el.classList.add('moved');
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    return p;
  }

  function applySavedPosition() {
    var p = savedPosition();
    if (p) placeAt(p.x, p.y);
  }

  function clampIntoView() {
    if (!el || !el.classList.contains('moved')) return;
    var p = clamp(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0);
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    savePosition(p.x, p.y);
  }

  function resetPosition() {
    if (!el) return;
    el.classList.remove('moved');
    el.style.left = '';
    el.style.top = '';
    try { localStorage.removeItem(POS_KEY); } catch (e) {}
  }

  function enableDrag() {
    // Pointer events cover mouse, touch and pen with one path, and
    // setPointerCapture keeps the drag alive when the pointer outruns the orb.
    el.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.id === 'ten-orb-x') return;
      if (e.button !== undefined && e.button !== 0) return;

      var r = el.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        // Where in the orb the pointer grabbed it, so it does not jump.
        dx: e.clientX - r.left,
        dy: e.clientY - r.top,
        startX: e.clientX,
        startY: e.clientY,
        moved: false
      };
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });

    el.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;

      if (!drag.moved) {
        // Below the slop this is still a tap. Treating every pixel of jitter as
        // a drag is how a button stops opening on a touchscreen.
        if (Math.abs(e.clientX - drag.startX) < DRAG_SLOP &&
            Math.abs(e.clientY - drag.startY) < DRAG_SLOP) return;
        drag.moved = true;
        el.classList.add('dragging');
        el.classList.remove('open');
        clearTimeout(settleTimer);
      }
      e.preventDefault();
      placeAt(e.clientX - drag.dx, e.clientY - drag.dy);
    });

    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var wasMoved = drag.moved;
      try { el.releasePointerCapture(drag.id); } catch (err) {}
      drag = null;
      if (!wasMoved) return;

      el.classList.remove('dragging');
      suppressClick = true;
      // Cleared on the next tick as well as by the click handler, in case the
      // browser decides this release produced no click at all.
      setTimeout(function () { suppressClick = false; }, 350);

      // Snap to the nearer side. A circle half-hanging in the middle of a table
      // is worse than one against an edge, and the snap makes the drop feel
      // decided rather than approximate.
      var r = el.getBoundingClientRect();
      var toLeft = r.left + r.width / 2 < window.innerWidth / 2;
      var p = placeAt(toLeft ? EDGE_GAP : window.innerWidth - r.width - EDGE_GAP, r.top);
      if (p) savePosition(p.x, p.y);
    }

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }

  function onKeydown(e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); return; }

    // Arrow keys move it, for a reader who cannot drag. Shift for a bigger
    // step; Home puts it back.
    var step = e.shiftKey ? 40 : 12;
    var dx = 0, dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else if (e.key === 'Home') { e.preventDefault(); resetPosition(); return; }
    else return;

    e.preventDefault();
    var r = el.getBoundingClientRect();
    var p = placeAt(r.left + dx, r.top + dy);
    if (p) savePosition(p.x, p.y);
  }

  function go() {
    window.location.href = state.url || '/notifications';
  }

  function show(expanded) {
    build();
    el.classList.add('in');
    if (expanded) {
      el.classList.add('open');
      clearTimeout(settleTimer);
      // Settle to a circle on its own, so it stops covering the page.
      settleTimer = setTimeout(function () { if (el) el.classList.remove('open'); }, SETTLE_MS);
    }
  }

  function hide() {
    if (!el) return;
    el.classList.remove('in', 'open');
  }

  function setCount(n, label) {
    build();
    state.unread = n;
    if (n > 0) {
      countEl.classList.add('on');
      countEl.textContent = n > 99 ? '99+' : String(n);
    } else {
      countEl.classList.remove('on');
    }
    labelEl.textContent = label || '';
    el.setAttribute('aria-label', label || (n + ' unread'));
    el.title = label || '';
  }

  /**
   * The buzz.
   *
   * Two channels, because neither alone reaches everyone: the shake is what a
   * reader on a laptop sees, and navigator.vibrate is what a reader holding
   * their phone feels. Chrome only honours vibrate after a real interaction on
   * the page and silently ignores it otherwise, which is fine — the shake still
   * runs.
   */
  /**
   * Buzz once for each thing that arrived.
   *
   * Two messages shake it twice, three shake it three times — the count is
   * felt, not just read. Capped, because a burst of ten should get attention,
   * not hold the screen hostage.
   */
  function buzz(times) {
    build();
    show(true);
    var n = Math.max(1, Math.min(5, times || 1));

    clearTimeout(buzzTimer);
    el.classList.remove('buzz');
    // Reflow, or re-adding the class in the same frame does not restart it.
    void el.offsetWidth;
    el.style.setProperty('--ten-orb-shakes', String(n));
    el.classList.add('buzz');
    buzzTimer = setTimeout(function () {
      if (el) { el.classList.remove('buzz'); el.style.removeProperty('--ten-orb-shakes'); }
    }, 900 * n + 400);

    try {
      // One pulse per item, so a phone in a pocket carries the same count.
      var pattern = [];
      for (var i = 0; i < n; i++) pattern.push(90, 110);
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) { /* not permitted here; the shake carries it */ }
  }

  /* ── data ────────────────────────────────────────────────────────────── */
  function phrase(d) {
    var m = d.messages || 0, n = d.notifications || 0;
    // A phone has room for one clause, not two. Both halves would truncate
    // mid-word, and half a sentence is worse than the shorter true one.
    var tight = window.innerWidth < 520;
    if (m && n) {
      return tight
        ? (m + n) + ' new'
        : m + ' new message' + (m > 1 ? 's' : '') + ' \u00b7 ' + n + ' update' + (n > 1 ? 's' : '');
    }
    if (m) return m + (tight ? ' new message' + (m > 1 ? 's' : '') : ' new message' + (m > 1 ? 's' : ''));
    if (n) return n + (tight ? ' new alert' + (n > 1 ? 's' : '') : ' new notification' + (n > 1 ? 's' : ''));
    return '';
  }

  function refresh(cause) {
    return fetch('/api/notifications/unread-count', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.success) return;

        var before = state.unread;
        // Captured BEFORE it is set, so the first count on a page is a
        // starting point rather than an arrival — otherwise every page load
        // with something waiting would shake at the reader.
        var wasReady = state.ready;
        var total = d.unread || 0;
        state.url = (d.latest && d.latest.url) || '/notifications';

        setCount(total, phrase(d));
        state.ready = true;

        // The installed app's icon carries the same number, as any app's does.
        if (navigator.setAppBadge) (total ? navigator.setAppBadge(total) : navigator.clearAppBadge()).catch(function () {});
        if (cause === 'first') offerPush();

        // Anything that is already on this page is not news. Someone reading
        // their inbox does not need an orb shaking at them about the message
        // they are looking at.
        if (onOwnPage()) { hide(); return; }

        // A quiet orb still appears once at sign-in: it is the way into the
        // notification centre, and one that only ever materialises on a busy
        // day reads as a feature that was never built. No badge, no greeting,
        // no buzz — just a button that is there.
        if (total === 0) {
          if (cause === 'first' && !dismissed) show(false);
          else if (!el || !el.classList.contains('in')) hide();
          return;
        }

        // Any increase after the first count is an arrival, including 0 -> 1 —
        // which is the case that most deserves a buzz, and the one an earlier
        // `before !== 0` guard was quietly swallowing.
        if (cause === 'live' || (wasReady && total > before)) {
          buzz(Math.max(1, total - before));
          return;
        }
        if (dismissed) return;

        // The once-per-sign-in greeting.
        if (cause === 'first') {
          var key = STORAGE_KEY + ':' + ((d.me && d.me.id) || '');
          var greeted = false;
          try { greeted = sessionStorage.getItem(key) === '1'; } catch (e) {}
          show(!greeted);
          try { sessionStorage.setItem(key, '1'); } catch (e) {}
        } else {
          show(false);
        }
      })
      .catch(function () { /* offline or signed out; the next tick tries again */ });
  }

  /** Is the reader already looking at the thing the orb would send them to? */
  /*
   * Offer notifications from our own bar, never the browser's prompt on load.
   *
   * A website that asks on load gets "Block", and once blocked the browser
   * never asks again. So the browser's prompt only ever follows a press of
   * "Turn on", and only while the reader has not decided (permission
   * "default"): once they allow or block, the bar is gone for good.
   *
   * In the browser too, not only the installed app: Chrome on Android can
   * notify from a tab. TenPush.status() reports where it cannot (Safari on an
   * iPhone outside the installed app), and then the bar does not appear.
   *
   * "Not now" asks again 3 days later instead of never: one "Not now" on a
   * busy first day was the end of it, and most interns never heard a buzz.
   * The time of the last answer is kept; an older plain "later" or "on"
   * counts as long ago.
   */
  var OFFER_KEY = 'ten-push-offer';
  var ASK_AGAIN_MS = 3 * 24 * 60 * 60 * 1000;
  function offerPush() {
    if (onOwnPage() || !window.TenPush || !('Notification' in window) || Notification.permission !== 'default') return;
    try {
      var last = parseInt(localStorage.getItem(OFFER_KEY), 10) || 0;
      if (Date.now() - last < ASK_AGAIN_MS) return;
    } catch (e) { return; }
    window.TenPush.status().then(function (s) {
      if (!s.serverEnabled || s.subscribed || document.getElementById('ten-push-offer')) return;
      var bar = document.createElement('div');
      bar.id = 'ten-push-offer';
      bar.setAttribute('role', 'dialog');
      bar.setAttribute('aria-label', 'Turn on notifications');
      bar.innerHTML = '<span>Get notified about new messages and updates on this device.</span>' +
        '<button type="button" data-a="on">Turn on</button><button type="button" data-a="later">Not now</button>';
      bar.addEventListener('click', function (e) {
        var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a');
        if (!a) return;
        try { localStorage.setItem(OFFER_KEY, String(Date.now())); } catch (err) {}
        if (a === 'later') { bar.remove(); return; }
        var text = bar.querySelector('span');
        text.textContent = 'Turning on\u2026';
        Array.prototype.forEach.call(bar.querySelectorAll('button'), function (b) { b.remove(); });
        window.TenPush.enable().then(function (r) {
          text.textContent = r.ok ? 'Notifications are on.' : (r.reason || 'Could not turn notifications on.');
          setTimeout(function () { bar.remove(); }, r.ok ? 2500 : 6000);
        });
      });
      // Never over the outage warning (js/db-banner.js) that owns the top edge.
      var warn = document.getElementById('ten-db-banner');
      if (warn && warn.offsetHeight) bar.style.top = (warn.offsetHeight + 8) + 'px';
      document.body.appendChild(bar);
    }).catch(function () {});
  }

  function onOwnPage() {
    var p = window.location.pathname;
    return p.indexOf('/notifications') === 0 || p.indexOf('/messages') === 0;
  }

  /* ── live ────────────────────────────────────────────────────────────── */

  /**
   * Make sure there is a socket.io client to listen on.
   *
   * Only five of the eleven pages carrying this orb load socket.io — the ones
   * that happen to host a chat widget. On the other six the orb fell back to a
   * 45-second poll and never buzzed at all, which is exactly the report: "that
   * popup is there but if anyone message it not get vibrate."
   *
   * Loading it here rather than adding a tag to six pages keeps it working on
   * the seventh nobody has written yet.
   */
  function withSocketIo(then) {
    if (window.io) return then();
    if (window.__tenOrbLoadingIo) { window.__tenOrbLoadingIo.push(then); return; }
    window.__tenOrbLoadingIo = [then];

    var s = document.createElement('script');
    s.src = '/socket.io/socket.io.js';
    s.async = true;
    s.onload = function () {
      var queued = window.__tenOrbLoadingIo || [];
      window.__tenOrbLoadingIo = null;
      queued.forEach(function (fn) { try { fn(); } catch (e) {} });
    };
    // No socket.io on this deployment: the poll still keeps the count honest.
    s.onerror = function () { window.__tenOrbLoadingIo = null; };
    document.head.appendChild(s);
  }

  function connectLive() {
    withSocketIo(function () {
      try {
        // Reuse the page's own connection where there is one, rather than
        // opening a second socket for the same person.
        var socket = window.__tenOrbSocket || window.io({ withCredentials: true });
        window.__tenOrbSocket = socket;
        socket.on('dm_notice', function () { dismissed = false; refresh('live'); });
        socket.on('notification', function () { dismissed = false; refresh('live'); });
      } catch (e) { /* chat is unavailable here; polling still works */ }
    });
  }

  function start() {
    refresh('first');
    connectLive();
    setInterval(function () { refresh('poll'); }, POLL_MS);

    // Coming back to the tab is exactly when a stale count is most visible.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refresh('poll');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  /**
   * The page's handle on the orb.
   *
   *   refresh()  — recount quietly, e.g. after marking everything read.
   *   arrived()  — something just came in on a channel only this page can see
   *                (the student dashboard's SSE stream, say). Recount AND buzz.
   *   buzz()     — shake it now, without waiting for a recount.
   */
  window.TenNotifyOrb = {
    refresh: function () { return refresh('poll'); },
    arrived: function () { dismissed = false; return refresh('live'); },
    buzz: buzz,
    /** Move it from code, and put it back. Both persist. */
    moveTo: function (x, y) { build(); var p = placeAt(x, y); if (p) savePosition(p.x, p.y); },
    resetPosition: resetPosition
  };
})();

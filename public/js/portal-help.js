/* Help inside every portal: an ⓘ on each card, a tour on first sign-in, and a
 * Help button that stays.
 *
 * Interns kept asking what a card is for and what they should do with it.
 * Each card now answers that itself: why it is there, what you do with it,
 * and how. The words live in /js/help/<portal>.js, one file per portal; this
 * file only draws them.
 *
 *   TenHelp.init({
 *     portal: "student",               names the tour's "done" flag
 *     user: () => "TEN/WEB/1005",      whose flag: each person sees the tour once
 *     ready: () => true,               the tour waits until first-sign-in popups close
 *     items: [{ sel, title, why, you, how: [], nav, open }],
 *     tour: [{ sel, text }]
 *   });
 *
 * An item with `nav: true` (a menu entry) gets no ⓘ of its own, only a place
 * in the Help list and the tour; `box` names the section it opens, which then
 * carries the ⓘ. `open`, if given, is called by the list's "Show me where" to
 * bring the card on screen (switching to its view first). `corner: "right"`
 * moves the Help button to the bottom right, for pages whose menu is on the left.
 * `when`, if given, hides the item (list and ⓘ) when it returns false.
 */
(function (window, document) {
    "use strict";
    if (window.TenHelp) return;

    var cfg = null, pop = null, popFor = null, panel = null, tourEl = null, tourSteps = [], tourAt = 0, scanQueued = false;

    function esc(v) {
        return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function visible(el) {
        if (!el || !el.getClientRects().length) return false;
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth &&
            getComputedStyle(el).visibility !== "hidden";
    }
    function find(sel) {
        try { return Array.prototype.filter.call(document.querySelectorAll(sel), visible)[0] || null; } catch (_) { return null; }
    }
    function flagKey() {
        var who = "";
        try { who = (cfg.user && cfg.user()) || ""; } catch (_) {}
        return "tenHelpTour:" + cfg.portal + ":" + who;
    }
    function tourDone() { try { return !!localStorage.getItem(flagKey()); } catch (_) { return true; } }
    function markTourDone() { try { localStorage.setItem(flagKey(), new Date().toISOString()); } catch (_) {} }

    function css() {
        if (document.getElementById("th-css")) return;
        var st = document.createElement("style");
        st.id = "th-css";
        st.textContent = [
            // The ⓘ takes the card's own text colour, so it suits light and dark cards alike.
            ".th-i{all:unset;box-sizing:border-box;position:absolute!important;top:8px;right:8px;z-index:3;width:24px;height:24px;border-radius:50%;",
            "border:1.5px solid currentColor;opacity:.7;display:flex;align-items:center;justify-content:center;cursor:pointer;",
            "font:italic 700 13px/1 Georgia,'Times New Roman',serif;background:rgba(127,127,127,.12);transition:opacity .15s,background .15s,color .15s;}",
            ".th-i:hover,.th-i:focus-visible,.th-i.on{opacity:1;color:#0b1220;background:#f5c542;border-color:#f5c542;}",
            ".th-i:focus-visible{outline:2px solid #f5c542;outline-offset:2px;}",
            ".th-pop{position:fixed;z-index:99992;width:min(340px,calc(100vw - 24px));background:#0f172a;color:#e2e8f0;",
            "border:1px solid rgba(245,197,66,.45);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.5);padding:16px 16px 14px;",
            "font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:left;}",
            ".th-pop h3{all:unset;display:block;font-weight:800;font-size:15px;color:#f5c542;padding-right:28px;margin-bottom:8px;}",
            ".th-pop .th-k{font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:#94a3b8;margin-top:10px;}",
            ".th-pop p{margin:2px 0 0;}",
            ".th-pop ol{margin:4px 0 0;padding-left:20px;}",
            ".th-pop li{margin:2px 0;}",
            ".th-x{all:unset;position:absolute;top:10px;right:12px;cursor:pointer;color:#94a3b8;font-size:20px;line-height:1;padding:2px 4px;}",
            ".th-x:hover{color:#f8fafc;}.th-x:focus-visible{outline:2px solid #f5c542;}",
            "@media (max-width:600px){.th-pop{left:0!important;right:0;bottom:0;top:auto!important;width:auto;border-radius:16px 16px 0 0;",
            "padding-bottom:calc(16px + env(safe-area-inset-bottom));max-height:70vh;overflow:auto;}}",
            // The Help button: bottom left, clear of the chat dock and the bell.
            ".th-help{all:unset;box-sizing:border-box;position:fixed!important;left:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:95;",
            "display:flex;align-items:center;gap:7px;padding:8px 14px 8px 9px;border-radius:99px;background:#0f172a;color:#f5c542;",
            "border:1px solid rgba(245,197,66,.5);box-shadow:0 6px 18px rgba(0,0,0,.35);cursor:pointer;",
            "font:700 13px -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;}",
            ".th-help .th-dot{width:20px;height:20px;border-radius:50%;border:1.5px solid currentColor;display:flex;align-items:center;justify-content:center;",
            "font:italic 700 12px/1 Georgia,serif;}",
            ".th-help:hover{background:#f5c542;color:#0b1220;}.th-help:focus-visible{outline:2px solid #f5c542;outline-offset:3px;}",
            ".th-help.th-r{left:auto;right:14px;}",
            ".th-panel{position:fixed;z-index:99991;left:14px;bottom:calc(64px + env(safe-area-inset-bottom));width:min(380px,calc(100vw - 28px));",
            "max-height:min(70vh,620px);display:flex;flex-direction:column;background:#0f172a;color:#e2e8f0;border:1px solid rgba(245,197,66,.45);",
            "border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.55);font:14px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;}",
            ".th-panel[hidden]{display:none;}",
            ".th-ph{padding:14px 16px 10px;border-bottom:1px solid rgba(148,163,184,.2);position:relative;}",
            ".th-ph b{display:block;color:#f5c542;font-size:15px;margin-bottom:8px;}",
            ".th-tourbtn{all:unset;cursor:pointer;display:inline-block;padding:7px 12px;border-radius:9px;background:#f5c542;color:#0b1220;font-weight:800;font-size:13px;}",
            ".th-search{box-sizing:border-box;width:100%;margin-top:10px;padding:8px 10px;border-radius:9px;border:1px solid rgba(148,163,184,.35);",
            "background:#020617;color:#e2e8f0;font:inherit;font-size:13px;}",
            ".th-list{overflow:auto;padding:6px 8px 10px;}",
            ".th-row{border-radius:10px;}",
            ".th-row>button{all:unset;box-sizing:border-box;display:flex;justify-content:space-between;gap:8px;width:100%;padding:9px 8px;cursor:pointer;font-weight:600;}",
            ".th-row>button:hover,.th-row>button:focus-visible{background:rgba(245,197,66,.08);border-radius:8px;}",
            ".th-row .th-body{padding:0 8px 10px;font-size:13px;color:#cbd5e1;}",
            ".th-row .th-body[hidden]{display:none;}",
            ".th-go{all:unset;cursor:pointer;margin-top:8px;display:inline-block;color:#f5c542;font-weight:700;}",
            ".th-empty{color:#94a3b8;padding:14px 8px;}",
            ".th-not{margin-top:8px;color:#94a3b8;}",
            ".th-panel.th-r{left:auto;right:14px;}",
            "@media (max-width:600px){.th-panel,.th-panel.th-r{left:0;right:0;bottom:0;width:auto;max-height:80vh;border-radius:16px 16px 0 0;}",
            ".th-help{padding:8px;}.th-help .th-lab{display:none;}}",
            // The tour: everything dims except the thing being explained.
            ".th-tour{position:fixed;inset:0;z-index:99990;}",
            ".th-spot{position:fixed;border-radius:12px;box-shadow:0 0 0 9999px rgba(2,6,23,.74);transition:all .25s ease;pointer-events:none;outline:2px solid #f5c542;}",
            ".th-tip{position:fixed;width:min(340px,calc(100vw - 24px));background:#0f172a;color:#e2e8f0;border:1px solid rgba(245,197,66,.55);",
            "border-radius:14px;padding:14px 16px;box-shadow:0 18px 50px rgba(0,0,0,.55);font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;}",
            ".th-tip .th-n{font-size:11px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:#94a3b8;}",
            ".th-tip h3{all:unset;display:block;font-size:15px;font-weight:800;color:#f5c542;margin:2px 0 6px;}",
            ".th-nav{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap;}",
            ".th-nav button{all:unset;cursor:pointer;padding:7px 13px;border-radius:9px;font-weight:700;font-size:13px;}",
            ".th-nav .th-skip{color:#94a3b8;margin-right:auto;}",
            ".th-nav .th-back{border:1px solid rgba(148,163,184,.4);}",
            ".th-nav .th-next{background:#f5c542;color:#0b1220;}",
            ".th-nav button:focus-visible{outline:2px solid #f5c542;outline-offset:2px;}",
            "@media (prefers-reduced-motion:reduce){.th-spot{transition:none;}}"
        ].join("");
        document.head.appendChild(st);
    }

    /* ── ⓘ on each card ─────────────────────────────────────────────────── */

    function attach() {
        scanQueued = false;
        cfg.items.forEach(function (item, i) {
            var target = item.box || (item.nav ? "" : item.sel);
            if (!target || !allowed(item)) return;
            var els;
            try { els = document.querySelectorAll(target); } catch (_) { return; }
            Array.prototype.forEach.call(els, function (el) {
                if (el.matches("button,a,input,select,textarea,[role=button]")) return;
                if (el.querySelector(":scope > .th-i")) return;
                if (getComputedStyle(el).position === "static") el.style.position = "relative";
                var b = document.createElement("span");
                b.className = "th-i";
                b.setAttribute("role", "button");
                b.setAttribute("tabindex", "0");
                b.setAttribute("aria-label", "What is " + item.title + "?");
                b.setAttribute("title", "What is this?");
                b.dataset.th = i;
                b.textContent = "i";
                el.appendChild(b);
            });
        });
    }
    function allowed(item) {
        try { return typeof item.when !== "function" || !!item.when(); } catch (_) { return false; }
    }
    function queueAttach() {
        if (scanQueued) return;
        scanQueued = true;
        setTimeout(attach, 250);
    }

    function bodyHtml(item) {
        return (item.why ? '<div class="th-k">Why it is here</div><p>' + esc(item.why) + "</p>" : "") +
            (item.you ? '<div class="th-k">What you do</div><p>' + esc(item.you) + "</p>" : "") +
            (item.how && item.how.length ? '<div class="th-k">How</div><ol>' + item.how.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>" : "");
    }

    function openPop(btn) {
        var item = cfg.items[+btn.dataset.th];
        if (!item) return;
        if (popFor === btn) { closePop(); return; }
        closePop();
        pop = document.createElement("div");
        pop.className = "th-pop";
        pop.setAttribute("role", "dialog");
        pop.setAttribute("aria-label", item.title);
        pop.innerHTML = '<button type="button" class="th-x" aria-label="Close">×</button><h3>' + esc(item.title) + "</h3>" + bodyHtml(item);
        document.body.appendChild(pop);
        popFor = btn;
        btn.classList.add("on");
        var r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
        var left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12));
        var top = r.bottom + 8 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8;
        pop.style.left = left + "px";
        pop.style.top = top + "px";
        pop.querySelector(".th-x").addEventListener("click", closePop);
        pop.querySelector(".th-x").focus({ preventScroll: true });
    }
    function closePop() {
        if (!pop) return;
        pop.remove();
        pop = null;
        if (popFor) { popFor.classList.remove("on"); try { popFor.focus({ preventScroll: true }); } catch (_) {} }
        popFor = null;
    }

    /* ── Help button and list ───────────────────────────────────────────── */

    function helpButton() {
        if (document.querySelector(".th-help")) return;
        var b = document.createElement("button");
        b.type = "button";
        b.className = "th-help";
        b.setAttribute("aria-label", "Help: what each part of this page is for");
        b.innerHTML = '<span class="th-dot" aria-hidden="true">i</span><span class="th-lab">Help</span>';
        b.addEventListener("click", function () { panel && !panel.hidden ? closePanel() : openPanel(); });
        if (cfg.corner === "right") b.classList.add("th-r");
        document.body.appendChild(b);
    }

    function listHtml(q) {
        q = (q || "").trim().toLowerCase();
        var rows = cfg.items.map(function (item, i) { return { item: item, i: i }; }).filter(function (r) {
            if (!allowed(r.item)) return false;
            // A menu entry this page does not have, or hides from this user, is not listed.
            if (r.item.nav) {
                var el = null;
                try { el = document.querySelector(r.item.sel); } catch (_) {}
                if (!el || getComputedStyle(el).display === "none") return false;
            }
            return !q || (r.item.title + " " + r.item.why + " " + r.item.you).toLowerCase().indexOf(q) !== -1;
        });
        if (!rows.length) return '<div class="th-empty">Nothing matches that. Try another word.</div>';
        return rows.map(function (r) {
            return '<div class="th-row"><button type="button" data-row="' + r.i + '" aria-expanded="false"><span>' + esc(r.item.title) +
                '</span><span aria-hidden="true">›</span></button><div class="th-body" hidden>' + bodyHtml(r.item) +
                (r.item.open || r.item.nav || find(r.item.sel)
                    ? '<button type="button" class="th-go" data-go="' + r.i + '">Show me where →</button>'
                    : '<div class="th-not">It opens in its own window when you use it.</div>') + "</div></div>";
        }).join("");
    }

    function openPanel() {
        closePop();
        var right = cfg.corner === "right";
        if (!panel) {
            panel = document.createElement("div");
            panel.className = "th-panel";
            panel.setAttribute("role", "dialog");
            panel.setAttribute("aria-label", "Help");
            panel.innerHTML = '<div class="th-ph"><button type="button" class="th-x" aria-label="Close help">×</button>' +
                "<b>What is on this page</b>" +
                '<button type="button" class="th-tourbtn">▶ Take the tour again</button>' +
                '<input class="th-search" type="search" placeholder="Search: attendance, tasks, certificate…" aria-label="Search help"></div>' +
                '<div class="th-list"></div>';
            if (right) panel.classList.add("th-r");
            document.body.appendChild(panel);
            panel.querySelector(".th-x").addEventListener("click", closePanel);
            panel.querySelector(".th-tourbtn").addEventListener("click", function () { closePanel(); startTour(true); });
            var search = panel.querySelector(".th-search");
            search.addEventListener("input", function () { panel.querySelector(".th-list").innerHTML = listHtml(search.value); });
            panel.querySelector(".th-list").addEventListener("click", function (e) {
                var row = e.target.closest("[data-row]");
                if (row) {
                    var body = row.nextElementSibling, open = body.hidden;
                    body.hidden = !open;
                    row.setAttribute("aria-expanded", String(open));
                    return;
                }
                var go = e.target.closest("[data-go]");
                if (go) showMe(+go.dataset.go);
            });
        }
        panel.querySelector(".th-list").innerHTML = listHtml(panel.querySelector(".th-search").value);
        panel.hidden = false;
        panel.querySelector(".th-search").focus({ preventScroll: true });
    }
    function closePanel() { if (panel) panel.hidden = true; }

    /** Bring the card on screen (switching view first if the item says how) and point at it. */
    function showMe(i) {
        var item = cfg.items[i];
        closePanel();
        try { if (typeof item.open === "function") item.open(); } catch (_) {}
        setTimeout(function () {
            var el = find(item.sel);
            if (el) { runTour([{ el: el, title: item.title, text: item.you || item.why }], false); return; }
            // Drawn only for some people or at some stage (a certificate that is ready, a paid track): say so where they asked.
            openPanel();
            var go = panel.querySelector('.th-go[data-go="' + i + '"]');
            if (!go) return;
            var body = go.parentNode;
            body.hidden = false;
            body.previousElementSibling.setAttribute("aria-expanded", "true");
            go.outerHTML = '<div class="th-not">Not on your screen right now. It appears here once it applies to you.</div>';
            body.scrollIntoView({ block: "nearest" });
        }, 350);
    }

    /* ── The tour ───────────────────────────────────────────────────────── */

    function startTour(again) {
        var steps = [];
        (cfg.tour || []).forEach(function (s) {
            var el = find(s.sel);
            if (!el) return;
            var item = cfg.items.filter(function (it) { return it.sel === s.sel; })[0];
            steps.push({ el: el, title: s.title || (item && item.title) || "", text: s.text });
        });
        if (!steps.length) return false;   // nothing on screen yet: the first-visit wait tries again
        var help = document.querySelector(".th-help");
        if (help) steps.push({ el: help, title: "Help, any time",
            text: "Forgot what something is for? Tap Help, or the small ⓘ on any card. You can take this tour again from here." });
        runTour(steps, !again);
        return true;
    }

    function runTour(steps, firstTime) {
        endTour(false);
        closePop();
        tourSteps = steps;
        tourAt = 0;
        tourEl = document.createElement("div");
        tourEl.className = "th-tour";
        tourEl.innerHTML = '<div class="th-spot"></div><div class="th-tip" role="dialog" aria-live="polite"></div>';
        document.body.appendChild(tourEl);
        tourEl.dataset.first = firstTime ? "1" : "";
        showStep();
    }

    function showStep() {
        var s = tourSteps[tourAt], single = tourSteps.length === 1;
        if (!s) { endTour(true); return; }
        s.el.scrollIntoView({ block: "center", behavior: "auto" });
        var tip = tourEl.querySelector(".th-tip");
        tip.innerHTML = (single ? "" : '<div class="th-n">Step ' + (tourAt + 1) + " of " + tourSteps.length + "</div>") +
            "<h3>" + esc(s.title) + "</h3><div>" + esc(s.text) + "</div>" +
            '<div class="th-nav">' +
                (single ? "" : '<button type="button" class="th-skip">Skip tour</button>') +
                (tourAt > 0 ? '<button type="button" class="th-back">Back</button>' : "") +
                '<button type="button" class="th-next">' + (single ? "Got it" : tourAt === tourSteps.length - 1 ? "Finish" : "Next") + "</button>" +
            "</div>";
        var skip = tip.querySelector(".th-skip"), back = tip.querySelector(".th-back");
        if (skip) skip.addEventListener("click", function () { endTour(true); });
        if (back) back.addEventListener("click", function () { tourAt--; showStep(); });
        tip.querySelector(".th-next").addEventListener("click", function () { tourAt++; showStep(); });
        place();
        tip.querySelector(".th-next").focus({ preventScroll: true });
    }

    function place() {
        if (!tourEl) return;
        var s = tourSteps[tourAt];
        if (!s) return;
        var r = s.el.getBoundingClientRect(), pad = 6;
        var spot = tourEl.querySelector(".th-spot"), tip = tourEl.querySelector(".th-tip");
        spot.style.left = (r.left - pad) + "px";
        spot.style.top = (r.top - pad) + "px";
        spot.style.width = (r.width + pad * 2) + "px";
        spot.style.height = (r.height + pad * 2) + "px";
        var w = tip.offsetWidth, h = tip.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
        var top = r.bottom + pad + 10;
        if (top + h > vh - 8) top = r.top - pad - 10 - h;           // no room below: above
        if (top < 8) top = Math.max(8, vh - h - 12);                 // no room either: bottom of the screen
        tip.style.top = top + "px";
        tip.style.left = Math.max(12, Math.min(r.left, vw - w - 12)) + "px";
    }

    function endTour(save) {
        if (!tourEl) return;
        if (save && tourEl.dataset.first === "1") markTourDone();
        tourEl.remove();
        tourEl = null;
        tourSteps = [];
    }

    /** First sign-in: wait for the page's own first-visit popups, then show the tour once. */
    function maybeTour() {
        if (tourDone()) return;
        var tries = 0;
        (function wait() {
            if (tourDone()) return;
            var ready = true;
            try { ready = !cfg.ready || !!cfg.ready(); } catch (_) { ready = false; }
            if (ready && document.visibilityState === "visible" && startTour(false)) return;
            if (++tries < 900) setTimeout(wait, 1000);   // up to 15 minutes of onboarding
        })();
    }

    /* ── Wiring ─────────────────────────────────────────────────────────── */

    function onClick(e) {
        var b = e.target.closest && e.target.closest(".th-i");
        if (b) { e.preventDefault(); e.stopPropagation(); openPop(b); return; }
        if (pop && !pop.contains(e.target)) closePop();
        if (panel && !panel.hidden && !panel.contains(e.target) && !e.target.closest(".th-help")) closePanel();
    }
    function onKey(e) {
        var b = e.target.closest && e.target.closest(".th-i");
        if (b && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); openPop(b); return; }
        if (e.key !== "Escape" || !(tourEl || pop || (panel && !panel.hidden))) return;
        e.stopPropagation();
        if (tourEl) endTour(true); else if (pop) closePop(); else closePanel();
    }

    window.TenHelp = {
        init: function (c) {
            if (cfg || !c || !c.items) return;
            cfg = c;
            var go = function () {
                css();
                attach();
                helpButton();
                // Cards are drawn and redrawn by the page's scripts; give new ones their ⓘ.
                new MutationObserver(function (list) {
                    for (var i = 0; i < list.length; i++) {
                        var t = list[i].target;
                        if (!(t.closest && t.closest(".th-pop,.th-panel,.th-tour"))) { queueAttach(); return; }
                    }
                }).observe(document.body, { childList: true, subtree: true });
                // Capture phase: a card's own onclick must not fire when its ⓘ is tapped.
                document.addEventListener("click", onClick, true);
                document.addEventListener("keydown", onKey, true);
                window.addEventListener("resize", function () { place(); closePop(); });
                window.addEventListener("scroll", place, true);
                setTimeout(maybeTour, 2500);
            };
            // After every page's own DOMContentLoaded work: ten-motion.js makes each
            // button then on the page position:relative, which would unpin Help.
            var navEntry = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
            if (document.readyState === "complete" || (navEntry && navEntry.domContentLoadedEventEnd > 0)) setTimeout(go, 0);
            else document.addEventListener("DOMContentLoaded", function () { setTimeout(go, 0); });
        },
        tour: function () { startTour(true); },
        // For tests.
        _flagKey: function () { return flagKey(); }
    };
})(window, document);

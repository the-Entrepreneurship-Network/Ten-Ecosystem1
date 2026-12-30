/* Internship Tracker, shared by the HR portal and the admin portal (/ten-admin).
 *
 * One copy, so the two portals cannot disagree about who has finished or who
 * has notifications on. Both read the same two APIs, which accept an HR or an
 * admin session:
 *   GET /hr/students                    who the interns are
 *   GET /api/v2/hr/internship-tracker   tasks, coins, where each one stopped,
 *                                       and whether their notifications are on
 *
 * Every count is a button: it lists the interns behind it, and the list shows
 * exactly that many rows.
 *
 *   TenTracker.mount(hostEl, {
 *     headers,        extra request headers (the HR portal sends its token)
 *     actions(s),     HTML for a row's Actions cell; no column without it
 *     onLoad(rows),   called after every load with the merged rows
 *     onUnauthorized, called when the session has expired
 *     force           reload even when rows are already here
 *   })
 */
(function (window) {
    "use strict";
    if (window.TenTracker) return;

    var S = { host: null, opts: {}, rows: [], steps: [], hasNotif: false,
              filter: "all", stuck: "", domain: "", loading: null };

    var CARDS = [
        { key: "completed", icon: "✅", label: "Completed", c: "green", about: "Their tenure has ended.",
          test: function (s) { return s.status === "completed"; } },
        { key: "expiring", icon: "⚠️", label: "Expiring soon", c: "orange", about: "Their tenure ends within 7 days.",
          test: function (s) { return s.status === "expiring"; } },
        { key: "active", icon: "🔵", label: "Active", c: "blue", about: "Their tenure is still running.",
          test: function (s) { return s.status === "active"; } },
        { key: "all", icon: "📋", label: "Total interns", c: "gold", about: "Every registered intern.",
          test: function () { return true; } },
        { key: "notif_on", icon: "🔔", label: "Notifications on", c: "blue", notif: true,
          about: "Turned on notifications on at least one device.",
          test: function (s) { return s.notifications_on === true; } },
        { key: "notif_off", icon: "🔕", label: "Notifications off", c: "red", notif: true,
          about: "Have not turned on notifications on any device yet.",
          test: function (s) { return s.notifications_on !== true; } }
    ];
    var STATUS = {
        completed: { label: "✅ Completed", c: "green" },
        expiring: { label: "⚠️ Expiring soon", c: "orange" },
        active: { label: "🔵 Active", c: "blue" },
        unknown: { label: "❓ Unknown", c: "muted" }
    };

    function esc(v) {
        return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function college(s) { return String(s.collegeName || s.college || "").trim() || "Not Provided"; }
    function nameOf(s) {
        return ((s.firstName || "") + " " + (s.lastName || "")).trim() || s.student_name || s.email || "—";
    }

    /* Moved here unchanged from hr-portal.html: where a tenure ends. */
    function parseTenureEndDate(tenure, joiningDate) {
        if (!tenure) return null;
        var rm = tenure.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s*[-–to]+\s*(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/i);
        if (rm) return new Date(parseInt(rm[6]), parseInt(rm[5]) - 1, parseInt(rm[4]));
        var mm = tenure.match(/(\d+)\s*month/i);
        if (mm && joiningDate) { var j = new Date(joiningDate); if (!isNaN(j)) { var e = new Date(j); e.setMonth(e.getMonth() + parseInt(mm[1])); return e; } }
        var wm = tenure.match(/(\d+)\s*(week|day)/i);
        if (wm && joiningDate) { var j2 = new Date(joiningDate); if (!isNaN(j2)) { var e2 = new Date(j2); e2.setDate(e2.getDate() + parseInt(wm[1]) * (/w/i.test(wm[2]) ? 7 : 1)); return e2; } }
        return null;
    }
    /* Also from hr-portal.html: where today falls against that end. */
    function getStudentStatus(endDate) {
        if (!endDate) return { status: "unknown", daysLeft: null };
        var now = new Date(); now.setHours(0, 0, 0, 0);
        var end = new Date(endDate); end.setHours(0, 0, 0, 0);
        var diff = Math.ceil((end - now) / 864e5);
        if (diff < 0) return { status: "completed", daysLeft: Math.abs(diff) };
        if (diff <= 7) return { status: "expiring", daysLeft: diff };
        return { status: "active", daysLeft: diff };
    }

    /** One row per intern: their record, their tenure status, and the tracker's figures. */
    function merge(students, tracker) {
        var map = {};
        (tracker.students || []).forEach(function (t) { map[String(t.student_id)] = t; });
        return (students || []).map(function (s) {
            var endDate = parseTenureEndDate(s.tenure, s.internshipStartDate || s.joiningDate), st = getStudentStatus(endDate), v = map[String(s._id)] || {};
            var row = {};
            for (var k in s) row[k] = s[k];
            row.endDate = endDate; row.status = st.status; row.daysLeft = st.daysLeft;
            row.student_name = v.student_name || "";
            row.tasks_completed = v.tasks_completed || 0;
            row.total_tasks = v.total_tasks || 0;
            row.progress_percent = v.progress_percent || 0;
            row.coins = v.coins || 0;
            row.current_week = v.current_week || 0;
            row.steps = v.steps || [];
            row.stuck_at = v.stuck_at || "";
            row.reason = v.reason || "";
            row.said = v.said || "";
            row.notifications_on = v.notifications_on === true;
            return row;
        });
    }

    function inDomain(rows) { return S.domain ? rows.filter(function (s) { return s.domain === S.domain; }) : rows; }
    function card(key) { for (var i = 0; i < CARDS.length; i++) if (CARDS[i].key === key) return CARDS[i]; return CARDS[3]; }
    /** The interns behind the current choice, in the table and in its count. */
    function listed() {
        var rows = inDomain(S.rows);
        if (S.stuck) return rows.filter(function (s) { return s.stuck_at === S.stuck; });
        return rows.filter(card(S.filter).test);
    }
    function color(c) { return "var(--itk-" + c + ")"; }

    function css() {
        if (document.getElementById("itk-css")) return;
        var st = document.createElement("style");
        st.id = "itk-css";
        st.textContent = [
            ".itk{--itk-gold:#f5c542;--itk-gold2:#c9a227;--itk-green:#10b981;--itk-orange:#f97316;--itk-blue:#3b82f6;--itk-red:#f43f5e;--itk-amber:#f59e0b;--itk-muted:#8b8577;--itk-card:#0c1220;--itk-card2:#0e1628;--itk-line:rgba(245,197,66,0.12);color:#f0eee8;}",
            ".itk-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px;}",
            ".itk-h1{font-size:20px;font-weight:700;}",
            ".itk-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;}",
            ".itk-sel{background:#04070f;border:1px solid var(--itk-line);color:inherit;border-radius:10px;padding:9px 12px;font:inherit;font-size:13px;min-width:180px;}",
            ".itk-btn{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 16px;border-radius:10px;background:linear-gradient(135deg,var(--itk-gold),var(--itk-gold2));color:#0a0600;font-weight:800;font-size:13px;}",
            ".itk-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:22px;}",
            ".itk-card{all:unset;box-sizing:border-box;display:block;cursor:pointer;background:var(--itk-card);border:1px solid var(--itk-line);border-radius:16px;padding:18px 20px;position:relative;overflow:hidden;transition:border-color .15s;}",
            ".itk-card::before{content:'';position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,var(--c),transparent);}",
            ".itk-card:hover,.itk-card.on{border-color:var(--c);}",
            ".itk-card.on{box-shadow:inset 0 0 0 1px var(--c);}",
            ".itk-card:focus-visible,.itk-chip:focus-visible,.itk-btn:focus-visible{outline:2px solid var(--itk-gold);outline-offset:2px;}",
            ".itk-val{font-size:34px;font-weight:800;line-height:1.1;color:var(--c);}",
            ".itk-of{font-size:14px;font-weight:600;color:var(--itk-muted);}",
            ".itk-lab{font-size:11px;color:var(--itk-muted);text-transform:uppercase;letter-spacing:1px;margin-top:6px;}",
            ".itk-go{font-size:11px;color:var(--itk-muted);margin-top:8px;}",
            ".itk-card.on .itk-go{color:var(--c);}",
            ".itk-box{background:var(--itk-card);border:1px solid var(--itk-line);border-radius:18px;margin-bottom:18px;overflow:hidden;}",
            ".itk-top{padding:16px 20px;border-bottom:1px solid var(--itk-line);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}",
            ".itk-title{font-size:15px;font-weight:700;}",
            ".itk-sub{font-size:12px;color:var(--itk-muted);margin-top:2px;}",
            ".itk-funnel{padding:6px 20px 16px;}",
            ".itk-step{display:grid;grid-template-columns:minmax(150px,200px) 1fr 120px 130px;gap:10px;align-items:center;padding:5px 6px;border-radius:8px;}",
            ".itk-step.on{background:rgba(245,197,66,0.08);}",
            ".itk-step-l{font-size:13px;font-weight:600;}",
            ".itk-bar{height:10px;background:rgba(255,255,255,0.06);border-radius:99px;overflow:hidden;}",
            ".itk-bar div{height:100%;background:var(--itk-gold);border-radius:99px;}",
            ".itk-chips{display:flex;gap:8px;flex-wrap:wrap;padding:14px 20px 4px;}",
            ".itk-chip{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 13px;border-radius:99px;border:1px solid var(--itk-line);color:var(--itk-muted);font-size:12px;font-weight:600;white-space:nowrap;}",
            ".itk-chip:hover,.itk-chip.on{color:var(--c);border-color:var(--c);}",
            // width:0 + min-width:100%: the table scrolls inside this box instead of
            // widening the page, which a flex layout (the admin portal's) otherwise does.
            ".itk-scroll{overflow:auto;max-height:75vh;width:0;min-width:100%;}",
            ".itk table{width:100%;border-collapse:collapse;}",
            ".itk th{position:sticky;top:0;z-index:1;padding:11px 14px;text-align:left;font-size:11px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:var(--itk-muted);border-bottom:1px solid var(--itk-line);background:var(--itk-card2);white-space:nowrap;}",
            ".itk td{padding:11px 14px;font-size:13px;border-bottom:1px solid rgba(245,197,66,0.05);vertical-align:top;}",
            ".itk tr:hover td{background:rgba(245,197,66,0.02);}",
            ".itk-id{font-family:'JetBrains Mono',ui-monospace,monospace;font-size:12px;color:var(--itk-gold);white-space:nowrap;}",
            ".itk-tag{display:inline-block;padding:2px 10px;border-radius:99px;font-size:11px;font-weight:700;color:var(--c);border:1px solid var(--c);white-space:nowrap;}",
            ".itk-muted{color:var(--itk-muted);}",
            ".itk-empty{text-align:center;padding:44px 16px;color:var(--itk-muted);}",
            // A portal's row buttons stay on one line: the table already scrolls
            // sideways, and stacked buttons made each row on a phone 150px tall.
            ".itk td .action-btns{flex-direction:row;flex-wrap:nowrap;}",
            "@media (max-width:600px){",
            ".itk-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}",
            ".itk-card{padding:14px;}.itk-val{font-size:26px;}",
            ".itk-head,.itk-tools{flex-direction:column;align-items:stretch;}",
            ".itk-step{grid-template-columns:minmax(0,1fr) auto;row-gap:4px;}",
            ".itk td,.itk th{padding:9px 10px;font-size:12px;}",
            "}"
        ].join("\n");
        document.head.appendChild(st);
    }

    function cardsHtml(rows) {
        return CARDS.filter(function (c) { return !c.notif || S.hasNotif; }).map(function (c) {
            var n = rows.filter(c.test).length;
            var on = !S.stuck && S.filter === c.key;
            return '<button type="button" class="itk-card' + (on ? " on" : "") + '" data-f="' + c.key + '" style="--c:' + color(c.c) + '"' +
                ' aria-pressed="' + on + '" title="' + esc(c.about) + '">' +
                '<div class="itk-val">' + n + (c.notif ? ' <span class="itk-of">of ' + rows.length + '</span>' : "") + '</div>' +
                '<div class="itk-lab">' + c.icon + " " + esc(c.label) + '</div>' +
                '<div class="itk-go">' + (on ? "Listed below ↓" : "Tap to see who") + '</div>' +
            '</button>';
        }).join("");
    }

    function funnelHtml(rows) {
        var withSteps = rows.filter(function (s) { return s.steps && s.steps.length; });
        if (!withSteps.length || !S.steps.length) return '<p class="itk-muted" style="font-size:13px;margin:8px 0;">No interns to show.</p>';
        var total = withSteps.length;
        var lines = S.steps.map(function (label, i) {
            var reached = withSteps.filter(function (s) { return s.steps[i]; }).length;
            var stuck = withSteps.filter(function (s) { return s.stuck_at === label; }).length;
            var pct = Math.round(reached / total * 100);
            var on = S.stuck === label;
            return '<div class="itk-step' + (on ? " on" : "") + '">' +
                '<div class="itk-step-l">' + (i + 1) + ". " + esc(label) + '</div>' +
                '<div class="itk-bar"><div style="width:' + pct + '%"></div></div>' +
                '<div class="itk-muted" style="font-size:12px;">' + reached + " reached (" + pct + '%)</div>' +
                '<div>' + (stuck
                    ? '<button type="button" class="itk-chip' + (on ? " on" : "") + '" style="--c:' + color("gold") + '" data-stuck="' + esc(label) + '">' + stuck + ' stuck here</button>'
                    : '<span class="itk-muted" style="font-size:12px;">—</span>') + '</div>' +
            '</div>';
        }).join("");
        var said = {};
        withSteps.forEach(function (s) { if (s.said) { var k = s.said.split(" · ")[0]; said[k] = (said[k] || 0) + 1; } });
        var keys = Object.keys(said).sort(function (a, b) { return said[b] - said[a]; });
        var saidLine = keys.length
            ? '<div style="margin-top:10px;font-size:13px;"><span class="itk-muted">Their own answers:</span> ' +
                keys.map(function (k) { return esc(k) + " <b>" + said[k] + "</b>"; }).join(" · ") + '</div>'
            : '<div class="itk-muted" style="margin-top:10px;font-size:12px;">Their own answers appear here once interns reply to the sign-in reminder email.</div>';
        return '<div class="itk-muted" style="font-size:12px;margin:4px 0 8px;">' + total + " intern" + (total === 1 ? "" : "s") +
            '. "Stuck here" means this is the first step they have not done.</div>' + lines + saidLine;
    }

    function rowHtml(s, i, acts) {
        var st = STATUS[s.status] || STATUS.unknown;
        var days = s.status === "completed" ? s.daysLeft + "d ago" : (s.status === "expiring" || s.status === "active") ? s.daysLeft + "d left" : "—";
        var tc = s.tasks_completed || 0, tt = s.total_tasks || 0, pct = s.progress_percent || 0;
        var pc = color(pct >= 75 ? "green" : pct >= 40 ? "amber" : "red");
        var progress = tt
            ? '<div style="display:flex;align-items:center;gap:6px;"><div style="height:5px;width:50px;background:rgba(255,255,255,0.07);border-radius:99px;overflow:hidden;"><div style="height:100%;width:' + pct + '%;background:' + pc + ';"></div></div><span style="font-size:12px;font-weight:700;color:' + pc + ';">' + pct + '%</span></div>'
            : '<span class="itk-muted">—</span>';
        var why = (s.stuck_at
                ? '<div style="font-weight:700;">' + esc(s.stuck_at) + '</div><div class="itk-muted">' + esc(s.reason) + '</div>'
                : (s.steps && s.steps.length ? '<span style="color:' + color("green") + ';">✅ All steps done</span>' : '<span class="itk-muted">—</span>')) +
            (s.said ? '<div style="margin-top:4px;color:' + color("gold") + ';">💬 ' + esc(s.said) + '</div>' : "");
        return '<tr>' +
            '<td class="itk-muted">' + (i + 1) + '</td>' +
            '<td style="font-weight:600;">' + esc(nameOf(s)) + (S.hasNotif && s.notifications_on ? ' <span title="Notifications on">🔔</span>' : "") + '</td>' +
            '<td class="itk-id">' + esc(s.employeeId) + '</td>' +
            '<td>' + esc(s.domain || "—") + '</td>' +
            '<td class="itk-muted">' + esc(college(s)) + '</td>' +
            '<td class="itk-muted">' + esc(s.tenure || "—") + '</td>' +
            '<td style="white-space:nowrap;">' + (s.endDate ? s.endDate.toLocaleDateString("en-IN") : "—") + '</td>' +
            '<td><span class="itk-tag" style="--c:' + color(st.c) + '">' + st.label + '</span></td>' +
            '<td style="white-space:nowrap;">' + days + '</td>' +
            '<td style="font-weight:600;">' + (tt ? tc + "/" + tt : '<span class="itk-muted">—</span>') + '</td>' +
            '<td>' + progress + '</td>' +
            '<td>' + (s.coins ? '<span style="color:' + color("gold") + ';font-weight:700;">🪙 ' + s.coins + '</span>' : '<span class="itk-muted">0</span>') + '</td>' +
            '<td style="min-width:200px;max-width:280px;font-size:12px;">' + why + '</td>' +
            (acts ? '<td>' + S.opts.actions(s) + '</td>' : "") +
        '</tr>';
    }

    function listHtml(rows) {
        var list = listed();
        var c = card(S.filter);
        var title = S.stuck ? 'Stuck at "' + esc(S.stuck) + '"' : c.icon + " " + esc(c.label);
        var about = S.stuck ? "The first step they have not done." : esc(c.about);
        var acts = typeof S.opts.actions === "function";
        var chips = CARDS.filter(function (k) { return !k.notif || S.hasNotif; }).map(function (k) {
            var on = !S.stuck && S.filter === k.key;
            return '<button type="button" class="itk-chip' + (on ? " on" : "") + '" data-f="' + k.key + '" style="--c:' + color(k.c) + '">' +
                k.icon + " " + esc(k.label) + " " + rows.filter(k.test).length + '</button>';
        }).join("");
        var head = '<tr><th>#</th><th>Name</th><th>Employee ID</th><th>Domain</th><th>College</th><th>Tenure</th><th>End date</th><th>Status</th><th>Days left/since</th><th>Tasks</th><th>Progress</th><th>🪙 Coins</th><th>Stuck at / Why</th>' + (acts ? "<th>Actions</th>" : "") + '</tr>';
        var body = list.length
            ? list.map(function (s, i) { return rowHtml(s, i, acts); }).join("")
            : '<tr><td colspan="14"><div class="itk-empty">No interns here.</div></td></tr>';
        return '<div class="itk-top"><div><div class="itk-title">' + title + ' <span style="color:' + color(S.stuck ? "gold" : c.c) + ';">(' + list.length + ')</span></div>' +
                '<div class="itk-sub">' + about + (S.domain ? " · " + esc(S.domain) : "") + '</div></div>' +
                (S.stuck || S.filter !== "all" ? '<button type="button" class="itk-chip" data-f="all" style="--c:' + color("gold") + '">Show all</button>' : "") +
            '</div>' +
            '<div class="itk-chips">' + chips + '</div>' +
            '<div class="itk-scroll"><table><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
    }

    function render() {
        var rows = inDomain(S.rows);
        var domains = [];
        S.rows.forEach(function (s) { if (s.domain && domains.indexOf(s.domain) === -1) domains.push(s.domain); });
        domains.sort();
        S.host.innerHTML = '<div class="itk">' +
            '<div class="itk-head"><div class="itk-h1">⏱️ Internship Tracker</div>' +
                '<div class="itk-tools"><select class="itk-sel" aria-label="Domain"><option value="">All domains</option>' +
                    domains.map(function (d) { return '<option' + (d === S.domain ? " selected" : "") + ' value="' + esc(d) + '">' + esc(d) + '</option>'; }).join("") +
                '</select><button type="button" class="itk-btn" data-refresh>↻ Refresh</button></div></div>' +
            '<div class="itk-cards">' + cardsHtml(rows) + '</div>' +
            '<div class="itk-box"><div class="itk-top"><span class="itk-title">📉 Where interns stop</span></div><div class="itk-funnel">' + funnelHtml(rows) + '</div></div>' +
            '<div class="itk-box itk-list">' + listHtml(rows) + '</div>' +
        '</div>';
    }

    function scrollToList() {
        var el = S.host && S.host.querySelector(".itk-list");
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function onClick(e) {
        var t = e.target.closest && e.target.closest("[data-f],[data-stuck],[data-refresh]");
        if (!t || !S.host || !S.host.contains(t)) return;
        if (t.hasAttribute("data-refresh")) { load(true); return; }
        if (t.hasAttribute("data-stuck")) {
            var label = t.getAttribute("data-stuck");
            S.stuck = S.stuck === label ? "" : label;
            S.filter = "all";
        } else {
            S.filter = t.getAttribute("data-f");
            S.stuck = "";
        }
        render();
        if (!t.classList.contains("itk-chip") || t.hasAttribute("data-stuck")) scrollToList();
    }
    function onChange(e) {
        if (!e.target.classList || !e.target.classList.contains("itk-sel")) return;
        S.domain = e.target.value;
        render();
    }

    function fail(r, d) {
        if (r.status === 401 && typeof S.opts.onUnauthorized === "function") S.opts.onUnauthorized();
        throw new Error((d && d.message) || ("The server answered " + r.status + "."));
    }

    function load(force) {
        if (S.loading) return S.loading;
        if (S.rows.length && !force) { render(); return Promise.resolve(S.rows); }
        S.host.innerHTML = '<div class="itk"><div class="itk-empty">Loading the tracker…</div></div>';
        var o = { credentials: "same-origin", headers: S.opts.headers || {} };
        S.loading = Promise.all([fetch("/hr/students", o), fetch("/api/v2/hr/internship-tracker", o)])
            .then(function (rs) {
                return Promise.all(rs.map(function (r) {
                    return r.json().catch(function () { return {}; }).then(function (d) {
                        if (!r.ok || d.success === false) fail(r, d);
                        return d;
                    });
                }));
            })
            .then(function (ds) {
                S.steps = ds[1].funnel_steps || [];
                S.hasNotif = (ds[1].students || []).some(function (t) { return typeof t.notifications_on === "boolean"; });
                S.rows = merge(ds[0].students, ds[1]);
                if (S.domain && !S.rows.some(function (s) { return s.domain === S.domain; })) S.domain = "";
                render();
                if (typeof S.opts.onLoad === "function") S.opts.onLoad(S.rows);
                return S.rows;
            })
            .catch(function (e) {
                S.host.innerHTML = '<div class="itk"><div class="itk-empty">Could not load the tracker: ' + esc(e.message) +
                    '<br><br><button type="button" class="itk-btn" data-refresh>↻ Try again</button></div></div>';
            })
            .then(function (v) { S.loading = null; return v; });
        return S.loading;
    }

    window.TenTracker = {
        mount: function (host, opts) {
            if (!host) return Promise.resolve();
            css();
            if (S.host !== host) S.rows = [];
            S.host = host;
            S.opts = opts || {};
            if (!host._itk) {
                host._itk = true;
                host.addEventListener("click", onClick);
                host.addEventListener("change", onChange);
            }
            return load(!!S.opts.force);
        },
        rows: function () { return S.rows; },
        // For tests: the merge, and each card's count of a set of rows.
        _merge: merge,
        _count: function (rows, key) { return rows.filter(card(key).test).length; },
        _cards: CARDS.map(function (c) { return c.key; })
    };
})(window);

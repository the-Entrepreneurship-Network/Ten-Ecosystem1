/* TEN Chat widget — included by student / coordinator / HR portals.
 *
 * Usage (call once after sessionStorage identity is known):
 *   <script src="/socket.io/socket.io.js"></script>
 *   <script src="/chat-widget.js"></script>
 *   <script>
 *     TenChat.init({
 *       role: "student" | "coordinator" | "hr",
 *       name: "Display Name",
 *       employeeId: "TEN/WEB/1001",        // students only
 *       username:   "web_admin",            // coordinator/HR only
 *       domain:     "Web Development"       // student/coordinator
 *     });
 *   </script>
 *
 * Visible chats per role (matches the spec):
 *   student     -> Domain Chat + General Chat
 *   coordinator -> Domain Chat + General Chat + Staff Chat
 *   hr          -> General Chat + Staff Chat + HR Internal
 */
(function (window) {
    "use strict";
    if (window.TenChat) return;

    var cfg = null;
    var socket = null;
    var chats = [];      // [{id,room,label}]
    var openWin = null;  // currently visible window {room,el,msgsEl,inputEl,unread}
    var unreadByRoom = {};
    var dockEl = null;

    function escapeHtml(s) {
        return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
            return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
        });
    }
    function fmtTime(t) {
        try {
            var d = new Date(t);
            return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
        } catch (e) { return ""; }
    }
    /**
     * Every id this reader's own messages may carry.
     *
     * Filled in from GET /api/chat/me at init. Staff appear in stored messages
     * under both their username and their email depending on when and where a
     * message was sent, so guessing one of them from sessionStorage put the
     * reader's own messages on the left, as though somebody else had sent them.
     * The local guess stays as a fallback for the moment before the fetch
     * lands, and if the request fails.
     */
    var ownIds = [];

    function ownId() { return cfg.role === "student" ? cfg.employeeId : cfg.username; }

    function isOwnMessage(m) {
        if (!m || m.senderId == null) return false;
        var candidates = ownIds.length ? ownIds : [ownId()];
        var s = String(m.senderId).toLowerCase();
        for (var i = 0; i < candidates.length; i++) {
            if (String(candidates[i]).toLowerCase() === s) return true;
        }
        return false;
    }

    function loadOwnIds() {
        return fetch("/api/chat/me", { credentials: "same-origin" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) {
                if (d && d.me && d.me.ids && d.me.ids.length) ownIds = d.me.ids;
            })
            .catch(function () { /* the local guess still works for most people */ });
    }

    /** Small JSON helper that surfaces the server's message rather than a status code. */
    function postJSON(url, body) {
        return fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body || {})
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
                if (!r.ok || d.success === false) throw new Error(d.message || ("Request failed (" + r.status + ")"));
                return d;
            });
        });
    }

    /**
     * Send without a socket.
     *
     * The room is still notified server-side, so everyone else sees it live;
     * only this window has to draw its own copy, which appendMessage does when
     * the response comes back.
     */
    function sendOverHttp(payload) {
        postJSON("/chat/messages", payload)
            .then(function (d) {
                var win = openWin;
                // Only the HR window has tabs, and so a currentRoom; every
                // other window is its own room. Comparing currentRoom alone
                // dropped the sender's copy in every window but HR's.
                if (d && d.doc && win && win.el && (win.el.dataset.currentRoom || win.room) === d.doc.chatRoom) {
                    appendMessage(win, d.doc);
                }
            })
            .catch(function (e) { alert(e.message || "The message could not be sent. Please try again."); });
    }

    /**
     * Open a private one-to-one conversation.
     *
     * The room name is derived on the server from both ids, sorted, so both
     * people land in the same room whichever of them starts it.
     */
    function openDirectMessage(userId, userName) {
        postJSON("/api/chat/dm/open", { userId: userId })
            .then(function (d) {
                toggleChat(d.room, "🔒 " + (userName || userId));
            })
            .catch(function (e) { alert(e.message); });
    }
    // Portals expose this so a "Message privately" button can live outside the
    // widget — e.g. beside a student row in the HR portal.
    window.TenChatDM = openDirectMessage;

    function chatsForRole(role) {
        var out = [];
        if (role === "student") {
            if (cfg.domain) out.push({ id: "domain", room: "domain_" + cfg.domain, label: "Domain Chat" });
            out.push({ id: "general", room: "general", label: "General Chat" });
        } else if (role === "coordinator") {
            if (cfg.domain) out.push({ id: "domain", room: "domain_" + cfg.domain, label: "Domain Chat" });
            out.push({ id: "general", room: "general", label: "General Chat" });
            out.push({ id: "staff", room: "hr_coordinators", label: "Staff Chat" });
        } else if (role === "hr") {
            out.push({ id: "hr_center", room: "general", label: "Intern Chat Center" });
        }
        return out;
    }

    function injectStyles() {
        if (document.getElementById("tc-styles")) return;
        var css = [
            "#tc-dock{position:fixed;right:18px;bottom:18px;display:flex;flex-direction:column;gap:8px;z-index:9998;align-items:flex-end;}",
            ".tc-tab{flex:1;background:transparent;border:none;color:#9aa4bf;font-weight:700;font-size:11px;padding:8px;cursor:pointer;outline:none;text-align:center;transition:all 0.15s;border-bottom:2px solid transparent;}",
            ".tc-tab.active{color:#f5c542;border-bottom-color:#f5c542;background:rgba(245,197,66,0.06);}",
            ".tc-tab:hover{color:#e2eaf7;}",
            ".tc-btn{background:linear-gradient(135deg,#0d1a2e,#112240);color:#e2eaf7;border:1px solid rgba(245,197,66,0.25);padding:10px 16px;border-radius:24px;cursor:pointer;font:600 13px 'Plus Jakarta Sans','Outfit',sans-serif;display:inline-flex;align-items:center;gap:8px;box-shadow:0 6px 18px rgba(0,0,0,.35);transition:transform .15s,border-color .15s;}",
            ".tc-btn:hover{transform:translateY(-1px);border-color:#f5c542;}",
            ".tc-badge{background:#f43f5e;color:#fff;font-size:11px;font-weight:700;border-radius:10px;padding:2px 7px;display:none;}",
            ".tc-badge.has{display:inline-block;}",
            ".tc-win{position:fixed;right:18px;bottom:18px;width:380px;height:500px;background:#0c1220;border:1px solid rgba(245,197,66,0.18);border-radius:16px;display:none;flex-direction:column;z-index:9999;box-shadow:0 18px 50px rgba(0,0,0,.55);overflow:hidden;font-family:'Plus Jakarta Sans','Outfit',sans-serif;color:#e2eaf7;}",
            ".tc-win.open{display:flex;}",
            ".tc-h{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;background:linear-gradient(135deg,#0d1a2e,#112240);border-bottom:1px solid rgba(245,197,66,0.15);}",
            ".tc-h .t{font-weight:700;font-size:14px;letter-spacing:.3px;color:#f5c542;}",
            ".tc-h .x{background:transparent;border:none;color:#9aa4bf;font-size:20px;cursor:pointer;padding:0 6px;line-height:1;}",
            ".tc-h .x:hover{color:#f43f5e;}",
            ".tc-msgs{flex:1;min-height:0;overflow-y:auto;padding:14px 14px 6px;display:flex;flex-direction:column;gap:8px;background:#080d1a;}",
            // Bubbles sit against the composer, not under the header with a
            // screen of nothing beneath them.
            ".tc-msgs::before{content:'';margin-top:auto;}",
            ".tc-row{display:flex;flex-direction:column;max-width:78%;}",
            ".tc-row.mine{align-self:flex-end;align-items:flex-end;}",
            ".tc-row.theirs{align-self:flex-start;align-items:flex-start;}",
            ".tc-meta{font-size:11px;color:#8aa4c8;display:flex;gap:6px;margin-bottom:3px;align-items:center;}",
            ".tc-meta b{color:#cdd9ec;font-weight:700;}",
            // A name opens that person's profile, as in a WhatsApp group.
            ".tc-who{background:none;border:none;padding:0;font:inherit;font-weight:700;color:#cdd9ec;cursor:pointer;text-align:left;}",
            ".tc-who:hover{color:#f5c542;text-decoration:underline;transform:none;}",
            ".tc-who:focus-visible,.tc-prof-x:focus-visible,.tc-pm:focus-visible{outline:2px solid #f5c542;outline-offset:2px;border-radius:4px;}",
            ".tc-prof{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;background:#0c1220;}",
            ".tc-prof[hidden]{display:none;}",
            ".tc-prof-h{display:flex;align-items:center;gap:10px;padding:12px 14px;background:linear-gradient(135deg,#0d1a2e,#112240);border-bottom:1px solid rgba(245,197,66,0.15);font-weight:700;font-size:14px;color:#f5c542;}",
            ".tc-prof-x{background:none;border:none;color:#e2eaf7;font-size:20px;cursor:pointer;padding:0 4px;line-height:1;}",
            ".tc-prof-b{flex:1;min-height:0;overflow-y:auto;padding:22px 18px calc(22px + env(safe-area-inset-bottom));text-align:center;}",
            ".tc-av{width:88px;height:88px;border-radius:50%;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800;color:#0c1220;}",
            ".tc-pn{font-size:18px;font-weight:800;margin-bottom:8px;word-break:break-word;}",
            ".tc-ps{color:#10b981;font-size:12px;margin-top:6px;}",
            ".tc-pd{margin-top:16px;}",
            ".tc-f{text-align:left;border-top:1px solid rgba(255,255,255,0.06);padding:10px 2px;}",
            ".tc-f .k{font-size:10.5px;color:#8aa4c8;text-transform:uppercase;letter-spacing:.8px;}",
            ".tc-f .v{font-size:14px;margin-top:3px;word-break:break-word;}",
            ".tc-pm{margin-top:16px;width:100%;background:linear-gradient(135deg,#f5c542,#c9a227);color:#0c1220;border:none;border-radius:10px;padding:11px;font-weight:800;cursor:pointer;font-family:inherit;font-size:13px;}",
            ".tc-tag{font-size:9px;font-weight:800;letter-spacing:.5px;border:1px solid;padding:1px 6px;border-radius:99px;text-transform:uppercase;}",
            ".tc-bubble{padding:8px 12px;border-radius:14px;line-height:1.4;font-size:13px;white-space:pre-wrap;word-wrap:break-word;background:rgba(99,140,210,0.13);border:1px solid rgba(99,140,210,0.2);}",
            ".tc-row.mine .tc-bubble{background:rgba(59,130,246,0.18);border-color:rgba(59,130,246,0.32);}",
            ".tc-bubble.coord{background:rgba(16,185,129,0.16);border-color:rgba(16,185,129,0.28);}",
            ".tc-bubble.hr{background:rgba(245,197,66,0.13);border-color:rgba(245,197,66,0.28);}",
            ".tc-time{color:#5a7299;font-size:10px;}",
            ".tc-del{margin-left:4px;border:none;background:transparent;color:#5a7299;cursor:pointer;font-size:12px;}",
            ".tc-del:hover{color:#f43f5e;}",
            ".tc-dm,.tc-block,.tc-report{margin-left:2px;border:none;background:transparent;color:#5a7299;cursor:pointer;font-size:12px;padding:0 2px;}",
            ".tc-dm:hover{color:#3b82f6;}",
            ".tc-block:hover{color:#f59e0b;}",
            ".tc-report:hover{color:#f43f5e;}",
            ".tc-launcher{background:#101a2e;border:1px solid rgba(99,140,210,0.3);color:#cdd9ec;border-radius:20px;padding:8px 14px;font:600 12px \'Plus Jakarta Sans\',sans-serif;cursor:pointer;}",
            ".tc-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(245,197,66,0.12);background:#0c1220;}",
            // Quote inside a bubble, and the bar above the input. Both lean on
            // the gold the widget already uses for "this is the thing you are
            // acting on", so a reply reads as attached rather than decorative.
            ".tc-quote{border-left:3px solid #f5c542;background:rgba(245,197,66,0.08);border-radius:6px;padding:5px 8px;margin-bottom:6px;cursor:pointer;max-width:100%;}",
            ".tc-quote:hover{background:rgba(245,197,66,0.14);}",
            ".tc-q-who{font-size:11px;font-weight:800;color:#f5c542;margin-bottom:1px;}",
            ".tc-q-text{font-size:12px;color:#9fb0cc;line-height:1.4;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word;}",
            ".tc-q-photo,.tc-q-gone{font-style:italic;opacity:.8;}",
            ".tc-q-missing{animation:tcShake .5s;}",
            "@keyframes tcShake{0%,100%{transform:translateX(0);}25%{transform:translateX(-4px);}75%{transform:translateX(4px);}}",
            ".tc-found{outline:2px solid #f5c542;outline-offset:2px;border-radius:8px;transition:outline-color .4s;}",
            ".tc-replybar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#0c1220;border-top:1px solid rgba(245,197,66,0.12);}",
            ".tc-rb-body{flex:1;border-left:3px solid #f5c542;padding-left:8px;min-width:0;}",
            ".tc-rb-who{font-size:11px;font-weight:800;color:#f5c542;}",
            ".tc-rb-text{font-size:12px;color:#9fb0cc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
            ".tc-rb-x{background:none;border:none;color:#9fb0cc;cursor:pointer;font-size:14px;padding:4px 6px;line-height:1;}",
            ".tc-rb-x:hover{color:#e2eaf7;}",
            ".tc-reply{background:none;border:none;color:#9fb0cc;cursor:pointer;font-size:12px;padding:0 3px;line-height:1;}",
            ".tc-reply:hover{color:#f5c542;}",
            ".tc-form input{flex:1;background:#101a2e;border:1px solid rgba(99,140,210,0.25);color:#e2eaf7;border-radius:10px;padding:9px 12px;outline:none;font:500 13px 'Plus Jakarta Sans','Outfit',sans-serif;}",
            ".tc-form input:focus{border-color:#f5c542;}",
            ".tc-form button{background:linear-gradient(135deg,#f5c542,#c9a227);color:#0c1220;border:none;font-weight:700;padding:0 16px;border-radius:10px;cursor:pointer;font-family:inherit;}",
            ".tc-empty{color:#5a7299;font-size:12px;text-align:center;padding:20px 8px;}",
            // Date divider — a centred pill between days, WhatsApp style.
            ".tc-datesep{display:flex;align-items:center;justify-content:center;margin:14px 0 8px;}",
            ".tc-datesep span{background:rgba(99,140,210,0.14);color:#8aa4c8;font-size:11px;font-weight:700;letter-spacing:0.4px;padding:3px 12px;border-radius:99px;text-transform:uppercase;}",
            // Image messages sit in the same bubble as text, so the sender
            // name and role badge above them are identical either way.
            ".tc-img{display:block;max-width:220px;max-height:220px;width:auto;height:auto;border-radius:8px;margin-bottom:4px;cursor:pointer;object-fit:cover;}",
            ".tc-text{white-space:pre-wrap;}",
            ".tc-attach{background:transparent !important;color:#8aa4c8 !important;padding:0 8px !important;font-size:17px;line-height:1;border-radius:8px;}",
            ".tc-attach:hover{color:#f5c542 !important;}",
            ".tc-attach:disabled{opacity:0.4;cursor:wait;}",
            ".tc-preview{position:relative;padding:8px 12px 0;background:#0c1220;}",
            ".tc-preview img{max-height:70px;border-radius:8px;border:1px solid rgba(245,197,66,0.25);}",
            ".tc-preview-x{position:absolute;top:4px;left:66px;background:#0c1220;color:#f43f5e;border:1px solid rgba(244,63,94,0.4);border-radius:99px;width:20px;height:20px;line-height:1;cursor:pointer;font-weight:700;}",
            /*
             * dvh, not vh: with the Android keyboard open `vh` still measures
             * the whole screen, so the box being typed into sat underneath the
             * keyboard on every portal that carries this widget. And the safe
             * area, or the home indicator covers the send button.
             */
            "@media (max-width:600px){.tc-win{right:0;left:0;bottom:0;width:100%;height:90dvh;max-height:90dvh;"
              + "border-radius:14px 14px 0 0;padding-bottom:env(safe-area-inset-bottom);}"
              + "#tc-dock{right:10px;bottom:calc(10px + env(safe-area-inset-bottom));}.tc-btn{padding:8px 12px;font-size:12px;}}"
        ].join("\n");
        var s = document.createElement("style");
        s.id = "tc-styles"; s.textContent = css;
        document.head.appendChild(s);
    }

    function render() {
        injectStyles();
        if (dockEl) dockEl.remove();
        dockEl = document.createElement("div");
        dockEl.id = "tc-dock";
        chats.forEach(function (c) {
            var btn = document.createElement("button");
            btn.className = "tc-btn";
            btn.dataset.room = c.room;
            btn.dataset.label = c.label;
            btn.innerHTML = "💬 " + escapeHtml(c.label) +
                ' <span class="tc-badge" data-badge="' + escapeHtml(c.room) + '">0</span>';
            btn.addEventListener("click", function () { toggleChat(c.room, c.label); });
            dockEl.appendChild(btn);
        });
        document.body.appendChild(dockEl);
    }

    function setBadge(room, n) {
        unreadByRoom[room] = n;
        var b = dockEl && dockEl.querySelector('[data-badge="' + cssEsc(room) + '"]');
        if (b) {
            b.textContent = n;
            b.classList.toggle("has", n > 0);
        }
    }
    function bumpBadge(room) {
        if (!unreadByRoom[room]) unreadByRoom[room] = 0;
        setBadge(room, unreadByRoom[room] + 1);
    }
    function cssEsc(s) {
        return String(s).replace(/(["\\])/g, "\\$1");
    }

    /*
     * The server puts each socket in the shared rooms it may use, but in no
     * private conversation: there would be thousands. A window has to ask for
     * its own, or it never hears a message arrive there, including the copy of
     * the one it just sent. A private reply vanished from the sender's screen
     * on Send, and the answer never came back. messages.html always did this.
     */
    function joinRoom(room) {
        if (socket) socket.emit("join_room", { room: room });
    }

    var winsByRoom = {};
    function toggleChat(room, label) {
        if (openWin && openWin.room === room) {
            openWin.el.classList.remove("open");
            openWin = null;
            return;
        }
        // Close whatever is open and open this one
        if (openWin) openWin.el.classList.remove("open");
        var w = winsByRoom[room];
        if (!w) { w = createWindow(room, label); winsByRoom[room] = w; loadHistory(room, w); joinRoom(room); }
        w.el.classList.add("open");
        if (w._profEl) w._profEl.hidden = true;   // reopen on the conversation, not a profile left open
        openWin = w;
        setBadge(room, 0);
        setTimeout(function () { w.inputEl && w.inputEl.focus(); }, 50);
    }

    function createWindow(room, label) {
        var win = document.createElement("div");
        win.className = "tc-win";
        
        var headerHtml = '<div class="tc-h"><span class="t">' + escapeHtml(label) + '</span>' +
            '<button class="x" aria-label="Close">×</button></div>';
            
        if (cfg.role === "hr" && room === "general") {
            win.dataset.currentRoom = "general";
            headerHtml += '<div class="tc-tabs" style="display:flex;background:#0d1a2e;border-bottom:1px solid rgba(245,197,66,0.15);padding:4px;">' +
                '<button type="button" class="tc-tab active" data-room="general">General</button>' +
                '<button type="button" class="tc-tab" data-room="doubts">Doubts</button>' +
                '<button type="button" class="tc-tab" data-room="feedback_support">Feedback</button>' +
                '</div>';
        }

        win.innerHTML = headerHtml +
            '<div class="tc-msgs"></div>' +
            '<div class="tc-preview" hidden><img alt="Selected image"><button type="button" class="tc-preview-x" title="Remove">×</button></div>' +
            '<form class="tc-form">' +
              '<input type="file" class="tc-file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>' +
              '<button type="button" class="tc-attach" title="Send an image" aria-label="Send an image">📎</button>' +
              '<input type="text" placeholder="Type a message…" maxlength="2000" autocomplete="off"/>' +
              '<button type="submit">Send</button>' +
            '</form>';
            
        document.body.appendChild(win);
        var msgsEl = win.querySelector(".tc-msgs");
        var form = win.querySelector(".tc-form");
        var inputEl = form.querySelector('input[type="text"]');

        // Built here, not in the template string, because the handlers below
        // close over `w` — and a reply started in one room must not attach to
        // a message typed in another, which a module-level variable would do.
        var replyBarEl = document.createElement("div");
        replyBarEl.className = "tc-replybar";
        replyBarEl.style.display = "none";
        form.parentNode.insertBefore(replyBarEl, form);

        var w = { room: room, label: label, el: win, msgsEl: msgsEl,
                  inputEl: inputEl, _replyBarEl: replyBarEl, _replyTo: null };
        var fileEl = form.querySelector(".tc-file");
        var attachBtn = form.querySelector(".tc-attach");
        var previewEl = win.querySelector(".tc-preview");
        var previewImg = previewEl.querySelector("img");
        var pendingImage = null;   // { imageUrl, imageName, imageMime }

        function clearPendingImage() {
            pendingImage = null;
            fileEl.value = "";
            previewEl.hidden = true;
            previewImg.removeAttribute("src");
        }

        win.querySelector(".tc-preview-x").addEventListener("click", clearPendingImage);
        attachBtn.addEventListener("click", function () { fileEl.click(); });

        fileEl.addEventListener("change", function () {
            var file = fileEl.files && fileEl.files[0];
            if (!file) return;
            if (file.size > 5 * 1024 * 1024) {
                alert("That image is larger than 5MB.");
                fileEl.value = "";
                return;
            }
            // Show it immediately, upload in the background.
            previewImg.src = URL.createObjectURL(file);
            previewEl.hidden = false;
            attachBtn.disabled = true;

            var fd = new FormData();
            fd.append("image", file);
            fetch("/chat/upload-image", { method: "POST", body: fd, credentials: "same-origin" })
                .then(function (r) { return r.json(); })
                .then(function (d) {
                    if (!d || !d.success) throw new Error((d && d.message) || "Upload failed");
                    pendingImage = { imageUrl: d.imageUrl, imageName: d.imageName, imageMime: d.imageMime };
                })
                .catch(function (err) {
                    alert(err.message || "Could not upload that image.");
                    clearPendingImage();
                })
                .finally(function () { attachBtn.disabled = false; });
        });

        win.querySelector(".x").addEventListener("click", function () {
            win.classList.remove("open"); openWin = null;
        });

        if (cfg.role === "hr" && room === "general") {
            var tabs = win.querySelectorAll(".tc-tab");
            tabs.forEach(function (tab) {
                tab.addEventListener("click", function () {
                    tabs.forEach(t => t.classList.remove("active"));
                    tab.classList.add("active");
                    tab.innerHTML = tab.textContent.replace(" •", "").trim();
                    
                    var targetRoom = tab.dataset.room;
                    win.dataset.currentRoom = targetRoom;
                    // The window itself, not a stand-in holding only the
                    // message list: ↩ calls back into whatever it was drawn
                    // with, and a stand-in has no reply bar and no input, so
                    // Reply did nothing once any tab had been clicked.
                    // A reply begun on one tab cannot quote into another.
                    cancelReply(w);
                    loadHistory(targetRoom, w);
                });
            });
        }

        form.addEventListener("submit", function (e) {
            e.preventDefault();
            var t = inputEl.value.trim();
            // An image on its own is a valid message.
            if (!t && !pendingImage) return;

            var targetRoom = (cfg.role === "hr" && room === "general") ? (win.dataset.currentRoom || "general") : room;
            var payload = { room: targetRoom, text: t };
            // Only the id travels. The server snapshots the name and text from
            // its own copy, so a client cannot put words in someone's mouth by
            // sending an excerpt that was never written.
            if (w && w._replyTo && w._replyTo.messageId) payload.replyTo = w._replyTo.messageId;
            if (pendingImage) {
                payload.imageUrl  = pendingImage.imageUrl;
                payload.imageName = pendingImage.imageName;
                payload.imageMime = pendingImage.imageMime;
            }
            // Socket first; HTTP when there is no socket, so a network that
            // blocks WebSockets does not silently swallow the message.
            if (socket && socket.connected) {
                socket.emit("send_message", payload, function (ack) {
                    if (ack && ack.success === false && ack.message) alert(ack.message);
                    else if (!ack || !ack.success) sendOverHttp(payload);
                });
            } else {
                sendOverHttp(payload);
            }
            inputEl.value = "";
            clearPendingImage();
            if (w) cancelReply(w);
        });
        return w;
    }

    // ── WhatsApp-style date grouping ────────────────────────────────────────
    // Computed from the VIEWER's clock, so "Today" stays correct as days pass
    // without any stored flag — a message sent today reads "Today" now and
    // "Yesterday" tomorrow, with no server involvement.
    function dayKeyOf(ts) {
        var d = new Date(ts);
        if (isNaN(d.getTime())) return "";
        return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    }

    function dayLabelOf(ts) {
        var d = new Date(ts);
        if (isNaN(d.getTime())) return "";
        var today = new Date();
        var yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);

        if (dayKeyOf(d) === dayKeyOf(today)) return "Today";
        if (dayKeyOf(d) === dayKeyOf(yesterday)) return "Yesterday";

        // Within the last week, the weekday is friendlier than a date.
        var daysAgo = Math.floor((today.setHours(0,0,0,0) - new Date(d).setHours(0,0,0,0)) / 86400000);
        if (daysAgo > 0 && daysAgo < 7) {
            return d.toLocaleDateString(undefined, { weekday: "long" });
        }
        return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
    }

    /** Insert a divider if this message starts a new calendar day. */
    function maybeAppendDateDivider(w, ts) {
        var key = dayKeyOf(ts);
        if (!key || w._lastDayKey === key) return;
        w._lastDayKey = key;

        var sep = document.createElement("div");
        sep.className = "tc-datesep";
        sep.innerHTML = '<span>' + escapeHtml(dayLabelOf(ts)) + '</span>';
        w.msgsEl.appendChild(sep);
    }

    /**
     * The bar above the input showing what is being replied to.
     *
     * Kept on the window object rather than a module-level variable: the HR
     * portal opens several rooms at once, and a reply started in one must not
     * attach itself to the next message typed in another.
     */
    function startReply(w, m) {
        w._replyTo = {
            messageId: String(m._id),
            senderName: m.senderName || "",
            excerpt: (m.message || "").replace(/\s+/g, " ").trim().slice(0, 160),
            hasImage: !!m.imageUrl
        };
        drawReplyBar(w);
        if (w.inputEl) w.inputEl.focus();
    }

    function cancelReply(w) {
        w._replyTo = null;
        drawReplyBar(w);
    }

    function drawReplyBar(w) {
        if (!w._replyBarEl) return;
        var r = w._replyTo;
        if (!r) { w._replyBarEl.style.display = "none"; w._replyBarEl.innerHTML = ""; return; }
        var body = r.excerpt ? escapeHtml(r.excerpt) : (r.hasImage ? "photo" : "message");
        w._replyBarEl.style.display = "";
        w._replyBarEl.innerHTML =
            '<div class="tc-rb-body">' +
              '<div class="tc-rb-who">Replying to ' + escapeHtml(r.senderName || "someone") + '</div>' +
              '<div class="tc-rb-text">' + body + '</div>' +
            '</div>' +
            '<button type="button" class="tc-rb-x" title="Cancel reply">✕</button>';
        var x = w._replyBarEl.querySelector(".tc-rb-x");
        if (x) x.addEventListener("click", function () { cancelReply(w); });
    }

    /** The quoted message is gone — deleted, or older than the loaded history. */
    function flashQuote(qEl) {
        qEl.classList.add("tc-q-missing");
        setTimeout(function () { qEl.classList.remove("tc-q-missing"); }, 1200);
    }

    function roleBadge(role) {
        var tag =
            role === "student" ? "INTERN" :
            role === "coordinator" ? "COORDINATOR" :
            role === "assistant" ? "AI" : "HR";
        var color =
            role === "student" ? "#3b82f6" :
            role === "coordinator" ? "#10b981" :
            role === "assistant" ? "#a78bfa" : "#f5c542";
        return '<span class="tc-tag" style="color:' + color + ';border-color:' + color + ';">' + tag + '</span>';
    }

    function initials(name) {
        var parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return "?";
        return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    /** "2026-11-10" as "10 Nov 2026". A bare date is a calendar day, not midnight UTC. */
    function dayOf(v) {
        var d = new Date(v);
        if (!v || isNaN(d.getTime())) return v;
        return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric",
            timeZone: /^\d{4}-\d{2}-\d{2}$/.test(v) ? "UTC" : undefined });
    }

    /** One colour per person, the same one the Messages page gives them. */
    function tint(seed) {
        var h = 0, s = String(seed || "?");
        for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
        return "hsl(" + h + ",62%,64%)";
    }

    /**
     * The profile behind a name, drawn over the conversation like WhatsApp's
     * contact info. GET /api/chat/profile decides what this viewer may see: a
     * student's email and phone reach staff only.
     */
    function showProfile(w, m) {
        var el = w._profEl;
        if (!el) {
            el = w._profEl = document.createElement("div");
            el.className = "tc-prof";
            w.el.appendChild(el);
        }
        var seq = el._seq = (el._seq || 0) + 1;
        el.innerHTML =
            '<div class="tc-prof-h"><button type="button" class="tc-prof-x" aria-label="Back to the chat">←</button>Profile</div>' +
            '<div class="tc-prof-b">' +
                '<div class="tc-av" style="background:' + tint(m.senderId || m.senderName) + ';">' + escapeHtml(initials(m.senderName)) + '</div>' +
                '<div class="tc-pn">' + escapeHtml(m.senderName) + '</div>' +
                roleBadge(m.senderRole) +
                '<div class="tc-pd"><div class="tc-empty">Loading…</div></div>' +
            '</div>';
        el.hidden = false;
        el.querySelector(".tc-prof-x").addEventListener("click", function () { el.hidden = true; });

        fetch("/api/chat/profile/" + encodeURIComponent(m.senderId), { credentials: "same-origin" })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (seq !== el._seq) return;   // another name was tapped meanwhile
                if (!d || !d.success || !d.profile) throw new Error((d && d.message) || "This profile is unavailable.");
                var p = d.profile, rows = [];
                function add(k, v) {
                    if (v) rows.push('<div class="tc-f"><div class="k">' + escapeHtml(k) + '</div><div class="v">' + escapeHtml(v) + '</div></div>');
                }
                if (p.role === "student") {
                    var doms = p.domains && p.domains.length ? p.domains : [p.domain].filter(Boolean);
                    add("Employee ID", p.id);
                    add(doms.length > 1 ? "Domains" : "Domain", doms.join(" · "));
                    add("College", p.college);
                    add("Tenure", p.tenure);
                    add("Joined", dayOf(p.joinedOn));
                } else {
                    add("Domain", p.domain);
                }
                add("Email", p.email);
                add("Phone", p.phone);
                el.querySelector(".tc-pd").innerHTML =
                    (p.online ? '<div class="tc-ps">online</div>' : '') +
                    rows.join("") +
                    (isOwnMessage(m) ? '' : '<button type="button" class="tc-pm">✉ Message privately</button>');
                var pm = el.querySelector(".tc-pm");
                if (pm) pm.addEventListener("click", function () {
                    el.hidden = true;
                    openDirectMessage(m.senderId, m.senderName);
                });
            })
            .catch(function (e) {
                if (seq !== el._seq) return;
                el.querySelector(".tc-pd").innerHTML = '<div class="tc-empty">' + escapeHtml(e.message || "Could not load this profile.") + '</div>';
            });
    }

    function appendMessage(w, m) {
        maybeAppendDateDivider(w, m.timestamp);
        var mine = isOwnMessage(m);
        var bubbleClass =
            m.senderRole === "coordinator" ? "tc-bubble coord" :
            m.senderRole === "hr" ? "tc-bubble hr" : "tc-bubble";

        // Permission to delete: coordinator/HR can delete; show button only when current user has permission.
        var canDelete = false;
        if (cfg.role === "hr") canDelete = true;
        else if (cfg.role === "coordinator") {
            // Coordinator can delete in their domain chat, general, hr_coordinators (any room they can access).
            canDelete = true;
        }
        var delBtn = canDelete
            ? '<button class="tc-del" title="Delete" data-id="' + escapeHtml(m._id) + '">🗑</button>'
            : "";

        // Anyone can protect themselves from anyone else — including a student
        // from a member of staff. These appear on other people's messages only:
        // there is nothing to block or report about your own.
        // Replying to your own message is normal in a group chat — correcting
        // yourself, adding to a point — so this one is not in the safety set.
        var replyBtn = '<button class="tc-reply" title="Reply">↩</button>';

        var safetyBtns = mine ? "" :
            '<button class="tc-dm" title="Message privately">✉</button>' +
            '<button class="tc-block" title="Block this person">🚫</button>' +
            '<button class="tc-report" title="Report this message">⚑</button>';

        var row = document.createElement("div");
        row.className = "tc-row " + (mine ? "mine" : "theirs");
        row.dataset.id = m._id;
        // The AI assistant has no profile to open.
        var who = m.senderRole === "assistant"
            ? '<b>' + escapeHtml(m.senderName) + '</b>'
            : '<button type="button" class="tc-who" title="View profile">' + escapeHtml(m.senderName) + '</button>';
        row.innerHTML =
            '<div class="tc-meta">' +
                who +
                roleBadge(m.senderRole) +
                '<span class="tc-time">' + escapeHtml(fmtTime(m.timestamp)) + '</span>' +
                replyBtn +
                safetyBtns +
                delBtn +
            '</div>' +
            '<div class="' + bubbleClass + '">' + bubbleBody(m) + '</div>';
        var rEl = row.querySelector(".tc-reply");
        if (rEl) rEl.addEventListener("click", function () { startReply(w, m); });

        var whoEl = row.querySelector(".tc-who");
        if (whoEl) whoEl.addEventListener("click", function () { showProfile(w, m); });

        var qEl = row.querySelector(".tc-quote");
        if (qEl) qEl.addEventListener("click", function () {
            var target = w.msgsEl.querySelector('.tc-row[data-id="' + qEl.dataset.jump + '"]');
            // Deleted, or further back than the loaded history. Say so rather
            // than doing nothing, which reads as a broken click.
            if (!target) { flashQuote(qEl); return; }
            target.scrollIntoView({ behavior: "smooth", block: "center" });
            target.classList.add("tc-found");
            setTimeout(function () { target.classList.remove("tc-found"); }, 1400);
        });

        var dEl = row.querySelector(".tc-del");
        if (dEl) dEl.addEventListener("click", function () {
            if (!confirm("Delete this message for everyone?")) return;
            socket.emit("delete_message", { messageId: m._id }, function (ack) {
                if (!ack || !ack.success) alert("Delete failed: " + (ack && ack.message || "forbidden"));
            });
        });

        var dmEl = row.querySelector(".tc-dm");
        if (dmEl) dmEl.addEventListener("click", function () { openDirectMessage(m.senderId, m.senderName); });

        var blockEl = row.querySelector(".tc-block");
        if (blockEl) blockEl.addEventListener("click", function () {
            if (!confirm("Block " + m.senderName + "?\n\nYou will not see their messages and they will not see yours. You can undo this at any time.")) return;
            postJSON("/api/chat/block", { userId: m.senderId, userName: m.senderName, userRole: m.senderRole })
                .then(function (d) {
                    alert(d.message || "Blocked.");
                    // Their messages must disappear now, not on next reload.
                    Array.prototype.forEach.call(
                        w.msgsEl.querySelectorAll('.tc-row'),
                        function (r) { if (r.dataset.senderId === m.senderId) r.remove(); }
                    );
                })
                .catch(function (e) { alert(e.message); });
        });

        var reportEl = row.querySelector(".tc-report");
        if (reportEl) reportEl.addEventListener("click", function () {
            var reason = prompt("Report this message to an admin.\n\nWhat is wrong with it?");
            if (reason === null) return;
            postJSON("/api/chat/report", {
                userId: m.senderId, userName: m.senderName, userRole: m.senderRole,
                // The message's own room: the HR window is "general" on every tab.
                messageId: m._id, room: m.chatRoom || w.room, reason: reason
            })
                .then(function (d) { alert(d.message || "Reported."); })
                .catch(function (e) { alert(e.message); });
        });

        row.dataset.senderId = m.senderId;
        w.msgsEl.appendChild(row);
        w.msgsEl.scrollTop = w.msgsEl.scrollHeight;
    }

    /**
     * The contents of a message bubble: an image, text, or both.
     * Image messages go through the SAME row markup as text, so the sender name
     * and role badge are identical — which is what section 8 asks for.
     */
    /**
     * The quoted line above a reply.
     *
     * Rendered from the snapshot stored on the message, so it survives the
     * original being deleted — the bar stays, the text stays, only the jump
     * stops finding anything, which is handled where the click is wired.
     */
    function quoteBlock(m) {
        var r = m && m.replyTo;
        if (!r || !r.messageId) return "";
        var body = r.excerpt
            ? escapeHtml(r.excerpt)
            : (r.hasImage ? '<span class="tc-q-photo">photo</span>' : '<span class="tc-q-gone">message</span>');
        return '<div class="tc-quote" data-jump="' + escapeHtml(String(r.messageId)) + '">' +
                 '<div class="tc-q-who">' + escapeHtml(r.senderName || "Someone") + '</div>' +
                 '<div class="tc-q-text">' + body + '</div>' +
               '</div>';
    }

    function bubbleBody(m) {
        var html = quoteBlock(m);
        if (m.imageUrl && /^\/uploads\/chat\//.test(m.imageUrl)) {
            var alt = escapeHtml(m.imageName || "shared image");
            html += '<a href="' + escapeHtml(m.imageUrl) + '" target="_blank" rel="noopener noreferrer">' +
                    '<img class="tc-img" src="' + escapeHtml(m.imageUrl) + '" alt="' + alt + '" loading="lazy">' +
                    '</a>';
        }
        if (m.message) {
            html += '<div class="tc-text">' + escapeHtml(m.message) + '</div>';
        }
        return html;
    }

    function loadHistory(room, w) {
        // Identity comes from the session cookie now. It used to be passed as
        // ?role=&employeeId=, so anyone who knew an employee ID could read that
        // student's domain room.
        fetch("/chat/messages/" + encodeURIComponent(room), { credentials: "same-origin" })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                w.msgsEl.innerHTML = "";
                w._lastDayKey = null;   // dividers restart with the list
                if (!d.success || !d.messages || !d.messages.length) {
                    w.msgsEl.innerHTML = '<div class="tc-empty">No messages yet — say hi 👋</div>';
                    return;
                }
                d.messages.forEach(function (m) { appendMessage(w, m); });
            })
            .catch(function () {
                w.msgsEl.innerHTML = '<div class="tc-empty">Failed to load messages.</div>';
            });
    }

    function connectSocket() {
        if (typeof io !== "function") {
            console.warn("[TenChat] socket.io client not loaded; chat disabled");
            return;
        }
        var auth = { role: cfg.role };
        if (cfg.role === "student") auth.employeeId = cfg.employeeId;
        else auth.username = cfg.username;

        socket = io({ auth: auth });
        // Every connect, reconnects included: the server starts each new
        // socket with no private rooms, so an open conversation would go quiet
        // after any dropped connection.
        socket.on("connect", function () { Object.keys(winsByRoom).forEach(joinRoom); });
        socket.on("connect_error", function (e) { console.warn("[TenChat] connect_error:", e.message); });

        socket.on("receive_message", function (m) {
            if (cfg.role === "hr" && (m.chatRoom === "general" || m.chatRoom === "doubts" || m.chatRoom === "feedback_support")) {
                var w = winsByRoom["general"];
                if (w) {
                    var empty = w.msgsEl.querySelector(".tc-empty");
                    if (empty) empty.remove();
                    if (m.chatRoom === w.el.dataset.currentRoom) {
                        appendMessage(w, m);
                    } else {
                        var tab = w.el.querySelector('.tc-tab[data-room="' + m.chatRoom + '"]');
                        if (tab && tab.innerHTML.indexOf("•") === -1) {
                            tab.innerHTML = tab.textContent.trim() + ' <span style="color:#f43f5e;">•</span>';
                        }
                    }
                } else {
                    bumpBadge("general");
                }
                return;
            }

            var w = winsByRoom[m.chatRoom];
            if (w) {
                // Remove "no messages" placeholder if present
                var empty = w.msgsEl.querySelector(".tc-empty");
                if (empty) empty.remove();
                appendMessage(w, m);
                if (!openWin || openWin.room !== m.chatRoom) bumpBadge(m.chatRoom);
            } else {
                bumpBadge(m.chatRoom);
            }
        });
        // A private message from someone whose conversation is not open yet.
        // Without this the first DM anyone receives is invisible until they
        // happen to look for it.
        socket.on("dm_notice", function (p) {
            if (!p || !p.room) return;
            if (winsByRoom[p.room]) { bumpBadge(p.room); return; }
            bumpBadge(p.room);
            try {
                var host = document.querySelector(".tc-launchers") || document.body;
                if (host && !host.querySelector('[data-dm-room="' + cssEsc(p.room) + '"]')) {
                    var b = document.createElement("button");
                    b.className = "tc-launcher";
                    b.dataset.dmRoom = p.room;
                    b.textContent = "🔒 " + (p.from || "Private");
                    b.addEventListener("click", function () { toggleChat(p.room, "🔒 " + (p.from || "Private")); });
                    host.appendChild(b);
                }
            } catch (e) { /* the badge alone is enough */ }
        });

        socket.on("message_deleted", function (p) {
            if (cfg.role === "hr" && (p.room === "general" || p.room === "doubts" || p.room === "feedback_support")) {
                var w = winsByRoom["general"];
                if (!w) return;
                var el = w.msgsEl.querySelector('[data-id="' + cssEsc(p.messageId) + '"]');
                if (el) el.remove();
                return;
            }

            var w = winsByRoom[p.room];
            if (!w) return;
            var el = w.msgsEl.querySelector('[data-id="' + cssEsc(p.messageId) + '"]');
            if (el) el.remove();
        });
    }

    window.TenChat = {
        init: function (config) {
            if (!config || !config.role) { console.warn("[TenChat] init: missing role"); return; }
            cfg = config;
            chats = chatsForRole(cfg.role);
            render();
            // Ask the server which ids are ours before drawing any history, so
            // our own messages land on the right side of the conversation.
            loadOwnIds().then(connectSocket, connectSocket);
        }
    };
})(window);

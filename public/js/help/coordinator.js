/* What each part of the coordinator dashboard is for. Drawn by /js/portal-help.js:
 * an ⓘ on each card, a tour on first sign-in, and the Help list. */
(function () {
    function home() {
        if (document.querySelector("#coordModal.open") && window.closeCoordModal) closeCoordModal();
        if (window.closeSidebar) closeSidebar();
    }
    function section(name) { return function () { if (window.closeSidebar) closeSidebar(); if (window.openCoordModal) openCoordModal(name); }; }
    function menu() {
        if (document.querySelector("#coordModal.open") && window.closeCoordModal) closeCoordModal();
        var s = document.querySelector(".coord-sidebar");
        if (s && !s.classList.contains("open") && window.toggleSidebar) toggleSidebar();
    }

    TenHelp.init({
        portal: "coordinator",
        user: function () { return sessionStorage.getItem("coordinatorUsername") || ""; },
        // After the first-sign-in guidelines and anything else open on arrival.
        ready: function () {
            var g = function (i) { return document.getElementById(i); };
            var m = g("coordInstructionModal"), s = g("coordModal"), p = g("coordProfileModal"), n = g("notifPanel"), t = g("ten-stm-overlay");
            return (!m || m.style.display !== "block") && !(s && s.classList.contains("open")) && !(p && p.style.display === "flex") &&
                !(n && n.classList.contains("open")) && !(t && t.style.display === "flex") &&
                !(window.Swal && Swal.isVisible && Swal.isVisible() && !(Swal.getPopup() && Swal.getPopup().classList.contains("swal2-toast")));
        },
        items: [
            { sel: ".hamburger-btn", nav: true, open: home, title: "☰ Menu",
              why: "Every section lives in a side menu. It stays hidden until you open it, on phones and computers alike.",
              you: "Open it to jump to any section. Messages, Intern Guidelines and Premium Students are only in the menu, not on the home cards.",
              how: ["Tap ☰ at the top left.", "Tap a section. It opens full screen.", "Tap ← Back or ✕ Close to come home."] },
            { sel: ".notif-bell-btn", nav: true, open: home, title: "🔔 Notifications",
              why: "HR sends notices to coordinators. They collect here, so none are missed.",
              you: "Read HR's notices for all coordinators, for your domain, or for everyone. The red number counts the unread ones.",
              how: ["Tap 🔔 Notifications to open the panel.", "Tap a notice to mark it read.", "Read is shared: your domain's other coordinators see it as read too.", "Close with ✕, or tap outside the panel."] },
            { sel: ".banner", open: home, title: "Dashboard (your domain)",
              why: "This dashboard works on one domain. The line under Dashboard names it.",
              you: "Check it is the right domain. Submissions, attendance, the test, tasks and the notice here are all for this domain only.",
              how: ["If you look after more than one domain, this page uses the first one.", "Mentorship Requests is the exception: it shows bookings for all your domains."] },
            { sel: ".stats-grid", open: home, title: "Submission counts",
              why: "A quick count of the task work your domain's interns have handed in.",
              you: "See how many submissions came in and how many were approved or rejected. The rest are still waiting.",
              how: ["Press ↻ Refresh Data at the top to update the numbers.", "Rejected includes work sent back for changes, by you or the AI.", "Attendance Given is not class attendance. Use the Attendance section for that."] },
            { sel: ".sec-card[onclick=\"openCoordModal('submissions')\"]", open: home, title: "Submissions",
              why: "Interns hand in each task here, with a GitHub link, a screenshot or a PDF. Each one waits for a decision.",
              you: "Approve good work, or reject it with feedback on what to fix. The intern is told at once and can resubmit a rejected task.",
              how: ["Open Submissions.", "Read the work and its AI pre-check.", "Write or edit the feedback.", "Press ✅ Approve or ❌ Reject."] },
            { sel: ".sec-card[onclick=\"openCoordModal('ai')\"]", open: home, title: "AI Assistant",
              why: "The TEN AI Coordinator works in the background: it pre-checks submissions, decides clear cases and reminds interns. This is its summary for your domain.",
              you: "See what is waiting for your review and for how long, and which interns are under 75% attendance.",
              how: ["Open AI Assistant.", "Waiting for your review lists each submission, its age and the AI's view.", "Attendance under 75% says how many more days each intern needs.", "Press ↻ Refresh to update."] },
            { sel: ".sec-card[onclick=\"openCoordModal('attendance')\"]", open: home, title: "Attendance",
              why: "Interns need 75% attendance for a certificate. The class attendance you mark here counts toward it.",
              you: "Show the meeting QR codes in class, then mark each intern Present or Absent for the day.",
              how: ["Open Attendance.", "Show a QR code during the meeting.", "Mark anyone still not marked.", "Check the counts under the list."] },
            { sel: ".sec-card[onclick=\"openCoordModal('linkedin-agent')\"]", open: home, title: "LinkedIn Agent",
              why: "TEN's internship openings reach more students when staff share them from their own LinkedIn accounts.",
              you: "Copy an opening's post and download its poster, then post them from your own LinkedIn. Nothing here posts by itself.",
              how: ["Open LinkedIn Agent.", "Pick an opening and press Copy text.", "Press Download poster.", "Post both on LinkedIn yourself."] },
            { sel: ".sec-card[onclick=\"openCoordModal('overview')\"]", open: home, title: "Student Overview",
              why: "A certificate needs your approval first, then HR's. The rule is 75% combined attendance and five approved tasks.",
              you: "Check each intern's attendance, tasks and performance, then approve them for a certificate. HR makes the final decision.",
              how: ["Search by name or Employee ID.", "A green pill means combined attendance is 75% or more.", "Press 🎖 Approve for Certificate. Remarks for HR are optional.", "↩ Revoke Approval removes your approval and any HR approval."] },
            { sel: ".sec-card[onclick=\"openCoordModal('notice')\"]", open: home, title: "Notice Board",
              why: "Interns need the meeting times, the meeting link and any urgent news. This sets that notice for your domain.",
              you: "Edit the morning and evening meeting times, the Google Meet link and the important notice, then publish it.",
              how: ["Open Notice Board. The current notice is filled in.", "Change what you need.", "Press 🚀 Update Notice. Your domain's interns get it at once."] },
            { sel: ".sec-card[onclick=\"openCoordModal('test')\"]", open: home, title: "Test Manager",
              why: "Your domain has one multiple-choice test. Interns take it with their camera on, and scores appear on the Leaderboard.",
              you: "Write the questions, or import them from a PDF, set each right answer, and save the test.",
              how: ["Open Test Manager.", "Add questions by hand or from a PDF.", "Set the correct answer for every question.", "Press 💾 Save Test."] },
            { sel: ".sec-card[onclick=\"openCoordModal('coding')\"]", open: home, title: "Coding Problems",
              why: "Interns solve coding problems you set. Their code is run against your test cases and marked automatically.",
              you: "Add problems with test cases, see each intern's result and code, and delete problems you no longer need.",
              how: ["Open Coding Problems.", "Fill in Add Coding Problem and press 💾 Save Problem.", "Existing Problems lists yours, with 🗑 Delete.", "Student Submissions shows results. Press View Code to read one."] },
            { sel: ".sec-card[onclick=\"openCoordModal('leaderboard')\"]", open: home, title: "Leaderboard",
              why: "Shows how your domain's interns did on the multiple-choice test.",
              you: "See each intern's score and percentage, highest first. Only an intern's latest attempt counts; on a tie, the earlier one ranks higher." },
            { sel: ".sec-card[onclick=\"openCoordModal('lbperf')\"]", open: home, title: "Performance Ranking",
              why: "Ranks interns by the coins they have earned, then by approved tasks, then by attendance.",
              you: "See your domain's top 10, or switch to Overall for the top 20 across TEN.",
              how: ["Open Performance Ranking.", "Use MY DOMAIN or OVERALL at the top.", "Score is coins. The table also shows grade, attendance % and approved tasks."] },
            { sel: ".sec-card[onclick=\"openCoordModal('tasks')\"]", open: home, title: "Task Manager",
              why: "Your domain's interns see the tasks you list here on their dashboard.",
              you: "Write your domain's task list and save it. Interns see the saved list on their dashboard.",
              how: ["Open Task Manager.", "Type one task per box. + Add Another Task adds a box.", "Press 💾 Save Tasks for Students.", "✕ on a box removes that task and saves at once."] },
            { sel: ".sec-card[onclick=\"openCoordModal('mentorship')\"]", open: home, title: "Mentorship Requests",
              why: "Interns book paid one-to-one mentorship sessions. Each booking needs its payment checked, then a time.",
              you: "Check the payment reference (UTR) against money received, then confirm the time slot. The emails go out automatically.",
              how: ["Find the UTR in your merchant account and check the amount.", "Press ✅ Approve & Verify Payment, or ❌ Reject / Fake Payment.", "Type the time slot and press 🚀 Confirm Mentor & Dispatch Automatic Emails.", "Bookings from all your domains appear here."] },
            { sel: "#tc-dock", nav: true, open: home, title: "Chats",
              why: "Group chats you can use from any section, without leaving the dashboard.",
              you: "Domain Chat is with your domain's interns. General Chat is everyone. Staff Chat is HR and all coordinators.",
              how: ["Tap a chat to open it. Tap it again, or ×, to close.", "Tap a name to see that person's profile.", "✉ on someone's message writes to them privately.", "As a coordinator you can delete any message with 🗑."] },
            { sel: "#ten-orb", nav: true, open: home, title: "🔔 Notification orb",
              why: "The same button on every portal page, for portal-wide notices and your private messages. HR's notices for coordinators stay in the top bar.",
              you: "Tap it to go to the newest item: a private message opens that chat, anything else opens the Notifications page.",
              how: ["The red number counts unread notices and conversations.", "Drag it where it suits you. Double-click puts it back.", "✕ hides it until something new arrives."] },
            { sel: ".coord-nav-btn[onclick=\"window.location.href='/messages'\"]", nav: true, open: menu, title: "Messages",
              why: "For private one-to-one conversations, apart from the group chats at the bottom right.",
              you: "Opens the Messages page to read and send private messages. It leaves this dashboard.",
              how: ["Tap Messages in the menu.", "Start a new conversation by searching a name or Employee ID.", "Private messages are deleted after 30 days."] },
            { sel: ".coord-nav-btn[data-tab='guidelines']", nav: true, open: menu, title: "Intern Guidelines",
              why: "The rules interns must follow to stay in the program and get a certificate, kept in one place.",
              you: "Read the rules on attendance, documents, communication and the daily job-posting task, and share the linked forms and groups.",
              how: ["Tap Intern Guidelines in the menu.", "Open a link to copy or share it with your interns."] },
            { sel: ".coord-nav-btn[data-tab='premium']", nav: true, open: menu, title: "Premium Students",
              why: "Interns on a paid track have a private Premium section. What you send here appears only there.",
              you: "Send a premium intern a note, or a project with a due date. Then review the projects they hand in.",
              how: ["Pick the student, choose Note or Project, and add a title and details.", "Press Send. The intern gets a notice.", "Under Sent so far, press Approve or Changes on a submitted project.", "Changes needs feedback of at least 5 characters."] },
            { sel: "#tab-submissions", open: section("submissions"), title: "Reviewing submissions",
              why: "Each card shows what you need to decide: the task, the intern's links, and an AI pre-check.",
              you: "Find a submission, check it, then approve or reject. You can change an automatic AI decision; your own decision is final.",
              how: ["Search by Employee ID or task, or filter by status.", "Read the AI pre-check. Press Re-check if the intern fixed their link.", "The feedback box may hold the AI's draft. Edit it or keep it.", "Press ✅ Approve or ❌ Reject. A rejected intern can submit again."] },
            { sel: "#qrCard", open: section("attendance"), title: "Meeting QR codes",
              why: "Scanning lets interns record their own attendance in the meeting, so you mark fewer by hand.",
              you: "Show one of the two codes in the meeting. They are the same for every domain.",
              how: ["Portal attendance: interns pick their domain and sign in. Today is marked in the portal, then the form opens.", "Attendance form only: opens the Google Form with no sign-in. Nothing is saved in the portal.", "⬇️ Download PNG saves a code. 🔗 Open lets you test it."] },
            { sel: "#attendanceContainer", open: section("attendance"), title: "Class attendance list",
              why: "Each intern has two marks a day: their own (Self) and yours (Class). A day counts if either says Present.",
              you: "Pick the date, then mark each intern Present or Absent. ✏️ Edit switches a mark you already gave. The intern is notified.",
              how: ["Choose the date above the list. It starts on today.", "Press ✅ Present or ❌ Absent on each intern.", "To mark many, tick boxes or Select All, then use the bar at the bottom.", "New interns missing? Press ↻ Refresh above the list."] },
            { sel: "#tab-test > .test-section:first-child", open: section("test"), title: "Upload Questions via PDF",
              why: "Typing many questions is slow. A PDF in the right format fills the question editor for you.",
              you: "Upload a PDF of questions, keep the ones you want, and import them into the editor below.",
              how: ["Write each question as: Q1. text, A) to D) options, then Answer: B.", "Choose the PDF and press 📤 Parse PDF.", "Untick any you do not want, then press ✅ Import Selected Questions.", "Check them below and press 💾 Save Test."] },
            { sel: "#tab-test > .test-section:last-child", open: section("test"), title: "Create / Update Test Questions",
              why: "This is the test your domain's interns take. Saving replaces the whole test.",
              you: "Add, edit or remove questions, set each correct answer, then save.",
              how: ["➕ Add Question adds one. 🗑 Remove deletes one.", "Saved questions load back without their answers, so all show A. Set each again.", "💾 Save Test replaces your domain's old test.", "Save before leaving. Reopening this section reloads the saved test."] },
            { sel: "#tab-coding > .test-section:nth-child(2)", open: section("coding"), title: "Add Coding Problem",
              why: "Each problem needs a clear statement and test cases, so interns' code can be checked automatically.",
              you: "Fill in the problem and its test cases, then save. Pasting text and pressing Auto-Fill fills the form for you.",
              how: ["Paste a problem in the format guide's layout and press 🪄 Auto-Fill Form, or type it.", "Title and description are required.", "Add at least one test case with an expected output. Hidden from student keeps it secret.", "Press 💾 Save Problem."] }
        ],
        tour: [
            { sel: ".hamburger-btn", text: "Tap ☰ to open the menu. Every section is there, including Messages, Intern Guidelines and Premium Students." },
            { sel: ".notif-bell-btn", text: "Notices from HR to coordinators arrive here. The red number shows how many you have not read." },
            { sel: ".banner", text: "This dashboard is for the domain named here. Everything you review and mark is for this domain." },
            { sel: ".stats-grid", text: "Your domain's submissions at a glance: how many came in, and how many were approved or rejected." },
            { sel: ".sec-card[onclick=\"openCoordModal('submissions')\"]", text: "Start here. Open each intern's work, read the AI pre-check, then approve or reject it with feedback." },
            { sel: ".sec-card[onclick=\"openCoordModal('ai')\"]", text: "The AI Coordinator's summary: what is waiting for your review, and who is under 75% attendance." },
            { sel: ".sec-card[onclick=\"openCoordModal('attendance')\"]", text: "Show the meeting QR codes in class, then mark who was present." },
            { sel: "#tc-dock", text: "Chat with your domain's interns, with everyone, or with HR and coordinators in Staff Chat." }
        ]
    });
})();

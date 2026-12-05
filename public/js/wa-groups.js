/*
 * TEN's WhatsApp groups: the one list every page uses (the student dashboard
 * and /groups). Change a link here and it changes everywhere.
 *
 * A domain with no group of its own (fewer interns, or a link that was reset)
 * goes to the Founders' Office SWAT tech team for its daily scrum until its own
 * group is made. The Leaders group explains itself before it opens. Load it
 * before wa-links-paused.js, which lets these links through.
 */
(function () {
    var W = 'https://chat.whatsapp.com/';
    var GROUPS = [
        { name: 'AI / ML', desc: 'AI tools, machine learning models, intelligent systems and chatbots', icon: '🤖', link: W + 'C0174TD4oje2EAhucHntDd', match: /artificial intelligence|^ai$|ai\s*\/\s*ml|aiml|machine learning/ },
        { name: 'Data Science', desc: 'Data analysis, visualisation, Pandas and machine learning models', icon: '📊', link: W + 'GZCLtfoMDJBGjmYPOx2OGI', match: /data science/ },
        { name: 'Web Development', desc: 'HTML, CSS, JavaScript, React and MERN full-stack projects', icon: '🌐', link: W + 'DDfxlci0hOUGuWS7e2svqh?mode=gi_t', match: /web dev|mern/ },
        { name: 'Java Development', desc: 'Java OOP, Spring Boot, enterprise and JDBC database projects', icon: '☕', link: W + 'FolvjabGnc0FHtokOtNOW0?mode=gi_t', match: /\bjava\b/ },
        { name: 'Software Engineering', desc: 'Software lifecycle, system design, Agile sprints and testing', icon: '💻', link: W + 'ErfE0GBj6Bu7jNpHMldEKC', match: /software eng/ },
        { name: 'Cyber Security', desc: 'Security basics, ethical hacking, network analysis and pen testing', icon: '🔐', link: W + 'K1KlUhl8Xt8AOsV2eoLUok', match: /cyber/ },
        { name: 'Project Management', desc: 'Planning, sprints, stakeholders and on-time delivery', icon: '🗂️', link: W + 'Cgch07bb8urHbr2HuzO6lz?mode=gi_t', match: /project manag/ },
        { name: 'Business & Strategy', desc: 'Strategy, operations, growth and the startup ecosystem', icon: '📈', link: W + 'IewGDfLsVePCRJt5UXNXl3?mode=gi_t', match: /business|strategy/ },
        { name: 'Human Resources', desc: 'Hiring, people operations and team building', icon: '👥', link: W + 'DMiLm3KwL3h5y4aE8oEJhu?mode=gi_t', match: /\bhr\b|human resource/ },
        { name: 'Finance', desc: 'Financial analysis, accounting and planning', icon: '💰', link: W + 'Hef0qKZCK3WAMeoRXzjltu?mode=gi_t', match: /financ/ },
        { name: 'Venture Capital', desc: 'Startup evaluation, deal flow and investment research', icon: '💼', link: W + 'HVCbkZpcgAAFDshucpFw6J?mode=gi_t', match: /venture/ },
        { name: 'Space Research', desc: 'Space science and research projects', icon: '🚀', link: W + 'D1G9d2k6Fc2DyiDUdN2Dzc?mode=gi_t', match: /space/ }
    ];
    var SWAT = { name: "Founders' Office: SWAT tech team", icon: '🛡️', link: W + 'FOWSnaeYPF5CEJzFiMMxzt',
        desc: "For interns whose domain has no group yet: the daily scrum meeting" };
    var LEADERS = W + 'J6Vl0y1KxTm6zN1NFPUvMH';
    var GENERAL = W + 'IN8HO2ZfA23I1iXavgHXw2';
    var NO_GROUP = "Your domain doesn't have its own group right now: either it has fewer interns, or its link was reset. " +
        "Until we create your domain's group, please join the Founders' Office: SWAT tech team for your daily scrum meeting.";

    var codeOf = function (href) { var m = /chat\.whatsapp\.com\/([A-Za-z0-9]+)/.exec(String(href || '')); return m ? m[1] : ''; };
    var LIVE = GROUPS.map(function (g) { return g.link; }).concat(SWAT.link, LEADERS, GENERAL).map(codeOf);
    var isLive = function (href) { return LIVE.indexOf(codeOf(href)) !== -1; };

    /** The group for a student's domain, or null when it has none yet (then: SWAT). */
    function forDomain(domain) {
        var d = String(domain || '').toLowerCase().trim();
        if (!d) return null;
        for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].match.test(d)) return GROUPS[i];
        return null;
    }

    function popup(title, html, button, link) {
        if (window.Swal && window.Swal.fire) {
            window.Swal.fire({
                title: title, html: html, showCancelButton: true, confirmButtonText: button, cancelButtonText: 'Not now',
                background: '#0e1428', color: '#F0EEE8', confirmButtonColor: '#D4AF37'
            }).then(function (r) { if (r && r.isConfirmed) window.open(link, '_blank', 'noopener'); });
        } else if (window.confirm(title + '\n\n' + html.replace(/<[^>]+>/g, '\n').replace(/\n{2,}/g, '\n\n') + '\n\n' + button + '?')) {
            window.open(link, '_blank', 'noopener');
        }
    }

    function showNoGroup() {
        popup('Join the SWAT tech team for now', NO_GROUP, "Join the SWAT tech team", SWAT.link);
    }

    function showLeaders() {
        popup('TEN Leaders group',
            '<div style="text-align:left;line-height:1.6;font-size:14px;">' +
            "This is TEN's leaders group: where TEN's Domain Leaders and Sub-leaders come from, and where you can grow into TEN's top leaders." +
            '<br><br><b>Applying to lead your domain?</b> Join the group and send your resume there, with your name, Employee ID and domain, before your interview. Shortlisted applicants are called for an interview.' +
            '<br><br><b>What you get</b><br>' +
            '• A Letter of Recommendation from TEN<br>' +
            '• Guidance from a mentor later on, if you do well in your role and complete it properly<br>' +
            "• Access to TEN's AI Interviewer: practise company by company, see how the questions come, and check whether you can solve them<br>" +
            '<i>Terms and conditions apply.</i></div>',
            'Join the Leaders group', LEADERS);
    }

    window.TEN_GROUPS = { groups: GROUPS, swat: SWAT, leaders: LEADERS, noGroupText: NO_GROUP,
        forDomain: forDomain, isLive: isLive, showLeaders: showLeaders, showNoGroup: showNoGroup };
})();

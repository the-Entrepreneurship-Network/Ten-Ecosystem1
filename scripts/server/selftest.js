'use strict';
/**
 * The live check: is the site working for every student, right now?
 *
 * Run on the production server by "Server ops" → selftest
 * (scripts/server/ops.sh), which emails this report to the team inbox. A fix
 * is not reported to a student as done until this passes after its deploy
 * (docs/bug-agent.md, "Before you tell a student it is fixed").
 *
 * Read-only, apart from a temporary file written to three uploads folders and
 * deleted again. It costs two small Gemini calls, and one small Claude call,
 * under ₹1, for each of the two jobs the admin portal has given to Claude, and
 * one free question to YouTube for each lesson video.
 *
 * The report can name students (the half-made accounts), so it is only ever
 * emailed. stderr gets the pass/fail count alone, for the workflow's public log.
 */
const path = require('path');
const fs = require('fs');
const http = require('http');

const ROOT = path.join(__dirname, '../..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const PORT = process.env.PORT || 5000;
const results = [];

function record(name, ok, detail) {
    results.push({ name, ok, detail });
}

async function check(name, fn) {
    const t0 = Date.now();
    try {
        const detail = await fn();
        record(name, true, (detail ? detail + ' ' : '') + `(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (err) {
        record(name, false, String((err && err.message) || err).slice(0, 300));
    }
}

function get(urlPath) {
    return new Promise((resolve, reject) => {
        const req = http.get({ host: '127.0.0.1', port: PORT, path: urlPath, timeout: 15000 }, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { body += c; });
            res.on('end', () => resolve({ status: res.statusCode, body }));
        });
        req.on('timeout', () => req.destroy(new Error('no answer within 15s')));
        req.on('error', reject);
    });
}

async function main() {
    await check('the app answers', async () => {
        const r = await get('/api/health/db');
        if (!/"connected":true/.test(r.body)) throw new Error('database not connected: ' + r.body.slice(0, 200));
        return 'database connected';
    });

    for (const page of ['/login.html', '/student-login', '/register', '/student-dashboard', '/learn']) {
        await check('page ' + page, async () => {
            const r = await get(page);
            if (r.status !== 200) throw new Error('HTTP ' + r.status);
            return 'HTTP 200';
        });
    }

    const gemini = require(path.join(ROOT, 'utils/gemini'));
    await check('Gemini answers', async () => {
        const out = await gemini.ask('Reply with {"ok":true}. Nothing else.',
            { type: gemini.Type.OBJECT, properties: { ok: { type: gemini.Type.BOOLEAN } }, required: ['ok'] });
        if (!out || out.ok !== true) throw new Error('unexpected answer');
        return 'main model ' + gemini.GEMINI_MODEL() + ', backup ' + gemini.GEMINI_FALLBACK_MODEL();
    });

    await check('an exam paper can be written', async () => {
        const curriculum = require(path.join(ROOT, 'config/learnCurriculum'));
        const mod = curriculum.getModules().find((m) => m.ready);
        if (!mod) throw new Error('no ready course module');
        const paper = await require(path.join(ROOT, 'services/learnExam')).generatePaper(mod, 1);
        return `${paper.length} questions for ${mod.name}, topic 1`;
    });

    await check('uploads can be saved', async () => {
        const folders = ['documents', 'offer-letters', 'certificates'];
        let notOurs = 0;
        for (const folder of folders) {
            const dir = path.join(ROOT, 'uploads', folder);
            const probe = path.join(dir, '.selftest-' + process.pid);
            fs.writeFileSync(probe, 'ok');
            fs.unlinkSync(probe);
            for (const name of fs.readdirSync(dir)) {
                try { fs.accessSync(path.join(dir, name), fs.constants.W_OK); } catch (_) { notOurs += 1; }
            }
        }
        return `${folders.join(', ')} are writable; ${notOurs} old files in them belong to another user (replaced when made again)`;
    });

    // What the AI Coordinator sees of an intern's GitHub link, on this public repository.
    await check('GitHub repositories can be checked', async () => {
        const precheck = require(path.join(ROOT, 'services/submissionPrecheck'));
        const { OFFICIAL_REPO_URL, OFFICIAL_REPO_SLUG } = require(path.join(ROOT, 'config/github'));     // the one the Star Performer form asks for
        const r = await precheck.githubRepo(precheck.parseGitHub(OFFICIAL_REPO_URL));
        if (r.unknown) throw new Error(r.unknown);
        if (!r.public || r.empty) throw new Error('a public repository read as ' + (r.public ? 'empty' : 'private'));
        const token = precheck.githubTokenWorks() ? 'GITHUB_TOKEN works'
            : process.env.GITHUB_TOKEN ? 'GITHUB_TOKEN refused by GitHub, replace it (60 lookups an hour)' : 'no GITHUB_TOKEN (60 lookups an hour)';
        return `${OFFICIAL_REPO_SLUG} is public, ${r.filesUnread ? 'opened through git (API limit), files not listed' : r.files.length + ' files listed'}; ${token}`;
    });

    // Student accounts with no internship record behind them: sign-in can only
    // tell them to finish registering (see /login and registerUser).
    const mongoose = require('mongoose');
    await check('half-made student accounts', async () => {
        if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set');
        // autoIndex off: a model loaded here would otherwise make its indexes, some of which delete old records.
        await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, autoIndex: false });
        const EcosystemUser = require(path.join(ROOT, 'models/EcosystemUser'));
        const Student = require(path.join(ROOT, 'models/Student'));
        const users = await EcosystemUser.find({ role: 'student' }).select('email createdAt').lean();
        const withRecord = new Set((await Student.find({}).select('email').lean())
            .map((s) => String(s.email || '').trim().toLowerCase()));
        const missing = users.filter((u) => !withRecord.has(String(u.email || '').trim().toLowerCase()));
        const list = missing.slice(0, 50).map((u) => '      ' + u.email + '  (since ' + new Date(u.createdAt).toISOString().slice(0, 10) + ')');
        return missing.length + ' of ' + users.length + ' student accounts have no internship record'
            + (list.length ? '\n' + list.join('\n') + (missing.length > 50 ? '\n      …' : '') : '');
    });

    // Claude, where the admin portal has picked it. When it cannot answer, Gemini
    // does and nobody is stuck, so this reports and never fails: for a month Claude
    // had not answered once, and only a line in the log said so.
    await check('who writes interviews and reviews', async () => {
        const claude = require(path.join(ROOT, 'utils/claude'));
        const ok = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
        const jobs = {
            interviews: await require(path.join(ROOT, 'services/aiMeeting')).aiSummary(),
            'submission reviews': await require(path.join(ROOT, 'services/aiCoordinator')).engineSummary()
        };
        const lines = [];
        for (const [job, s] of Object.entries(jobs)) {
            if (s.engine !== 'claude') { lines.push(`${job}: Gemini`); continue; }
            const answer = await claude.ask('Reply with {"ok":true}. Nothing else.', ok, s.claudeModel)
                .then(() => 'answers', (err) => `DOES NOT ANSWER, so Gemini writes them (${err.message})`);
            lines.push(`${job}: ${s.claudeModel} ${answer}, ${s.claudeThisMonth} of ${s.claudeMonthlyCap} used this month`);
        }
        return lines.join('; ');
    });

    // Videos leave YouTube without a word. Reports and never fails: the lesson page offers another video or a search.
    await check('lesson videos', async () => {
        const v = await require(path.join(ROOT, 'services/v2/lessonVideos')).checkLessonVideos();
        return `${v.lessons - v.broken.length - v.unsure} of ${v.lessons} lessons have a video that plays (${v.videos} different videos)`
            + (v.unsure ? `; YouTube did not answer about ${v.unsure}` : '')
            + v.broken.slice(0, 40).map((b) => `\n      does not play (${b.status}): ${b.lesson}`).join('') + (v.broken.length > 40 ? '\n      …' : '');
    });

    // A quiz is found by the lesson's course and title (seeds/lessonQuizzes). Reports and never fails.
    await check('lesson quizzes', async () => {
        const { questionsFor } = require(path.join(ROOT, 'services/v2/lessonQuiz'));
        const all = await require(path.join(ROOT, 'models/new/DomainTask')).find({}).select('domain durationType weekNumber taskTitle').lean();
        const without = all.filter((t) => questionsFor(t).length < 5);
        const bank = await require(path.join(ROOT, 'models/new/QuizQuestion')).countDocuments({});
        return `${all.length - without.length} of ${all.length} lessons have five questions of their own; ${bank} more in the question bank`
            + without.slice(0, 40).map((t) => `\n      no questions: ${t.domain}, ${t.durationType} week ${t.weekNumber}: ${t.taskTitle}`).join('') + (without.length > 40 ? '\n      …' : '');
    });

    // What the Job Portal's search and the daily job alerts read. For a month
    // neither could, and only a line in the log said so.
    await check('saved job openings', async () => {
        const found = await require(path.join(ROOT, 'services/v2/jobStore')).find({ role: 'software engineer', skills: ['java', 'python', 'sql'] });
        const linked = found.filter((j) => j.directUrl);
        if (linked.length < 25) throw new Error(`only ${linked.length} with the employer's link for a software engineer: look for [job-collector] in the log`);
        const by = {};
        linked.forEach((j) => { by[j.source] = (by[j.source] || 0) + 1; });
        const [on, sent] = await Promise.all([
            require(path.join(ROOT, 'models/JobAlert')).countDocuments({ alerts: true, employeeId: { $nin: ['', null] } }),
            require(path.join(ROOT, 'models/Notification')).countDocuments({ from: 'Job Portal', title: /your resume$/, createdAt: { $gte: new Date(Date.now() - 864e5) } })
        ]);
        return `${found.length} for a software engineer, ${linked.length} with the employer's link (${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(', ')}); `
            + `job alerts: ${sent} sent in the last day, ${on} student(s) have them on`;
    });

    // The 11:55 pm class auto-mark (services/automationCron
    // autoMarkCoordinatorAttendance) leaves no trace but its rows, so count
    // them: a run of empty nights means the job is not running.
    await check('nightly class auto-mark', async () => {
        const Attendance = require(path.join(ROOT, 'models/Attendance'));
        const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
        const nights = await Attendance.aggregate([
            { $match: { coordinatorId: 'AUTO_SYSTEM', dateKey: { $gte: since } } },
            { $group: { _id: '$dateKey', marked: { $sum: 1 } } },
            { $sort: { _id: -1 } }
        ]);
        return nights.length
            ? 'class marks made by the agent: ' + nights.map((n) => n._id + ' ' + n.marked).join(', ')
            : 'no automatic class marks in the last 7 days: check the job is running';
    });
    /*
     * The course certificates (My Certificates). Two things a student hits:
     * the PDF they download is made on this server, so make one; and a paid
     * certificate waits for an admin, who has promised to approve it within
     * 24 hours, so say how many are waiting and for how long.
     */
    await check('course certificates', async () => {
        const out = path.join(require('os').tmpdir(), `.selftest-cert-${process.pid}.pdf`);
        await require(path.join(ROOT, 'services/v2/certificateService')).generateExpertCertificate({
            studentName: 'Self Test', domain: 'Web Development', tenure: '1 Month', durationText: '1 Month',
            startDate: '1 November 2026', endDate: '1 December 2026', certificateId: 'TEN-SELFTEST'
        }, out);
        const bytes = fs.statSync(out).size;
        fs.unlinkSync(out);
        if (bytes < 1000) throw new Error('the certificate PDF came out empty');

        const Payment = require(path.join(ROOT, 'models/Payment'));
        const waiting = await Payment.find({ purpose: /^cert_/, status: 'pending_verification' })
            .select('updatedAt').sort({ updatedAt: 1 }).lean();
        const oldest = waiting.length ? Math.floor((Date.now() - new Date(waiting[0].updatedAt)) / 36e5) : 0;
        return `a PDF can be made (${Math.round(bytes / 1024)} KB); ${waiting.length} payment(s) waiting for admin approval`
            + (waiting.length ? `, oldest ${oldest}h${oldest >= 24 ? ' (PAST the 24 hours promised: approve in the admin portal, Payments)' : ''}` : '');
    });
    /*
     * Offer letters. Each plan's letter must print that plan. Letters already
     * issued are compared with the student's record too, but only reported: an
     * old wrong letter stays wrong until HR issues a corrected one, and a plan
     * changed after the letter was made also shows here.
     */
    await check('offer letters print the plan', async () => {
        const letters = require('./offerLetterCheck');
        const plans = await letters.checkEveryPlan();
        const Student = require(path.join(ROOT, 'models/Student'));
        const recent = await Student.find({
            offerLetterStatus: { $in: ['approved', 'issued'] },
            offerLetterGeneratedAt: { $gte: new Date(Date.now() - 30 * 864e5) }
        }).select('employeeId tenure v2DurationType offerLetterGeneratedAt certificateDates').sort({ offerLetterGeneratedAt: -1 }).limit(200).lean();
        const { read, wrong, newestRead } = await letters.compareIssued(recent);
        const at = (d) => d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
        return `all ${plans} plans correct on a new letter; ${wrong.length} of the last ${read} letters issued (30 days) differ from the student's plan`
            + (newestRead ? `; newest letter ${at(newestRead.issuedAt)}` : '')
            + (wrong.length ? '\n' + wrong.map((w) => `      ${w.employeeId}  prints ${w.printed}, plan is ${w.expected}  (${at(w.issuedAt)})`).join('\n') : '');
    });
    // Until 30 December 2026 the admin portal moved a start date without the day
    // attendance counts from. Saving the same date again puts that right
    // (services/studentPropagation.js). Reports and never fails.
    await check('start dates', async () => {
        const { getEffectiveStartDate } = require(path.join(ROOT, 'utils/attendanceUtils'));
        const day = (d) => new Date(d).toISOString().slice(0, 10);
        const moved = await require(path.join(ROOT, 'models/Student')).find({ internshipStartDate: { $ne: null } })
            .select('employeeId joinerType joiningDate internshipStartDate internshipEndDate createdAt').lean();
        const behind = moved.filter((s) => day(s.internshipStartDate) > day(getEffectiveStartDate(s)));
        return `${behind.length} student(s) with a start date from the admin portal that attendance does not count from`
            + (behind.length ? ': save the same date again there (Students, Tenure)' : '')
            + behind.slice(0, 50).map((s) => `\n      ${s.employeeId}  starts ${day(s.internshipStartDate)}, attendance counts from ${day(getEffectiveStartDate(s))}`
                + (s.internshipEndDate ? `, ends ${day(s.internshipEndDate)}` : '')).join('') + (behind.length > 50 ? '\n      …' : '');
    });
    await mongoose.disconnect().catch(() => {});

    const failed = results.filter((r) => !r.ok);
    console.log(`Live self-test: ${results.length - failed.length} passed, ${failed.length} failed.\n`);
    for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}: ${r.detail}`);
    console.error(`self-test: ${results.length - failed.length} passed, ${failed.length} failed`);
}

main().catch((err) => {
    console.log('The self-test itself crashed: ' + String((err && err.message) || err).slice(0, 300));
    console.error('self-test: crashed');
});

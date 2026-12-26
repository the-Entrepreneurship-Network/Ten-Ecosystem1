'use strict';

/**
 * HR can deactivate an intern's account, and reactivate it.
 *
 * A deactivated intern who signs in with the right password is told, in an
 * "Account deactivated" popup, that HR switched the account off. A session
 * they still have open ends at its next request, and the page goes to the
 * sign-in screen. Their work and records stay.
 *
 * The functions are lifted out of server.js and run, so the test cannot drift
 * from what the server actually does.
 */

const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');
const source = read('server.js');

function lift(name) {
  const start = source.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`${name} not found in server.js`);
  let depth = 0, i = source.indexOf('{', start);
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') { depth--; if (depth === 0) break; }
  }
  // An async function's "async " sits before "function".
  const from = source.slice(start - 6, start) === 'async ' ? start - 6 : start;
  return source.slice(from, i + 1);
}

const messageDecl = source.match(/const DEACTIVATED_MESSAGE = [^;]+;/)[0];
const COMPLAINTS = 'complaints@example.test';

/** The server's functions, with models and the mailer swapped for fakes. */
function build(models = {}) {
  const fakeRequire = (p) => {
    if (p === './utils/mailer') return { COMPLAINTS_EMAIL: COMPLAINTS };
    if (p === './models/Student') return models.Student;
    if (p === './models/EcosystemUser') return models.EcosystemUser;
    throw new Error('unexpected require ' + p);
  };
  // eslint-disable-next-line no-new-func
  return new Function('require', 'Student', `
    ${messageDecl}
    ${lift('refuseDeactivated')}
    ${lift('sessionCredentials')}
    ${lift('sessionIsSuperseded')}
    ${lift('studentSessionRefusal')}
    ${lift('sendStudentRefusal')}
    ${lift('setStudentDeactivated')}
    return { DEACTIVATED_MESSAGE, refuseDeactivated, studentSessionRefusal, sendStudentRefusal, setStudentDeactivated };
  `)(fakeRequire, models.Student);
}

function fakeRes() {
  return {
    statusCode: 200, body: undefined, headers: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    set(k, v) { this.headers[k] = v; return this; }
  };
}

/** A model whose findById(...).select(...).lean() resolves to `doc`. */
const byId = (doc) => ({ findById: () => ({ select: () => ({ lean: async () => doc }) }) });

describe('signing in', () => {
  const { refuseDeactivated, DEACTIVATED_MESSAGE } = build();

  it('lets an active intern through and answers nothing', () => {
    const res = fakeRes();
    expect(refuseDeactivated(res, { deactivated: false })).toBe(false);
    expect(refuseDeactivated(res, {})).toBe(false);
    expect(refuseDeactivated(res, null)).toBe(false);
    expect(res.body).toBeUndefined();
  });

  it('refuses a deactivated intern with the flag the popup reads', () => {
    const res = fakeRes();
    expect(refuseDeactivated(res, { deactivated: true })).toBe(true);
    expect(res.body).toEqual({ success: false, deactivated: true, message: DEACTIVATED_MESSAGE });
    expect(DEACTIVATED_MESSAGE).toMatch(/deactivated by HR/);
    expect(DEACTIVATED_MESSAGE).toContain(COMPLAINTS);
  });
});

describe('every student sign-in door checks, after the password and before the session', () => {
  // Each establishStudentSession call is one door. The check must sit between
  // that door's password check and the call that opens the session.
  const calls = [];
  for (let i = source.indexOf('establishStudentSession(req'); i !== -1; i = source.indexOf('establishStudentSession(req', i + 1)) {
    if (source.slice(i - 9, i) !== 'function ') calls.push(i);
  }
  const loginStart = source.indexOf('app.post("/login"');
  const studentLoginStart = source.indexOf('app.post("/student-login"');

  it('finds the four doors', () => {
    expect(calls).toHaveLength(4);
    expect(loginStart).toBeGreaterThan(-1);
    expect(studentLoginStart).toBeGreaterThan(calls[2]);
  });

  it.each([0, 1, 2, 3])('door %i', (n) => {
    const from = n === 0 ? loginStart : n === 3 ? studentLoginStart : calls[n - 1];
    const door = source.slice(from, calls[n]);
    const check = door.indexOf('if (refuseDeactivated(res, student)) return;');
    expect(check).toBeGreaterThan(-1);
    expect(door.lastIndexOf('bcrypt.compare(password', check)).toBeGreaterThan(-1);
  });

  it('refuses before the email sign-in writes anything', () => {
    const door = source.slice(loginStart, calls[0]);
    const check = door.indexOf('refuseDeactivated(res, student)');
    expect(door.indexOf('user.lastLoginAt = new Date()')).toBeGreaterThan(check);
    expect(door.indexOf('user.activeSessionToken = sessionToken')).toBeGreaterThan(check);
  });

  it('cannot be stepped round by switching to the deactivated domain', () => {
    expect(source).toContain('if(target.deactivated) return res.json({ success:false, deactivated:true, message:DEACTIVATED_MESSAGE });');
  });
});

describe('a session that is already open', () => {
  const session = () => ({ sessionToken: 'ten_sess_live', student: { _id: 's1' } });

  it('ends at its next request once HR deactivates the account', async () => {
    const { studentSessionRefusal, DEACTIVATED_MESSAGE } = build({
      Student: byId({ activeSessionToken: 'ten_sess_live', deactivated: true }),
      EcosystemUser: byId(null)
    });
    await expect(studentSessionRefusal({ session: session() }))
      .resolves.toEqual({ code: 'ACCOUNT_DEACTIVATED', message: DEACTIVATED_MESSAGE });
  });

  it('goes on for an active intern', async () => {
    const { studentSessionRefusal } = build({
      Student: byId({ activeSessionToken: 'ten_sess_live', deactivated: false }),
      EcosystemUser: byId(null)
    });
    await expect(studentSessionRefusal({ session: session() })).resolves.toBeNull();
  });

  it('says how to carry on when a later sign-in replaced it', async () => {
    // A student logged out on the phone and still could not submit on the
    // laptop: only signing in again on the laptop brings it back.
    const { studentSessionRefusal } = build({
      Student: byId({ activeSessionToken: 'ten_sess_phone' }),
      EcosystemUser: byId(null)
    });
    const refused = await studentSessionRefusal({ session: session() });
    expect(refused.code).toBe('SESSION_SUPERSEDED');
    expect(refused.message).toMatch(/log out on this page and sign in again/);
    expect(refused.message).toMatch(/other device does not bring this one back/);
  });

  it('is signed out, with the header that sends the page to sign in', () => {
    const { sendStudentRefusal } = build();
    const req = { session: session() }, res = fakeRes();
    sendStudentRefusal(req, res, { code: 'ACCOUNT_DEACTIVATED', message: 'm' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['X-Session-Expired']).toBe('1');
    expect(req.session.student).toBeNull();
    expect(res.body).toEqual({ success: false, code: 'ACCOUNT_DEACTIVATED', message: 'm' });
  });

  it('leaves the other refusals as they were', () => {
    const { sendStudentRefusal } = build();
    const req = { session: session() }, res = fakeRes();
    sendStudentRefusal(req, res, { code: 'SESSION_SUPERSEDED', message: 'm' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['X-Session-Expired']).toBeUndefined();
    expect(req.session.student).toEqual({ _id: 's1' });
  });

  it('is what both guards answer with', () => {
    expect(lift('verifySingleSession')).toContain('return sendStudentRefusal(req, res, refused);');
    expect(lift('requireStudentSession')).toContain('return sendStudentRefusal(req, res, refused);');
  });
});

describe('HR switching the account off and on', () => {
  function withStudent(result) {
    const calls = [];
    const Student = {
      findByIdAndUpdate: async (...args) => {
        calls.push(args);
        if (result instanceof Error) throw result;
        return result;
      }
    };
    return { calls, ...build({ Student }) };
  }
  const hrReq = { params: { id: 'abc' }, session: { hr: { username: 'hr.one' } } };

  it('deactivates, recording who and when', async () => {
    const { calls, setStudentDeactivated } = withStudent({ _id: 'abc' });
    const res = fakeRes();
    await setStudentDeactivated(hrReq, res, true);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ success: true, deactivated: true });
    const [id, update] = calls[0];
    expect(id).toBe('abc');
    expect(update.$set.deactivated).toBe(true);
    expect(update.$set.deactivatedBy).toBe('hr.one');
    expect(update.$set.deactivatedAt).toBeInstanceOf(Date);
  });

  it('reactivates, clearing the record of it', async () => {
    const { calls, setStudentDeactivated } = withStudent({ _id: 'abc' });
    const res = fakeRes();
    await setStudentDeactivated({ params: { id: 'abc' }, session: { adminUser: { username: 'admin' } } }, res, false);
    expect(res.body).toEqual({ success: true, deactivated: false });
    expect(calls[0][1]).toEqual({ $set: { deactivated: false, deactivatedAt: null, deactivatedBy: '' } });
  });

  it('answers 404 for a student that is not there, or an id that is not one', async () => {
    for (const result of [null, Object.assign(new Error('bad id'), { name: 'CastError' })]) {
      const { setStudentDeactivated } = withStudent(result);
      const res = fakeRes();
      await setStudentDeactivated(hrReq, res, true);
      expect(res.statusCode).toBe(404);
      expect(res.body.success).toBe(false);
    }
  });

  it('says so when the database fails, and claims no change', async () => {
    const { setStudentDeactivated } = withStudent(new Error('down'));
    const res = fakeRes();
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await setStudentDeactivated(hrReq, res, true);
    spy.mockRestore();
    expect(res.statusCode).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('is open to HR and admins only', () => {
    expect(source).toContain('app.post("/students/:id/deactivate", requireHROrAdminAPI,');
    expect(source).toContain('app.post("/students/:id/reactivate", requireHROrAdminAPI,');
  });

  it('shows in the list HR reads', () => {
    const list = source.slice(source.indexOf('app.get("/hr/students"'));
    expect(list.slice(0, list.indexOf('res.json('))).toMatch(/\.select\('[^']*\bdeactivated\b[^']*'\)/);
  });
});

describe('the pages', () => {
  it.each(['public/login.html', 'public/student-login.html'])('%s shows the popup before the generic error', (page) => {
    const html = read(page);
    const branch = html.indexOf('if (data.deactivated)');
    expect(branch).toBeGreaterThan(-1);
    expect(html.slice(branch, branch + 300)).toContain('title: "Account deactivated"');
    expect(html.slice(branch, branch + 300)).toContain('text: data.message');
    expect(html.indexOf('title: "Access Denied"') === -1 || html.indexOf('title: "Access Denied"') > branch).toBe(true);
    expect(html.indexOf('title: "Login Failed"') === -1 || html.indexOf('title: "Login Failed"') > branch).toBe(true);
  });

  describe('the HR side panel', () => {
    const html = read('public/hr-portal.html');
    const body = (name) => {
      const start = html.indexOf(`async function ${name}(`);
      let depth = 0, i = html.indexOf('{', start);
      for (; i < html.length; i++) {
        if (html[i] === '{') depth++;
        else if (html[i] === '}') { depth--; if (depth === 0) break; }
      }
      return html.slice(start, i + 1);
    };

    function run(student, confirmed, response = { ok: true, status: 200 }) {
      const fetched = [], toasts = [], els = {
        'sp-id': { value: student._id },
        'sp-name-display': { textContent: 'A Intern' }
      };
      // eslint-disable-next-line no-new-func
      const fn = new Function('document', 'confirm', 'fetch', 'closeSidePanel', 'showHRToast', 'loadStudents', 'studentWriteError', `
        let allStudents = [arguments[7]], allTrackerStudents = [];
        ${body('toggleDeactivateFromPanel')}
        return toggleDeactivateFromPanel();
      `);
      const promise = fn(
        { getElementById: (id) => els[id] },
        () => confirmed,
        async (url, init) => { fetched.push([url, init]); return response; },
        () => {}, (msg, type) => toasts.push([msg, type]), () => {}, async () => 'refused',
        student
      );
      return promise.then(() => ({ fetched, toasts }));
    }

    it('has the button', () => {
      expect(html).toContain('id="sp-deactivate-btn" onclick="toggleDeactivateFromPanel()"');
    });

    it('deactivates an active intern once HR confirms', async () => {
      const { fetched, toasts } = await run({ _id: 'abc', deactivated: false }, true);
      expect(fetched).toEqual([['/students/abc/deactivate', { method: 'POST', credentials: 'same-origin' }]]);
      expect(toasts[0][1]).toBe('success');
    });

    it('reactivates a deactivated one', async () => {
      const { fetched } = await run({ _id: 'abc', deactivated: true }, true);
      expect(fetched[0][0]).toBe('/students/abc/reactivate');
    });

    it('does nothing when HR cancels', async () => {
      const { fetched } = await run({ _id: 'abc' }, false);
      expect(fetched).toEqual([]);
    });

    it('shows the server\'s refusal', async () => {
      const { toasts } = await run({ _id: 'abc' }, true, { ok: false, status: 401 });
      expect(toasts).toEqual([['❌ refused', 'error']]);
    });
  });
});

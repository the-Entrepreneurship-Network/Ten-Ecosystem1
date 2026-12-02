'use strict';

/**
 * Sign-in and sign-up checks from the security review.
 *
 * - The failed-sign-in count is taken in the database, one atomic step per
 *   failure: wrong passwords sent together used to read the same count, write
 *   back the same low number, and never lock the account.
 * - A coordinator's username is also who they are in chat, so it may not be a
 *   name someone else already answers to there.
 * - The register hub signs people up only as students and partners, never as
 *   HR, coordinators or admins.
 *
 * The server.js functions are lifted out of the file, so the tests run what
 * the server runs.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

function lift(name) {
  const start = source.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`${name} not found in server.js`);
  let depth = 0;
  let i = source.indexOf('{', start);
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') { depth--; if (depth === 0) break; }
  }
  const head = source.lastIndexOf('\n', start);
  return source.slice(head + 1, i + 1);
}

describe('the failed-sign-in count', () => {
  // eslint-disable-next-line no-new-func
  const recordFailedAttempt = new Function('loginIdentity', 'loginEvents', `
    const LOCKOUT_MAX_ATTEMPTS = 5;
    const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
    const LOCKOUT_WINDOW_MS = 30 * 60 * 1000;
    ${lift('recordFailedAttempt')}
    return recordFailedAttempt;
  `)(require('../../services/loginIdentity'), { record: () => {}, typeFromModel: () => 'student' });

  /** One account in a database that answers after a pause, as a real one does. */
  function account(doc) {
    const tick = () => new Promise((r) => setImmediate(r));
    const model = {
      doc,
      updateOne: async (filter, update) => {
        await tick();
        if (filter.lastFailedLoginAt && !(doc.lastFailedLoginAt && doc.lastFailedLoginAt < filter.lastFailedLoginAt.$lt)) return { modifiedCount: 0 };
        Object.assign(doc, update.$set);
        return { modifiedCount: 1 };
      },
      findOneAndUpdate: async (filter, update) => {
        await tick();
        doc.failedLoginAttempts = (doc.failedLoginAttempts || 0) + update.$inc.failedLoginAttempts;
        Object.assign(doc, update.$set);
        return Object.assign({}, doc);
      },
      findByIdAndUpdate: async (id, set) => { await tick(); Object.assign(doc, set); return doc; }
    };
    return model;
  }
  const response = () => { const res = { req: {}, json: (b) => { res.body = b; return res; } }; return res; };
  // Each request reads the account first, as the sign-in routes do, then fails.
  const fail = (model) => recordFailedAttempt(response(), Object.assign({}, model.doc), model, 'Invalid Password.');

  it('wrong passwords sent together each count, and the fifth locks the account', async () => {
    const model = account({ _id: 'a1', failedLoginAttempts: 0, lastFailedLoginAt: null });
    const answers = await Promise.all([1, 2, 3, 4, 5].map(() => fail(model)));
    expect(model.doc.failedLoginAttempts).toBe(5);
    expect(model.doc.isLockedOut).toBe(true);
    expect(model.doc.lockoutUntil.getTime()).toBeGreaterThan(Date.now());
    expect(answers.filter((r) => /temporarily locked/.test(r.body.message))).toHaveLength(1);
  });

  it('a run older than the window starts again at one', async () => {
    const model = account({ _id: 'a2', failedLoginAttempts: 4, lastFailedLoginAt: new Date(Date.now() - 31 * 60 * 1000) });
    const res = await fail(model);
    expect(model.doc.failedLoginAttempts).toBe(1);
    expect(model.doc.isLockedOut).toBeUndefined();
    expect(res.body.message).toBe('Invalid Password.');
  });

  it('within the window it carries on counting', async () => {
    const model = account({ _id: 'a3', failedLoginAttempts: 4, lastFailedLoginAt: new Date(Date.now() - 60 * 1000) });
    const res = await fail(model);
    expect(model.doc.failedLoginAttempts).toBe(5);
    expect(res.body.message).toMatch(/temporarily locked/);
  });

  /*
   * Mongoose 6 drops a filter on a field the schema does not have. Without
   * lastFailedLoginAt on a model, the "clear an old run" step would match
   * every time and the count would never pass one.
   */
  it.each(['Student', 'HR', 'Coordinator', 'EcosystemUser'])('%s keeps the window in the filter', (name) => {
    const Model = require(path.join(root, 'models', name));
    const q = Model.updateOne({ _id: '507f1f77bcf86cd799439011', lastFailedLoginAt: { $lt: new Date() } }, { $set: { failedLoginAttempts: 0 } });
    q._castConditions();
    expect(q._conditions).toHaveProperty('lastFailedLoginAt');
  });
});

describe("a coordinator's username", () => {
  // eslint-disable-next-line no-new-func
  const staffNameTaken = new Function(`
    const HR_ACCOUNTS = { hr_admin: {}, 'Priya.HR': {} };
    const COORDINATORS = { web_admin: {}, python_admin: {} };
    ${lift('staffNameTaken')}
    return staffNameTaken;
  `)();

  it("may not be a roster coordinator's or HR's username, in any case, nor admin", () => {
    for (const name of ['python_admin', 'Python_Admin', ' web_admin ', 'hr_admin', 'priya.hr', 'admin', 'ADMIN']) {
      expect([name, staffNameTaken(name)]).toEqual([name, true]);
    }
  });

  it("may not be someone else's email or an Employee ID; their own email is theirs", () => {
    expect(staffNameTaken('hr.lead@ten.example', 'me@ten.example')).toBe(true);
    expect(staffNameTaken('TEN/WEB/1001')).toBe(true);
    expect(staffNameTaken('Me@Ten.example', 'me@ten.example')).toBe(false);
    expect(staffNameTaken('')).toBe(true);
  });

  it('an ordinary new name is free', () => {
    expect(staffNameTaken('john_admin')).toBe(false);
    expect(staffNameTaken('meena.k')).toBe(false);
  });

  it('is checked at sign-up, without case, against coordinators and HR', () => {
    const route = source.slice(source.indexOf('app.post("/api/v2/coordinator/register"'));
    const body = route.slice(0, route.indexOf('await newCoord.save()'));
    expect(body).toMatch(/\/\^\[A-Za-z0-9\._-\]\{3,40\}\$\/\.test\(username\.trim\(\)\) \|\| staffNameTaken\(username\)/);
    expect(body).toContain('const sameName = loginIdentity.exactInsensitiveRegex(username);');
    expect(body).toMatch(/Coordinator\.findOne\(\{ \$or: \[\{ username: sameName \}/);
    expect(body).toContain('await HR.findOne({ username: sameName })');
  });

  it('is checked at sign-in, only once the password is right', () => {
    const route = source.slice(source.indexOf('app.post("/coordinator-login"'));
    const ok = route.indexOf('if(ok){');
    const check = route.indexOf('staffNameTaken(dbCoord.username || dbCoord.email, dbCoord.email)');
    const session = route.indexOf('req.session.coordinator = { ...coordIdentity', ok);
    expect(ok).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(ok);
    expect(check).toBeLessThan(session);
  });
});

describe('the register hub', () => {
  const { registerUser } = require('../../controllers/registerHubController');
  const call = async (role) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await registerUser({ body: { name: 'Test Person', email: 'person@mail.test', password: 'long-enough-1', role }, headers: {}, session: {} }, res);
    return res;
  };

  it.each(['hr', 'coordinator', 'admin'])('refuses to sign anyone up as %s', async (role) => {
    const res = await call(role);
    expect(res.code).toBe(400);
    expect(JSON.stringify(res.body)).toContain('Please choose what you are registering as.');
  });
});

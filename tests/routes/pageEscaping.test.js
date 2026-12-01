'use strict';

/*
 * Page output escaping.
 *
 * The hand-written pages build markup out of records that somebody else typed:
 * a student's name, a hackathon team name, a submission's task line, a
 * notification title, a booking's meeting link, a value in the address bar.
 * Each test below takes the page's real render code out of the file, runs it
 * in a small stand-in DOM against records whose every field is hostile,
 * parses whatever it wrote with an HTML parser, and checks that no value
 * became an element, an event handler, a call inside an inline handler or a
 * link to another scheme or site — and, where a field is displayed, that it
 * still reads exactly as it was typed.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parse } = require('@babel/parser');
const { DOMParser } = require('@xmldom/xmldom');

const PUBLIC = path.join(__dirname, '..', '..', 'public');

// One value that leaves every context these pages use: element content, a
// quoted attribute, a single- or double-quoted string inside an inline
// handler, and an entity (&#39; or &quot;) that the HTML parser decodes into a
// quote before that handler runs. Each way out ends in a call to __xss().
const X = '<img src=x onerror=__xss(1)>"><svg onload=__xss(2)>\');__xss(3);//";__xss(4);//&#39;);__xss(5);//&quot;);__xss(6);//';
const SCRIPT_URL = 'javascript:__xss(7)';
const OFFSITE_URL = '//evil.example/x';

// ── Reading the pages ────────────────────────────────────────────────────

function scriptsOf(file) {
  const src = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
  if (file.endsWith('.js')) return [src];
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(src))) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]);
    if (type && !/^(text\/javascript|application\/javascript|module)$/i.test(type[1])) continue;
    out.push(m[2]);
  }
  return out;
}

const isFnInit = (d) => d.type === 'VariableDeclarator' && d.id && d.id.type === 'Identifier' &&
  d.init && (d.init.type === 'FunctionExpression' || d.init.type === 'ArrowFunctionExpression');

const parsed = new Map();
// Every function a page defines: `top` in source order (what a browser has
// once the page has loaded), `named` at any depth, including inside IIFEs.
function functionsOf(file) {
  if (parsed.has(file)) return parsed.get(file);
  const top = [];
  const named = new Map();
  const scripts = scriptsOf(file);
  for (const code of scripts) {
    let ast;
    try {
      ast = parse(code, { sourceType: 'script', allowReturnOutsideFunction: true, errorRecovery: true });
    } catch (_) { continue; }
    const srcOf = (n) => (n.type === 'FunctionDeclaration'
      ? code.slice(n.start, n.end)
      : 'var ' + n.id.name + ' = ' + code.slice(n.init.start, n.init.end) + ';');
    const add = (n) => {
      const name = n.id.name;
      if (!named.has(name)) named.set(name, []);
      named.get(name).push(srcOf(n));
    };
    for (const st of ast.program.body) {
      if (st.type === 'FunctionDeclaration' && st.id) top.push(srcOf(st));
      else if (st.type === 'VariableDeclaration') st.declarations.filter(isFnInit).forEach((d) => top.push(srcOf(d)));
    }
    (function walk(n) {
      if (!n || typeof n.type !== 'string') return;
      if (n.type === 'FunctionDeclaration' && n.id) add(n);
      else if (isFnInit(n)) add(n);
      for (const k of Object.keys(n)) {
        if (k === 'loc' || /Comments$/.test(k)) continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    })(ast.program);
  }
  const out = { top, named, scripts };
  parsed.set(file, out);
  return out;
}

// ── A stand-in browser ───────────────────────────────────────────────────

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] || null,
    get length() { return m.size; },
  };
}

function respond(data) {
  const status = (data && data.__status) || 200;
  return {
    ok: status < 400,
    status,
    statusText: 'OK',
    headers: { get: () => 'application/json' },
    json: async () => data,
    text: async () => JSON.stringify(data),
    clone() { return this; },
  };
}

function makeEnv(opts) {
  const log = { html: [], urls: [], swal: [] };
  const timers = [];
  const sources = [];
  const listeners = {};
  const byId = new Map();

  function el(tag, id) {
    let inner = '';
    const attrs = {};
    const node = {
      tagName: String(tag || 'div').toUpperCase(),
      nodeType: 1,
      id: id || '',
      style: {},
      dataset: {},
      children: [],
      childNodes: [],
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      value: '',
      checked: false,
      disabled: false,
      className: '',
      textContent: '',
      innerText: '',
      title: '',
      scrollTop: 0,
      scrollHeight: 0,
      get innerHTML() { return inner; },
      set innerHTML(v) { inner = String(v); log.html.push(inner); },
      set outerHTML(v) { log.html.push(String(v)); },
      insertAdjacentHTML(_, v) { inner += String(v); log.html.push(String(v)); },
      setAttribute(k, v) {
        attrs[k] = String(v);
        if (/^(href|src|action|formaction)$/i.test(k)) log.urls.push(String(v));
      },
      getAttribute(k) { return k in attrs ? attrs[k] : null; },
      hasAttribute(k) { return k in attrs; },
      removeAttribute(k) { delete attrs[k]; },
      appendChild(c) { node.children.push(c); return c; },
      append(...c) { node.children.push(...c); },
      prepend(...c) { node.children.unshift(...c); },
      insertBefore(c) { node.children.push(c); return c; },
      removeChild(c) { return c; },
      remove() {},
      replaceWith() {},
      replaceChildren() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return true; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      getElementsByTagName() { return []; },
      getElementsByClassName() { return []; },
      closest() { return null; },
      contains() { return false; },
      focus() {}, blur() {}, click() {}, select() {}, scrollIntoView() {}, scrollTo() {},
      getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
      cloneNode() { return el(tag); },
      play() { return Promise.resolve(); },
      pause() {},
    };
    const urlProp = (k) => Object.defineProperty(node, k, {
      get() { return attrs[k] || ''; },
      set(v) { attrs[k] = String(v); log.urls.push(String(v)); },
    });
    urlProp('href');
    urlProp('src');
    Object.defineProperty(node, 'srcdoc', { set(v) { log.html.push(String(v)); } });
    return node;
  }

  const document = {
    readyState: 'loading',
    visibilityState: 'visible',
    hidden: false,
    title: '',
    cookie: '',
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, el('div', id));
      return byId.get(id);
    },
    createElement: (tag) => el(tag),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    createDocumentFragment: () => el('fragment'),
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementsByTagName: () => [],
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    write(s) { log.html.push(String(s)); },
    open() {},
    close() {},
  };
  document.body = el('body');
  document.head = el('head');
  document.documentElement = el('html');

  const sb = {
    document,
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    location: {
      href: 'https://portal.example/page' + (opts.search || ''),
      search: opts.search || '',
      pathname: '/page',
      origin: 'https://portal.example',
      host: 'portal.example',
      hostname: 'portal.example',
      protocol: 'https:',
      hash: '',
      replace() {}, assign() {}, reload() {},
    },
    navigator: {
      userAgent: 'jest',
      clipboard: { writeText: async () => {} },
      mediaDevices: { getUserMedia: async () => { throw new Error('no camera'); } },
      sendBeacon: () => true,
    },
    fetch: async (url, init) => respond(opts.fetch ? opts.fetch(String(url), init) : {}),
    Swal: {
      fire(...args) {
        log.swal.push(args);
        return Promise.resolve({ isConfirmed: false, isDenied: false, isDismissed: true });
      },
      mixin() { return this; },
      showLoading() {}, hideLoading() {}, close() {}, update() {},
      isVisible() { return false; },
      getPopup() { return null; },
      getHtmlContainer() { return null; },
      showValidationMessage() {}, resetValidationMessage() {},
    },
    alert() {},
    confirm() { return false; },
    prompt() { return null; },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval() { return 0; },
    clearInterval() {},
    requestAnimationFrame() { return 0; },
    URL,
    URLSearchParams,
    AbortController,
    EventSource: class {
      constructor(url) { this.url = url; sources.push(this); }
      addEventListener(type, fn) { this['on' + type] = fn; }
      close() {}
    },
    open(url) {
      log.urls.push(String(url));
      return { document: { write(s) { log.html.push(String(s)); }, open() {}, close() {} }, focus() {}, print() {}, close() {} };
    },
    getComputedStyle: () => ({}),
    matchMedia: () => ({ matches: false, addListener() {}, addEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    lucide: { createIcons() {} },
    ...(opts.globals || {}),
  };
  sb.window = sb;
  sb.self = sb;

  async function flush() {
    for (let i = 0; i < 20 && timers.length; i++) {
      const fn = timers.shift();
      if (typeof fn === 'function') await fn();
    }
  }
  function fire(type) {
    return Promise.all((listeners[type] || []).map((fn) => fn({ type })));
  }
  return { sb, log, sources, flush, fire };
}

// Loads a page's functions (or, with `scripts`, runs its inline scripts) into
// a fresh stand-in browser.
function page(file, opts = {}) {
  const env = makeEnv(opts);
  const ctx = vm.createContext(env.sb);
  const fns = functionsOf(file);
  const run = (src) => { try { vm.runInContext(src, ctx, { filename: file }); } catch (_) { /* not needed here */ } };
  if (opts.scripts) fns.scripts.forEach(run);
  else fns.top.forEach(run);
  for (const want of opts.nested || []) {
    const [name, idx] = Array.isArray(want) ? want : [want];
    const list = fns.named.get(name);
    if (!list) throw new Error(file + ' defines no function named ' + name);
    vm.runInContext(list[idx == null ? list.length - 1 : idx], ctx, { filename: file });
  }
  Object.assign(env.sb, opts.after || {});
  return env;
}

// A record whose every field is hostile, apart from the ones given.
function rec(fields = {}) {
  return new Proxy({ ...fields }, {
    get(t, k) {
      if (typeof k === 'symbol' || k in t || k in Object.prototype || k === 'then' || k === 'toJSON') {
        return Reflect.get(t, k);
      }
      return X;
    },
  });
}

// ── Reading what a page wrote ────────────────────────────────────────────

function parseHtml(html) {
  const quiet = { warning() {}, error() {}, fatalError() {} };
  return new DOMParser({ errorHandler: quiet })
    .parseFromString('<div id="__root">' + html + '</div>', 'text/html')
    .documentElement;
}

function handlerProblem(code) {
  let ast;
  try {
    ast = parse(code, { sourceType: 'script', allowReturnOutsideFunction: true });
  } catch (_) {
    return 'handler no longer parses: ' + code.slice(0, 160);
  }
  let hit = false;
  (function walk(n) {
    if (hit || !n || typeof n.type !== 'string') return;
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === '__xss') { hit = true; return; }
    for (const k of Object.keys(n)) {
      if (k === 'loc' || /Comments$/.test(k)) continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  })(ast.program);
  return hit ? 'handler runs injected code: ' + code.slice(0, 160) : null;
}

// A link may be http(s), mailto/tel, or a path on this site.
function linkProblem(value) {
  const s = String(value).replace(/[\t\n\r]/g, '').replace(/^[\u0000- ]+/, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (scheme && !/^(https?|mailto|tel)$/i.test(scheme[1])) return 'link with scheme ' + scheme[1] + ': ' + s.slice(0, 80);
  if (/^[/\\]{2}/.test(s)) return 'link to another site: ' + s.slice(0, 80);
  return null;
}

function problems(html) {
  const out = [];
  (function walk(node) {
    if (!node || node.nodeType !== 1) return;
    const tag = String(node.tagName || node.nodeName).toLowerCase();
    if (/^(script|object|embed|base|meta|link|frame|frameset)$/.test(tag)) out.push('element <' + tag + '>');
    for (let i = 0; i < node.attributes.length; i++) {
      const a = node.attributes[i];
      const name = String(a.name).toLowerCase();
      let p = null;
      if (name.startsWith('on')) p = handlerProblem(a.value);
      else if (/^(href|src|action|formaction|xlink:href|poster|background)$/.test(name)) p = linkProblem(a.value);
      else if (name === 'srcdoc') p = 'srcdoc';
      if (p) out.push('<' + tag + ' ' + name + '> ' + p);
    }
    for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
  })(parseHtml(html));
  return out;
}

// Markup a SweetAlert2 dialog renders as HTML (the shorthand fire(title, html)
// included); `text` and `titleText` are text-only and are not listed.
function swalMarkup(log) {
  const out = [];
  for (const args of log.swal) {
    if (args[0] && typeof args[0] === 'object') {
      for (const k of ['title', 'html', 'footer', 'confirmButtonText', 'cancelButtonText', 'denyButtonText']) {
        if (typeof args[0][k] === 'string') out.push(args[0][k]);
      }
    } else {
      args.slice(0, 2).forEach((a) => { if (typeof a === 'string') out.push(a); });
    }
  }
  return out;
}

// Everything the code wrote as markup is inert, and every link it set
// directly (a.href = …) stays on http(s) or this site.
function expectInert(env, extra = []) {
  const found = [];
  env.log.html.concat(swalMarkup(env.log), extra).forEach((h) => found.push(...problems(h)));
  env.log.urls.forEach((u) => { const p = linkProblem(u); if (p) found.push(p); });
  expect(found).toEqual([]);
}

const textOf = (html) => parseHtml(html).textContent;
const htmlOf = (env, id) => env.sb.document.getElementById(id).innerHTML;

// The hostile value is displayed, character for character, as text.
function expectShown(html, value = X) {
  expect(textOf(html)).toContain(value);
}

// ── The checker catches what it is meant to catch ────────────────────────

describe('the checker', () => {
  test('flags a value that became markup, a handler call or a script link', () => {
    expect(problems('<td>' + X + '</td>')).not.toEqual([]);
    expect(problems('<a title="' + X + '">x</a>')).not.toEqual([]);
    expect(problems('<b onclick="go(\'' + X.replace(/'/g, '&#39;') + '\')">x</b>')).not.toEqual([]);
    expect(problems('<a href="' + SCRIPT_URL + '">x</a>')).not.toEqual([]);
    expect(problems('<a href="' + OFFSITE_URL + '">x</a>')).not.toEqual([]);
  });

  test('passes the same value escaped, or passed to a handler as a JSON literal', () => {
    const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const html = '<td title="' + esc(X) + '" onclick="go(' + esc(JSON.stringify(X)) + ')">' + esc(X) + '</td><a href="#">x</a>';
    expect(problems(html)).toEqual([]);
    expectShown(html);
  });
});

// ── Staff pages ──────────────────────────────────────────────────────────

describe('ten-admin.html', () => {
  const data = {
    '/coordinators': { success: true, data: [rec()] },
    '/hrs': { success: true, data: [rec()] },
    '/audit-log': { success: true, data: [rec({ createdAt: '2026-01-01T00:00:00Z' })] },
    '/payments/pending': { success: true, data: [rec({ createdAt: null })] },
    '/hackathon-registrations': {
      success: true,
      registrations: [rec({ paymentStatus: 'pending', lead: rec() }), rec({ paymentStatus: 'rejected', lead: rec() })],
    },
    '/api/chat/admin/reports': {
      success: true, openCount: 1, status: 'open',
      reports: [rec({ status: 'open', createdAt: null }), rec({ status: 'actioned', createdAt: null })],
    },
  };
  const load = () => page('ten-admin.html', {
    globals: { API: '/api/admin-internal', PURPOSE_LABELS: {}, hackathonFilter: 'pending' },
    fetch: (url) => data[Object.keys(data).find((k) => url.includes(k))] || {},
  });

  test('loadCoordinators shows a coordinator name as text', async () => {
    const env = load();
    await env.sb.loadCoordinators();
    expectInert(env);
    expectShown(htmlOf(env, 'hrContent'));
  });

  test('loadAuditLog shows a stored description (a hackathon team name) as text', async () => {
    const env = load();
    await env.sb.loadAuditLog();
    expectInert(env);
    expectShown(htmlOf(env, 'auditContent'));
  });

  test('the HR, payment, hackathon and chat-report tables escape every field', async () => {
    const env = load();
    await env.sb.loadHRs();
    await env.sb.loadPendingPayments();
    await env.sb.loadHackathonRegs('pending');
    await env.sb.loadChatReports('open');
    expectInert(env);
    expectShown(htmlOf(env, 'paymentsContent'));
    expectShown(htmlOf(env, 'hackathonContent'));
    expectShown(htmlOf(env, 'chatAdminBox'));
  });
});

describe('hr-portal.html', () => {
  test('notifItemHTML shows a notification title and message as text', () => {
    const env = page('hr-portal.html');
    const out = [
      env.sb.notifItemHTML(rec({ targetType: 'domain', createdAt: null }), true),
      env.sb.notifItemHTML(rec({ createdAt: null }), true),
    ];
    expectInert(env, out);
    out.forEach((h) => expectShown(h));
  });

  test('renderStudents shows stored student fields as text and passes them to handlers as literals', () => {
    const env = page('hr-portal.html');
    env.sb.renderStudents([rec({ joinerType: 'whatsapp' })]);
    expectInert(env);
    expectShown(htmlOf(env, 'studentsTable'));
  });
});

describe('coordinator-dashboard.html', () => {
  const submissions = () => [
    rec({ reviewedOnce: false, githubLink: SCRIPT_URL, image: OFFSITE_URL, pdf: X, createdAt: null }),
    rec({ reviewedOnce: true, status: 'Approved', githubLink: 'https://github.com/a/b', createdAt: null }),
  ];
  const load = (fetchData, nested) => page('coordinator-dashboard.html', {
    globals: { domainStr: 'Web Development', allSubmissionsData: [], coordDomain: 'Web Development', coordNotifData: [] },
    fetch: fetchData,
    nested,
  });

  test('both loadSubmissions renderers escape the task line and keep links on http(s)', async () => {
    // The page defines loadSubmissions twice; the later one wins in a browser,
    // but both are checked.
    for (const idx of [0, 1]) {
      const env = load(() => submissions(), [['loadSubmissions', idx]]);
      await env.sb.loadSubmissions();
      expectInert(env);
      expectShown(htmlOf(env, 'submissionContainer'));
    }
  });

  test('renderCoordNotifications shows an HR notification as text', () => {
    const env = load();
    env.sb.coordNotifData = [rec({ readBy: [], createdAt: null })];
    env.sb.renderCoordNotifications();
    expectInert(env);
    expectShown(htmlOf(env, 'notifScroll'));
  });

  test('the test leaderboard shows a student name as text', async () => {
    const env = load(() => ({ success: true, leaderboard: [rec({ submittedAt: null })] }));
    await env.sb.loadLeaderboard();
    expectInert(env);
    expectShown(htmlOf(env, 'leaderboardContainer'));
  });
});

describe('hr-ecosystem.html', () => {
  const load = (fetchData) => page('hr-ecosystem.html', {
    nested: ['_ecoEsc', '_ecoArg', 'loadPending', 'loadPayments', 'loadEcoFeedback'],
    globals: { headers: {} },
    fetch: fetchData,
  });

  test('loadPending shows registrant-written names, emails and labels as text', async () => {
    const env = load(() => ({ success: true, data: [rec({ userId: rec(), createdAt: null })] }));
    await env.sb.loadPending();
    expectInert(env);
    expectShown(htmlOf(env, 'pendingList'));
  });

  test('loadPayments shows a student name and payment reference as text', async () => {
    const env = load(() => ({
      payments: [
        rec({ status: 'pending_verification', studentId: rec(), createdAt: null, verifiedAt: null }),
        rec({ status: 'failed', studentId: rec(), createdAt: null, verifiedAt: null }),
      ],
    }));
    await env.sb.loadPayments();
    expectInert(env);
    expectShown(htmlOf(env, 'paymentList'));
  });

  test('the feedback list escapes stored text and passes the id to its handler as a literal', async () => {
    const env = load(() => ({ success: true, unread: 1, data: [rec({ rating: 3, published: false, submittedAt: null })] }));
    await env.sb.loadEcoFeedback();
    expectInert(env);
    expectShown(htmlOf(env, 'ecoFeedbackList'));
  });
});

describe('dashboard.html (admin roster)', () => {
  test('loadStudents shows a student-entered name as text', async () => {
    const env = page('dashboard.html', { fetch: () => [rec({ updatedAt: null, createdAt: null })] });
    await env.sb.loadStudents();
    expectInert(env);
    expectShown(htmlOf(env, 'cardsContainer'));
  });

  test('the Delete button still finds its own card by its onclick attribute', async () => {
    const id = '65a1b2c3d4e5f60718293a4b';
    const env = page('dashboard.html', { fetch: () => [rec({ _id: id, updatedAt: null })] });
    await env.sb.loadStudents();
    expect(htmlOf(env, 'cardsContainer')).toContain(`onclick="deleteStudent('${id}')"`);
  });
});

describe('growth-os.html', () => {
  test('the hand-pick list shows a student name, email and ID as text', () => {
    const env = page('growth-os.html', {
      nested: ['$', 'esc', 'renderStudents'],
      globals: { state: { picked: new Set() }, refreshPickCount() {} },
    });
    env.sb.renderStudents([rec()]);
    expectInert(env);
    expect(env.log.html.some((h) => textOf(h).includes(X))).toBe(true);
  });
});

describe('notifications.html', () => {
  test('a notification title, body and sender show as text, and only safe links are followed', async () => {
    const items = [rec({ url: SCRIPT_URL, at: null, read: false }), rec({ url: OFFSITE_URL, at: null, read: true }), rec({ url: '/messages', at: null })];
    const env = page('notifications.html', {
      globals: { items: [], filter: 'all', me: null },
      fetch: () => ({ success: true, items }),
    });
    await env.sb.load();
    const html = htmlOf(env, 'list');
    expectInert(env);
    expectShown(html);
    expect(html).toContain('open_(&quot;/messages&quot;)');
    expect(html).not.toContain('evil.example');
  });
});

describe('messages.html', () => {
  const load = (fetchData) => page('messages.html', {
    globals: { threads: [], current: null, me: null, peopleTimer: null },
    fetch: fetchData,
  });

  test('the inbox passes a display name containing & and quotes to openThread as a literal', () => {
    const env = load();
    env.sb.threads = [rec({ at: null, lastFromMe: false, withName: 'A & B "quoted" \'name\' ' + X })];
    env.sb.renderThreads();
    expectInert(env);
    expectShown(htmlOf(env, 'threadList'));
  });

  test('the people picker does the same', async () => {
    const env = load(() => ({ success: true, people: [rec({ name: 'Lab & Co ' + X })] }));
    env.sb.searchPeople();
    await env.flush();
    expectInert(env);
    expectShown(htmlOf(env, 'peopleList'));
  });

  test('a chat bubble shows the message as text and drops a script image link', () => {
    const env = load();
    env.sb.addBubble(rec({ senderId: 'someone', imageUrl: SCRIPT_URL, timestamp: null }));
    env.sb.addBubble(rec({ senderId: 'someone', timestamp: null }));
    expectInert(env);
  });
});

describe('founder-os.html', () => {
  test('talentCard passes the name to openSource as a JSON literal, not an entity-escaped string', () => {
    const env = page('founder-os.html');
    const html = env.sb.talentCard(rec());
    expectInert(env, [html]);
    expectShown(html);
  });

  test('loadMentors escapes mentor and booking fields and keeps the meeting link on http(s)', async () => {
    const env = page('founder-os.html', {
      globals: { API: '/api/founder-os', DATA: { mentors: [], bookings: [] } },
      fetch: (url) => (url.includes('/mentors')
        ? { success: true, mentors: [rec({ expertise: [X], sessionRate: 0, totalMentoringHours: 2 })] }
        : { success: true, bookings: [rec({ status: 'requested', meetingLink: SCRIPT_URL, requestedFor: null })] }),
    });
    await env.sb.loadMentors();
    expectInert(env);
    expectShown(htmlOf(env, 'mentorsList'));
    expectShown(htmlOf(env, 'bookingsList'));
  });
});

// ── Directory pages (the same code ships in three files) ─────────────────

describe.each(['talent-network.html', 'programs.html', 'community.html'])('%s', (file) => {
  test('directory fields from the API show as text in every directory view', async () => {
    const env = page(file, {
      globals: {
        localTalents: [], localPrograms: [], localMentorsList: [], localInvestorsList: [],
        localFeedLogs: [], localNotificationsList: [],
        localCommunityChats: { founders: [], talent: [], investor: [] }, activeChannelId: 'founders',
      },
      fetch: (url) => {
        if (url.includes('talent-network')) return { data: [rec({ skills: [X, { name: X }], verificationStatus: 'approved' })] };
        if (url.includes('/api/programs')) return { data: [rec({ seatsLeft: 3, seats: 10, open: true, deadline: X })] };
        if (url.includes('/mentors')) return { mentors: [rec({ sectorFocus: [X] })] };
        if (url.includes('investor-directory')) return { investors: [rec({ stagePreference: [X], geographyFocus: [X], investmentRange: { min: 1, max: 2 } })] };
        return {};
      },
    });
    await env.sb.loadRealDirectories();
    const views = ['renderTalentNetworkSourcing', 'performTalentFilter', 'renderAcceleratorsListings',
      'renderEligibleMentorsWorkspace', 'renderApprovedInvestorsDeckPitch'];
    const ran = views.filter((v) => typeof env.sb[v] === 'function');
    expect(ran).toContain('renderTalentNetworkSourcing');
    ran.forEach((v) => env.sb[v]());
    expectInert(env);
    expectShown(htmlOf(env, 'talentSourcedContainer'));
  });
});

// ── Student pages ────────────────────────────────────────────────────────

describe('student-dashboard.html', () => {
  test('renderCoordinatorTasks shows the file name and task text as text and refuses a script link', () => {
    const env = page('student-dashboard.html', { globals: { coordTasks: [X], _studentSubmissions: [] } });
    env.sb.renderCoordinatorTasks(SCRIPT_URL, X);
    const html = htmlOf(env, 'coordTaskContainer');
    expectInert(env);
    expectShown(html);
  });

  test('a live notification is shown with text-only dialog options', () => {
    const env = page('student-dashboard.html', {
      globals: { student: { employeeId: 'TEN-1' } },
      after: { refreshNotifications() {}, loadAttendance() {}, loadNotice() {} },
    });
    env.sb.startStudentSSE();
    env.sources[0].onmessage({ data: JSON.stringify({ event: 'notification', notification: { title: X, message: X, type: 'info' } }) });
    expect(env.log.swal).toHaveLength(1);
    expect(env.log.swal[0][0].titleText).toBe(X);
    expectInert(env);
  });
});

describe('v2-tasks.html', () => {
  const load = (fetchData) => page('v2-tasks.html', {
    globals: { studentData: { employeeId: 'TEN-1', domain: X }, _taskMeta: {}, openWeeks: new Set(), isTasksLoading: false, API: '/api/v2' },
    fetch: fetchData,
  });

  test('renderTask escapes task fields and passes them to inline handlers as literals', () => {
    const env = load();
    const out = [
      env.sb.renderTask(rec({ videoUrl: 'https://youtu.be/abcdefghijk', status: 'rejected', videoWatchedPercent: 10 }), 2),
      env.sb.renderTask(rec({ videoUrl: 'https://youtu.be/abcdefghijk', status: 'approved', videoWatchedPercent: 90 }), 2),
    ];
    expectInert(env, out);
    out.forEach((h) => expectShown(h));
  });

  test('renderWeeks, the coin history and a load error stay text', async () => {
    const env = load((url) => (url.includes('/coins/history')
      ? { totalCoins: 1, history: [rec({ timestamp: null })] }
      : { success: false, message: X }));
    env.sb.renderWeeks([{ week: X, totalCount: X, completedCount: X, allApproved: false, tasks: [rec({ status: 'available', videoUrl: '' })] }]);
    await env.sb.openCoinDrawer();
    await env.sb.loadTasks();
    expectInert(env);
    expectShown(htmlOf(env, 'coinHistoryList'));
    expectShown(htmlOf(env, 'taskList'));
  });
});

describe('v2-quiz.js', () => {
  test('the question screen and result card escape the task and the result', () => {
    const env = page('v2-quiz.js', { nested: ['escapeHtml', 'renderQuestionScreen', 'renderResult'] });
    env.sb.renderQuestionScreen({ task: rec(), questions: [rec({ _id: 'q1', options: { A: X, B: X, C: X, D: X } })], index: 0, answers: {} });
    expectShown(htmlOf(env, 'tenQuizCard'));
    env.sb.renderResult({ task: rec() }, rec({ passed: false, locked_until: null, attempt_number: 1, review: [rec()] }));
    expectInert(env);
    expectShown(htmlOf(env, 'tenQuizCard'));
  });

  test('the quiz button escapes the task id and the attempt count', async () => {
    const env = page('v2-quiz.js', {
      nested: ['escapeHtml', 'renderQuizControlsForTask'],
      globals: { apiFetch: async () => ({ success: true, locked_until: null, quiz_passed: false, attempts_used: X, bank_ready: true }) },
    });
    await env.sb.renderQuizControlsForTask(rec({ videoWatchedPercent: 0, status: 'available' }));
    expectInert(env);
  });
});

describe('quiz-portal.html', () => {
  test('question options show as text', () => {
    const env = page('quiz-portal.html', { globals: { questions: [rec({ options: [X, X, X, X] })], answers: {}, currentQ: 0 } });
    env.sb.renderQuestion(0);
    expectInert(env);
    expectShown(htmlOf(env, 'optionsGrid'));
  });
});

describe('test.html', () => {
  test('questions, options and leaderboard names show as text', async () => {
    const env = page('test.html', {
      globals: { questions: [rec({ options: [X, X] })], domain: 'Python Development', employeeId: 'TEN-1' },
      fetch: () => ({ success: true, leaderboard: [rec({ employeeId: 'TEN-2' })] }),
    });
    env.sb.renderQuestions();
    await env.sb.loadLeaderboard();
    expectInert(env);
    expectShown(htmlOf(env, 'questionsContainer'));
    expectShown(htmlOf(env, 'leaderboardList'));
  });
});

describe('ten-extras.js', () => {
  test('loadStudentBookingsList escapes mentor and payment fields and keeps the meeting link on http(s)', async () => {
    const booking = (extra) => ({
      title: X, mentorName: X, mentorEmail: X, slotTime: X, netPaidAmount: X, coinsRedeemed: X, paymentId: X, createdAt: null, ...extra,
    });
    const env = page('ten-extras.js', {
      scripts: true,
      fetch: () => ({
        success: true,
        bookings: [booking({ status: 'assigned' }), booking({ status: 'live', meetUrl: SCRIPT_URL }), booking({ status: 'live', meetUrl: OFFSITE_URL })],
      }),
    });
    await env.sb.TenExtras.loadStudentBookingsList('TEN-1');
    const html = htmlOf(env, 'mkt-student-bookings-list');
    expectInert(env);
    expectShown(html);
    expect(html).not.toContain('evil.example');
  });

  test('a live session with a normal link still links to it', async () => {
    const env = page('ten-extras.js', {
      scripts: true,
      fetch: () => ({ success: true, bookings: [{ status: 'live', mentorName: 'Test Mentor', meetUrl: 'https://meet.example/abc', createdAt: null }] }),
    });
    await env.sb.TenExtras.loadStudentBookingsList('TEN-1');
    expect(htmlOf(env, 'mkt-student-bookings-list')).toContain('href="https://meet.example/abc"');
  });

  // The checkout, payment and post-purchase buttons pass item keys, Employee IDs, titles and
  // references to inline handlers. HTML-escaping alone is not enough inside a handler: the
  // parser turns &#39; back into a quote before the code runs.
  const EXTRAS = fs.readFileSync(path.join(__dirname, '../../public/ten-extras.js'), 'utf8');
  // Each helper is one line in the file; a missing one comes back as undefined.
  const helper = (name) => {
    const at = EXTRAS.indexOf('function ' + name + '(');
    return at < 0 ? '' : EXTRAS.slice(at, EXTRAS.indexOf('\n', at)) + '\n';
  };
  // eslint-disable-next-line no-new-func
  const helpers = () => new Function(helper('esc') + helper('jsArg') + helper('num') +
    '; return { jsArg: typeof jsArg === "function" ? jsArg : undefined, num: typeof num === "function" ? num : undefined };')();

  test('jsArg hands a hostile value to an inline handler as a literal', () => {
    const { jsArg, num } = helpers();
    expect(typeof jsArg).toBe('function');
    expect(typeof num).toBe('function');
    expect(problems('<b onclick="go(' + jsArg(X) + ', ' + num(X) + ')">x</b>')).toEqual([]);
    // and it stays a protest: the same value escaped the old way is caught
    expect(problems("<b onclick=\"go('" + X.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) + "')\">x</b>")).not.toEqual([]);
    expect(num('12')).toBe(12);
    expect(num(X)).toBe(0);
  });

  test('every inline handler in the file passes values only through jsArg or num', () => {
    const handlers = EXTRAS.match(/onclick="[^"]*"/g) || [];
    expect(handlers.length).toBeGreaterThan(10);
    const loose = handlers
      .flatMap((h) => h.match(/\$\{[^}]*\}/g) || [])
      .filter((v) => !/^\$\{(jsArg|num)\(/.test(v));
    expect(loose).toEqual([]);
  });

  test('a payment error is shown as text, never as html', () => {
    expect(EXTRAS).not.toMatch(/Swal\.fire\("[^"]*",\s*[^"{][^)]*err\.message/);
    expect(EXTRAS).toMatch(/Swal\.fire\(\{ title: "Error", text: "Failed to initialize payment order: " \+ err\.message/);
  });
});

// ── Public pages ─────────────────────────────────────────────────────────

describe('cert-verify.html', () => {
  test('the holder name and certificate fields show as text', async () => {
    const env = page('cert-verify.html', {
      fetch: () => ({ success: true, valid: true, studentName: X, domain: X, certificateType: X, certificateId: X, issuedAt: null }),
    });
    env.sb.document.getElementById('certIdInput').value = 'TEN-CERT-1';
    await env.sb.verifyCert();
    expectInert(env);
    expectShown(htmlOf(env, 'resultsCard'));
  });
});

describe('verify.html', () => {
  test('every document field, the document type included, shows as text', async () => {
    const env = page('verify.html', {
      fetch: () => ({ success: true, document_type: X, document_number: X, employee_id: X, student_name: X, domain: X, issued_by: X }),
    });
    env.sb.document.getElementById('docIdInput').value = 'DOC-1';
    await env.sb.verifyDocument();
    expectInert(env);
    expectShown(htmlOf(env, 'resultsCard'));
  });
});

describe('registration-success.html', () => {
  const visit = async (query) => {
    const env = page('registration-success.html', { scripts: true, search: '?' + new URLSearchParams(query).toString() });
    await env.fire('DOMContentLoaded');
    return env;
  };

  test('?status is shown as text', async () => {
    const env = await visit({ role: 'mentor', status: X, email: 'a@b.example' });
    expectInert(env);
    expectShown(htmlOf(env, 'displayStatus'));
  });

  test('?role cannot point the login button at another site or scheme', async () => {
    for (const role of ['/evil.example', '\\evil.example', '/\\evil.example', 'javascript:__xss(1)//', '../x']) {
      const env = await visit({ role, status: 'Pending', email: 'a@b.example' });
      const href = env.sb.document.getElementById('loginBtn').href;
      expect(linkProblem(href)).toBeNull();
      expect(href.startsWith('/')).toBe(true);
      expect(href).not.toMatch(/evil|javascript/i);
    }
  });

  test('a real role still goes to its own login page', async () => {
    const env = await visit({ role: 'mentor', status: 'Pending', email: 'a@b.example' });
    expect(env.sb.document.getElementById('loginBtn').href).toBe('/mentor-login?email=a%40b.example');
  });
});

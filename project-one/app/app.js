'use strict';
/* global LANGUAGES, parseCommand, languageOf */

const KEY = 'project-one';
const $ = (id) => document.getElementById(id);
const fresh = () => ({
  settings: { lang: 'en', speak: true, cloud: false, share: false, micOk: false },
  memory: [], notes: [], reminders: [], log: []
});

// ponytail: localStorage, unencrypted, about 5 MB. Move to encrypted native storage with the store apps.
function load() {
  const state = fresh();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    Object.assign(state.settings, saved.settings);
    for (const list of ['memory', 'notes', 'reminders', 'log']) if (Array.isArray(saved[list])) state[list] = saved[list];
  } catch { /* nothing readable is saved: start fresh */ }
  if (!LANGUAGES[state.settings.lang]) state.settings.lang = 'en';
  return state;
}

let state = load();
let history = []; // the online conversation; never saved
let busy = false;
let listening = null;

const t = (key) => LANGUAGES[state.settings.lang].text[key] || LANGUAGES.en.text[key];

/** Applies a change, logs it and saves. If saving fails, the change is undone and the user is told. */
function change(action, edit) {
  edit();
  state.log.unshift({ at: Date.now(), action });
  state.log.length = Math.min(state.log.length, 200);
  let saved = true;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { saved = false; state = load(); }
  render();
  if (!saved) say(t('storeFailed'));
  return saved;
}

function bubble(who, text) {
  const p = document.createElement('p');
  p.className = who;
  p.dir = 'auto';
  p.textContent = text;
  $('chat').append(p);
  $('chat').scrollTop = $('chat').scrollHeight;
  return p;
}

function speakAloud(text) {
  if (!state.settings.speak || !('speechSynthesis' in window)) return;
  const tag = LANGUAGES[languageOf(text, state.settings.lang)].speech;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.split(/[-_]/)[0] === tag.split('-')[0]);
  $('notice').textContent = voice ? '' : t('noVoice');
  if (!voice) return;
  const line = new SpeechSynthesisUtterance(text);
  line.voice = voice;
  line.lang = voice.lang;
  line.onstart = line.onend = line.onerror = showMic;
  speechSynthesis.cancel();
  speechSynthesis.speak(line);
}

function say(text) {
  bubble('one', text);
  speakAloud(text);
}

function showMic() {
  const speaking = 'speechSynthesis' in window && speechSynthesis.speaking;
  $('mic').textContent = t(listening || speaking ? 'stop' : 'speak');
  $('mic').classList.toggle('active', Boolean(listening));
}

const when = (ms) => new Date(ms).toLocaleString(state.settings.lang, { dateStyle: 'medium', timeStyle: 'short' });
const item = (text, extra) => ({ id: crypto.randomUUID(), text, at: Date.now(), ...extra });

function runCommand({ action, text, minutes }) {
  if (action === 'help') return say(t('help'));
  if (action === 'remindNoTime') return say(t('needTime'));
  if (action.startsWith('list:')) {
    const lines = state[action.slice(5)].map((i) => '• ' + i.text + (i.due ? ' (' + when(i.due) + ')' : ''));
    return say(lines.join('\n') || t('empty'));
  }
  if (action === 'remember') {
    if (!confirm(t('askRemember') + '\n\n' + text)) return say(t('notSaved'));
    if (change('memory saved', () => state.memory.push(item(text)))) say(t('remembered'));
  } else if (action === 'note') {
    if (change('note saved', () => state.notes.push(item(text)))) say(t('noted'));
  } else if (action === 'remind') {
    const due = Date.now() + minutes * 60000;
    if (!change('reminder set', () => state.reminders.push(item(text, { due })))) return;
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    say(t('reminderSet') + ' ' + when(due) + ' — ' + text + '\n' + t('reminderLimit'));
  }
}

async function askOnline(text) {
  if (!navigator.onLine) return say(t('noNet'));
  if (!state.settings.cloud && !confirm(t('askCloud'))) return say(t('cloudOff'));
  const memory = state.settings.share ? state.memory.slice(-50).map((m) => m.text) : [];
  // Logged before sending, so the log never misses something that left the device.
  if (!change('message sent to online AI' + (memory.length ? ', with memory' : ''), () => { state.settings.cloud = true; })) return;
  busy = true;
  const waiting = bubble('one', t('thinking'));
  history.push({ role: 'user', text });
  let reply, failure = 'failed';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // An odd number, so that the first message is always the user's.
      body: JSON.stringify({ messages: history.slice(-9), memory, lang: state.settings.lang })
    });
    if (res.ok) reply = (await res.json()).reply;
    else if (res.status === 503) failure = 'noKey';
  } catch { /* reported below */ }
  busy = false;
  waiting.remove();
  // Switched off or wiped while waiting: do not bring the conversation back.
  if (!state.settings.cloud) { history = []; return; }
  if (!reply) { history.pop(); return say(t(failure)); }
  history.push({ role: 'assistant', text: reply });
  say(reply);
}

/** False when the text was not taken, so the caller can keep it. */
function handle(input) {
  const text = input.trim().slice(0, 2000);
  if (!text || busy) return false;
  bubble('me', text);
  const command = parseCommand(text);
  if (command) runCommand(command); else askOnline(text);
  return true;
}

function toggleMic() {
  if ('speechSynthesis' in window && speechSynthesis.speaking) { speechSynthesis.cancel(); return showMic(); }
  if (listening) return listening.stop();
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return say(t('noMic'));
  if (!state.settings.micOk) {
    if (!confirm(t('askMic'))) return;
    if (!change('microphone allowed', () => { state.settings.micOk = true; })) return;
  }
  listening = new Recognition();
  listening.lang = LANGUAGES[state.settings.lang].speech;
  listening.onresult = (e) => {
    const heard = e.results[0][0].transcript;
    if (!handle(heard)) $('text').value = heard;
  };
  listening.onerror = (e) => { if (e.error !== 'aborted') say(t(e.error === 'language-not-supported' ? 'noMicLang' : 'micFailed')); };
  listening.onend = () => { listening = null; showMic(); };
  try { listening.start(); } catch { listening = null; say(t('micFailed')); }
  showMic();
}

function checkReminders() {
  const due = state.reminders.filter((r) => r.due <= Date.now());
  if (!due.length) return;
  if (!change('reminder delivered', () => { state.reminders = state.reminders.filter((r) => !due.includes(r)); })) return;
  say(due.map((r) => t('due') + ' ' + r.text).join('\n'));
  if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker) {
    navigator.serviceWorker.ready.then((sw) => due.forEach((r) => sw.showNotification(t('due'), { body: r.text })));
  }
}

function button(label, about, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.setAttribute('aria-label', label + ': ' + about);
  b.onclick = onClick;
  return b;
}

function row(text, ...buttons) {
  const li = document.createElement('li');
  const span = document.createElement('span');
  span.dir = 'auto';
  span.textContent = text;
  li.append(span, ...buttons);
  return li;
}

function renderList(list) {
  const rows = state[list].map((entry) => row(
    entry.text + (entry.due ? ' — ' + when(entry.due) : ''),
    button(t('edit'), entry.text, () => {
      const text = (prompt(t('edit'), entry.text) || '').trim();
      const now = state[list].find((i) => i.id === entry.id);
      if (text && now) change(list + ' edited', () => { now.text = text.slice(0, 2000); });
    }),
    button(t('del'), entry.text, () => {
      if (confirm(t('askDelete') + '\n\n' + entry.text)) change(list + ' deleted', () => { state[list] = state[list].filter((i) => i.id !== entry.id); });
    })
  ));
  $(list).replaceChildren(...(rows.length ? rows : [row(t('empty'))]));
}

function render() {
  const { lang } = state.settings;
  // With only a few buttons translated, the page is still an English one.
  document.documentElement.lang = LANGUAGES[lang].text.help ? lang : 'en';
  document.documentElement.dir = LANGUAGES[lang].dir;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  $('text').placeholder = t('placeholder');
  $('text').setAttribute('aria-label', t('placeholder'));
  $('lang').setAttribute('aria-label', t('language'));
  $('lang').value = lang;
  for (const key of ['speak', 'cloud', 'share']) $(key).checked = state.settings[key];
  $('net').textContent = t(navigator.onLine ? 'online' : 'offline');
  ['memory', 'notes', 'reminders'].forEach(renderList);
  $('log').replaceChildren(...state.log.map((e) => row(when(e.at) + ' — ' + e.action)));
  showMic();
}

for (const [code, { name, english }] of Object.entries(LANGUAGES)) $('lang').add(new Option(name === english ? name : name + ' – ' + english, code));
$('lang').onchange = (e) => change('language changed', () => { state.settings.lang = e.target.value; });
for (const key of ['speak', 'cloud', 'share']) {
  $(key).onchange = (e) => {
    const on = e.target.checked;
    change('setting "' + key + '" ' + (on ? 'on' : 'off'), () => { state.settings[key] = on; });
    if (key === 'speak' && !on && 'speechSynthesis' in window) speechSynthesis.cancel();
    if (key === 'cloud' && !on) history = [];
  };
}
$('form').onsubmit = (e) => { e.preventDefault(); if (handle($('text').value)) $('text').value = ''; };
$('mic').onclick = toggleMic;
$('export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  a.download = 'project-one-data.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('wipe').onclick = () => {
  if (!confirm(t('askDeleteAll'))) return;
  localStorage.removeItem(KEY);
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  state = fresh();
  history = [];
  $('chat').replaceChildren();
  render();
};
// Another tab changed the data.
window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { state = load(); render(); } });
window.addEventListener('online', render);
window.addEventListener('offline', render);
if ('speechSynthesis' in window) speechSynthesis.getVoices(); // some browsers load voices on first ask
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

render();
bubble('one', t('welcome'));
checkReminders();
setInterval(checkReminders, 5000);

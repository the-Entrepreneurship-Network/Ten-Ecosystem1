'use strict';
/* global LANGUAGES, parseCommand, languageOf */

const KEY = 'project-one';
const $ = (id) => document.getElementById(id);
const fresh = () => ({
  settings: { lang: 'en', speak: true, cloud: false, share: false, micOk: false, voiceOk: false },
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
let listening = null; // anything with stop(): the recorder, or the browser's recognition
let onlineVoice = true; // until the server says it has no key for it
let audio = null; // one AudioContext, opened by a tap: phones refuse sound that was not
let playing = null;
const PACE = 0.9; // reading speed of replies: 1 is the voice's normal speed
let speech = 0; // counts replies, so a late voice never talks over a newer one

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

const isSpeaking = () => Boolean(playing) || ('speechSynthesis' in window && speechSynthesis.speaking);

function stopSpeaking() {
  speech++;
  playing?.stop();
  playing = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  showMic();
}

/** Call from a tap or key press, so that a reply arriving later may be heard. */
function unlockAudio() {
  audio ||= new AudioContext();
  audio.resume();
}

const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/**
 * The device's best voice for a language. Edge has natural ones for many Indian
 * languages, free and without a daily limit; "natural" says whether this is one.
 */
function deviceVoice(tag) {
  if (!('speechSynthesis' in window)) return null;
  const score = (v) => 2 * /natural|google/i.test(v.name) + (v.lang.replace('_', '-') === tag);
  const [voice] = speechSynthesis.getVoices()
    .filter((v) => v.lang.split(/[-_]/)[0] === tag.split('-')[0] && (v.localService || navigator.onLine))
    .sort((x, y) => score(y) - score(x));
  return voice ? { voice, natural: score(voice) > 1 } : null;
}

/** Reads a reply aloud: a natural device voice, then the online voice, then any device voice. */
async function speakAloud(text, asked, fromAI) {
  stopSpeaking();
  $('notice').textContent = '';
  if (!state.settings.speak && !asked) return;
  const mine = speech;
  let code = languageOf(text, asked?.lang || state.settings.lang);
  if (code === 'en' && asked?.lang) code = asked.lang; // Hindi, say, written in Latin letters
  const device = deviceVoice(LANGUAGES[code].speech);
  // Notes and memory are read online only for someone who agreed to online voice.
  const allowed = state.settings.cloud && (fromAI || state.settings.voiceOk);
  if (!device?.natural && allowed && onlineVoice && navigator.onLine && audio) {
    const sound = await fetchVoice(text);
    if (mine !== speech) return; // stopped, or a newer reply came
    if (sound) {
      const source = audio.createBufferSource();
      source.buffer = sound;
      source.playbackRate.value = PACE;
      source.connect(audio.destination);
      source.onended = () => { if (playing === source) playing = null; showMic(); };
      source.start();
      playing = source;
      return showMic();
    }
  }
  if (!device) { $('notice').textContent = t('noVoice'); return; }
  const line = new SpeechSynthesisUtterance(text);
  line.voice = device.voice;
  line.lang = device.voice.lang;
  line.rate = PACE;
  line.onstart = line.onend = line.onerror = showMic;
  speechSynthesis.speak(line);
}

/** The reply as sound from the online voice, or null. */
async function fetchVoice(text) {
  if (!change('reply sent to online voice', () => {})) return null;
  try {
    const res = await post('/api/speak', { text });
    if (res.status === 503) onlineVoice = false;
    return res.ok ? await audio.decodeAudioData(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** asked: how the question came. { lang } when it was spoken, so the answer is spoken too. */
function say(text, asked, fromAI) {
  bubble('one', text);
  speakAloud(text, asked, fromAI);
}

function showMic() {
  $('mic').textContent = t(listening || isSpeaking() ? 'stop' : 'speak');
  $('mic').classList.toggle('active', Boolean(listening));
}

const when = (ms) => new Date(ms).toLocaleString(state.settings.lang, { dateStyle: 'medium', timeStyle: 'short' });
const item = (text, extra) => ({ id: crypto.randomUUID(), text, at: Date.now(), ...extra });

function runCommand({ action, text, minutes }, asked) {
  const answer = (line) => say(line, asked);
  if (action === 'help') return answer(t('help'));
  if (action === 'remindNoTime') return answer(t('needTime'));
  if (action.startsWith('list:')) {
    const lines = state[action.slice(5)].map((i) => '• ' + i.text + (i.due ? ' (' + when(i.due) + ')' : ''));
    return answer(lines.join('\n') || t('empty'));
  }
  if (action === 'remember') {
    if (!confirm(t('askRemember') + '\n\n' + text)) return answer(t('notSaved'));
    if (change('memory saved', () => state.memory.push(item(text)))) answer(t('remembered'));
  } else if (action === 'note') {
    if (change('note saved', () => state.notes.push(item(text)))) answer(t('noted'));
  } else if (action === 'remind') {
    const due = Date.now() + minutes * 60000;
    if (!change('reminder set', () => state.reminders.push(item(text, { due })))) return;
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    answer(t('reminderSet') + ' ' + when(due) + ' — ' + text + '\n' + t('reminderLimit'));
  }
}

async function askOnline(text, asked) {
  if (!navigator.onLine) return say(t('noNet'), asked);
  if (!state.settings.cloud && !confirm(t('askCloud'))) return say(t('cloudOff'), asked);
  const memory = state.settings.share ? state.memory.slice(-50).map((m) => m.text) : [];
  // Logged before sending, so the log never misses something that left the device.
  if (!change('message sent to online AI' + (memory.length ? ', with memory' : ''), () => { state.settings.cloud = true; })) return;
  busy = true;
  const waiting = bubble('one', t('thinking'));
  history.push({ role: 'user', text });
  let reply, failure = 'failed';
  try {
    // An odd number, so that the first message is always the user's.
    const res = await post('/api/chat', { messages: history.slice(-9), memory, lang: asked?.lang || state.settings.lang });
    if (res.ok) reply = (await res.json()).reply;
    else if (res.status === 503) failure = 'noKey';
  } catch { /* reported below */ }
  busy = false;
  waiting.remove();
  // Switched off or wiped while waiting: do not bring the conversation back.
  if (!state.settings.cloud) { history = []; return; }
  if (!reply) { history.pop(); return say(t(failure), asked); }
  history.push({ role: 'assistant', text: reply });
  say(reply, asked, true);
}

/** False when the text was not taken, so the caller can keep it. */
function handle(input, asked) {
  const text = input.trim().slice(0, 2000);
  if (!text || busy) return false;
  bubble('me', text);
  const command = parseCommand(text);
  if (command) runCommand(command, asked); else askOnline(text, asked);
  return true;
}

function toggleMic() {
  unlockAudio();
  if (listening) return listening.stop();
  if (isSpeaking()) return stopSpeaking();
  if (busy) return;
  stopSpeaking(); // also drops a voice that is still on its way
  if (navigator.onLine && onlineVoice && navigator.mediaDevices && window.MediaRecorder) {
    const { cloud, voiceOk } = state.settings;
    if (cloud && voiceOk) return record();
    if (confirm(t('askVoice'))) {
      if (change('online voice allowed', () => { state.settings.cloud = state.settings.voiceOk = true; })) record();
      return;
    }
  }
  recognise();
}

/** Records until the speaker pauses, then has the online AI write it down in whatever language it was. */
async function record() {
  let stream;
  const chunks = [];
  listening = { stop() {} }; // taken while the browser asks for the microphone
  showMic();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const meter = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(meter);
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((done) => { recorder.onstop = done; });
    recorder.start();
    listening = { stop: () => { if (recorder.state !== 'inactive') recorder.stop(); } };
    // LOUD is the level that counts as speech: raise it for noisy rooms, lower it for quiet microphones.
    const LOUD = 0.015, started = Date.now(), samples = new Float32Array(meter.fftSize);
    let heardAt = 0;
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      const now = Date.now();
      if (Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) > LOUD) heardAt = now;
      if (now - started > 30000 || now - (heardAt || started + 6500) > 1500) listening?.stop();
    }, 100);
    await stopped;
    clearInterval(timer);
    listening = null;
    showMic();
    if (heardAt) await transcribe(await toWav(new Blob(chunks))); else say(t('micFailed'));
  } catch {
    say(t('micFailed'));
  } finally {
    listening = null;
    stream?.getTracks().forEach((track) => track.stop());
    showMic();
  }
}

/** Any recording to 16 kHz mono WAV, in base64: browsers record in different formats. */
async function toWav(blob) {
  const sound = await audio.decodeAudioData(await blob.arrayBuffer());
  const offline = new OfflineAudioContext(1, Math.ceil(sound.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at, letters) => [...letters].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result.split(',')[1]);
    reader.readAsDataURL(new Blob([view]));
  });
}

async function transcribe(audio) {
  if (!state.settings.cloud || !change('recording sent to online AI', () => {})) return;
  busy = true;
  const waiting = bubble('one', t('thinking'));
  let heard, status;
  try {
    const res = await post('/api/listen', { audio });
    status = res.status;
    if (res.ok) heard = await res.json();
  } catch { /* reported below */ }
  busy = false;
  waiting.remove();
  if (!state.settings.cloud) return; // switched off or wiped while waiting
  if (status === 503) { onlineVoice = false; return say(t('noKey')); }
  if (!heard?.text) return say(t('micFailed'));
  handle(heard.text, { lang: heard.lang });
}

/** Without online voice: the browser's own recognition, in the chosen language only. */
function recognise() {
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
    if (!handle(heard, { lang: state.settings.lang })) $('text').value = heard;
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
    if (!on && key !== 'share') stopSpeaking();
    if (key === 'cloud' && !on) history = [];
  };
}
$('form').onsubmit = (e) => { e.preventDefault(); unlockAudio(); if (handle($('text').value)) $('text').value = ''; };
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
  stopSpeaking();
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

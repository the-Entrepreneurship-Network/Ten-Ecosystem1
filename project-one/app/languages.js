'use strict';

/**
 * Every language Project One speaks. To add one, add an entry here: the
 * language menu, the offline commands and the voices all read this list.
 *
 *   speech    BCP 47 tag given to the browser's speech recognition and voices
 *   script    letters that identify the language when a reply is read aloud
 *   commands  [action, pattern] pairs, tried in order; they work offline.
 *             Every language's commands are always active, so people can mix.
 */
const LANGUAGES = {
  en: {
    name: 'English', speech: 'en-US', dir: 'ltr', script: /[A-Za-z]/,
    commands: [
      ['remind', /^(?:please )?remind me in (?<n>\d{1,4}|an?|one) ?(?<unit>minutes?|mins?|hours?|hrs?) (?:to |about )?(?<text>.+)$/i],
      ['remind', /^(?:please )?remind me (?:to |about )?(?<text>.+?) in (?<n>\d{1,4}|an?|one) ?(?<unit>minutes?|mins?|hours?|hrs?)$/i],
      ['remindNoTime', /^(?:please )?remind me\b.*$/i],
      ['remember', /^(?:please )?remember (?:that )?(?<text>.+)$/i],
      ['note', /^(?:please )?(?:(?:take|make|add) a )?note:? (?:that )?(?<text>.+)$/i],
      ['list:notes', /^(?:show|read|list) (?:me )?(?:my )?notes$/i],
      ['list:memory', /^(?:(?:show|read|list) (?:me )?(?:my )?memor(?:y|ies)|what do you remember(?: about me)?)$/i],
      ['list:reminders', /^(?:show|read|list) (?:me )?(?:my )?reminders$/i],
      ['help', /^(?:help|what can you do)$/i]
    ],
    text: {
      welcome: 'Hello. Tap the microphone or type. Say "help" to see what works offline.',
      help: 'These work offline:\n• Remember that I like tea\n• Note buy milk\n• Remind me in 10 minutes to call home\n• Show my notes / memory / reminders\nOther questions go to the online AI, if you allow it.',
      speak: 'Speak', stop: 'Stop', send: 'Send', placeholder: 'Type a message', language: 'Language',
      online: 'Online', offline: 'Offline: notes, reminders, memory and typed commands still work',
      myData: 'My data', memory: 'Memory', notes: 'Notes', reminders: 'Reminders', log: 'Activity log', empty: 'Nothing saved',
      edit: 'Edit', del: 'Delete', exportAll: 'Export', deleteAll: 'Delete everything', settings: 'Settings',
      setSpeak: 'Read replies aloud', setCloud: 'Use online AI (sends my messages to the AI provider)', setShare: 'Let online AI see my saved memory',
      askRemember: 'Save this to memory?', askDelete: 'Delete this?',
      askDeleteAll: 'Delete all memory, notes, reminders, settings and the activity log from this device? This cannot be undone.',
      askCloud: 'Send this conversation to the online AI provider for an answer? You can turn this off in Settings.',
      askMic: 'Your browser turns speech into text. Some browsers, including Chrome, may send the audio to their own servers to do this. Continue?',
      remembered: 'Saved to memory.', notSaved: 'Not saved.', noted: 'Note saved.', reminderSet: 'Reminder set for', due: 'Reminder:',
      reminderLimit: 'It can only alert you while this app is open.', needTime: 'Tell me when, for example: "Remind me in 10 minutes to call home".',
      thinking: 'Thinking…', cloudOff: 'Online AI is off, so I can only do offline commands. Say "help" to see them.',
      noNet: 'You are offline, so I cannot answer that now. Say "help" to see what works offline.',
      noKey: 'Online AI is not set up on this server. Offline commands still work.', failed: 'The online AI did not answer. Please try again.',
      noMic: 'This browser has no speech recognition. Please type instead.', micFailed: 'I could not hear that. Check microphone permission and connection, or type.',
      noVoice: 'This device has no voice for this language, so the reply is text only.', storeFailed: 'This device refused to save that. Storage may be full or blocked.'
    }
  },
  ur: {
    name: 'اردو', speech: 'ur-PK', dir: 'rtl', script: /[\u0600-\u06FF]/,
    commands: [
      ['remind', /^(?:مجھے )?(?<n>\d{1,4}|ایک) ?(?<unit>منٹ|گھنٹے|گھنٹہ) (?:بعد|میں) (?<text>.+?) (?:یاد دلانا|یاد دلاؤ|یاد دلا دو|یاد دلائیں)$/],
      ['remindNoTime', /^.*(?:یاد دلانا|یاد دلاؤ|یاد دلا دو|یاد دلائیں)$/],
      ['remember', /^(?:یاد رکھو|یاد رکھنا|یاد رکھیں) (?:کہ )?(?<text>.+)$/],
      // Before "note", which would otherwise save the word "show" as a note.
      ['list:notes', /^(?:میرے )?نوٹس? (?:دکھاؤ|دکھائیں)$/],
      ['note', /^(?:نوٹ کرو|نوٹ کریں|نوٹ) (?:کہ )?(?<text>.+)$/],
      ['list:memory', /^(?:میری )?(?:یادداشت|یادیں) (?:دکھاؤ|دکھائیں)$/],
      ['list:reminders', /^(?:میری |میرے )?(?:یاد دہانیاں|ریمائنڈرز?) (?:دکھاؤ|دکھائیں)$/],
      ['help', /^(?:مدد|تم کیا کر سکتے ہو|آپ کیا کر سکتے ہیں)$/],
      // Urdu typed in Latin letters
      ['remind', /^(?:mujhe )?(?<n>\d{1,4}|ek|aik) ?(?<unit>minutes?|mins?|ghante|ghanta|hours?) (?:baad|mein|me) (?<text>.+?) yaad (?:dilana|dilao|dila do)$/i],
      ['remindNoTime', /^.*yaad (?:dilana|dilao|dila do)$/i],
      ['remember', /^yaad (?:rakho|rakhna|rakhein) (?:ke |keh )?(?<text>.+)$/i]
    ],
    text: {
      welcome: 'السلام علیکم۔ مائیک دبائیں یا لکھیں۔ آف لائن سہولتیں دیکھنے کے لیے "مدد" کہیں۔',
      help: 'یہ آف لائن کام کرتے ہیں:\n• یاد رکھو کہ مجھے چائے پسند ہے\n• نوٹ کرو دودھ لانا ہے\n• مجھے 10 منٹ بعد گھر فون کرنا یاد دلانا\n• میرے نوٹس دکھاؤ / یادداشت دکھاؤ / ریمائنڈر دکھاؤ\nباقی سوال آپ کی اجازت سے آن لائن AI کو جاتے ہیں۔',
      speak: 'بولیں', stop: 'روکیں', send: 'بھیجیں', placeholder: 'پیغام لکھیں', language: 'زبان',
      online: 'آن لائن', offline: 'آف لائن: نوٹس، ریمائنڈر، یادداشت اور لکھی ہوئی کمانڈز کام کر رہی ہیں',
      myData: 'میرا ڈیٹا', memory: 'یادداشت', notes: 'نوٹس', reminders: 'ریمائنڈر', log: 'سرگرمی کا ریکارڈ', empty: 'کچھ محفوظ نہیں',
      edit: 'ترمیم', del: 'حذف', exportAll: 'ایکسپورٹ', deleteAll: 'سب کچھ حذف کریں', settings: 'ترتیبات',
      setSpeak: 'جواب بول کر سنائیں', setCloud: 'آن لائن AI استعمال کریں (میرے پیغام AI کمپنی کو جاتے ہیں)', setShare: 'آن لائن AI کو میری یادداشت دیکھنے دیں',
      askRemember: 'کیا اسے یادداشت میں محفوظ کروں؟', askDelete: 'کیا اسے حذف کروں؟',
      askDeleteAll: 'کیا اس ڈیوائس سے ساری یادداشت، نوٹس، ریمائنڈر، ترتیبات اور ریکارڈ حذف کر دوں؟ یہ واپس نہیں ہو سکتا۔',
      askCloud: 'کیا جواب کے لیے یہ گفتگو آن لائن AI کمپنی کو بھیجوں؟ آپ اسے ترتیبات میں بند کر سکتے ہیں۔',
      askMic: 'آپ کا براؤزر آواز کو تحریر میں بدلتا ہے۔ کروم سمیت کچھ براؤزر اس کے لیے آواز اپنے سرور پر بھیج سکتے ہیں۔ جاری رکھیں؟',
      remembered: 'یادداشت میں محفوظ ہو گیا۔', notSaved: 'محفوظ نہیں کیا۔', noted: 'نوٹ محفوظ ہو گیا۔', reminderSet: 'ریمائنڈر کا وقت:', due: 'یاد دہانی:',
      reminderLimit: 'اطلاع صرف اس وقت ملے گی جب یہ ایپ کھلی ہو۔', needTime: 'وقت بھی بتائیں، مثلاً: "مجھے 10 منٹ بعد گھر فون کرنا یاد دلانا"۔',
      thinking: 'سوچ رہا ہوں…', cloudOff: 'آن لائن AI بند ہے، اس لیے صرف آف لائن کمانڈز کام کریں گی۔ دیکھنے کے لیے "مدد" کہیں۔',
      noNet: 'آپ آف لائن ہیں، اس لیے ابھی اس کا جواب نہیں دے سکتا۔ آف لائن سہولتوں کے لیے "مدد" کہیں۔',
      noKey: 'اس سرور پر آن لائن AI سیٹ نہیں ہے۔ آف لائن کمانڈز کام کر رہی ہیں۔', failed: 'آن لائن AI نے جواب نہیں دیا۔ دوبارہ کوشش کریں۔',
      noMic: 'اس براؤزر میں آواز پہچاننے کی سہولت نہیں۔ براہ کرم لکھیں۔', micFailed: 'آواز سمجھ نہیں آئی۔ مائیک کی اجازت اور کنکشن دیکھیں، یا لکھیں۔',
      noVoice: 'اس ڈیوائس میں اس زبان کی آواز نہیں، اس لیے جواب صرف تحریر میں ہے۔', storeFailed: 'یہ ڈیوائس اسے محفوظ نہ کر سکی۔ جگہ بھری یا بند ہو سکتی ہے۔'
    }
  }
};

/** Urdu and Arabic digits become 0-9; spaces and closing punctuation are tidied. */
function normalise(input) {
  return String(input)
    .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x06F0)
    .replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x0660)
    .replace(/\s+/g, ' ').trim().replace(/[.?!۔؟]+$/, '').trim();
}

/** The offline command in a sentence, or null when it is not one. */
function parseCommand(input) {
  const line = normalise(input);
  for (const language of Object.values(LANGUAGES)) {
    for (const [action, pattern] of language.commands) {
      const match = pattern.exec(line);
      if (!match) continue;
      const { text, n, unit } = match.groups || {};
      const command = { action };
      if (text) command.text = text.trim();
      if (unit) command.minutes = (/^\d/.test(n) ? Number(n) : 1) * (/^(h|g|گ)/i.test(unit) ? 60 : 1);
      return command;
    }
  }
  return null;
}

/** Which language's voice should read this: the one with most letters in it. */
function languageOf(text, fallback) {
  let best = fallback, most = 0;
  for (const [code, { script }] of Object.entries(LANGUAGES)) {
    const count = (String(text).match(new RegExp(script.source, 'g')) || []).length;
    if (count > most) { best = code; most = count; }
  }
  return best;
}

if (typeof module !== 'undefined') module.exports = { LANGUAGES, parseCommand, languageOf };

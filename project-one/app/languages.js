'use strict';

/**
 * Every language Project One speaks. To add one, add an entry here: the
 * language menu, the offline commands and the voices all read this list.
 *
 *   speech    BCP 47 tag given to the browser's speech recognition and voices
 *   script    letters that identify the language when a reply is read aloud
 *   commands  [action, pattern] pairs, tried in order; they work offline.
 *             Every language's commands are always active, so people can mix.
 *   text      screen text; anything missing is shown in English
 *
 * The list covers India's 22 scheduled languages, English, and Mizo, Khasi,
 * Garo, Kokborok and Nagamese.
 */
const BASIC_TEXT = ['speak', 'stop', 'send', 'placeholder', 'thinking', 'settings', 'notes', 'memory', 'reminders'];

/** A language with online chat, but only the main buttons (or nothing) translated and no commands of its own. */
const basic = (english, name, speech, script, words = []) => ({
  english, name, speech, dir: 'ltr', script, commands: [],
  text: Object.fromEntries(words.map((word, i) => [BASIC_TEXT[i], word]))
});

const LATIN = /[A-Za-z]/, DEVANAGARI = /[\u0900-\u097F]/, BENGALI = /[\u0980-\u09FF]/, ARABIC = /[\u0600-\u06FF]/;

const LANGUAGES = {
  en: {
    english: 'English', name: 'English', speech: 'en-US', dir: 'ltr', script: LATIN,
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
      askVoice: 'Use online voice, which understands many languages? Your recordings, your messages and the replies it reads aloud, including any notes or memory you ask to hear, go to the AI provider. You can turn this off in Settings.',
      askMic: 'Your browser turns speech into text. Some browsers, including Chrome, may send the audio to their own servers to do this. Continue?',
      remembered: 'Saved to memory.', notSaved: 'Not saved.', noted: 'Note saved.', reminderSet: 'Reminder set for', due: 'Reminder:',
      reminderLimit: 'It can only alert you while this app is open.', needTime: 'Tell me when, for example: "Remind me in 10 minutes to call home".',
      thinking: 'Thinking…', cloudOff: 'Online AI is off, so I can only do offline commands. Say "help" to see them.',
      noNet: 'You are offline, so I cannot answer that now. Say "help" to see what works offline.',
      noKey: 'Online AI is not set up on this server. Offline commands still work.', failed: 'The online AI did not answer. Please try again.',
      noMic: 'This browser has no speech recognition. Please type instead.',
      noMicLang: 'This browser cannot recognise speech in this language. Please type instead.', micFailed: 'I could not hear that. Check microphone permission and connection, or type.',
      noVoice: 'This device has no voice for this language, so the reply is text only.', storeFailed: 'This device refused to save that. Storage may be full or blocked.'
    }
  },
  hi: {
    english: 'Hindi', name: 'हिन्दी', speech: 'hi-IN', dir: 'ltr', script: DEVANAGARI,
    commands: [
      ['remind', /^(?:मुझे )?(?<n>\d{1,4}|एक) ?(?<unit>मिनट|घंटे|घंटा|घण्टे) (?:बाद|में) (?<text>.+?) याद (?:दिलाना|दिलाओ|दिला दो|दिलाएं)$/],
      ['remindNoTime', /^.*याद (?:दिलाना|दिलाओ|दिला दो|दिलाएं)$/],
      ['remember', /^याद (?:रखो|रखना|रखें) (?:कि )?(?<text>.+)$/],
      ['list:notes', /^(?:मेरे )?नोट्?स? (?:दिखाओ|दिखाएं)$/],
      ['note', /^(?:नोट करो|नोट करें|नोट) (?:कि )?(?<text>.+)$/],
      ['list:memory', /^(?:मेरी )?(?:याददाश्त|यादें) (?:दिखाओ|दिखाएं)$/],
      ['list:reminders', /^(?:मेरे )?रिमाइंडर्?स? (?:दिखाओ|दिखाएं)$/],
      ['help', /^(?:मदद|तुम क्या कर सकते हो|आप क्या कर सकते हैं)$/]
    ],
    text: {
      welcome: 'नमस्ते। माइक दबाएं या लिखें। ऑफ़लाइन सुविधाएं देखने के लिए "मदद" कहें।',
      help: 'ये ऑफ़लाइन काम करते हैं:\n• याद रखो कि मुझे चाय पसंद है\n• नोट करो दूध लाना है\n• मुझे 10 मिनट बाद घर फ़ोन करना याद दिलाना\n• मेरे नोट्स दिखाओ / याददाश्त दिखाओ / रिमाइंडर दिखाओ\nबाकी सवाल आपकी अनुमति से ऑनलाइन AI को जाते हैं।',
      speak: 'बोलें', stop: 'रोकें', send: 'भेजें', placeholder: 'संदेश लिखें', language: 'भाषा',
      online: 'ऑनलाइन', offline: 'ऑफ़लाइन: नोट्स, रिमाइंडर, याददाश्त और लिखे हुए कमांड काम कर रहे हैं',
      myData: 'मेरा डेटा', memory: 'याददाश्त', notes: 'नोट्स', reminders: 'रिमाइंडर', log: 'गतिविधि का रिकॉर्ड', empty: 'कुछ सेव नहीं है',
      edit: 'बदलें', del: 'हटाएं', exportAll: 'एक्सपोर्ट', deleteAll: 'सब कुछ हटाएं', settings: 'सेटिंग्स',
      setSpeak: 'जवाब बोलकर सुनाएं', setCloud: 'ऑनलाइन AI इस्तेमाल करें (मेरे संदेश AI कंपनी को जाते हैं)', setShare: 'ऑनलाइन AI को मेरी याददाश्त देखने दें',
      askRemember: 'क्या इसे याददाश्त में सेव करूं?', askDelete: 'क्या इसे हटा दूं?',
      askDeleteAll: 'क्या इस डिवाइस से सारी याददाश्त, नोट्स, रिमाइंडर, सेटिंग्स और रिकॉर्ड हटा दूं? यह वापस नहीं हो सकता।',
      askCloud: 'क्या जवाब के लिए यह बातचीत ऑनलाइन AI कंपनी को भेजूं? आप इसे सेटिंग्स में बंद कर सकते हैं।',
      askVoice: 'क्या ऑनलाइन आवाज़ इस्तेमाल करूं, जो कई भाषाएं समझती है? आपकी रिकॉर्डिंग, संदेश और बोलकर सुनाए गए जवाब (मांगे गए नोट्स और याददाश्त भी) AI कंपनी को जाएंगे। आप इसे सेटिंग्स में बंद कर सकते हैं।',
      askMic: 'आपका ब्राउज़र आवाज़ को लिखाई में बदलता है। Chrome समेत कुछ ब्राउज़र इसके लिए आवाज़ अपने सर्वर पर भेज सकते हैं। जारी रखें?',
      remembered: 'याददाश्त में सेव हो गया।', notSaved: 'सेव नहीं किया।', noted: 'नोट सेव हो गया।', reminderSet: 'रिमाइंडर का समय:', due: 'रिमाइंडर:',
      reminderLimit: 'सूचना सिर्फ़ तब मिलेगी जब यह ऐप खुला हो।', needTime: 'समय भी बताएं, जैसे: "मुझे 10 मिनट बाद घर फ़ोन करना याद दिलाना"।',
      thinking: 'सोच रहा हूं…', cloudOff: 'ऑनलाइन AI बंद है, इसलिए सिर्फ़ ऑफ़लाइन कमांड काम करेंगे। देखने के लिए "मदद" कहें।',
      noNet: 'आप ऑफ़लाइन हैं, इसलिए अभी इसका जवाब नहीं दे सकता। ऑफ़लाइन सुविधाओं के लिए "मदद" कहें।',
      noKey: 'इस सर्वर पर ऑनलाइन AI सेट नहीं है। ऑफ़लाइन कमांड काम कर रहे हैं।', failed: 'ऑनलाइन AI ने जवाब नहीं दिया। फिर कोशिश करें।',
      noMic: 'इस ब्राउज़र में आवाज़ पहचानने की सुविधा नहीं है। कृपया लिखें।',
      noMicLang: 'यह ब्राउज़र इस भाषा में आवाज़ नहीं पहचान सकता। कृपया लिखें।', micFailed: 'आवाज़ समझ नहीं आई। माइक की अनुमति और कनेक्शन देखें, या लिखें।',
      noVoice: 'इस डिवाइस में इस भाषा की आवाज़ नहीं है, इसलिए जवाब सिर्फ़ लिखकर है।', storeFailed: 'यह डिवाइस इसे सेव नहीं कर सका। जगह भरी या बंद हो सकती है।'
    }
  },
  ur: {
    english: 'Urdu', name: 'اردو', speech: 'ur-PK', dir: 'rtl', script: ARABIC,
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
      askVoice: 'کیا آن لائن آواز استعمال کروں، جو کئی زبانیں سمجھتی ہے؟ آپ کی ریکارڈنگ، پیغام اور بول کر سنائے گئے جواب (مانگے گئے نوٹس اور یادداشت بھی) AI کمپنی کو جائیں گے۔ آپ اسے ترتیبات میں بند کر سکتے ہیں۔',
      askMic: 'آپ کا براؤزر آواز کو تحریر میں بدلتا ہے۔ کروم سمیت کچھ براؤزر اس کے لیے آواز اپنے سرور پر بھیج سکتے ہیں۔ جاری رکھیں؟',
      remembered: 'یادداشت میں محفوظ ہو گیا۔', notSaved: 'محفوظ نہیں کیا۔', noted: 'نوٹ محفوظ ہو گیا۔', reminderSet: 'ریمائنڈر کا وقت:', due: 'یاد دہانی:',
      reminderLimit: 'اطلاع صرف اس وقت ملے گی جب یہ ایپ کھلی ہو۔', needTime: 'وقت بھی بتائیں، مثلاً: "مجھے 10 منٹ بعد گھر فون کرنا یاد دلانا"۔',
      thinking: 'سوچ رہا ہوں…', cloudOff: 'آن لائن AI بند ہے، اس لیے صرف آف لائن کمانڈز کام کریں گی۔ دیکھنے کے لیے "مدد" کہیں۔',
      noNet: 'آپ آف لائن ہیں، اس لیے ابھی اس کا جواب نہیں دے سکتا۔ آف لائن سہولتوں کے لیے "مدد" کہیں۔',
      noKey: 'اس سرور پر آن لائن AI سیٹ نہیں ہے۔ آف لائن کمانڈز کام کر رہی ہیں۔', failed: 'آن لائن AI نے جواب نہیں دیا۔ دوبارہ کوشش کریں۔',
      noMic: 'اس براؤزر میں آواز پہچاننے کی سہولت نہیں۔ براہ کرم لکھیں۔',
      noMicLang: 'یہ براؤزر اس زبان میں آواز نہیں پہچان سکتا۔ براہ کرم لکھیں۔', micFailed: 'آواز سمجھ نہیں آئی۔ مائیک کی اجازت اور کنکشن دیکھیں، یا لکھیں۔',
      noVoice: 'اس ڈیوائس میں اس زبان کی آواز نہیں، اس لیے جواب صرف تحریر میں ہے۔', storeFailed: 'یہ ڈیوائس اسے محفوظ نہ کر سکی۔ جگہ بھری یا بند ہو سکتی ہے۔'
    }
  },
  as: basic('Assamese', 'অসমীয়া', 'as-IN', BENGALI, ['কওক', 'ৰখাওক', 'পঠিয়াওক', 'বাৰ্তা লিখক', 'ভাবি আছোঁ…', 'ছেটিংছ', 'টোকা', 'স্মৃতি', 'ৰিমাইণ্ডাৰ']),
  bn: basic('Bengali', 'বাংলা', 'bn-IN', BENGALI, ['বলুন', 'থামান', 'পাঠান', 'বার্তা লিখুন', 'ভাবছি…', 'সেটিংস', 'নোট', 'স্মৃতি', 'রিমাইন্ডার']),
  gu: basic('Gujarati', 'ગુજરાતી', 'gu-IN', /[\u0A80-\u0AFF]/, ['બોલો', 'રોકો', 'મોકલો', 'સંદેશ લખો', 'વિચારું છું…', 'સેટિંગ્સ', 'નોંધ', 'યાદો', 'રિમાઇન્ડર']),
  kn: basic('Kannada', 'ಕನ್ನಡ', 'kn-IN', /[\u0C80-\u0CFF]/, ['ಮಾತನಾಡಿ', 'ನಿಲ್ಲಿಸಿ', 'ಕಳುಹಿಸಿ', 'ಸಂದೇಶ ಬರೆಯಿರಿ', 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ…', 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು', 'ಟಿಪ್ಪಣಿಗಳು', 'ನೆನಪುಗಳು', 'ಜ್ಞಾಪನೆಗಳು']),
  ml: basic('Malayalam', 'മലയാളം', 'ml-IN', /[\u0D00-\u0D7F]/, ['സംസാരിക്കൂ', 'നിർത്തൂ', 'അയയ്ക്കൂ', 'സന്ദേശം എഴുതൂ', 'ആലോചിക്കുന്നു…', 'ക്രമീകരണങ്ങൾ', 'കുറിപ്പുകൾ', 'ഓർമ്മകൾ', 'ഓർമ്മപ്പെടുത്തലുകൾ']),
  mr: basic('Marathi', 'मराठी', 'mr-IN', DEVANAGARI, ['बोला', 'थांबा', 'पाठवा', 'संदेश लिहा', 'विचार करत आहे…', 'सेटिंग्ज', 'नोंदी', 'आठवणी', 'रिमाइंडर']),
  ne: basic('Nepali', 'नेपाली', 'ne-NP', DEVANAGARI, ['बोल्नुहोस्', 'रोक्नुहोस्', 'पठाउनुहोस्', 'सन्देश लेख्नुहोस्', 'सोच्दै छु…', 'सेटिङ', 'नोट', 'सम्झना', 'रिमाइन्डर']),
  or: basic('Odia', 'ଓଡ଼ିଆ', 'or-IN', /[\u0B00-\u0B7F]/, ['କୁହନ୍ତୁ', 'ବନ୍ଦ କରନ୍ତୁ', 'ପଠାନ୍ତୁ', 'ବାର୍ତ୍ତା ଲେଖନ୍ତୁ', 'ଭାବୁଛି…', 'ସେଟିଂସ', 'ଟିପ୍ପଣୀ', 'ସ୍ମୃତି', 'ରିମାଇଣ୍ଡର']),
  pa: basic('Punjabi', 'ਪੰਜਾਬੀ', 'pa-Guru-IN', /[\u0A00-\u0A7F]/, ['ਬੋਲੋ', 'ਰੋਕੋ', 'ਭੇਜੋ', 'ਸੁਨੇਹਾ ਲਿਖੋ', 'ਸੋਚ ਰਿਹਾ ਹਾਂ…', 'ਸੈਟਿੰਗਾਂ', 'ਨੋਟ', 'ਯਾਦਾਂ', 'ਰੀਮਾਈਂਡਰ']),
  ta: basic('Tamil', 'தமிழ்', 'ta-IN', /[\u0B80-\u0BFF]/, ['பேசு', 'நிறுத்து', 'அனுப்பு', 'செய்தியை எழுதுங்கள்', 'யோசிக்கிறேன்…', 'அமைப்புகள்', 'குறிப்புகள்', 'நினைவுகள்', 'நினைவூட்டல்கள்']),
  te: basic('Telugu', 'తెలుగు', 'te-IN', /[\u0C00-\u0C7F]/, ['మాట్లాడండి', 'ఆపండి', 'పంపండి', 'సందేశం రాయండి', 'ఆలోచిస్తున్నాను…', 'సెట్టింగ్‌లు', 'నోట్స్', 'జ్ఞాపకాలు', 'రిమైండర్లు']),
  brx: basic('Bodo', 'बड़ो', 'brx-IN', DEVANAGARI),
  doi: basic('Dogri', 'डोगरी', 'doi-IN', DEVANAGARI),
  kok: basic('Konkani', 'कोंकणी', 'kok-IN', DEVANAGARI),
  mai: basic('Maithili', 'मैथिली', 'mai-IN', DEVANAGARI),
  sa: basic('Sanskrit', 'संस्कृतम्', 'sa-IN', DEVANAGARI),
  ks: basic('Kashmiri', 'کٲشُر', 'ks-IN', ARABIC),
  sd: basic('Sindhi', 'سنڌي', 'sd-IN', ARABIC),
  mni: basic('Manipuri (Meitei)', 'ꯃꯩꯇꯩꯂꯣꯟ', 'mni-IN', /[\uABC0-\uABFF\u0980-\u09FF]/),
  sat: basic('Santali', 'ᱥᱟᱱᱛᱟᱲᱤ', 'sat-IN', /[\u1C50-\u1C7F]/),
  grt: basic('Garo', "A'chik", 'grt-IN', LATIN),
  kha: basic('Khasi', 'Khasi', 'kha-IN', LATIN),
  lus: basic('Mizo', 'Mizo ṭawng', 'lus-IN', LATIN),
  nag: basic('Nagamese', 'Nagamese', 'nag-IN', LATIN),
  trp: basic('Kokborok', 'Kokborok', 'trp-IN', LATIN)
};

/** Hindi, Urdu and Arabic digits become 0-9; spaces and closing punctuation are tidied. */
function normalise(input) {
  return String(input)
    .replace(/[\u0966-\u096F]/g, (d) => d.charCodeAt(0) - 0x0966)
    .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x06F0)
    .replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x0660)
    .replace(/\s+/g, ' ').trim().replace(/[.?!۔؟।]+$/, '').trim();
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
      if (unit) command.minutes = (/^\d/.test(n) ? Number(n) : 1) * (/^(h|g|گ|घ)/i.test(unit) ? 60 : 1);
      return command;
    }
  }
  return null;
}

/** Which language's voice should read this: the one with most letters in it, or the chosen one when they share a script. */
function languageOf(text, fallback) {
  let best = fallback, most = 0;
  for (const code of [fallback, ...Object.keys(LANGUAGES)]) {
    const { script } = LANGUAGES[code];
    const count = (String(text).match(new RegExp(script.source, 'g')) || []).length;
    if (count > most) { best = code; most = count; }
  }
  return best;
}

if (typeof module !== 'undefined') module.exports = { LANGUAGES, parseCommand, languageOf };

'use strict';

/**
 * Which saved answer a student's email is asking for, without AI.
 *
 * TF-IDF cosine similarity between the email and each answer's example
 * questions, after folding together the ways students write the same thing:
 * "emp id", "empid" and "employee no." are one token; greetings, "sir",
 * "please" and Hinglish fillers carry nothing; plurals and tenses collapse.
 * Every sentence is scored on its own as well as the whole email, so one
 * clear question inside a long story still matches.
 *
 * An answer is used only when it scores above the threshold. Anything less
 * goes to a person: a wrong answer about fees or certificates is worse than
 * "our team will reply". Money disputes, harassment, legal threats and
 * anything about self-harm always go to a person, whatever they match.
 */

// The words students misspell most, put right before anything else reads the
// email: "is this stiphned intership" is the stipend question, and a misspelt
// "stipened not received" is still a payment dispute for a person.
const MISSPELT = [
    [/\b(?:stiphned|stiphend|stipened|stipned|stipand|stipent|stifend|stypend|stipen|stipendd)\b/gi, 'stipend'],
    [/\b(?:intership|internshp|intenship|internhip|intrnship|intrenship)\b/gi, 'internship']
];
const respell = (text) => MISSPELT.reduce((s, [re, to]) => s.replace(re, to), String(text || ''));

// Folded to one token before splitting. Specific phrases first.
const PHRASES = [
    // "what is the work" asks about the job; "how does the stipend work" does not.
    [/\bwhat(?: is|s) (?:the|my) work\b/g, ' whatwork '],
    // "consider me and send it" is politeness; "consider me for the internship" is not.
    [/\bconsider (?:me|my request) and\b/g, ' '],
    // A greeting must not match an example that happens to open with one.
    [/\bgood (?:morning|afternoon|evening|day)\b/g, ' '],
    // "My name is … and I have no Employee ID": the name must not outweigh the question.
    // Not "my name is missing and …", which is the question.
    [/\b(?:my name is|myself)(?: (?!(?:and|not|no|in|on|there|still|also|missing|absent|wrong\w*|incorrect\w*|mis\w+|show\w*|appear\w*|list\w*|spel\w+|print\w*|written|updat\w*|chang\w*|add\w*|remov\w*|different)\b)[\p{L}\p{M}.'’-]+){1,4}?\s*(?:,|(?=[.\n]|$)|\band\b(?= (?:i|my)\b))/gu, ' '],
    // Letter-writing filler that would otherwise outweigh the one word that matters.
    // Only where a line opens with it: "I got no message about the interview" is the question.
    [/^\s*(?:message|e-?mail|mail) (?:regarding|about)\b/gm, ' '],
    [/\bnon[\s-]?receipt of\b/g, ' not received '],
    [/\bfeel free to (?:contact|reach|call|message) (?:me|us)\b/g, ' '],
    [/\b(?:employee|emp)\s*e-?mail\s*id\b/g, ' employeeid '],
    [/\b(?:employee|emp|intern(?:ship)?|ten)\s*(?:id|i\.d\.?|no\.?|number|code)\b|\bemp-?id\b/g, ' employeeid '],
    [/\b(?:offer|joining|appointment)\s*letters?\b/g, ' offerletter '],
    [/\bletters? of recommendation\b|\brecommendation letters?\b|\blor\b/g, ' lor '],
    // Both tokens, so "internship certificate" still meets a plain "certificate".
    [/\bletters? of completion\b|\bcompletion (?:letter|certificate)s?\b|\binternship certificates?\b|\bloc\b/g, ' completioncertificate certificate '],
    [/\bcertificates?\b|\bcerti\b|\bcert\b/g, ' certificate '],
    [/\b(?:forgot|forget|forgotten|reset|recover|lost)\s+(?:my\s+|the\s+)?(?:password|pass|pwd)\b|\bpassword\s+(?:bhool|bhul)\b/g, ' passwordreset '],
    [/\b(?:log\s?-?in|sign\s?-?in|signin)\b/g, ' login '],
    // Asking to be paid is asking about a stipend, not about paying a fee.
    [/\bis (?:this|it|the) (?:internship )?(?:a )?(?:un)?paid\b|\bpaid or unpaid\b|\b(?:will|do|does|would|can) (?:i|we|interns?|you) (?:get|be) paid\b/g, ' stipend '],
    // Kept apart: "what is the fee" and "how do I pay" want different answers.
    [/\b(?:fees?|charges?|paisa|paise|amount|cost|price|pricing)\b/g, ' fee '],
    [/\b(?:pay|paid|paying|payments?|upi|utr)\b/g, ' pay '],
    [/\b(?:attendance|attendence|attendnce|atendance|attandance)\b/g, ' attendance '],
    [/\bwhats\s?app\b|\bwhatapp\b|\bwatt?sapp\b|\bwa\s+group\b/g, ' whatsapp '],
    [/\bmark\s?sheets?\b|\bmarks?\s?cards?\b/g, ' marksheet '],
    [/\baddress\s+proofs?\b|\baadh?aa?r\b|\bid\s+proof\b/g, ' addressproof '],
    [/\bdocs?\b|\bdocuments?\b/g, ' document '],
    [/\btasks?\b|\bassignments?\b/g, ' task '],
    [/\bco-?ordinators?\b/g, ' coordinator '],
    [/\bstipend\b|\bsalary\b/g, ' stipend '],
    [/\bfree of (?:cost|charge)\b|\bwithout (?:any )?fee\b/g, ' free '],
    // Hinglish: the words that carry the question, in English.
    [/\bkab\b/g, ' when '], [/\b(?:kaise|kese|kaisa)\b/g, ' how '],
    [/\b(?:milega|milegi|milta|milti|mila|mili)\b/g, ' get ']
];

const STOP = new Set((
    'a an the and or but if so to of in on at for from by with about as into than then also just only very ' +
    'is am are was were be been being do does did done have has had having can could would should will shall may might must ' +
    'i me my mine we us our you your he she him her it its they them their this that these those there here ' +
    'what when how why where which who whom whose whether any some all each every no not yes ok okay ' +
    'get got getting want wanted need needed know tell let help like please pls plz kindly ' +
    'sir mam maam ma madam hello hallo hi hii hey hiw dear team regards thanks thank thankyou ' +
    'after before still already now today yet again really actually completely successfully currently ' +
    'respected anyone able look regarding request requesting query matter concern ' +
    'come coming came give given provide provided send sent share shared sharing ' +
    'write writing inform informing earliest convenience grateful further detail details require required ' +
    'feel forward looking response consideration assistance guidance ' +
    'inquire inquiring enquire enquiring appreciate assist receive received receiving ' +
    "didn doesn don haven hasn isn wasn won aren weren couldn wouldn " +
    // "havent recieved": no apostrophe, and "receive" as it is often misspelt.
    'didnt havent hasnt recieve recieved recieving ' +
    'hai hain ka ki ke ko se me mein mai main hu hoon ho raha rahi rahe kar karo karna kya ye yeh wo woh bhi aur toh ji na ab abhi ' +
    'not nahi'
).split(/\s+/));

/*
 * Always a person, whatever matches. The first line is what needs a human
 * because of what it is. The rest is where the portal itself is inconsistent
 * today (HANDOVER §17.2), so any fixed answer would be wrong for someone:
 * the Letter of Recommendation, fines, name corrections, changing domain or
 * plan, and end dates.
 *
 * Stipend was here too, until the team's stipend and attendance notice of
 * December 2026 settled it. Its saved answer is written from that notice.
 * A stipend that was due and has not arrived is still a person's: that is a
 * payment dispute, not a question about the rules, and the matcher cannot
 * tell the two apart because "not" and "nahi" carry no weight there.
 *
 * The course certificates (Expert, Nano Degree, Fellowship) were on this list
 * while their Download was a 404 and two tiers said "Payment coming soon".
 * They have one price setting and one checkout now, so they have an answer.
 */
const SENSITIVE = new RegExp('\\b(?:' + [
    'refunds?|money back|charge-?back|cheat(?:ed|ing)?|scam|fraud|fake|police|legal|lawyer|advocate|court|consumer forum',
    'harass(?:ed|ment|ing)?|abus(?:e|ed|ive)|threat(?:en|ened|ening)?|suicid(?:e|al)|kill myself|self[- ]harm|sexual(?:ly)?',
    'delete my (?:data|account)|remove my (?:data|account)|complaint against|misbehav(?:e|ed|iour|ior)',
    'lor|letters? of recommendation|recommendation letters?',
    // Not a bare "fine": "it was working fine" is not about money.
    'fines|fine amount|(?:pay|paid|paying) (?:the |a |my )?fine|(?:attendance|lor|loc) fine|penalt(?:y|ies)',
    'wrong name|name (?:is )?wrong|name correction|correct(?:ion)? (?:in |of )?my name|spelling (?:mistake|error)|misspelt|misspelled',
    'change (?:my |the )?(?:domain|plan|tenure)|switch (?:my |the )?(?:domain|plan)',
    // The same request in other words: dropping one of two domains, or being put in one they did not pick.
    'remove (?:my |me from (?:the |my )?)[a-z /&-]{0,30}domain|domain assignment' +
        '|assigned (?:to |in )?(?:two|2|both|multiple|another|other) domains?' +
        '|(?:only|exclusively) in (?:the |my )?[a-z /&-]{0,30}domain',
    'end date|extend (?:my )?internship|internship extension',
    "(?:not|never|(?:didn|haven|hasn)['’]?t|yet to)\\b[^.?!\\n]{0,20}\\b(?:rec(?:ei|ie)v\\w*|get|got|credit\\w*|paid)\\b[^.?!\\n]{0,25}\\bstipend" +
        '|stipend\\b[^.?!\\n]{0,25}\\b(?:not|never|nahi|nhi|yet to)\\b[^.?!\\n]{0,15}\\b(?:rec(?:ei|ie)v\\w*|credit\\w*|paid|mil[ae]|aay[ai]|arrived|came)' +
        '|stipend (?:is |has been |still |payment )*(?:pending|delayed|late|on hold)|where is my stipend'
].join('|') + ')\\b', 'i');

function stem(t) {
    if (t.length > 5 && t.endsWith('ing')) t = t.slice(0, -3);
    else if (t.length > 4 && t.endsWith('ed')) t = t.slice(0, -2);
    else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) t = t.slice(0, -1);
    if (t.length > 3 && t.endsWith('e')) t = t.slice(0, -1);
    return t;
}

function tokens(text) {
    let s = ' ' + respell(text).toLowerCase() + ' ';
    for (const [re, to] of PHRASES) s = s.replace(re, to);
    return s.split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t)).map(stem);
}

function vector(toks, idf) {
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    const v = new Map();
    let norm = 0;
    for (const [t, n] of tf) {
        const w = (1 + Math.log(n)) * (idf.get(t) || idf.unknown);
        v.set(t, w);
        norm += w * w;
    }
    return { v, norm: Math.sqrt(norm) };
}

function cosine(a, b) {
    if (!a.norm || !b.norm) return 0;
    let dot = 0;
    for (const [t, w] of a.v) {
        const o = b.v.get(t);
        if (o) dot += w * o;
    }
    return dot / (a.norm * b.norm);
}

/**
 * @param {string} text   subject and body of the email, quoted replies already removed
 * @param {Array<{question:string, examples?:string[]}>} entries  the active answers
 * @returns {{answers: Array<{entry:object, score:number}>, sensitive: boolean, best: number}}
 */
function match(text, entries, { threshold = Number(process.env.SUPPORT_MATCH_THRESHOLD) || 0.5 } = {}) {
    const sensitive = SENSITIVE.test(respell(text));
    const docs = [];
    entries.forEach((entry, i) => {
        for (const example of [entry.question].concat(entry.examples || [])) {
            const toks = tokens(example);
            if (toks.length) docs.push({ i, toks });
        }
    });

    const df = new Map();
    for (const d of docs) for (const t of new Set(d.toks)) df.set(t, (df.get(t) || 0) + 1);
    const idf = new Map();
    for (const [t, n] of df) idf.set(t, Math.log((docs.length + 1) / (n + 1)) + 1);
    idf.unknown = Math.log(docs.length + 1) + 1;
    for (const d of docs) d.vec = vector(d.toks, idf);

    // The whole email, and each sentence of it on its own.
    const pieces = [String(text || '')].concat(String(text || '').split(/[.?!\n]+/));
    const scores = new Array(entries.length).fill(0);
    const whole = new Array(entries.length).fill(0);
    pieces.forEach((piece, p) => {
        const toks = tokens(piece);
        if (!toks.length) return;
        const q = vector(toks, idf);
        for (const d of docs) {
            const c = cosine(q, d.vec);
            scores[d.i] = Math.max(scores[d.i], c);
            if (p === 0) whole[d.i] = Math.max(whole[d.i], c);
        }
    });

    const ranked = scores.map((score, i) => ({ entry: entries[i], score, whole: whole[i] }))
        .filter((r) => r.score >= threshold)
        // Two exact matches differ only by rounding: the one that fits the whole
        // email goes first, not whichever rounded up.
        .sort((a, b) => (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : b.whole - a.whole));
    // A second answer only when it is nearly as strong as the first: two
    // questions in one email, not a weak echo of the first.
    // The whole email is one saved phrasing, word for word: a second answer would only share
    // some of its words ("filled the form" is also in the offer letter's phrasings).
    const exact = ranked.length > 0 && ranked[0].whole > 1 - 1e-9;
    const answers = ranked.slice(0, exact ? 1 : 2).filter((r, k) => k === 0 || r.score >= ranked[0].score - 0.25)
        .map(({ entry, score }) => ({ entry, score }));
    return { answers, sensitive, best: ranked.length ? ranked[0].score : Math.max(0, ...scores) };
}

module.exports = { match, tokens };

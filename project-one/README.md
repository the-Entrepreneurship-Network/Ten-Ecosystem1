# Project One

A voice-first personal companion. This folder holds the Stage 1 assessment and a
small Stage 2 web demo. It is separate from the internship portal: nothing in
the portal loads it, and the deploy does not start it.

## Run it

Needs Node.js 18 or later. There is nothing to install.

```bash
cd project-one
node server.js          # http://localhost:4100
```

Notes, reminders, memory and commands work without a key. For AI answers, copy
`.env.example` to `.env`, add a Gemini or Anthropic key, and run (Node 20.6+):

```bash
node --env-file=.env server.js
```

Tests run with the rest of the repository: `npx jest project-one`.

The microphone and offline mode need `localhost` or HTTPS, so trying it on a
phone needs HTTPS hosting. The server has **no sign-in or rate limit**. Add both
before hosting it publicly, or strangers can spend the AI key.

**Cost:** no new infrastructure. AI answers are billed by the provider for each
use; there is no spending cap in this code. A spoken question can use three
requests: writing it down, answering it and reading the answer aloud. Gemini's
free tier allowed only 10 spoken replies a day when this was written.

**Best browser: Microsoft Edge.** It has free natural voices for Bengali,
Gujarati, Hindi, Kannada, Malayalam, Marathi, Nepali, Tamil, Telugu and Urdu,
and the app uses them first. Elsewhere it uses the online voice.

## What the demo does

| Brief | In this demo | Not yet |
|---|---|---|
| Voice | Tap to talk in any language the AI hears, spoken replies, tap to interrupt, typing | Wake word, interrupting by voice |
| Memory | Saved only after a yes; view, edit, export, delete | Learning routines by itself |
| Everyday help | Notes, timed reminders, online questions | Calendar, documents, web search |
| Permissions | Asks before saving memory, deleting, using the microphone or sending to the AI; activity log | Connected apps |
| Languages | 28 in the menu, at three levels (see Languages below); the spoken language is detected online | Detecting it offline |
| Calling, device sync | – | Later stages |

# Stage 1 assessment

## Architecture

```
Phone or computer browser                     server.js            AI provider
  app.js        voice, screen, saved data       checks the request   Gemini or
  languages.js  offline commands, languages --> adds the key     --> Anthropic
  sw.js         offline copy of the app         stores nothing
```

A sentence is first matched against the offline commands. Only when none match,
and the user has allowed it, does it go to the AI. The AI can only return text:
it cannot run commands, so a misleading answer cannot change saved data.

## Offline and online

| Function | Offline | Online |
|---|---|---|
| Open the app | After one online visit | Yes |
| Notes, memory, typed commands | Yes | Yes |
| Reminders | While the app is open | While the app is open |
| Speech to text | Depends on browser and language; assume no | Yes, with a Gemini key; otherwise where the browser supports it |
| Spoken replies | If the device has a voice installed | Also from the online voice, with a Gemini key |
| Open questions | No, and the app says so | Yes, with a key and permission |

Nothing is queued, because nothing is synchronised yet.

## Android and iOS

To be confirmed on real devices before any compatibility promise.

| Need | Web app | Android app | iOS app |
|---|---|---|---|
| Speech recognition | Varies by browser | System or bundled model | System or bundled model |
| Reliable reminders | No | Yes, with alarm and notification permissions | Yes, local notifications |
| Custom wake word in the background | No | Restricted; battery cost | Not generally available to apps |
| Start a call | Opens the dialler | Dialler, or direct with permission | Dialler, the user confirms |
| Call screening | No | Through the system's screening role | Limited to caller ID and blocking |
| Recording calls | No | Restricted | No public API |

Recommendation: test the idea with the web app, then build native apps for
reminders, offline speech and calling help. Choose minimum OS versions after
testing with the pilot's actual phones.

## Privacy and threats

| Risk | Now | Before a public launch |
|---|---|---|
| Someone opens the unlocked device | Data is **not encrypted** by the app | Encrypted storage, app lock |
| Conversation sent without consent | Off until allowed; sharing memory is a separate switch | Provider data-retention agreement |
| Recordings, and replies read aloud, go to the AI provider or the browser's maker | The user is asked before first use | On-device speech where available |
| AI key stolen | Stays on the server, never in errors | Secret manager, rotation |
| Strangers use the server | Listens on this computer only | Sign-in, rate limits, spending cap |
| Harmful text in an AI reply | Shown as text, never as HTML; cannot act | Confirmation for each connected action |
| Saved text misleads the AI | Passed as information, not instructions | Testing against injection |
| User wants to leave | Export and delete everything on the device | The same for any server copy |

The activity log is kept on the device and can be deleted with everything else,
so it informs the user; it is not tamper-proof.

## Languages

| Level | Meaning | Languages |
|---|---|---|
| A | Screens, offline commands and voice checked by native speakers | None yet |
| B | Screens and offline commands written; voice depends on the device | English, Hindi, Urdu |
| C | Main buttons translated; online chat and voice | Assamese, Bengali, Gujarati, Kannada, Malayalam, Marathi, Nepali, Odia, Punjabi, Tamil, Telugu |
| D | In the menu, with English screens; online chat and voice quality is unproven | Bodo, Dogri, Garo, Kashmiri, Khasi, Kokborok, Konkani, Maithili, Manipuri, Mizo, Nagamese, Sanskrit, Santali, Sindhi |

These are India's 22 scheduled languages, English, and five more spoken in the
north-eastern states. Offline commands can be typed in English, Hindi or Urdu
whichever language is chosen. All translations were machine-written.

1. Native speakers review every translation, starting with Hindi and Urdu.
2. Finish the screens and commands of the languages pilot users choose, in `app/languages.js`.
3. Measure recognition by accent and dialect, and publish the results.
4. Work with speakers of languages that have little digital data.

## Next

1. Interview 10 to 15 likely users, and try the demo with them.
2. Decide on hosting, sign-in and a spending cap.
3. Build the Android and iOS apps around what the pilot shows.

# Changelog

## 0.10.0 - 2026-12-10

- **Lecture timetable and attendance**: each course can list its lecture days and times. Lectures that already took place ask "היית בהרצאה?" on the home screen and in the course (`unmarkedLectures`, new `attendance` list). "פספסתי" adds a make-up task due by the next lecture (`markAttendance`); correcting to "הייתי" removes an unfinished one. The course shows attended / marked / to make up. Lectures also appear in the plan's day view.
- **Weekly tasks**: a task can repeat every week; completing it adds next week's copy once (`toggleTask`).
- **Grades and target**: credits and final grade per course, weighted average, and the average the remaining courses need for a chosen target (`gradeSummary`).
- **Daily summary at a chosen time**: `settings.reminderTime`. The Android app schedules it at that exact time; on the web the server sends it within that hour. `/api/cron/reminders` now sends each device at most one summary a day in its owner's hour (new `sf_push.sent_day`), so it is safe to call hourly - `.github/workflows/reminders.yml` does that. The summary now includes today's lectures and lectures to make up.
- Editing a course no longer drops its Moodle link.
- More screen: connection buttons no longer squeeze to one letter per line.

## 0.9.0 - 2026-11-30

- **Learning experience**: points and 8 levels from real study actions, 7 achievements with how-to-earn text (`level`, `achievements` in `model.mjs`, new `games` list in schema v3). Per-course path of lessons (done / current / next / later) ending in a course challenge. Quick challenge: 10 multiple-choice questions from the question bank, glossary and summary definitions, 10 points per answer with a streak bonus; bank questions also record a review. Practice games: flip cards and match pairs. Concept map per lesson: cards and their terms colored by mastery, with the same map as an accessible list (the drawing is hidden from screen readers). Focus mode: big timer, ambient rain or noise generated on the device (`fx.mjs`, no audio files), screen kept awake, tab bar hidden.
- **New Lumi**: rounded robot with a graduation cap and light-blue ears, 10 faces (happy, cheer, think, encourage, wow, proud, star, wink, focus, sleepy) chosen by what is happening. Short sounds and vibration on answers, behind a new "sounds and vibration" setting; animations respect reduced motion. New app icons (web and Android).
- Welcome screen on first run (no courses yet): no user name or password needed; what works with no connection; the two optional connections (Lumi access code or a personal Groq key, Google backup for allowed accounts) with buttons that open the right place in "More". The download page has the same "What you need to start" section.
- Smart Lumi for everyone, automatically: any signed-in account gets Lumi, cloud transcription and image reading with no code, inside a shared daily allowance (per account: 100 Lumi requests, 3 hours of audio, 50 images; all other accounts together: 300 requests, 4 hours of audio, 150 images; each set by an env variable). Usage is counted in a new `sf_usage` table. The owner's accounts (`STUDYFLOW_ALLOWED_EMAILS`) and access-code holders have no daily limit, so the owner's share of the free allowance is never used up by others. Over the limit the app answers on the device and suggests on-device transcription.
- Smart Lumi is built into allowed accounts: a signed-in email listed in `STUDYFLOW_ALLOWED_EMAILS` gets Lumi, cloud transcription and image reading on every phone with no access code (the session is checked on the server; forged sessions and other accounts still need the code).
- Lumi feels like one product: no AI provider names anywhere in the app or on the download page (chat bubbles, recording modes, image reading, settings, errors). The "own Groq key" setup was removed from the UI; Lumi is connected with an access code only (keys already saved on a device keep working). The privacy page still names the services data is sent to.
- Moodle: a quick "Ben-Gurion University" button fills https://moodle.bgu.ac.il/moodle, and a host-only address now also tries the usual /moodle folder (token and sync). Not yet verified against BGU's live site.
- Sign-in with Google is required (students change phones; the private cloud copy follows the account). Until signed in, every route shows the sign-in screen with Google's standard light "Continue with Google" button, no tab bar, and a note when offline; once signed in the app keeps working offline. The More screen uses the same button. Download and privacy pages updated.
- Google backup is open to everyone, like TAB: any verified Google account signs in and gets its own private cloud copy, no allow list to maintain. New accounts stop at `STUDYFLOW_MAX_USERS` (default 200) with a clear message; `STUDYFLOW_ONLY_ALLOWED=1` brings the allow list back.
- Large-text fixes: game tiles, the learning row and recording choices wrap at 40px text on a 320px screen (choice fieldsets and radio labels can shrink); covered by a new reflow and light-theme axe test for all learning screens.
- **Transcription without internet**: a third recording mode runs the Hebrew Ozen-v1 model (Apache-2.0, ~165 MB, downloaded once on request and kept in the browser cache) with transformers.js 4.3.2 and ONNX Runtime Web in a worker (`ondevice.mjs`, `ondevice-worker.mjs`, files self-hosted in `vendor/ondevice/` and inside the APK). Audio never leaves the device; 30-second windows with a 1-second overlap, silent windows skipped. transformers.js would append Whisper's no-timestamps token (id 8191), which is an ordinary word piece in Ozen's own vocabulary, so it is turned off; stuck repetitions are cut. Checked in a browser on real Hebrew speech: accurate, about 1.5-2 s per window with WebGPU, about 15 s with WASM only. CSP allows `wasm-unsafe-eval` and `blob:` scripts (the runtime factory is loaded from a same-origin blob) and model downloads from Hugging Face only.

## 0.8.0 - 2026-11-29

- **Full Android app** (`native/`, Capacitor 8) replaces the web wrapper: the app's own files are inside the APK, so it opens and works offline (local Lumi, reading, practice, planning) and does not need Chrome. `native.mjs` adapts the web code inside the app: API calls go to the live server (CORS allowed only for the app origin), downloads are saved and shared, read-aloud uses the device's text-to-speech, voice commands and dictation use the device recognizer, Google sign-in runs in the system browser and returns via `studyflow://oauth`, and morning reminders are local notifications built from the same daily digest the server uses (`dailyDigest` now in `model.mjs`). Same package name and signing key, so it installs over the first APK.

## 0.7.1 - 2026-11-29

- **Android APK** (`android/`, `.github/workflows/android.yml`): a Trusted Web Activity that opens the live app full screen in Chrome, so Google sign-in, microphone, notifications (delegation service) and storage behave as on the web. Built by GitHub Actions on every change under `android/`, signed with a key kept only in the Actions cache, published at `releases/download/android/StudyFlow.apk`; the key's fingerprint is added to `/.well-known/assetlinks.json` automatically.
- Walkthrough fixes: explicit screen-reader names for short buttons, Hebrew file pickers, recording in the empty-course guide.

## 0.7.0 - 2026-11-29

- **Lecture recording and transcription** (`recorder.mjs`, `api/media.js`): a consent checkbox is required; the microphone is recorded in independent 4-minute segments at 32 kbps, each sent to Groq Whisper (`whisper-large-v3`, Hebrew, course name as context) while recording continues, then dropped from memory. Live transcript, failed segments can be retried, screen kept awake (Wake Lock), interruption detected (call, background, lock). Saved as a lesson of kind `lecture`, one card per 8 minutes.
- **Text recognition (OCR)**: photos or several images per summary, and scanned PDFs (pages rendered with pdf.js, up to 30). Gemini vision first, Groq Llama 4 Scout vision as fallback; headings, lists, formulas as plain text and a one-line chart description. Failed pages are marked in the text.
- Fix: editing an imported or lecture note no longer resets its kind.

## 0.6.1 - 2026-11-28

- **Local Lumi** (`local.mjs`): on-device help with no AI and no network, from the user's own text only. Chat answers by quoting the best matching cards with source links; questions from definitions ("X: Y", "X הוא Y") and bold terms; teach-Lumi check by key-word coverage (states that it cannot detect errors); slides from the summary structure.
- Used automatically when Lumi AI is not connected, or when the provider fails. Short requests (chat, teach, questions) give up after 35 s on the server and 45 s in the app, instead of about two minutes.

## 0.6.0 - 2026-11-28

- **Automatic planning before exams** (spec area 8): proposes study sessions from the material that is left (about 2 minutes per unread card and per question not yet answered correctly), spread evenly over the days before each exam, within the daily goal and around manual items, with a final review the day before. Shown for approval first; replanning replaces only open automatic sessions. Reports a shortfall instead of overbooking. Optional "no study on Shabbat".
- **Exam readiness** per course (area 9): coverage, questions practiced, last-answer correct, estimated work left and minutes planned before the exam. Recorded data only, explicitly not a grade forecast.
- **Teach Lumi** (area 5): explain a lesson topic in your own words (typed or dictated); Lumi returns what was covered, what is missing, what contradicts the summary and a follow-up question, grounded only in that card.
- **PDF import** (text layer) from a file or from Google Drive, via vendored pdf.js 4.10 (Apache-2.0), loaded only when importing. Larger lines become card headings; RTL lines are reordered and mirrored brackets fixed. Scanned PDFs are reported, not guessed.
- Tab bar: drag a finger along it and the pill follows (HomeOn style).
- Fix: editing a task kept losing its Moodle/Calendar link (`ext`).

## 0.5.2 - 2026-11-08

- **Send to NotebookLM**: a lesson is saved as a Google Doc in a "StudyFlow" Drive folder (scope `drive.file`: only files the app creates); sending again updates the same doc, so NotebookLM can re-sync it. NotebookLM has no public API, so it is added there as a Drive source.
- **Free AI fallbacks**: Lumi tries providers in order Gemini -> Groq -> OpenRouter -> Claude (whichever keys exist). Groq and OpenRouter use their OpenAI-compatible endpoints (`GROQ_API_KEY` default model `openai/gpt-oss-120b`, `OPENROUTER_API_KEY` default `meta-llama/llama-3.3-70b-instruct:free`). Each answer shows which provider replied.

## 0.5.1 - 2026-11-08

- Lumi writes an organized **study summary** from any lesson (e.g. imported lecturer slides), saved as a new lesson.
- A visible **"יצירה וייצוא מהשיעור"** panel under every lesson tab: Lumi summary / presentation / podcast, PowerPoint, print / PDF. Clearer empty state in courses.
- "התקנה כאפליקציה" section: install button on Android/desktop Chrome, instructions for iPhone.
- Android-ready PWA: PNG and maskable icons, shortcuts (plan, Lumi, practice), categories.

## 0.5.0 - 2026-11-08

- **Sign in with Google and cloud sync** between devices: OAuth redirect flow without third-party scripts; the server verifies the Google ID token (audience, issuer, expiry, verified email, nonce) and an allow list (`STUDYFLOW_ALLOWED_EMAILS`), then issues a signed 120-day session. Data is stored per user in Neon Postgres (`DATABASE_URL` from the Vercel integration) with version compare-and-set; conflicts ask which copy to keep and keep the other as a local backup.
- **Google Drive import** (read-only): Google Docs (as Markdown), Google Slides and PowerPoint (slides and speaker notes), text and Markdown files become lessons after review.
- **Google Calendar sync** (one-way): deadlines, exams and study days upserted into the primary calendar with an evening-before reminder; events of completed tasks are removed. Only events created by StudyFlow are touched.
- **Morning reminders** via Web Push: daily Vercel Cron at 05:00 UTC (07:00 Israel winter time) sends a digest only when there is something due; test notification button; dead subscriptions removed. VAPID keys and session keys are derived from the database secret, so no extra secret was created by hand.
- CSP allows `connect-src https://www.googleapis.com` for Drive/Calendar calls.

## 0.4.0 - 2026-11-08

- **Moodle for any institution** (`api/moodle.js`): sign in with site URL + username/password (exchanged once for a mobile-service token; the password is never stored) or paste a token for SSO sites. Choose which courses and deadlines to import; re-sync updates changed dates without duplicates. SSRF guarded (https, public addresses only, no redirects, limits).
- **PowerPoint import**: lecturer `.pptx` files become lessons - one card per slide, bullet levels, tables and speaker notes (linked via slide relationships). Runs in the browser, no third-party code.
- **PowerPoint export** of any lesson (vendored pptxgenjs 3.12, MIT, loaded only on demand; RTL text) and **print / PDF** view with one page per card.
- **Lumi creates a presentation** (structured slides JSON) and **a podcast script** from a summary; both are saved as new lessons, never overwriting the source.
- **Voice commands** in the lesson player (Hebrew Web Speech recognition where the browser supports it): next, previous, read, stop, faster, slower, mark read, finish.
- Notes record their kind (summary, slides, podcast, import); courses/tasks keep an external id for re-sync.

## 0.3.2 - 2026-11-08

- Gemini default model `gemini-3.8-flash` (2.5-flash is retired for new users), automatic fallback to `gemini-flash-latest` and `gemini-flash-lite-latest` on busy (503/429) or retired (404) models, with short retries.
- Provider errors now show the upstream status and message (keys redacted).
- Verified in production with a real Gemini key: access code accepted, live answer received.

## 0.3.1 - 2026-11-07

- Lumi server supports Google Gemini (`GEMINI_API_KEY`, default `gemini-2.5-flash`) alongside Claude; provider chosen automatically or by `LUMI_PROVIDER`. The key travels only in a request header.
- Settings and Lumi show which provider is connected.

## 0.3.0 - 2026-11-07

### Added
- Redesign following the six-screen reference: glass cards, course colours and icons, bottom tab bar (בית, קורסים, תוכנית, התקדמות, עוד), Lumi mascot, safe areas, light theme.
- Lesson card reader with saved position, read marks by card hash, Hebrew speech per card, speed control, continuous listening and focus mode.
- Real coverage (read cards / total cards), consecutive-day streak, period statistics, recommendation engine based on stored data.
- Planner day / week / month views; task types (assignment, study, exam, break), time of day, completion dates; course exam dates.
- Course instructor, exam date, colour, icon, archive; course filters and detail screen.
- Summary review workflow with accessible word diff, accept/cancel and version origin.
- `api/lumi.js` server function: grounded chat with cited cards, summary improvement proposals, question suggestions; access code, validation, rate limiting, origin check. Honest "not configured" state.
- Calendar `.ics` export with reminders. Honest disabled states for Drive, Calendar and Moodle.
- Settings: theme, 18-40 px text with A-/A+, reduced motion, address, voice test. Delete-all data.
- Tests: content/diff/retrieval units, API handler tests (mocked provider), Chrome end-to-end suite with axe-core.
- Local dev server with optional mock AI provider; CI job for browser tests.

### Changed
- Data schema v3 with automatic upgrade from v2 (pre-upgrade copy kept). Backups from v1, v2 and v3 import.
- Code split into readable modules: `model.mjs`, `content.mjs`, `views.mjs`, `icons.mjs`, `app.mjs`.
- Default form of address for new installs is neutral.
- Service worker cache v7; `/api/` is never cached.

### Fixed during this release's testing
- `button { display:inline-flex }` overrode the `hidden` attribute (hidden undo button intercepted taps).
- Toast and fixed dock could cover controls; toast no longer captures taps and scroll padding keeps focused controls visible.
- Horizontal overflow at 320 px with 40 px text (tiles, ring, tab bar, week grid).
- High contrast + light theme tab bar contrast.

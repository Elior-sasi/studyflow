# StudyFlow · Lumi

An accessible Hebrew RTL, local-first study app. Vanilla ES modules, no framework, no runtime dependencies or third-party scripts. Deployed from GitHub to Vercel (static files plus one serverless function, `api/lumi.js`).

The UI follows the six-screen design reference (home, Lumi chat, courses, lesson, planner, progress): deep navy glass cards, course-coloured tiles, gradient accents and a bottom tab bar, rebuilt as semantic, scalable HTML.

## Working features (0.3)

- **Home**: time-of-day greeting, a recommended next step computed from real data (overdue/today deadline → today's plan → due reviews → unfinished lesson → new questions), today's items, daily goal and active courses. Empty first run; nothing is seeded.
- **Courses**: create/edit/archive/delete; instructor, exam date, colour and icon; filters (all / in progress / completed / archived); search across courses and summaries; per-course detail with lessons, tasks, questions, glossary and materials.
- **Lessons**: each summary becomes a card reader (`# ` headings start cards; `- ` bullets and `**bold**` are formatted safely). Next marks the card read; position is saved and resumed. Hebrew device speech per card with play/pause, previous/next, speed (0.75-1.5) and a *continuous listening* mode for commuting or the gym. Focus mode hides navigation. Arrow keys navigate (RTL aware).
- **Coverage** = cards marked read / total cards. Reads are stored by card-content hash, so editing one card only resets that card. No other percentages exist.
- **Planner**: day / week / month views; tasks have type (assignment, study, exam, break), optional time, study day and deadline; tick to complete (records completion date); schedule waiting tasks onto a day; course exam dates appear in day and month views.
- **Progress**: week / month / all; coverage ring, open tasks, correct practice answers, consecutive learning days, minutes per day (bar chart with a screen-reader table), per-course coverage and minutes, recent sessions, weekly text report.
- **Practice**: user-authored questions with spaced repetition (1, 3, 7, 14, 30 days); can be run per course from the lesson.
- **Summary review**: propose edits (manually, or from Lumi AI), see an accessible word diff (`<ins>/<del>` plus hidden "הוספה/מחיקה" text), edit the proposal, then accept or cancel. Nothing is overwritten without approval; ten versions are kept with their origin (manual/review/AI/restore).
- **Lumi**: local mode answers from stored data and says it is not AI. With the server configured, Lumi uses a real LLM through `api/lumi.js`: grounded answers citing the user's own lesson cards (links to the exact card), summary improvement proposals, and question suggestions that the user selects before saving. Gendered or neutral address follows the setting.
- **Account and sync**: sign in with Google (allow-listed accounts only) to keep data in the cloud and sync phone and computer; conflicts ask which copy to keep.
- **Google Drive** import (Docs, Slides, PowerPoint, text) and **Google Calendar** one-way sync of deadlines, exams and study days.
- **Morning reminder** push notification (installed PWA on iPhone) when something is due.
- **Moodle** (any institution with the mobile web service): connect in "עוד", pick courses and deadlines to import, re-sync later.
- **PowerPoint**: import a lecturer's `.pptx` as a lesson; export any lesson to `.pptx`; print / save as PDF.
- **Lumi creations**: a presentation or a podcast script generated from a summary, saved as new lessons.
- **Voice commands** in the lesson player where the browser supports Hebrew speech recognition.
- **Calendar export**: `.ics` with deadlines (with a reminder a day before), study days and exam dates. Google Drive and Calendar are shown as *in setup* with disabled controls.
- **Settings**: dark/light theme, text 18-40 px plus A-/A+, high contrast, reduced motion, name, institution, form of address, speech rate and voice test, daily goal, session length.
- **Data**: validated JSON backup/import (v1 legacy, v2 and v3 accepted), raw-data download, persistent-storage request, undo (last 15 changes), delete-all with double confirmation, cross-tab conflict detection, read-only lock on corrupt storage, offline app shell.

## Lumi AI server setup

Set in Vercel → Project → Settings → Environment Variables (Production):

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Google Gemini key (from Google AI Studio). Server only. Preferred when present. |
| `ANTHROPIC_API_KEY` | Alternative provider: Claude. Server only. |
| `LUMI_ACCESS_CODE` | A private code the user types once in "עוד". Prevents strangers from spending the key. Required. |
| `LUMI_PROVIDER` (optional) | `gemini` or `anthropic` when both keys exist. |
| `LUMI_MODEL` (optional) | Model id; defaults `gemini-3.8-flash` / `claude-sonnet-4-5`. |

Note: on Gemini's free tier Google may use submitted content to improve its products.

Until a provider key and the access code exist, `GET /api/lumi` returns `{"configured":false}` and the app stays in local mode. The endpoint validates and size-limits input, compares the code in constant time, rate-limits per IP (best effort per instance), rejects cross-origin requests, never stores content and never returns the key. The access code is kept only in the browser's `localStorage` and is excluded from backups.

## Account and sync setup (already configured in production)

- Google Cloud project `gen-lang-client-0175835722` (AI Studio project "StudyFlow"): Google Auth Platform published to production (sign-in asks only for openid/email/profile, which needs no verification; Drive and Calendar scopes show Google's "unverified app" screen and are capped at 100 users), a Web OAuth client (origin and redirect `https://studyflow-elior-sasi.vercel.app`), Drive and Calendar APIs enabled. The client id is public and lives in `cloud.mjs` and `api/_lib/core.js`.
- Vercel: Neon database `studyflow-sync` (provides `DATABASE_URL`), cron in `vercel.json`. Any verified Google account may sign in and gets its own private row (like TAB); `STUDYFLOW_MAX_USERS` (default 200) caps how many accounts can keep a cloud copy, each copy is limited to 4.5 MB. To go back to an allow list set `STUDYFLOW_ONLY_ALLOWED=1` with `STUDYFLOW_ALLOWED_EMAILS` (comma-separated).
- Tables `sf_state` and `sf_push` are created automatically on first use.

## Data and privacy

State lives in `localStorage['studyflow-v2']` (the object carries `version: 3`). On first load of 0.3, the untouched v2 data is copied to `studyflow-v2-pre-v3` before upgrading; the original `studyflow` legacy key is never modified. No account, cloud database or multi-device sync exists. Backups are plaintext and include attached files. When AI is used, only the question and up to six relevant card excerpts (or the one summary being improved) are sent to the provider through the server.

## Development

```sh
npm install            # dev tools only: playwright-core, axe-core
npm run check          # syntax
npm test               # unit, API and service-worker tests (Node)
npm run dev            # http://localhost:4173, real /api/lumi using your env
npm run dev:mock       # same, with a fake AI provider (code: test-code)
npm run e2e            # Chrome, 390px RTL viewport: flows, axe WCAG 2.2 AA, 320px/40px reflow, offline, backup
```

Set `CHROME_PATH` if Chrome is not at `/usr/bin/google-chrome`.

## Release status

Local-first beta 0.3. See [CHANGELOG.md](CHANGELOG.md), [QA.md](QA.md) for recorded test results and [ROADMAP.md](ROADMAP.md) for remaining scope. Do not describe cloud sync, Drive/Calendar/Moodle integrations, OCR, push notifications or exam-readiness estimates as available.

## Lumi for everyone (shared daily allowance)

Any signed-in account uses the server's AI keys within daily limits; owners listed in `STUDYFLOW_ALLOWED_EMAILS` and access-code holders have none. Defaults: `LUMI_USER_DAILY=100`, `LUMI_POOL_DAILY=300`, `AUDIO_USER_DAILY_SECONDS=10800`, `AUDIO_POOL_DAILY_SECONDS=14400`, `OCR_USER_DAILY=50`, `OCR_POOL_DAILY=150`. Usage rows (`sf_usage`) older than a week are pruned.

# AGENTS.md

Pulse Mobile turns one person's Fitbit data into daily scores (Recovery, Day Strain, Sleep Performance, Stress, Energy Bank, Pulse Age and more) on their Android phone. It reads **Health Connect**, keeps everything in SQLite and computes every score itself. There is no server and no account: one install is one person.

**The home of this app is `pahnkcn/pulse-mobile`, branch `develop`.** Every link, badge, clone address, issue and pull request points there, and so do the update check (`RELEASES_URL` in `src/state/update.ts`), the release script (`scripts/github-release.sh`) and About. The rules are the ones in this repository. `LICENSE` keeps its `Required Notice` lines word for word, because the licence asks for them.

## What to trust

When two of these disagree, the higher one is right. Fix the lower one in the same change.

1. The code and its tests.
2. `docs/adr/`: decisions and their reasons. Going against one takes a new ADR that names the one it replaces.
3. `CONTEXT.md` for what a word means, and the docs in the table at the end of this file.
4. `docs/plans/`: what someone meant to do. A plan's status line says how much of it is done.

Code comments cite halo, noop, the reference study, the web app, and pages this repository doesn't have, such as `docs/research/…` and `docs/design/orb.md`. They record where a formula came from. Read them as history, skip the search for those pages, and judge the code by its tests and ADRs. A new formula cites its paper or guideline: author, year, journal or DOI.

## Commands

`pnpm` comes from corepack: `corepack enable` once, or write `corepack pnpm …`.

| When | Run |
|---|---|
| Before every commit | `pnpm typecheck`, `pnpm lint` and `pnpm test` |
| After changing a dependency, `app.json`, a config plugin, or the Babel or Metro config | The bundle check: `npx expo export --platform android --output-dir <folder outside the repo>`, then delete that folder |
| Adding a package | `npx expo install <package>`, which picks the version that fits the SDK |
| Running the app | `pnpm android`. Health Connect is a native module, so Expo Go can't run Pulse |

Three tests always fail on Windows. `docs/testing.md` names them, and covers a git worktree without `node_modules`, the golden score hashes, and checking a screen in an emulator.

## Layout

`docs/architecture.md` says how the parts work together. What the names don't tell:

```
app/                 routes (Expo Router); a route only loads its screen from src/screens
modules/             our Kotlin: pulse-workouts (recording service), pulse-widgets, pulse-google (Play services token),
                     pulse-air (band battery), pulse-bt (paired devices)
plugins/             config plugins, for the native settings app.json can't express
patches/             pnpm patches; a package bump has to bring its patch along
src/core/engine/     the Pulse engine: the main scores, and the one rule for a clear effect (compare.ts)
src/core/scoring/    older kernels the engine and the extras still use: baselines, zones, blood pressure classes
src/core/algorithms/ the extras (HRV Status, Training Readiness, Fitness Age, reports) and the health formulas
                     (labs, glucose, home blood pressure, cycle, strength load, watch signals)
src/pipeline/        turns imported rows into stored scores: stage 1 day by day, stage 2 over all days in order
src/health/          Health Connect import and Bluetooth
src/data/            the Store: SQLite (db.ts), and in memory for tests (memory.ts)
src/queries/         view models for the screens
src/actions/         writes the screens make
src/state/app.ts     boot, the one sync and scoring run at a time, and the data version that refreshes screens
src/background/      background sync, notifications, storage upkeep
src/live/            workout recorder, breathing, HRV on demand
src/screens/         the screens; useScreen.ts loads and caches their view models
src/ui/              tokens, shells, metric components, charts
```

## Rules

### Data and privacy

- **One phone, one source.** Android only. Health data comes from Health Connect. Pulse writes one thing back to it: the session of a workout recorded in Pulse (`saveExercise` in `src/health/connect.ts`).
- **The Google Health API fills three gaps:** ECG, irregular rhythm, and HRV for nights Health Connect has none. It is opt-in and read-only. Its HRV scope could read every health metric, so reading another type is the owner's decision (`docs/google-health-api.md`).
- **Bluetooth is for looking.** It gives live heart rate, a workout's live trace and the band's battery. A finished workout is scored from the heart rate that Health Connect brings later.
- **What leaves the phone is a short list:** error reports without health data to Sentry, what the person sends to their own AI provider (Coach, meal photos, lab reports), the Google Health request, and the update check on GitHub. A new network call needs the owner's yes.
- **Only `src/data` touches SQLite.** Everything else takes a `Store` (`src/data/store.ts`), so tests can run on `MemoryStore`.
- **Keys stay in `expo-secure-store`.** Logs carry no key, no health value and no record body.
- **Telemetry carries codes.** Use `report`, `reportError`, `traced` and `log` from `src/lib/telemetry.ts`, with tags that are enums or small counts. Add each new code to `docs/telemetry.md`.

### Scores

- **`src/core` is pure.** No I/O, no clock, no React. The caller passes the time in.
- **Honest states.** A metric is `{ value, reason, provisional }` with a reason from `src/lib/reasons.ts`. Where there is no data, show the reason or hide the card.
- **A later day never changes an earlier one.** A day's scores read that day and the days before it.
- **An unworn day is unknown.** It is neither rest nor zero.
- **Versions trigger the rework.** A change to what the pipeline stores raises `SCORING_VERSION` (`src/pipeline/types.ts`) and rescores the history. A change to how records are mapped raises `IMPORT_VERSION` (`src/health/sync.ts`) and imports the history again. Each has a comment with a line per version.
- **Scales.** Day Strain is a percent that can pass 100 (up to about 129); rings fill at 100 and labels show the real value. Recovery and Energy Bank run 1 to 100, Stress and Sleep Performance 0 to 100. `sleepPerf` inside a Recovery row is 0 to 1.
- **Long loops yield.** The import and the pipeline await `slice()` (`src/lib/yield.ts`), so taps and frames get through.

### Screens and words

- **Every word a person reads is an i18n key,** in all nine languages (`docs/i18n.md`). Thai is fully Thai, score names included; only products and terms such as HRV and VO2 max stay English. The other languages keep the English score names.
- **Use the words in `CONTEXT.md`** in code, copy, commits and docs.
- **New health metrics come from the watch,** without typing or an extra device. Until there is enough data, show the days so far and the days to go as a bar.
- **Build from `src/ui`** with NativeWind classes and the tokens. `docs/screen-rules.md` is the short version; `docs/design/spec.md` has each screen's decisions, and the code cites it by section number.

### Native code and Expo

- **`android/` is generated and git-ignored.** Change `app.json`, a config plugin or a module, then prebuild.
- **Read the docs for the installed SDK before writing Expo or React Native code.** APIs move between releases. Take the major version from `package.json` and open `https://docs.expo.dev/versions/v<major>.0.0/`; `https://docs.expo.dev/llms.txt` indexes the rest.
- **Prefer an Expo module** to a third-party package.

## Changing a score

A change to a formula ships as one piece. It is done when each line is true, or the pull request says why it doesn't apply:

1. An ADR says what changed and why, if a reader would wonder. New or shifted words are in `CONTEXT.md`.
2. The kernel in `src/core` has tests for its numbers and its edges.
3. `SCORING_VERSION` is raised, and its history comment has a line for the new version.
4. The golden hashes that moved are updated, and only those that should have moved did (`docs/testing.md`).
5. Copy that explains the score is right in all nine languages, "How it works" included.
6. `docs/engine.md` describes the new rule. `docs/design/spec.md` and `docs/screens-check.md` follow when a screen changes.
7. The screen has been looked at in an emulator with sample data.

## Git and pull requests

- Commit, push, open a pull request or merge when the owner asks for it.
- Use the `git` CLI, not `gh`.
- Branch from `develop`, one topic per branch. A pull request goes into `develop` and lands as a merge commit.
- **Check the base before opening one.** GitHub lists this repository as a fork and can preselect a different one as the base. It has to read `pahnkcn/pulse-mobile` and `develop`; `https://github.com/pahnkcn/pulse-mobile/compare/develop...<branch>` opens the right page.
- Conventional Commits with a scope, for example `fix(engine): …`. The body says what changed and why. Sign off with `git commit -s`, and leave the configured name and email as they are.
- Shared branches only move forward: no force-push.
- Fill in `.github/PULL_REQUEST_TEMPLATE.md`. Under **AI assistance**, name the tool and the exact model id, and what it wrote.
- Several sessions work in parallel worktrees. Leave other worktrees and their branches alone, and set work aside in a WIP commit, because every worktree shares one `git stash`.
- This repository is public. Keep health values, exports, phone serials and personal details out of code, docs, commits and pictures.

## Docs

Write docs in English and plain words, describe what the code does today, and draw flows as Mermaid flowcharts. Update the doc in the same change as the code. Delete a doc that nobody should follow any more: git keeps it.

| Read | When |
|---|---|
| `docs/architecture.md` | You touch boot, the import, the pipeline, storage, background work or anything that crosses folders |
| `docs/engine.md` | You need the formula, inputs or limits of a score |
| `docs/algorithms/` | You touch labs, glucose, blood pressure, cycle, strength load, watch signals, sleep regularity or drivers |
| `docs/testing.md` | You run the checks, update a golden hash or verify a screen |
| `docs/releases.md` | You build an APK, publish a version or touch the update check |
| `docs/screen-rules.md`, `docs/design/spec.md` | You build or change a screen |
| `docs/screens-check.md` | You want the list of what each screen must show |
| `docs/i18n.md` | You add or change copy |
| `docs/onboarding.md` | You touch the first run or connecting Health Connect |
| `docs/telemetry.md` | You report a failure or add a code |
| `docs/google-health-api.md` | You touch `src/google`, `modules/pulse-google`, ECG, rhythm or HRV sources |
| `docs/workout-tracker/` | You touch the recorder, its notification or the live screens |
| `docs/widgets.md`, `docs/fitbit-air-battery.md` | You touch the home-screen widgets, or the band's battery |
| `docs/learning.md` | You hit an Expo, React Native or Android surprise; add a short section when you solve a new one |

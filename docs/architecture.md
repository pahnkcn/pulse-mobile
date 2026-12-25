# How Pulse works

This page follows the data through the app: where it comes from, where it is kept, how it becomes scores, and how the
screens hear about it. The formulas are in [engine.md](engine.md). Words such as *work line* are in
[CONTEXT.md](../CONTEXT.md).

```mermaid
flowchart TD
  HC[(Health Connect)] --> SYNC["Import<br/>src/health/sync.ts"]
  GH["Google Health API<br/>src/google"] --> REC[Health records]
  LOG["Journal, food, labs, weight<br/>src/actions"] --> DB
  SYNC --> DB[("pulse-store.db<br/>src/data")]
  REC --> DB
  DB --> S1["Stage 1: each changed day<br/>src/pipeline/stage1.ts"]
  S1 --> S2["Stage 2: all days, oldest first<br/>src/pipeline/stage2.ts"]
  S2 -->|daily_scores, series, reports| DB
  DB --> Q["View models<br/>src/queries"]
  Q --> UI["Screens<br/>src/screens"]
  Q --> W["Widgets<br/>src/widgets"]
  Q --> C["Coach tools<br/>src/coach"]
  DB --> N["Notifications<br/>src/background"]
```

## One run at a time

Everything that imports or scores goes through one function, `runSync` in `src/background/runSync.ts`. The app and the
background task both call it, so they do the same work:

1. Take the run lock (`src/background/lock.ts`). It lives in AsyncStorage because the background task can run in its own
   JavaScript runtime while the app is open. A lock older than 20 minutes counts as abandoned.
2. Import from Health Connect, unless the run only scores.
3. Run the pipeline.
4. Compact heart rate that has aged past 30 days (`maintenance.ts`).
5. Release the lock, then send the notifications that are due (`alerts.ts`).

Inside the app, `run()` in `src/state/app.ts` serialises calls: a second one joins the first. A full run asked for during a
score-only run waits and follows it. Runs start at boot, on pull to sync, on returning after more than 60 seconds away
(`RESYNC_AWAY_MS`), and after a write that changes scores (`rescore`, `rescoreChanged`).

When something has to be cleared (reset, or switching to sample data), use `withRunsPaused`. A run that outlived the clear
would write its rows into the emptied store.

## Import

`syncHealthConnect` in `src/health/sync.ts`:

- The first import reads 180 days, or 30 without the permission for past data.
- Later syncs ask Health Connect's changes feed what is new. They re-read from 3 days before the last sync, or from further
  back when an app wrote older records. With nothing new since a sync on the same day, nothing is read.
- The whole window is read again when the feed's token is missing or expired, when a new type was allowed, or on request.
  `windowPlan` decides. A development build lists the last runs with the reason under Settings › Notifications & background.
- After a deletion the re-read days are replaced, not only added to, and the window reaches back to the day of the deleted record
  ([learning.md](learning.md), "edits have a day, deletions don't").
- Reads start one day before the window. Health Connect returns a record only to the read its start falls in, and a night
  starts the evening before.
- `import.ts` and `derive.ts` turn records into rows and are pure. Heart rate and steps are read a day at a time, so a first
  import never holds more than a day of samples.
- For measured totals such as steps, the largest source of the day wins. Copies of one workout or one night from several apps
  are kept once (`exerciseDedup.ts`).
- Raising `IMPORT_VERSION` makes every installed app import its whole history again.

What Health Connect gives from a Fitbit, and what it doesn't:

- One HRV value per night, stamped between the start of sleep and two minutes after its end. It refuses HRV above 200 ms, so
  those nights come from the Google Health API ([google-health-api.md](google-health-api.md)).
- Resting heart rate once a day, on most days but not all.
- No blood oxygen, ECG or irregular rhythm notifications.

`src/health/dataCheck.ts` compares Pulse's rows with Health Connect for the last days (Settings › Data source › Data check, in development builds).
`dataGaps.ts` reports what is missing as codes, at most once a day.

## Storage

`Store` in `src/data/store.ts` is the contract. `db.ts` implements it on async expo-sqlite, `memory.ts` in memory for tests.

- One person per database, no user ids. The file is `pulse-store.db`. Recorded workouts have their own file,
  `pulse-workouts.db`, so a re-import never touches them.
- Heart rate, HRV and steps are kept as one row per UTC day with arrays inside. A row per sample is too slow.
- Scores are JSON columns, one row per local day in `daily_scores`. Curves through a day (`hr`, `still_hr`, `strain`, `stress`,
  `energy_bank`) are in `intraday_series`.
- Heart rate is kept as recorded for 30 days (`RAW_HR_DAYS`), then as one mean a minute. A rescore therefore moves days older
  than that a little even when the formula didn't change.
- Every handle opens its own native connection, and a dead connection is reopened (`healing` in `db.ts`).
- A new column goes in three places: `SCHEMA`, `MIGRATIONS` (an `alter table` that fails harmlessly where the column exists),
  and `memory.ts`.

Two values are laid over the imported rows on every read and never written into them: weight, body fat and blood oxygen logged
in Pulse (`body.ts`), and Google Health's HRV on nights without one (`googleHrv.ts`).

Settings that belong to the phone, such as the theme, the language and the notification switches, are in AsyncStorage. The AI
provider's key is in `expo-secure-store`. The person's name and photo are in the profile and stay on the phone.

## Pipeline

`runPipeline` in `src/pipeline/index.ts` turns rows into scores.

- **Stage 1** reads one day's samples and keeps what later steps need: workouts, minutes in zones, still minutes, the day's
  Strain and its curve. It redoes a day when the day's inputs changed, when the import marked it dirty, or when its row carries
  another `SCORING_VERSION`.
- **Stage 2** walks the days oldest first and carries baselines forward (the *fold*). `stage2.ts` calls the scorers in a fixed
  order that later scorers depend on. `engine.ts` holds the Pulse engine's scorers, `scores.ts` the older ones.
- Stage 2 starts from a checkpoint 14 days before the end when nothing older changed, else from the first day.
- After the days come journal impact, weekly and monthly reports, and activity cost.
- A row is written only when its JSON differs, so running twice writes nothing the second time.
- A day's scores read that day and earlier ones. Energy Bank and Stress also look at where that evening's sleep starts, which is
  part of the same day.

`lastRun` in `index.ts` says which days the last run redid.

## Screens

- A route in `app/` only loads its screen from `src/screens`. Every route is also declared in `app/_layout.tsx`, inside
  `Stack.Protected`. A route that isn't declared there can be opened by a deep link before onboarding.
- A screen reads its view model with `useScreen(query, key)` (`src/screens/useScreen.ts`). Results are cached per key and
  language, shown at once on the next visit, and refreshed when the data changed or after 60 seconds.
- Queries (`src/queries`) take a `QueryCtx` (store, profile, today, time zone) and return plain objects. They turn reason codes
  and keys into words. Files ending in `Extras` hold what this app added to a query.
- `dataChanged()` in `src/state/app.ts` bumps the data version. Every mounted screen then reloads, the memoised whole-table
  reads start empty (`src/data/memo.ts`), and the widgets are refreshed. Call it after any write a screen shows.
- Writes go through `src/actions`, which validate and then call the `Store`.

## Background work

Everything here is off until the person turns it on (`src/background/settings.ts`).

- `task.ts` runs through WorkManager, every 15 minutes at best. `index.ts` imports it before Expo Router, so Android can start
  it with no screen. It needs Health Connect's background read permission.
- `decide.ts` and `smart.ts` are pure functions that say which notification is due: Recovery ready, can't sync, Strain Target
  reached, Health Monitor, weekly report, bedtime and the daily check-in. Notifications are composed on the phone.
- JavaScript timers stop when the app isn't on screen, so `slice()` doesn't yield there (`src/lib/yield.ts`).

## Live workouts and breathing

`modules/pulse-workouts` records in an Android foreground service, so a locked phone or a closed screen doesn't stop it.
`src/live/workoutRecorder.ts` drains its samples into `pulse-workouts.db`. When a workout ends, Pulse writes the session to
Health Connect, reads it back through the import's own mapper and scores the day. Heart rate for the score is the band's, which
arrives with a later sync. Details are in [workout-tracker](workout-tracker/README.md).

`src/live/breath.ts` runs the breathing exercises, and `spotHrv.ts` works out an HRV reading from the Bluetooth beat intervals.
`src/health/ble.ts` holds the Bluetooth connection the screens share.

## Google Health API

After a full run, the app asks for ECG, irregular rhythm and missing HRV if the person has connected it (`src/google/sync.ts`).
New HRV triggers a rescore. Records are kept in `health_records`. See [google-health-api.md](google-health-api.md).

## Coach and other AI

The person's own key talks to the provider directly (`src/coach/providers.ts`). There is no Pulse server.

- The Coach's tools (`tools.ts`) are read-only and reuse the screens' queries, so it sees the same numbers, reasons included.
- **What it remembers** (`memory.ts`, `remember.ts`). After an answer, one small extra request reads the person's newest message for
  facts about them. A new fact is stored in `coach_memories` and used at once, with an Undo in the chat. A passing one without a date
  goes after 7 days. Every chat and every comment on an activity is sent up to 20 of them, conditions, medicines and injuries first.
- The switch in the Coach's settings stops both storing and sending. Turning the Coach off deletes what it remembers; changing the
  provider or the key doesn't. Undoing or deleting a fact brings back the one it replaced.
- `src/nutrition/estimate.ts` (a meal photo or text) and `src/labs/extract.ts` (a lab report) use the same provider for one
  request each. The person checks the result before it is saved, and the picture isn't kept.

## Native code

| Module | What it does |
|---|---|
| `modules/pulse-workouts` | Foreground recording service, its notification and its journal on disk |
| `modules/pulse-widgets` | The home-screen widgets, drawn from a small JSON snapshot ([widgets.md](widgets.md)) |
| `modules/pulse-google` | An access token from Google Play services |
| `modules/pulse-air` | The Fitbit Air's battery ([fitbit-air-battery.md](fitbit-air-battery.md)) |
| `modules/pulse-bt` | The Bluetooth devices paired with the phone, and opening another app |

`android/` is generated from `app.json`, the plugins and the modules. The plugins set the display refresh rate, text width,
launcher shortcuts, widget resources and the Sentry upload. Two choices surprise people: `usesCleartextTraffic` is on so the
Coach can reach a server on the home network, and `expo-background-task` is built from source because of its patch.

## Common changes and the files they touch

**A new Health Connect type:** `READ_TYPES` in `src/health/connect.ts`, the permission in `app.json`, a mapper in
`src/health/import.ts`, the read in `sync.ts`, a table or `daily_values` key in the Store, `IMPORT_VERSION`, and the list on the
connect screen and in Settings › Data source (copy in every language).

**A new stored value per day:** the row type in `src/pipeline/types.ts`, the scorer, `ScoreRow` in `store.ts`, `SCHEMA` and
`MIGRATIONS` in `db.ts`, `memory.ts`, `STAGE2_COLUMNS` in `types.ts`, `SCORING_VERSION`, and the golden hashes
([testing.md](testing.md)).

**A new screen:** a query in `src/queries` with a test, a screen in `src/screens`, a route in `app/` declared in
`app/_layout.tsx`, an entry in `src/screens/search/catalogue.ts`, and copy in every language.

**A daily total that is only shown:** its mapping in `src/health/import.ts` and one entry in `src/lib/extraMetrics.ts`. My
Dashboard, Trends and the export read that list.

**A value that is worked out on reading:** labs, metabolic markers, glucose summaries, cycle, drivers and watch signals have no
stored score. Their formulas are in `src/core/algorithms`, their queries call them directly, and `SCORING_VERSION` stays.

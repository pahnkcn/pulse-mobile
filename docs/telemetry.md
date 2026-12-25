# Error reports

Pulse can send short error reports to Sentry: crashes, and the quieter failures where the app runs but shows less than Health Connect holds. The
code is `src/lib/telemetry.ts`. The checks for missing data are in `src/health/dataGaps.ts`.

**A build sends nothing** unless it is made with an address to send to (`EXPO_PUBLIC_SENTRY_DSN`). A local Gradle build has none, and neither has any
profile in `eas.json`, so `report`, `traced` and `log` do nothing there.

With an address, reports are on by default. **Settings › App › Privacy › Send error reports** turns them off at once.

```mermaid
flowchart LR
  Crash[JS crash] --> Scrub
  Native[native crash] --> Switch
  Code["report(code, tags)"] --> Once{first time today<br/>for this code, tags, version?}
  Once -->|yes| Scrub[scrubEvent: allowlist]
  Once -->|no| Drop[dropped on the phone]
  Scrub --> Switch{Send error reports on?}
  Switch -->|off| Closed[Sentry closed, nothing sent]
  Switch -->|on| Sentry[(Sentry)]
```

## What may leave the phone

- **The problem:** a fixed dotted code from the table below, or a crash's type, message and stack.
- **Tags:** enums and small counts, such as a record type, an HTTP status, a reason code or a number of days.
- **Context:** the app's version, the Android version, the phone's maker and model.
- **A random install id.** It stands for an install, not a person. Delete Everything makes a new one.
- **Whether a session crashed,** and for one session in five how long the app start, the screens and the sync steps took.
- **A few log lines per sync,** also codes with counts.

Health values, scores, dates of readings, the profile, journal text, photos, what the Coach remembers, prompts, model names, keys and web addresses
never go. Neither do screenshots, taps, console lines or network requests.

Every event is built from an allowlist (`scrubEvent` and its siblings), so a field Sentry adds later is dropped without anyone noticing it first. Free
text goes through `scrubText`: an address keeps its path only, anything that looks like a key becomes `[redacted]`, and every number becomes `#`.

**One path is not scrubbed:** a crash in Kotlin or Java is sent by the Android part of the SDK with its message as it is. So our native code throws
short codes, and never puts a value in an exception.

## Adding a report

- `reportError("area.what_failed", error)` when there is an error, `report("area.what_failed", { tag })` when there isn't.
- Add the code to the table below in the same change.
- A tag's value is an enum or a small count. A state the person chose, such as Bluetooth off or a refused permission, is no failure: leave it out.
- `traced("area.step", { tag }, () => work())` times a slow step. `timed()` in `src/lib/perf.ts` does it for the sync.
- `log("info", "area.event", { count })` writes a log line. Logs aren't deduplicated: a few per sync, never one per record.

## Volume

A code with the same tags goes out at most once per install, version and local day. The list of what went out is `pulse.telemetry.sent` in AsyncStorage.
Crashes always go. The missing-data checks run once a day, after a sync that worked.

## Codes

| Code | Tags | When |
|---|---|---|
| `sync.failed` | `owner`, `kind` | A Health Connect sync threw |
| `sync.type_skipped` | `type` | A record type could not be read this sync |
| `sync.permission_lost` | `read` | Health Connect read permissions are gone at boot |
| `pipeline.failed` | `owner`, `kind` | Scoring threw after a sync |
| `maintenance.failed` | `kind` | Storage upkeep threw |
| `import.mismatch.<metric>` | `days` | On 2 or more of the last days, Health Connect has `<metric>` and Pulse stored nothing or a different value |
| `import.empty.<type>` | | A granted core type has no record at all in the last 30 days |
| `state.stuck.<score>` | `reason`, `days` | `recovery`, `sleep_performance` or `strain` has shown the same reason instead of a value for 3 or more days while the band was worn |
| `coach.<problem>` | `provider`, `status` | The Coach failed. `problem` is `network`, `provider`, `key`, `unavailable` or `refused` (400, 404 or 422) from the provider, or `limit`, `profile`, `bad_request` or `failed` before the request |
| `coach.key_test_failed`, `coach.glance_failed`, `coach.memory_extract_failed` | `provider`, `status` | The key test, the one-line comment on an activity, or finding something to remember in a chat failed |
| `labs.extract.failed` | `provider`, `reason` | Reading a lab report through the person's Coach provider failed: `timeout`, `refused`, `unreadable`, `no_results`, `key`, `busy`, `network` or `provider` |
| `google.auth.failed` | `reason` | Google Play services couldn't give a token for the Google Health API: `BUSY`, `NETWORK`, `DEVELOPER` or `FAILED` |
| `google.fetch.failed` | `status`, `dataType` | A Google Health API request failed. `dataType` is `identity`, `electrocardiogram`, `irregular-rhythm-notification` or `daily-heart-rate-variability` |
| `google.ecg.rejected` | `count` | Google Health API points (ECG, irregular rhythm or a night's HRV) dropped for lacking a usable time or date |
| `workout.command_failed` | `code`, `kind` | A workout start, pause, resume or finish failed |
| `workout.storage_failed` | `kind` | The recorder could not read or write its storage |
| `workout.ingest_failed` | `kind` | Recorded samples could not be stored |
| `workout.export_failed` | `kind` | A finished workout could not be written to Health Connect |
| `widgets.publish_failed` | `kind` | The widget summary could not be published |
| `air.battery.failed` | `reason` | Reading the Fitbit Air's battery failed: `reason` is the native module's code (`TIMEOUT`, `HANDSHAKE_TIMEOUT`, `GATT_CONNECT`, `NATIVE_UNAVAILABLE`, `BATTERY_REJECTED`, ...); no Air, Bluetooth off and a busy reader are not reported |
| `update.check_failed` | `status` | The daily update check got an error from GitHub. A 404 is none: nothing is published yet |
| `render.screen` | | A screen's error boundary caught a render error (sent as a crash) |

`provider` is the kind of API (`gemini`, `openai`, `anthropic`, `openai-compatible`, `custom`). `status` is the HTTP status, or 0 without one. `kind` is a
coarse error class from `errorKind`. `owner` is `app` or `task`.

The log lines are `sync.start`, `sync.read` (types read, records read), `sync.done` or `sync.skipped`, and `sync.error`. The timed steps are `sync`,
`sync.health_connect`, `pipeline` and `maintenance`.

## Building with reports on

| Variable | What |
|---|---|
| `EXPO_PUBLIC_SENTRY_DSN` | Where reports go. It ships in the APK, so it is public |
| `SENTRY_ORG`, `SENTRY_PROJECT` | Where the source maps go |
| `SENTRY_AUTH_TOKEN` | Uploads the source maps, so crash stacks show source lines. A secret: it stays in the git-ignored `.env.local`. Without it `plugins/withSentryUpload.js` skips the upload, and the build still works |

## Turning it off

The switch stores `pulse.telemetry = "off"`, stops anything still in flight and closes the SDK. Later starts don't open it.

## Shake to report

With reports on, shaking the phone opens **Report a problem** (`src/screens/report`). More › About › Report a bug opens the same page. The shake has its own
switch under Settings › App › Privacy.

```mermaid
flowchart LR
  A[Accelerometer, 20 readings a second<br/>app in front, reports on, shake on] --> B{3/4 of readings past 1.33 g<br/>over half a second?}
  B -- no --> A
  B -- yes --> C{first run, report page<br/>or a workout recording?}
  C -- yes --> A
  C -- no --> D[Report a problem]
  D -- Send --> E[sendFeedback]
```

- The detector (`src/lib/shake.ts`) is pure and tested. The listener runs only while the app is in front, so no sensor runs in the background.
- A build without an address opens the page as well, but Send fails there.
- What goes: the typed words (up to 4,000 characters), the route, the install id and the context above. `scrubFeedback` drops the rest.
- `app.json` declares `HIGH_SAMPLING_RATE_SENSORS`, because Android 12 and later otherwise gives 5 readings a second, too few to see a shake. It blocks
  `ACTIVITY_RECOGNITION`, which `expo-sensors` asks for and Pulse doesn't need.

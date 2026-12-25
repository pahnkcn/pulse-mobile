# Checking a change

## Before every commit

```powershell
pnpm typecheck
```

```powershell
pnpm lint
```

```powershell
pnpm test
```

GitHub runs the same three on every pull request and after every merge into `develop`, plus the bundle check and the native tests
(`.github/workflows/ci.yml`). The tests take a few minutes, because the pipeline tests score 180 days of heart rate. While you work, run
one file: `pnpm test src/core/engine/recovery.test.ts`.

To make a full run faster, start three shards at once (`vitest run --shard=1/3 --maxWorkers=3` and so on) beside `tsc` and `eslint`.
Keep an app build or the bundle check out of that: `pipeline.test.ts` has a 60-second limit per test and runs into it on a busy
machine. A failure there that passes when the file runs alone was the limit, not the code.

### Without pnpm on the path

`corepack pnpm test` works everywhere. A git worktree has no `node_modules` of its own, so call the tools from the main checkout, with
the worktree as the current folder:

```powershell
node <main checkout>/node_modules/vitest/vitest.mjs run
```

```powershell
node <main checkout>/node_modules/typescript/bin/tsc --noEmit
```

```powershell
node <main checkout>/node_modules/eslint/bin/eslint.js src app scripts modules
```

This needs a worktree inside the main checkout, such as `.claude/worktrees/<name>`, because Node finds packages by walking up.

### Tests that fail on Windows

These three fail on a Windows machine whatever the change, and pass on GitHub. Any other failure is real.

| Test | Why |
|---|---|
| `scripts/renderSafety.test.ts` "catches both faults in a fixture" | the path it reports has backslashes |
| `scripts/widgets.test.ts` "keeps packaged native text in sync" | git checks `strings.xml` out with Windows line endings |
| `src/lib/behaviors.test.ts` "keys are unique, A to Z" | the system's language sorts "(" differently; seen with Thai |

## Where a test goes

Tests sit beside the code (`recovery.ts`, `recovery.test.ts`) and run in Node, without a phone or React Native.

- **A formula** (`src/core`): numbers worked out by hand, both sides of every limit, and missing input.
- **A view model or a write** (`src/queries`, `src/actions`): a `MemoryStore`, filled by hand or with `seedDemo`, the 180-day sample
  person in `src/data/seed.ts`. That person has an illness, a day without the band, a night without HRV and a stretch without skin
  temperature, and stays the same on every run.
- **The pipeline:** `src/pipeline/pipeline.test.ts`.
- **SQL:** the in-memory store can't catch a wrong statement, so `src/data` also has tests against SQLite.
- **Copy:** `src/i18n/i18n.test.ts` compares the nine languages ([i18n.md](i18n.md)).
- **Screens** have no component tests. Move the logic into a plain function and test that, then look at the screen.

## The golden hashes

`GOLDEN_9` in `src/pipeline/pipeline.test.ts` holds one hash for each stored column, series and report of the sample person. It answers
one question: which stored values did this change move?

When the test "matches the web's pinned fingerprints" fails (its name is from an earlier time; nothing is compared with the web any
more):

1. Read which keys differ. `daily_scores.scoring_version` moves with every new version.
2. Compare them with what you meant to change. A key you can't explain is a bug.
3. Update the hashes that moved. Above each, add a comment line that says what moved and by how much, and ends with the old value:
   `Version 47: … Version 46's value was "…".`

A moved hash without a higher `SCORING_VERSION` means that installed apps keep the old scores.

## The bundle check

It builds the JavaScript the way a release does, and catches mistakes in `app.json`, Babel, Metro and imports that the other checks miss.
Run it after changing any of those or a dependency:

```powershell
npx expo export --platform android --output-dir <folder outside the repo>
```

Delete the folder afterwards, and the `.expo/` it leaves behind.

In a worktree without `node_modules`, Metro has to be told where the packages are. Save this as a file outside the repository:

```js
const path = require("node:path");
const config = require(path.join(process.cwd(), "metro.config.js"));
const packages = process.env.MAIN_NODE_MODULES; // <main checkout>/node_modules
config.watchFolders = [...(config.watchFolders ?? []), packages];
config.resolver.nodeModulesPaths = [...(config.resolver.nodeModulesPaths ?? []), packages];
module.exports = config;
```

Then, from the worktree, with `EXPO_OVERRIDE_METRO_CONFIG` set to that file, `MAIN_NODE_MODULES` to the packages, and `CI=1`:

```powershell
node <main checkout>/node_modules/expo/bin/cli export --platform android --output-dir <folder outside the repo>
```

## Native tests

`modules/pulse-widgets` and `modules/pulse-workouts` have Robolectric tests. GitHub runs them with JDK 21, after
`npx expo prebuild --platform android --no-install`:
`gradlew :pulse-widgets:testDebugUnitTest :pulse-workouts:testDebugUnitTest`, from `android/`.

## Looking at a screen

Tests have passed on a blank chart and on an average that mixed two kinds of readings, so a changed screen gets looked at.

Build a second app that installs beside the real one ([releases.md](releases.md) has the build steps):
`EXPO_PUBLIC_ANDROID_PACKAGE=com.pahnkcn.pulse.<something>`, and `-PreactNativeArchitectures=x86_64` for an emulator. The app you use every
day, its data and its emulator stay as they are.

- **Data.** On the first screen, choose *Explore with sample data*. For a case the sample person lacks, change `src/data/seed.ts` in the
  build folder only.
- **Open a page** by its link:
  `adb -s <device> shell am start -W -a android.intent.action.VIEW -d 'pulse://metric/bp?d=2026-12-22' -p <package>`.
- **Read a page** with `uiautomator dump`, which gives the texts and the spoken labels. It needs a page that holds still, so switch the
  emulator's animations off first. Home never holds still, so take a picture there (`screencap`). Give a page 6 to 8 seconds, or the
  dump shows it still loading.
- **Look at both** a full day and an empty one, light and dark, Thai and one other language, and large text.
- **Try the update** when stored scores change: install the build from before, load the sample data, then install the new one over it with
  `adb install -r`.
- **Comparing two versions:** only the last 30 days have to match. Older heart rate is kept as one mean a minute, so any rescore moves
  older days a little.

Always name the device with `adb -s`. In Git Bash, set `MSYS_NO_PATHCONV=1`, or it rewrites paths that start with a slash. When you are
done, uninstall the test app, delete the build folder and turn the animations back on.

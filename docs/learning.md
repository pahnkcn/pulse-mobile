# Learning notes

What surprised us in Expo, React Native and Android, and what Pulse does about it. Look here before working around the
platform. When you solve something new, add a short section: what happens, why, what Pulse does, and how to see it.

How the app itself works is in [architecture.md](architecture.md). Measurements below were taken on a real phone (a 120 Hz
OnePlus) unless they say otherwise, and some come from early builds.

- [Building](#building): patches, icons, dev screens, app size, package name
- [Styling and text](#styling-and-text): NativeWind, colours, fonts, black theme, Thai
- [Pages and input](#pages-and-input): transitions, cached screens, deep links, Back, keyboard, menus
- [Drawing](#drawing): stalls, long pages, SVG, Skia, render errors
- [Data](#data): Health Connect's feed, time slicing, local time, storage, units
- [Bluetooth, services and the background](#bluetooth-services-and-the-background)
- [AI providers and Google](#ai-providers-and-google)

## Building

### Patched packages

`patches/` holds four pnpm patches, tied to an exact version in `pnpm-workspace.yaml`. Raising one of these packages means
carrying the patch over or showing that it is no longer needed.

| Package | What the patch does | It can go when |
|---|---|---|
| `expo-background-task` | The job asks for no network ("Background sync that finishes") | the package lets the caller choose |
| `react-native-css-interop` | An element without a class renders the bare component. The wrapper's hooks were the largest single cost of rendering a page. It looks at whether the prop is there, so `className={maybe}` keeps one component type | NativeWind does the same |
| `react-native-reanimated` | Skips views that aren't mounted ("Reanimated and SVG draws on Android") | Expo's SDK moves to Reanimated 4.7 |
| `react-native-svg` | Keeps a drawing's bitmap when a tab is hidden ("Tab switches and react-native-svg") | the package does the same |

Two traps with native patches:

- **Expo ships its modules prebuilt,** as an AAR, which ignores a patch to the Kotlin source. `package.json` lists
  `expo-background-task` under `expo.autolinking.android.buildFromSource` so that it is compiled.
- **Gradle remembers where the modules are** in `android/build/generated/autolinking/autolinking.json`. After moving
  `node_modules`, delete that folder, or the patch is silently left out of the APK.

### One module per lucide icon

`import { House } from "lucide-react-native"` loads the package's index, and Metro then bundles all of its about 1,900 icons.
A small plugin in `babel.config.js` rewrites each named import to that icon's own module, using the index's export lines as
the name map, so aliases work and an unknown name fails the bundle. It took 2 MB off the JavaScript.

### Development screens stay out of release bundles

Expo Router turns every file under `app/` into a route and bundles what it imports. So the dev screens live in `src/dev/`, and
their routes are one line: `export default __DEV__ ? require("@/dev/kit").default : NotInRelease`. In a release `__DEV__` is the
literal `false`, Metro drops the branch before it collects dependencies, and the `require` with everything behind it is gone. A
static `import` would ship.

### Android app size

The JavaScript is Hermes bytecode and is stored uncompressed, so a smaller bundle shrinks the APK by as much. What helped, on an
arm64 APK that started at 67 MB: dev screens out of the release (−6), one module per icon (−2), R8 and resource shrinking (−9), no
GIF and WebP decoders (−1.5), and compressed native libraries (−21, down to 27 MB).

- **Compressed libraries** (`expo.useLegacyPackaging`) make a smaller download that Android unpacks at install, about 12 MB more on
  the phone. That suits an APK sent as a file. A store compresses downloads itself.
- **Leave `enableBundleCompression` off.** Hermes would read the bundle into memory instead of mapping it, and start slower.

### A bug that only a release build shows

R8 removes what it can't see being used. In `expo-modules-core` 57.0.21 it removed the class that starts JavaScript for a background
run, so a cold background run failed before any of our code ran, with `ClassNotFoundException` in logcat, and only in release builds.
It is fixed from 57.0.25. When background work behaves in debug and not in release, look in logcat for a missing class first.

### Prebuilt native libraries in our own module

`modules/pulse-air` ships two `.so` files under `android/src/main/jniLibs/arm64-v8a/`. Gradle packs them into the app without CMake
or the NDK. They have to be aligned to 16 KB pages for Android 15 and later (`llvm-readelf -lW`: every `LOAD` aligns to `0x4000`), and
the classes they look up by name need a keep rule in the module's `consumer-rules.pro`, or R8 renames them.

### A package name from the environment

`app.config.js` takes `EXPO_PUBLIC_ANDROID_PACKAGE` over the name in `app.json`. It returns the config itself and not `{ expo: … }`,
because `expo-doctor` needs the hidden mark that `@expo/config` puts on it. `src/health/exerciseDedup.ts` reads
`process.env.EXPO_PUBLIC_ANDROID_PACKAGE` directly, because Babel only inlines the variable when it is written out in full. `eas build`
ignores `.env.local`.

### Icons and splash

The sources are the SVGs in `assets/brand`. Render them to 1024 px PNGs in `assets/images` with any SVG renderer, for example
`rsvg-convert -w 1024 -h 1024 assets/brand/icon.svg -o assets/images/icon.png`, and commit the result.

- An adaptive icon draws a 108 dp layer and shows its middle 72 dp. The foreground's viewBox `-6 -6 36 36` puts the 24-unit tile there.
- Android 12's splash shows a square box at the window's centre. `src/screens/Opening.tsx` draws the same box in the first frame, so the
  native splash can go without a fade over an identical picture. Then the mark beats once.

## Styling and text

### 1rem is 14 px in NativeWind

NativeWind turns `1rem` into 14 px, where the web means 16, so every scale in rem would be an eighth too small. `tailwind.config.js`
restates spacing, radii, font sizes and line heights in px. `p-4` is 16 px. Write new sizes in px.

### Colours live twice

NativeWind reads CSS variables from `global.css` (`:root` light, `.dark:root` dark). Skia and react-native-svg want colour strings, which
`useTheme()` takes from `src/ui/palette.ts`. `palette.test.ts` fails when the two differ, so a new token goes in both. A solid colour is
stored as `R G B` channels, so that `bg-foreground/10` works.

### One font family per weight

React Native picks a custom font by its exact name (`Barlow_700Bold`), not by family and weight. `src/ui/Text.tsx` reads the font classes,
drops them and sets the family. That is one reason every text goes through it.

The other: text colour does not come down from a `View`, only from a parent `Text`. So `Text` adds `text-foreground` when no colour is named,
and icons take a `tone`.

### Black theme: a class that sets variables

NativeWind compiles a class that only sets variables (`.pure-black { --background: 0 0 0; }`) into values for every view under the one that
wears it. The black theme is the dark scheme plus that class on the root view, so there is no second palette. Skia reads `BLACK` from
`palette.ts`.

The root view must hold a variable from its first render. Otherwise adding the class later makes NativeWind swap the view for another kind,
which remounts the whole app. It is a `vars({ … })` style and not a class, because NativeWind drops a class whose variable nothing reads.

### Glass is opaque on Android

Android's blur redraws the page behind it every frame, about 4 ms of GPU time, which a 120 Hz screen can't spare. `src/ui/Glass.tsx` draws the
colour the glass would have over the page, without blur.

### Thai text in React Native's `<Text>`

Three things cut Thai off on Android:

- **Line height.** Thai stacks vowels and tone marks above and below its letters. Under about 1.5 em Android cuts them ("ล่าสุด" lost its ุ).
  `src/ui/Text.tsx` raises the line height of any text that holds Thai.
- **Tracking.** Letter spacing pulls Thai apart, so the same place sets it to 0. Latin labels keep theirs.
- **Line width.** From Android 15 a `TextView` breaks lines by the glyphs' bounds, while React Native 0.86 measures by their advance. A word
  ending in a mark that leans out ("สัปดาห์") then wraps to a second line nobody made room for. `plugins/withTextWidth.js` sets
  `android:useBoundsForWidth` to false in the app theme's text style.

### Thai text on a Skia canvas

React Native's `<Text>` falls back to the phone's Thai font. Skia's `<Text>` and `font.measureText` draw with one font file, and Barlow has no
Thai, so labels come out as empty boxes. `Skia.ParagraphBuilder` shapes text with the system fonts and places the marks. The chart explorer
splits a label into Latin and Thai runs (`labelRuns.ts`) and shapes each Thai run once, reused on every frame (`thaiText.ts`).

### Intl locales on Hermes

Node's `Intl` accepts a language with any region and keeps the language: `th-US` prints Thai. Hermes on Android does not. It
looks for the exact pair in Android's list and, when it is missing, formats in the phone's first language, so on an English
phone `new Intl.DateTimeFormat("th-US")` prints "Jan 16". Such pairs are common: Xiaomi phones report their own region
(`ro.miui.region`, `MI` for example) through `getLocales()`, and Android lets a person pair a language with another country.
`localeFor` (`src/i18n/language.ts`) asks `Intl.DateTimeFormat.supportedLocalesOf` first and leaves the region out when the
pair is unknown. Checked with the app's own Hermes library on an Android 17 emulator.

## Pages and input

### Android screen transitions

A new page fades in and rises 8 % over the page below, which stands still (`fade_from_bottom`, 210 ms). A slide across the full width moves the
page by about 60 px a frame at 120 Hz, so any late frame shows as a hitch. A fade with a small rise hides one.

The tabs fade through: the old one is gone by half way, and the new one comes in over the second half. The interpolator in
`app/(tabs)/_layout.tsx` sees only the progress, not which tab is leaving, so the split is symmetric.

Screens wait for the native `transitionEnd` event before their body mounts (`useScreenReady`), and a page that a deep link opened gets no such
event, so it is settled after 500 ms.

### Screens open from memory

Each screen's query result stays in memory (`useScreen`, keyed by `[screen id, ...params]`). A screen opened again renders its last result in
the first frame, with no skeleton, and refreshes it in the background when `dataChanged()` fires or the result is a minute old.

Home loads the data of what is one tap away once it is in view and settled (`preloadWhenIdle`): the dials' screens, two other tabs and the
neighbouring days. One item per `requestIdleCallback`, so a tap or a scroll never queues behind it.

Pages themselves are not prerendered. With `router.prefetch`, Back removed the hidden page and Home built it again a moment later: two frames of
60 to 90 ms after every Back. Loading only the data brought the worst frame after Back from 93 to 21 ms.

A cold push renders the top of the page first, because the native transition starts only after that render. `DetailShell` holds a skeleton below
the fold and fades the rest in after.

```mermaid
flowchart LR
  Settled[Home settled] --> Idle[Idle moment]
  Idle --> Data[Load one screen's data]
  Data --> Idle
  Tap --> Push[push: render the top of the page]
  Push --> Slide[Native fade and rise]
  Slide --> Body[Body from the cached data]
  Sync[Sync or log] --> Changed[dataChanged]
  Changed --> Refresh[Refresh in background, keep showing the last result]
```

### No white flash

Without a theme, React Navigation paints its own white card and light ground while a page moves, and the window behind it has the system's
colour. `app/_layout.tsx` gives both the app's ground (`ThemeProvider`, `SystemUI.setBackgroundColorAsync`), and boot applies the stored theme before
the first frame.

### Choices in the route's params

A chart's range or a report's period lives in the route's params. `router.setParams` updates the page in place without adding a step for Back. A
picker page that hands a choice back uses `router.dismissTo({ pathname, params })`, which closes it and sets the params of the page below.

### App shortcuts

A long press on the app's icon offers Check in, Recovery and Sleep. `plugins/withAppShortcuts.js` writes the shortcuts, their labels (Android wants
string resources) and one drawable each at every prebuild. Each is a link such as `pulse://recovery`, and Expo Router takes everything after
`pulse://` as the path.

A cold start has no page under a deep-linked one, so Back would leave the app. The root layout's `unstable_settings = { anchor: "(tabs)" }` (called
`initialRouteName` before SDK 57) puts the tabs under it. Before onboarding the tabs are guarded off, and the link falls back to onboarding.

```mermaid
flowchart LR
  Press[Long-press the icon] --> Tap[Tap Recovery]
  Tap --> Intent["VIEW pulse://recovery → MainActivity"]
  Intent --> Cold{App running?}
  Cold -->|no| Initial["Initial URL → (tabs) anchor + /recovery"]
  Cold -->|yes| New["onNewIntent → push /recovery"]
  Initial --> Back[Back goes Home]
```

### Back

- **The predictive back gesture is off** (`android.predictiveBackGestureEnabled` in `app.json`). With it on, Back never reached the stack on some
  phones with Android 13 to 15 (Nothing, OnePlus), and Android closed the app from any depth. Before turning it on, check Back on a pushed page on
  one of those phones.
- **A page that would lose answers** listens to `beforeRemove`, calls `e.preventDefault()` and asks (`CheckInPage.tsx`). The confirmation sets a ref and
  closes again.
- **Steps inside one page** take Back with `BackHandler` and return `true`. The listener lives only while those steps show, so it never competes with
  the navigator.

### The keyboard, measured

Android used to resize the window for the keyboard. An edge-to-edge window, which Android 15 makes the rule and Expo SDK 57 always uses, is not
resized on many phones, so the keyboard covered the field. On others it still is, and padding on top of that lifted the field into the middle of the
screen. So `useKeyboardInset` (`src/ui/keyboard.ts`) assumes neither: it measures the view's bottom against the keyboard's top and pads by the overlap.
A window that resizes shrinks the view, and the overlap falls to zero.

```mermaid
flowchart LR
  K[keyboardDidShow / DidHide] --> M[measureInWindow of the screen's root view]
  L[root view onLayout] --> M
  M --> O["inset = max(0, view bottom − keyboard top)"]
  O --> P[paddingBottom: inset]
```

### Menus next to their button

On Android `measureInWindow` sometimes leaves out the status bar and sometimes doesn't, while a `statusBarTranslucent` modal always starts under it.
`src/ui/Menu.tsx` therefore reads page coordinates (`ref.measure`, `pageX` and `pageY`) for the button and for the modal's own root, and places the panel
at the difference. `PageShell` measures Home's dials against its header the same way.

### Press feedback

`Press` eases scale, fill or opacity on the UI thread, where NativeWind's `active:` classes switch at once. On Android it shows at touch-down and is
cancelled when a scroll takes the touch: a delay there lets a quick tap end before any feedback. A `Press` that asks for none of the three is a plain
`Pressable`, because every animated style costs something when a page mounts, and a page holds dozens.

## Drawing

### Finding a stall

JavaScript timers and `onLayout` can't see a frame that the UI thread lost. Record a Perfetto trace with `atrace_apps` set to the app's package and
with callstack sampling, then look at the main thread's longest `Choreographer#doFrame` and its slowest `Record View#draw`.
`adb shell dumpsys gfxinfo <package>` counts late frames. Development builds log each page's transition time and load time as `[screen] …`, but
judge smoothness on a release build.

### Long pages and the first draw

A push draws the new page once, and Android records every view in the scroll content, also the cards far below the fold. The long detail
pages (10,000 to 16,000 px) spent 50 to 55 ms of one frame there, mostly in SVG and Skia views. `removeClippedSubviews` detaches what is out of
view, and the worst navigation frame fell to 32 to 36 ms. React Native clips only the children of the view that sets it, so every wrapper between
the scroll view and the sections sets it too. Mounting the sections one per frame didn't help: the cost is the draw, not the mount.

### A small write redraws a small part

`dataChanged()` is one version for the whole app, so logging a glass of water makes the page in view run its query again. The result goes through
`keepEqual` (`src/screens/keepEqual.ts`): every part that equals the last result keeps the last result's object. With the React Compiler, a component
whose props are the same objects skips its render, so only the water tile and the week card redraw.

```mermaid
flowchart LR
  W[write: log, check-in, sync end] --> V[dataChanged: version + 1]
  V --> Q[focused screen re-runs its query]
  Q --> K[keepEqual with the cached result]
  K -->|equal parts keep their objects| R[compiled components with the same props skip]
  K -->|changed parts are new| D[only those redraw]
```

A value that moves fast stays in the small component that shows it. The sync's progress line, the live heart rate and the minute ticker
(`src/state/liveHr.tsx`, one read of the last 20 minutes every 60 s while Pulse is in front) each have a small store of their own.

### Reanimated and SVG draws on Android

Reanimated 4.5.1 reapplies every animated view's props whenever a native event arrives during a draw, and react-native-svg sends an event the first
time each element draws. For every entry whose view wasn't mounted, Reanimated caught an exception and logged a full stack trace on the UI thread:
about 450 per navigation, with single frames of 3 to 5 seconds. The patch asks `getViewExists` first, as Reanimated 4.7.1 does.

The page's ground is an `expo-linear-gradient` and not a full-screen SVG, because react-native-svg draws on the processor at every redraw.

### Tab switches and react-native-svg

A tab that goes out of view is detached and attached again. react-native-svg dropped each drawing's bitmap when that happened, so every return to
Health drew the orb's four layers again on the main thread: one frame of 88 to 118 ms. The patch keeps the bitmap until a property changes, and the
frame fell to about 30 ms.

### The Pulse Age orb

Drawing about 1,000 particles a frame, on a 2D canvas or in Skia, held a 120 Hz phone at 30 frames a second. In `AgeOrb.tsx` each part (glow, body,
shimmer, rim, two layers of dust) is a static SVG, made once per size, age difference and theme, with at most 640 particles. Only the views around them
move: one linear clock becomes scale, rotation and opacity, so a frame is a few layers and no geometry. `particleLayer` in `orb.ts` puts each particle in
a layer that can turn without crossing the outline. The clock stops when the page loses focus, when the app leaves the front, and after 30 idle seconds.

### One clock for a circle, a label and a buzz

Breathe's circle reads the session's start time on the UI thread and works out one number a frame, which two views turn into a scale and an opacity.
JavaScript wakes only at each stage and each second, for the label and the haptic cue, from the same start time. So the two never drift, and a late
JavaScript frame doesn't stop the circle.

### A chart that pans on the UI thread

The chart explorer builds each series once as a Skia path in data space. Every frame, one matrix from the gesture's shared values maps it to the screen, so
strokes keep their width at any zoom. Axes and labels are a picture recorded from the same values, drawn with Skia fonts, since a `<Text>` over the canvas
can't follow a pan. React hears only where a gesture settled, once, to refit the y axis. The crosshair is a second canvas, so reading a point
never redraws the series.

```mermaid
flowchart LR
  Data[Query: days or minutes] --> Paths[Skia paths in data space, built once]
  Gesture[Pinch / pan / scrub on the UI thread] --> SV[Shared values: start, span, cursor]
  SV --> Matrix[Derived matrix per frame]
  Matrix --> Paths
  SV --> Picture[Axes and grid picture per frame]
  SV --> Cross[Crosshair canvas]
  Gesture -->|settled, scheduleOnRN| JS[React: refit y axis and stats]
  JS -->|new domain| SV
```

### Ring sweeps with a dash offset

A dial sweeps in by drawing the full arc once and uncovering it with `strokeDashoffset` (`SweepArc.tsx`). That is one number a frame, where a growing arc would
need a new path. The gap is twice the arc's length, so rounding never shows a sliver of a second dash. The Skia charts uncover their marks with a moving
clip. `ReducedMotionConfig` at the root ends every animation at once when the person has turned animations off.

### Chart paths Skia cannot parse

Skia throws on a path it can't parse, and a throw while drawing closes the app. A NaN gets into a path when a scale has no width, for example a flat series
whose ends differ only by float noise. The tick functions compare ends at the precision of their own arithmetic, and charts draw through
`src/ui/charts/path.tsx`, which parses once and leaves out a mark it can't parse.

### Render errors must not close the app

Without an error boundary, a render error in a release build closes the app. `unstable_settings.screenErrorBoundary` in the root layout gives every route one
(`src/screens/ScreenError.tsx`): the tabs and the stack stay, and the page offers Back and Try again.

Two mistakes are common enough that `scripts/renderSafety.ts` looks for them: a Skia element outside a `<Canvas>`, and `{a && <X />}` where `a` can be `0` or
`""`, which React Native refuses as text outside a `<Text>`. Write `!!a`.

### Android refresh rate

ColorOS and OxygenOS keep an app at 60 Hz on a 120 Hz screen unless its window asks for more. `plugins/withHighRefreshRate.js` makes `MainActivity` ask for the
fastest mode at the current resolution. The person's own setting still caps it. Check with `adb shell dumpsys SurfaceFlinger | grep activeMode` while Pulse is
in front. The Reanimated flag `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` in `package.json` lets animated values reach the view in the same frame.

## Data

### Health Connect's feed: edits have a day, deletions don't

The change feed gives a written record with its time, and a deleted one as an id only. An edit comes back with the same id, so rows keyed by the record's id are
overwritten, and the sync reads again from the oldest changed record. A deletion names no day. So the sync looks up the deleted ids among the nights, workouts,
logs, blood pressure and glucose it holds, reaches back to the earliest of those days, and replaces what it imported from there on instead of only adding to it
(`dayOfStoredRecords` in `src/health/sync.ts`). The scores stay in place, and stage 2 redoes the days whose inputs changed.

### One bad record refuses the whole read

Health Connect's client checks every record as it reads, and an app can have written one that breaks its rules, such as a workout segment
that ends before it starts. The whole read then fails with `ARGUMENT_VALIDATION_ERROR`. `readAll` (`src/health/connect.ts`) halves the range
until the bad record is alone, leaves it out and goes on. Settings › Data source names the type it left out.

### Time slicing

Import and scoring run on the thread that also handles taps, and awaiting something already resolved never lets a tap in. The long loops await `slice()`
(`src/lib/yield.ts`), which gives the thread back once 12 ms have passed and otherwise costs one clock read. The import's record loops are generators, so the
same code runs in slices on the phone and straight through in a test. Android stops JavaScript timers in the background, and a yield there would never come
back, so slicing happens only while Pulse is on screen.

### Local time without an Intl call each time

`Intl.DateTimeFormat.formatToParts` is slow on Hermes, and a first import needs the local time of hundreds of thousands of instants. `wall()`
(`src/lib/time.ts`) reads the zone's offset once per UTC hour and does the rest with arithmetic. An hour in which the offset changes is read instant by
instant. `time.test.ts` compares the results with Intl's.

### Storage that stops growing

Raw heart rate is most of the database, and every day adds tens of thousands of samples. After each run, `src/background/maintenance.ts` turns days older than
30 days into one mean a minute.

- A day that is imported again is raw again, and the next run compacts it again.
- SQLite keeps freed pages for itself. A new database is made with `auto_vacuum = incremental`, a pragma that has to come before `journal_mode = wal`. An older
  one switches with one full `VACUUM`. `wal_checkpoint(truncate)` then shrinks the write-ahead log that a first import grew.
- Settings › Your data shows the size.

### Units and the clock

Everything is stored in metric. The choice between metric and imperial, and between 12 and 24 hours, is in the profile. Before the person chooses, the phone's
region and clock decide (`src/state/display.ts`).

The conversion sits where a view model reads a stored value (`inUnits` in `src/lib/units.ts`), so averages, scales, goals and sentences all come out in the shown
unit, and no component knows about units. A difference from a baseline, such as skin temperature, is marked `deviation` and scales without the °F offset: +0.5 °C
is +0.9 °F. What a person types goes the other way through `quantity(unit).stored`. The export stays metric.

Times are built from the hour and minute (`clock`, `timeOfDay`), not by Intl's 12-hour form, whose space before AM differs between engines and is missing from our
fonts.

### No `node:crypto` on Hermes

Ids of logged entries come from `newId` (`src/queries/log.ts`), and the pipeline's memo keys are two FNV-1a passes (`src/pipeline/hash.ts`). Neither is a secret: one
has to be unique, the other only has to change when its input does.

## Bluetooth, services and the background

### Live heart rate over Bluetooth

A Fitbit Air with Google Health › Fitbit Air › Connections › Share heart rate on advertises the standard Heart Rate
Service (0x180D) and notifies Heart Rate Measurement (0x2A37) about once a second. Pulse reads it with
`react-native-ble-plx`: `src/health/ble.ts` is one controller for the app (Nearby devices
permission, radio state, scan, connect, subscribe, a 20 s first-beat and 15 s stall timeout, retries with backoff of
2 s doubling to 30 s), `src/health/bleHr.ts` the pure parser, RR cleaning, RMSSD and the 2-minute trace (vitest), and
`src/state/liveBle.tsx` the provider in `AppProviders` that hands screens the bpm at most every 250 ms. The plugin
config is `isBackgroundEnabled: false, neverForLocation: true`, so Android 12+ asks only for Nearby devices and never
location. The band takes one connection at a time and sharing costs its battery: Pulse lets go 30 s after it leaves
the foreground and picks the band up again on return. The chosen band, auto-connect (off by default) and the person's
Stop are kept in AsyncStorage (`pulse.ble.device`, `pulse.ble.autoConnect`, `pulse.ble.stopped`). The local module
`modules/pulse-bt` lists the bonded Fitbit (a band paired to Google Health may not advertise) and opens Google Health
(`<queries>` for `com.fitbit.FitbitMobile`). Live readings are display-only and never written to SQLite. It needs a
development build: Expo Go has no BLE module, and the controller then reports Bluetooth as unavailable.

```mermaid
flowchart TD
  GoLive[Go live: Heart rate or Settings › Live heart rate] --> Perm{Nearby devices granted?}
  Perm -->|no| Ask[Android permission dialog]
  Ask --> Perm
  Perm -->|yes| Radio{Bluetooth on?}
  Radio -->|no| TurnOn[Ask Android to turn it on]
  Radio -->|yes| Scan[Scan 15 s for 0x180D, plus bonded Fitbits]
  Scan --> Pick[Tap the band]
  Pick --> Connect[Connect, discover, refresh GATT if 0x180D is missing]
  Connect --> Sub[Subscribe to 0x2A37]
  Sub -->|first beat within 20 s| Live[Live: parse bpm and RR]
  Sub -->|silent| Retry[Back off and retry, up to 6 attempts]
  Live -->|silent 15 s or dropped| Retry
  Retry --> Connect
  Live --> Flush[Provider flushes to screens every 250 ms]
  Live -->|30 s in background| Release[Let go; reconnect on return]
```

Docs: [react-native-ble-plx](https://github.com/dotintent/react-native-ble-plx), [Expo modules API](https://docs.expo.dev/modules/overview/), [Android Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions).

### The recorder takes the band over

The band takes one connection at a time. When a recording starts, the controller above lets go of the band, and the auto-connect choice stays as it was.
The recorder is a native `connectedDevice` foreground service (`modules/pulse-workouts`), because JavaScript stops in the background. It writes its
samples to a journal file, and JavaScript copies the finished part of that file into SQLite. Every pause, resume and reconnect starts a new sampling epoch,
so nothing is worked out across a gap. Its Robolectric tests need Java 21, because the Android SDK 36 runtime does.
[workout-tracker/README.md](workout-tracker/README.md) has the whole path.

### A notification channel keeps its first settings

Android reads a channel's importance and lock-screen visibility once, when the channel is made. Changing them in code changes nothing on a phone
that already has the channel. `WorkoutService.kt` therefore makes a channel with a new id and deletes the old one.

### Background sync that finishes

`expo-background-task` schedules a WorkManager job, 15 minutes apart at best. Three things stopped it from finishing:

- **A network requirement.** The package asks for a network, and Android cuts the network of an app in the background. The job was stopped with the
  run half done and retried every few seconds, so a 9-second sync took one to two minutes. The patch asks for no network. A job registered before the
  patch keeps its old requirement until it has run once.
- **The phone maker's freezer.** OnePlus, Oppo, Realme, Samsung and Xiaomi freeze an app seconds after it goes to the background, job or no job, and
  Android's own battery exemption doesn't stop them. A stock Android phone keeps the app awake while its job runs. The maker's own switch ("Allow background
  activity") also adds the app to Android's list, which `expo-battery` can read, so Settings › Notifications & background shows whether Pulse is unrestricted
  and opens its App info page.
- **A class that R8 removed.** See "A bug that only a release build shows".

A run is also short, because it does little: nothing new in Health Connect means nothing is read, a sample stored again with the same value marks no day,
and stage 2 goes on from the point it saved in the database. Opening the app went from 17.6 s to about 2 s on 145 days of data, and a background run
with nothing new takes 1.4 s.

```mermaid
flowchart TD
  J[WorkManager job, no network requirement] --> C{Health Connect changed since the last sync?}
  C -->|no, same day| P
  C -->|yes| R[read the window] --> D{samples new or changed?}
  D -->|those days| S1[stage 1 for them]
  D -->|none| P
  S1 --> P[stage 2 from the saved resume point]
  P --> K[save the next resume point]
```

A background run starts without a React tree. `src/background/task.ts` therefore starts telemetry, the language and the display units itself, and `index.ts`
imports it, so that the task exists before anything renders. To follow a run: `adb shell dumpsys jobscheduler <package>` and `adb logcat`.

## AI providers and Google

### Streaming needs `expo/fetch`

React Native's own `fetch` hands over a body only when it is complete, which turns a streamed answer into one late block. The AI SDK gets `expo/fetch`
(`src/coach/net.ts`), whose body is a `ReadableStream`. It is a module of its own, so tests pass their own `fetch` and never load the native one.

### A person's own server is plain HTTP

Ollama and LM Studio serve `http://` on the home network, and Android blocks cleartext by default. `app.json` sets `usesCleartextTraffic` for them. Every
other provider's address is `https://` in the code.

### Pictures are made small before they leave

A photo is scaled and encoded again as JPEG before it goes to the provider: 1024 px on the long side for a meal, 2048 px for a lab report, where small print has to
stay readable. A lab report can also be a PDF of up to 10 MB. The picker's copies in the cache are deleted afterwards.

### Google tokens come from Play services

A browser flow would need a client secret or a server. Play services' Authorization API hands out a token for the app's package name and signing key instead, which is
why both have to match the OAuth client. A refused token has to be cleared from Play services' cache too, or it hands out the same one again.
[google-health-api.md](google-health-api.md) has the setup.

### Sentry in the build

`metro.config.js` wraps `getSentryExpoConfig`, which gives each bundle the id its source maps are found by. The config plugin is our own `plugins/withSentryUpload.js`:
Sentry's plugin fails a release build that has no upload token, and ours leaves it out in that case. [telemetry.md](telemetry.md) has what is sent.

### Search that ignores accents

`match-sorter` folds most accents and misses ł, ß and Cyrillic, so `src/lib/search.ts` folds both sides first and tells it to leave accents alone. One letter
matches only the start of a name. Otherwise it would list half the app.

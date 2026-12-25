# Building and releasing an APK

`pnpm android` is enough for development. This page builds a standalone APK, publishes one as a release of this repository, and says how
an installed app hears of it.

## Before building

- **Know what the phone runs.** It may be running a branch that isn't in `develop` yet, and an APK built from `develop` alone takes
  that work off the phone. Name each APK after its commit, and look for unmerged branches before you build.
- **Keep the signing key.** Android installs an update only over an app signed with the same key, and uninstalling deletes everything
  Pulse has stored. A Gradle release build is signed with the template's `android/app/debug.keystore`.

## Build

On Windows, build in a folder with a short path. Some build files have paths near 250 characters, and Windows stops at 260.

```mermaid
flowchart LR
  W[Worktree in a short path] --> I[Install packages] --> P[Prebuild android/] --> G[Gradle release build] --> C[Check signer and package] --> D[dist/] --> R[Remove the worktree]
```

1. Make the folder from the commit you want:

   ```powershell
   git worktree add --detach C:/pulse-apk <commit>
   ```

2. In it, install the packages. The hoisted layout keeps the paths short, and it has to be there from the first install:

   ```powershell
   $env:CI = 1; corepack pnpm install --frozen-lockfile --prefer-offline --config.node-linker=hoisted
   ```

3. Generate the native project:

   ```powershell
   npx expo prebuild --platform android --no-install
   ```

4. From `android/`, with `ANDROID_HOME` set, build for one kind of processor. `arm64-v8a` fits nearly every phone since 2017, and
   `x86_64` is for emulators:

   ```powershell
   .\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a "-Pexpo.useLegacyPackaging=true" --no-daemon
   ```

   The first build takes 7 to 11 minutes. The APK is `android/app/build/outputs/apk/release/app-release.apk`.

5. Check it with the Android build tools. `apksigner verify --print-certs` must show the same signer as the installed app, and
   `aapt2 dump badging` the right package and version.
6. Copy it to `dist/`, which is git-ignored: `pulse-mobile-<version>-<commit>-arm64.apk`.
7. Install it over the old one with `adb -s <device> install -r <apk>`. The data stays, and Pulse rescores by itself when the scoring
   version changed.
8. Delete the build folder, then run `git worktree prune`.

A second app beside the real one, for testing, takes `EXPO_PUBLIC_ANDROID_PACKAGE` set to another package name before step 3
([testing.md](testing.md)).

Such a build has no Sentry address, so it sends no error reports ([telemetry.md](telemetry.md)).

## Publishing a release

1. **Before the first one, make a signing key of your own.** The template's key is public, so anyone can sign an app that installs over
   yours with it. Keep the new key in `/keystores`, which git ignores, and a copy somewhere safe, because every later release needs it.
   Android refuses such a release on a phone that runs a build with the template's key.
2. Raise `version` in `app.json` and `package.json`, in three numbers such as `1.0.1`, and land it on `develop`. Android's version code
   can stay as it is: only a lower one is refused.
3. Build that commit once per processor, as above: `arm64-v8a`, `armeabi-v7a` and `x86_64`. Name the files
   `pulse-mobile-<version>-arm64.apk`, `-armv7.apk` and `-x86_64.apk`, the names the app looks for (`src/lib/release.ts`).
4. Sign each with your key. `apksigner sign --ks <keystore> <apk>` replaces the signature the build put on it.
5. From that commit, in Git Bash, run `scripts/github-release.sh <version> <apk>…`. It makes the release `v<version>` on this repository and
   uploads the files. It needs `jq`, and a token with write access in `GH_TOKEN` or in git's credential helper.
6. On a phone with the version before, Settings › App › Updates › **Check now** shows the card.

None of this needs an Expo account. The profiles in `eas.json` are for building with EAS instead: sign in to an account of your own and
run `npx eas-cli@latest init`. EAS makes a key for each new project, so give it yours first (`npx eas-cli@latest credentials`).

## How the app hears of a release

```mermaid
flowchart LR
  P[scripts/github-release.sh] --> R[("Releases of pahnkcn/pulse-mobile")]
  O[App opens or comes back,<br/>once a day] --> Q{Newer, with an APK<br/>for this processor?}
  R --> Q
  Q -->|no, or nothing published| N[No card]
  Q -->|yes| C[Update available card] --> D[Download] --> I[Android's installer asks] --> V[New version, same data]
```

`src/state/update.ts` asks GitHub for the latest release of this repository. The request carries nothing about the person, and Settings ›
App › Updates turns it off. *Later* hides the card until the next start, and no version can be skipped.

- **While nothing is published,** GitHub answers 404. That counts as the day's check: no card, no error report.
- **Without a network, or when GitHub refuses** (too many requests), the app keeps the last answer and asks again the next time it opens.
- **The answer is stored with the address it came from,** and an answer from any other address is ignored. A test keeps the address in the
  app and in the script the same.

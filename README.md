<div align="center">

<img src="assets/brand/logo-round.svg" alt="" width="88" height="88">

# Pulse Mobile

**Your Fitbit data, scored on your Android phone.**

Pulse reads your Fitbit data from Health Connect, works out daily scores on the phone, and keeps everything there.<br>
There is no server and no account.

[![CI](https://github.com/pahnkcn/pulse-mobile/actions/workflows/ci.yml/badge.svg)](https://github.com/pahnkcn/pulse-mobile/actions/workflows/ci.yml)
[![Licence](https://img.shields.io/badge/licence-PolyForm%20Noncommercial-blue)](LICENSE)

</div>

## What it does

**Every day**
- Recovery, Day Strain and Sleep Performance, with a Strain Target for the day and a bedtime for the night
- Stress and Energy Bank through the day
- Health Monitor: last night's vitals against the range your own nights have set
- Pulse Age and Pace of Aging, updated weekly
- Training Load, Training Readiness and HRV Status

**Your health records**
- Blood tests, typed in or read from a photo or PDF by your own AI provider, with metabolic markers
- Blood pressure and glucose from Health Connect, menstrual cycle, weight and body composition
- ECG and irregular rhythm notifications from the Google Health API, if you connect it

**Things you do**
- Record a workout with live heart rate from the band, or a strength session set by set
- Breathing exercises and an HRV reading on demand
- Log food by hand or from a photo, water, weight, and a daily journal that shows what moves your Recovery
- Goals, a weekly plan, trends, weekly and monthly reports, a timeline and home-screen widgets
- Ask the Coach, a chat that uses your own AI key

Pulse speaks English, German, French, Spanish, Brazilian Portuguese, Russian, Polish, Italian and Thai.

Pulse isn't a medical device. Its scores are estimates from a wrist sensor and don't diagnose anything.

## How it works

```mermaid
flowchart LR
  F[Fitbit band] --> G[Google Health app]
  G --> HC[(Health Connect)]
  HC -->|read| S[Import]
  A[Google Health API<br/>ECG, rhythm, missing HRV] -.->|optional| S
  S --> DB[(SQLite on the phone)]
  DB <--> P[Scoring pipeline]
  DB --> UI[Screens and widgets]
  UI -.->|a workout you record| HC
```

[docs/architecture.md](docs/architecture.md) follows the data through the app. [docs/engine.md](docs/engine.md) has the
formula of every score, and [docs/adr](docs/adr/) the reasons behind the larger choices.

## What leaves the phone

| What | Where | When |
|---|---|---|
| Error reports with codes and no health data ([details](docs/telemetry.md)) | Sentry | Only in builds made with a Sentry address; Settings › App › Privacy turns them off |
| What you ask the Coach and the data it needs to answer, meal photos, lab reports | The AI provider whose key you enter, or your own server | Only when you use those features |
| A request for ECG, rhythm and HRV records | Google Health API | Only after you connect it |
| A check for a new release of this repository | GitHub | Once a day; Settings › App › Updates turns it off |
| The sessions of workouts you record in Pulse | Health Connect, on the phone | Only if you allow it to write workouts |

## Install

You need a phone with Android 9 or later. Up to Android 13, install Health Connect from the Play Store first; from Android 14
it is part of the system.

APKs go on the [releases page](https://github.com/pahnkcn/pulse-mobile/releases). None is published yet, so for now you build
the app yourself, with Node 24 and Android Studio:

```sh
git clone https://github.com/pahnkcn/pulse-mobile.git
cd pulse-mobile
corepack enable
pnpm install
pnpm android
```

That installs a development build, which needs the dev server running. [docs/releases.md](docs/releases.md) explains how to
build a standalone APK.

On the phone, let the Google Health app share with Health Connect. Then open Pulse, tap **Connect Health Connect** and
allow every permission, past data included. Pulse imports the last 180 days. To look around first, choose **Explore with
sample data**.

To build under your own package name, copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_ANDROID_PACKAGE`. On an
existing checkout, run `npx expo prebuild --platform android --clean` afterwards. The
[Google Health API setup](docs/google-health-api.md) needs this, because Google ties access to a package name and a signing key.

## Working on it

[CONTRIBUTING.md](CONTRIBUTING.md) covers the set-up and how a change lands. [AGENTS.md](AGENTS.md) has the rules of the
code, for people and coding agents alike, and says which doc to read when. [CONTEXT.md](CONTEXT.md) defines the words.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE): free for any noncommercial use. The notices at the top of that file belong with every
copy of the app or its code. See also [Security](SECURITY.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

<sub>Pulse Mobile is an independent project, not affiliated with or endorsed by Fitbit, Google, WHOOP, Bevel, Garmin or any other
wearable maker. The code names other products only to cite what they publish.</sub>

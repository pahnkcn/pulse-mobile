# Security policy

Pulse Mobile holds health data on the phone, so security reports are taken seriously.

## Reporting a vulnerability

Report it privately at <https://github.com/pahnkcn/pulse-mobile/security/advisories/new> (**Security › Report a vulnerability** on
this repository). If GitHub doesn't offer you that form, ask [@pahnkcn](https://github.com/pahnkcn) on GitHub for a private way to
reach them, and leave out every detail until you have one. Keep the problem out of public issues, discussions and pull requests.

Say what you found, how to reproduce it with sample data, and what someone could do with it. Never send real health data or
an exported file. One person maintains this app in their spare time, so allow a week for a first answer.

## Supported versions

Only the latest commit on `develop` and, once there is one, the latest release are supported.

## Scope

In scope, for example:

- Another app, or someone without the unlocked phone, reading Pulse's data.
- Health data or keys leaking through logs, error reports, exports, backups or the network. Keys belong in
  `expo-secure-store`, and the Google Health access token stays in memory.
- Pulse writing anything to Health Connect besides the workouts recorded in Pulse, or reading more than it was allowed to.
- Pulse reading any Google Health API type other than ECG, irregular rhythm and heart rate variability.
- Data sent to an AI provider that the person didn't choose, or without them using the feature.
- The update check or its download pointing anywhere but this repository's releases.

Out of scope:

- Attacks that need a rooted phone, or an unlocked phone in someone else's hands.
- Scanner findings without a demonstrated impact.

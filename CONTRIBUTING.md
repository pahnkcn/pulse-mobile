# Contributing to Pulse Mobile

Bug reports, fixes, translations, screens and better formulas are all welcome. [AGENTS.md](AGENTS.md) has the rules of the
code, for people and coding agents alike. This page covers what comes before and after the code.

## Before you start

- **Talk first about big changes:** a large feature, or a change to how a score is computed. Open an
  [issue](https://github.com/pahnkcn/pulse-mobile/issues). While issues are closed, open a draft pull request that holds the idea
  and no code yet.
- **Licence.** Pulse Mobile is source-available under [PolyForm Noncommercial 1.0.0](LICENSE). Your contribution is licensed
  under the same terms.
- **Security problems** go through [SECURITY.md](SECURITY.md), never a public issue.
- Be kind: see the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need Node 24, Android Studio, and a phone or emulator. pnpm comes with Node's corepack, at the version `package.json` pins.

```sh
git clone https://github.com/pahnkcn/pulse-mobile.git
cd pulse-mobile
corepack enable
pnpm install
pnpm android
```

Health Connect is a native module, so Expo Go can't run Pulse. An emulator has no Fitbit data: choose **Explore with sample
data** on the first screen for 180 days of a made-up person.

## How a change lands

```mermaid
flowchart LR
  branch[Branch off develop] --> commit[Small signed-off commits]
  commit --> checks[Typecheck, lint, tests]
  checks --> look[Look at it in an emulator or on a phone]
  look --> pr["Pull request into pahnkcn/pulse-mobile develop"]
  pr --> ci[CI green, review]
  ci --> merge[Merge commit]
```

1. Branch off `develop`: `feat/short-name`, `fix/short-name` or `docs/short-name`. One topic per branch.
2. Write [Conventional Commits](https://www.conventionalcommits.org/) under your own name and email, and sign them off with
   `git commit -s` ([Developer Certificate of Origin](https://developercertificate.org/)).
3. Run `pnpm typecheck`, `pnpm lint` and `pnpm test`. [docs/testing.md](docs/testing.md) covers the bundle check, the tests
   that always fail on Windows, and how to update the golden hashes after a score change.
4. For a change to a screen, look at it in an emulator or on a phone and attach a picture made with sample data.
5. For a change to a score, follow the checklist in [AGENTS.md](AGENTS.md#changing-a-score).
6. Open the pull request into `develop` of `pahnkcn/pulse-mobile`. GitHub may preselect another repository as the base, so check
   it before you create the request. Fill in the template, including which AI tools helped. AI help is welcome; say so.

## Translations

Copy lives in `src/i18n/locales/<language>/`, and every language carries every key. [docs/i18n.md](docs/i18n.md) has the
rules, the words that stay in English, and the Thai glossary.

## Data and pictures

- Use sample data in issues, pictures and test fixtures. Never post real health data or an export.
- Describe other apps in words instead of adding screenshots of them.

# The Pulse engine

How each score is worked out: what goes in, the formula, when it stays empty, and where it lives. The kernels are in
`src/core/engine`, and `src/pipeline/engine.ts` feeds them. The reasons behind the larger choices are in [adr/](adr/). When a
number here and the code disagree, the code is right and this page needs fixing.

`SCORING_VERSION` in `src/pipeline/types.ts` is the current version, with one line in its comment for every change since the
first.

```mermaid
flowchart LR
  N[Night: stages, HRV, resting HR] --> SP[Sleep Performance]
  SP --> R[Recovery]
  N --> R
  H[Heart rate, steps, workouts] --> DS[Day Strain]
  H --> TL[Training Load]
  R --> ST[Strain Target]
  DS --> ST
  DS --> SN[Sleep Need]
  SN --> SP
  H --> S[Stress]
  N --> S
  S --> EB[Energy Bank]
  N --> EB
  H --> PA[Pulse Age]
  N --> PA
  R --> J[Journal insights]
```

## What every score shares

- **Day.** A day runs from local midnight to local midnight. A night belongs to the day you wake on.
- **Main sleep.** The longest sleep of the day, the earlier end on a tie. The others are naps.
- **Fitbit's numbers count.** HRV is Fitbit's nightly value and resting heart rate its daily value, so Pulse judges the
  numbers the Fitbit app shows. A day without Fitbit's resting heart rate takes Pulse's own estimate from the night, moved up
  by the average gap between the two over the last 60 nights (at least 5) (`src/pipeline/restingHr.ts`).
- **Max heart rate.** The person's own. Without one, 208 − 0.7 × their age on that day, raised to the highest their workouts
  had shown by then ([ADR 0002](adr/0002-one-max-heart-rate-as-of-the-day.md)). It is learned once a week from a year of
  workout heart rate: the 99.5th percentile of at least 600 readings, moving only up and only by 2 bpm or more.
- **Zones.** Zone 1 to 5 start at 50, 60, 70, 80 and 90 % of max heart rate, or at five bounds the person sets.
- **Baselines.** Recovery's are running averages that weigh recent nights more, limit how far one odd night can pull, and have
  a floor under their spread (`src/core/scoring/baselines.ts`). Stress ranks against the last 30 days instead.
- **Rounding.** Half away from zero, everywhere (`roundHalfAway`).
- **Early days.** A score shows from the first day it can be computed and is marked Provisional until it has settled.

## Sleep Performance

`src/core/engine/sleep.ts`, [ADR 0004](adr/0004-sleep-performance-on-published-marks.md). 0 to 100, from six parts between 0 and
1. A part without data is left out and the other weights share its place.

| Part | Weight | Nothing | Full marks |
|---|---|---|---|
| Time asleep | 0.35 | | the night's Sleep Need; the share is cubed |
| Deep sleep | 0.20 | | the age's share of the sleep goal; squared |
| REM sleep | 0.20 | | 20 % of the sleep goal; squared |
| Heart-rate dip | 0.10 | 10 % | the age's target |
| Efficiency | 0.075 | 70 % | 90 % |
| Continuity | 0.075 | five awakenings | none or one; each further one costs a quarter |

- The deep target falls with age from 15 % under 30 to 9 % (men) or 10 % (women) from 70. The dip target falls from 30 % to
  24 % or 25 %.
- An awakening lasts more than 5 minutes.
- The dip compares heart rate asleep with waking heart rate outside workouts over the last 60 days.
- A night without stages is scored on time asleep and the parts that need none.

**Sleep Need** is the goal, plus sleep for the day's strain, plus half the debt (at most an hour), held to 6.5 to 11 hours. A
goal the person set outside that range is respected. The strain part is `1.7 h / (1 + e^((17 − S) / 3.5))` with S the Day Strain
on a 0 to 21 scale.

**Sleep Debt** adds up sleep minus goal over 7 days, naps included. Last night weighs 1 and each night before it less
(`e^(0.3·j)`). A day without sleep data is skipped.

**Sleep goal.** Set by the person, or automatic. Automatic starts from age (8 h under 30, down to 7 h from 70) and later takes the
average sleep of the best-recovered 15 % of the last 90 nights.

**Sleep Consistency** is the Sleep Regularity Index over 7 nights
([algorithms/sleep-regularity.md](algorithms/sleep-regularity.md)). It isn't part of Sleep Performance.

## Recovery

`src/core/engine/recovery.ts`, [ADR 0003](adr/0003-recovery-on-robust-baselines.md). 1 to 100:

`0.4 · HRV + 0.3 · resting heart rate + 0.3 · Sleep Performance`, less what a raised breathing rate or skin temperature takes off.

- HRV is judged as its logarithm. HRV and resting heart rate each become 0 to 100 through `100 / (1 + e^(−2z))`: 50 at the
  person's usual, 88 one standard deviation better, 12 one worse.
- Breathing rate takes off nothing up to one standard deviation above usual, then 5 points for each further one, at most 10. Skin
  temperature takes off `30 · atan(z / 10)`: 3 points at one, 9 at three. A low reading of either adds nothing.
- It needs HRV, resting heart rate, a scored night, and one earlier night of each. It is Provisional until the HRV and resting
  heart rate baselines hold 14 nights.
- After more than 14 days without a night a baseline counts as only 4 nights old, so it adapts quickly and is Provisional again.
- Bands: green from 67, yellow from 34, red below.

## Day Strain

`src/core/engine/dayLedger.ts` and `strain.ts`, [ADR 0001](adr/0001-day-strain-counts-work-above-the-sitting-pulse.md).

`16 · atan(steps / 7000) + 66 · atan(U / 20000)`, a percent. It can reach about 129. Rings fill at 100 and the label shows the real
value.

- U adds up seconds times a weight that grows with heart rate: 0 to 1 below Zone 1, 2 in Zone 1, then rising to 20 at max heart rate.
- A recorded workout counts in full. Outside one, a waking minute counts only from the **work line**: 25 bpm above the person's
  sitting pulse, or Zone 1 when that is higher. The sitting pulse is the median of the last 14 days' still, waking heart rate.
- Steps count in minutes that heart rate didn't. A second under two workouts counts once. A waking reading stands for at most
  10 minutes.
- The day's curve is stored with the value, and the chart draws that curve.

**Workout strain** is `66 · atan(U / 20000)` over the workout alone.

**Heart-rate recovery** is the fall one and two minutes after a workout ends, from the highest reading of its last minute, when it
ended in Zone 4 or 5 ([ADR 0005](adr/0005-heart-rate-recovery-at-one-and-two-minutes.md)). Heart rate older than 30 days is kept as one
mean a minute, so a rescore makes the fall of those workouts larger: by about 6 bpm after one minute and 4 after two on the sample data.

## Training Load

`src/core/engine/load.ts`, [ADR 0006](adr/0006-one-training-load-from-observed-days.md). Each day's load is its workouts' TRIMP
(Banister, with each sex's own factor).

- Two running averages, over 7 and 42 days, taken over the days that were measured. A worn day without a workout is 0. A day the
  band was off is left out. Worn means heart rate in at least 12 hours.
- The ratio of the two is averaged over a week. Below 0.8 reads low, from 1.25 high, from 1.45 very high.
- Between those lines the status follows how the 42-day average moved over 28 days, where less than 10 % is no change.
- There is no status before about two weeks of data.

It describes load. It doesn't predict injury.

## Strain Target

`targetBase` and `targetRange` in `strain.ts`. The base is the last 14 days' strain, each day weighing three quarters of the one after
it, over the measured days only. Recovery moves it by up to 30 % either way and widens the range. The low end stays within 20 to
120 and the high end within 40 to 120. With fewer than 7 measured days it is an estimate.

## Stress

`src/core/engine/stress.ts`, [ADR 0007](adr/0007-stress-reads-sitting-still-minutes.md). 0 to 100 for each 6 minutes of the day.

- By day it reads only minutes sitting still, and ranks their heart rate among the still minutes of the last 30 days. There is no
  value while moving, in a workout, or for 30 minutes after one.
- Asleep it reads the sleeping heart rate on the same scale.
- An HRV reading from the last 36 minutes makes up 40 % of the value. Health Connect has one a night from Fitbit, so this touches
  only the slots after it.
- The day's average uses waking time and needs an hour of it. Medium starts at 30, high at 60.
- Provisional until the readings span 30 days with at least 5 days of data.

## Energy Bank

`src/core/engine/energyBank.ts`, ADR 0007. A level from 1 to 100 that runs on from day to day.

- Sleep charges it, 80 points for a night as long as the sleep goal, slower when stress is high.
- Awake it charges a little at a stress of 10 or less, drains at 30 or more, and moves on a straight line between. It uses the
  whole day's heart rate here, walking and workouts included, because moving costs energy.
- Charging slows above 60 and draining slows below 40.
- Shown from the eighth day. Provisional on a day with 3 waking hours or more without heart rate.

## Pulse Age and Pace of Aging

`src/core/engine/pulseAge.ts`, [ADR 0008](adr/0008-pulse-age-without-birthday-jumps.md).

Pulse Age is the person's age plus the years that eight habits and measures add or take away over 28 days. Each has a mortality
hazard ratio from published studies, turned into years as `10 · weight · ln(hazard ratio)`.

| Factor | Neutral at | Weight |
|---|---|---|
| Sleep a day, naps included | 7.5 h (up to 9 h is as good) | 0.879 |
| Sleep Consistency | 70 | 1 |
| Steps a day | 8,000, falling from age 55 to 6,000 at 65 | 0.4773 |
| Cardio a week, minutes in Zone 4 and 5 counted twice | about 150 min | 0.695 |
| Strength a week | about 10 min; less never adds years | 1 |
| Resting heart rate | the age's and sex's average | 0.7066 |
| VO2 max | the age's and sex's average | 1 |
| Lean mass | the age's and sex's average | 1 |

- The four weights below 1 allow for factors that overlap. They come from Lee et al., arXiv:2611.08568 §4.1.3. The published
  calibration is for that study's own model; this mix of eight factors has not been calibrated on a cohort.
- It needs five factors. A missing one adds nothing. Cardio needs 14 worn days. VO2 max comes from Fitbit, and the latest reading
  stands for 90 days. Without a strength session in the 28 days, strength counts as missing.
- What a factor can add or take away has a limit. More steps stop helping 2,000 above the neutral mark, and a lower resting heart rate 10
  bpm below it. Only a high VO2 max has no limit.
- It is stored on Sundays and carried through the week. Until there is a first one it is worked out again every day.
- **What if** compares each habit below its target with reaching it: the steps reference, 7.5 hours of sleep, 150 cardio minutes and
  40 strength minutes a week. First comes the habit that would save the most years and is already reached part of the time.

**Pace of Aging** is 1.0 plus how much this week's years differ from their own average over the last 26 weeks. It needs 8 weeks and is
Provisional before 26. A difference under 0.3 reads as steady (`PACE_NOISE`), because uneven weeks alone move a steady person
that much.

## Health Monitor

`src/core/engine/monitor.ts`, [ADR 0009](adr/0009-health-monitor-judges-by-recoverys-baselines.md). Last night's resting heart rate, HRV,
breathing rate and skin temperature, each against the baseline Recovery keeps for it from the nights before.

- In range is within two standard deviations, so about one ordinary night in twenty falls outside. HRV is judged as a ratio, and only
  a low one is flagged.
- A vital has a range from its seventh night. Until 14 nights, or after a long gap, the range is Provisional. The count on screen is out
  of the vitals that have one.
- A notification needs two settled vitals out of range, or one past three standard deviations (`src/background/smart.ts`).

The illness signal is separate (`src/core/scoring/illness.ts`): at least two vitals two standard deviations towards illness, against
the 30 nights before. A logged reason such as alcohol or a late workout holds it back.

Blood oxygen isn't shown because Fitbit doesn't write it to Health Connect. Blood pressure has its own rules
([algorithms/home-bp.md](algorithms/home-bp.md)).

## Usual values and changes

How a screen says whether a number is ordinary. These run when a screen opens, so they need no `SCORING_VERSION`.

- **Usual range:** one standard deviation either side of the person's average (`usualFor` in `src/queries/common.ts`). HRV, resting heart
  rate and breathing rate use Recovery's baseline. Everything else uses the 30 days before, from 7 values on.
- **A day's arrow** is coloured good or bad only outside the usual range. Before there is one, the arrow stands without a colour.
- **A change between two averages** is coloured only when it is larger than the days' own ups and downs explain nine times in ten
  (`changeNoise` in `src/lib/trend.ts`, from 14 values). Days that resemble the one before raise that line.

## Clear effects: journal insights, chips and drivers

`src/core/engine/compare.ts`, [ADR 0010](adr/0010-clear-effects-allow-for-every-habit-compared.md). One rule says whether a habit goes with a
different score. It shows what goes together, never what causes what.

1. The average of the days after a yes, less the average of the days after a no (Welch's t). It needs 5 days of each.
2. Days that move together count as fewer days, so a habit kept through one good fortnight doesn't look proven.
3. Every habit compared with the same score is judged together (Benjamini–Hochberg), so about one clear effect in ten is chance.

An effect that isn't clear is grey and says so in words. The difference and the day counts still show.

| Where | What is compared |
|---|---|
| Journal insights (`engineJournalImpact` in `src/pipeline/engine.ts`) | each behaviour with the next day's Recovery, HRV and Sleep Performance, over the 90 days before |
| Recovery's behaviour chips (`src/queries/mobileExtras.ts`) | yesterday's 33 %+ Strain, a workout before 8:00, and waking within 30 minutes of the usual time, with today's Recovery |
| What moves blood pressure and glucose (`core/algorithms/drivers.ts`) | behaviours, a short night, a harder day and a more stressful one with the morning reading or the day's average ([algorithms/drivers.md](algorithms/drivers.md)) |
| Activity Cost (`core/algorithms/activityCost.ts`) | the morning after each kind of workout with the mornings after rest days |

The weekly report picks its journal line from the same results.

## Minutes and averages of a day

`src/health/derive.ts`, worked out during the import because Health Connect doesn't carry them. A new rule here raises `IMPORT_VERSION`.

- **Average heart rate** is an average over time. A reading counts until the next one, for 10 minutes at most, so a workout read every
  second doesn't outweigh the rest of the day.
- **Active Zone Minutes:** 1 for a minute from 40 % of heart-rate reserve, 2 from 60 %.
- **Active minutes:** 60 steps or more in the minute, or heart rate from 40 % of the reserve, in a stretch of at least 10 minutes. Shorter
  stretches count as light.
- **Light minutes:** some steps, or heart rate from 30 % of the reserve.
- **Sedentary minutes:** no steps and heart rate below 30 % of the reserve, outside sleep and workouts. A minute without a reading takes the
  last one, up to 10 minutes old. After that the band counts as off, and an unworn minute is never sedentary.

## Extras

These are older than the engine and read its numbers. Several are modelled on published descriptions of other brands' features, with
constants that are guesses; each file says which.

| On screen | Code | How |
|---|---|---|
| HRV Status | `core/algorithms/hrvStatus.ts` | the 7-night average against the 60 nights before it, from 21 nights |
| Training Effect | `core/algorithms/trainingEffect.ts` | peak EPOC, estimated from heart rate, against fitness. 0 to 5 |
| Recovery Time | the same file | hours from Training Effect, up to 96, counted down faster in good sleep |
| Training Readiness | `core/algorithms/trainingReadiness.ts` | sleep, recovery time, HRV Status, load, sleep and stress of the last days. At most 30 above its weakest part |
| Training Status | `core/algorithms/trainingStatus.ts` | the VO2 max trend over 28 days, load and HRV Status |
| Bedtimes | `core/algorithms/sleepPlanner.ts` | tonight's need through the usual efficiency and time to fall asleep |
| VO2 max level | `core/algorithms/fitnessLevel.ts` | the percentile for age and sex (FRIEND 2015), on straight lines between the decades' tables, so no birthday moves it |
| Fitness Age | the same file, `zoneBouts.ts` | resting heart rate and the week's active minutes, from 4 days of each. A minute counts inside a workout or a stretch of at least 10 |
| Lean and fat mass | `core/algorithms/bodyComposition.ts` | the average weight and body fat of the same 28 days as Pulse Age's lean mass |
| Activity Cost | `core/algorithms/activityCost.ts` | the next morning's Recovery against rest days, per kind of workout, from 4 sessions. Clear only by the rule above |
| Detected activities | `core/algorithms/autoWorkout.ts` | 10 minutes or more at 30 bpm above resting. Shown only; Day Strain already counts them |
| Weekly plan, streaks, reports | `weeklyPlan.ts`, `streaks.ts`, `reports.ts` in `core/algorithms` | sums and runs over stored days |

Two older numbers are still worked out and never reach a screen: a 0 to 3 stress (`core/algorithms/stress.ts`), which Training Readiness and
Recovery Time read, and a 0 to 100 *Effort* (`core/scoring/strain.ts`), which no score reads any more.

There is no forecast of tomorrow's Recovery. One was worked out every day until version 49. It beat the person's own 14-day average only for
someone whom a hard day costs about ten points, and was no better or worse for everyone else.

The scores that are worked out when a screen opens, such as muscular load, labs, glucose, blood pressure and the cycle, have a page
each in [algorithms/](algorithms/).

## Names in the code

The code keeps older names where a rename would touch stored data.

| On screen | In code |
|---|---|
| Sleep Performance | `sleepScore`, stored as `sleep.performance` |
| Sleep Need, Sleep Debt | `sleepNeeded` / `needMin`, `sleepBank` / `debtMin` |
| Sleep Consistency | `sri`, `consistency` |
| Training Load | `training_load.cardio`, `CardioLoadRow` |
| Strain Target | `targetRange`, column `strain_target` |
| Pulse Age | column `healthspan` |

Comments name four sources. *The web app* is what the screens and queries were first ported from. *halo* is the app where the import, the
storage and the older kernels came from. *noop* is an open-source app that some of those kernels were ported from. *The reference study* is
a private set of notes on another wearable app's metrics. None of them is in this repository, and none is a target to match. The engine
started from the study and has left it wherever a fix below or an ADR says so.

## Fixes

Where the engine deliberately differs from the study it started from. Code comments cite these as "fix N", so the numbers stay.

| # | The source | Pulse |
|---|---|---|
| 1 | EPOC grows while heart rate is below resting | It decays |
| 2 | Strain has no upper end and the ring overdraws | The ring stops at a full turn; the label shows the value |
| 3 | Energy Bank starts at 0 on a new install | It runs for 7 days before it is shown |
| 4 | Cycle variability assumes age 40 | Not ported |
| 5 | Blood panel rows depend on the database's order | Not ported |
| 6 | Three rounding rules | One: half away from zero |
| 7 | A missing sleep goal reads 7.5 h | 7.5 h stays the fallback. Onboarding saves the age's goal, and the profile's goal is used |
| 8 | Recovery held to 1 to 100 | Kept; not a fault |
| 9 | Pulse Age adds factors from separate studies | Fixed overlap weights. A missing factor adds nothing. Five are needed |
| 10 | Skin temperature on an assumed body baseline | Health Connect's difference from the sensor's own baseline |
| 11 | Energy burned ignored in an energy estimate | Not ported |
| 12 | Sleep segments sorted ambiguously | By start, then end, then stage |
| 13 | Two sleeps with one start can both be the main one | The longer; the earlier end on a tie |
| 14 | Sleep debt weighed from the oldest night | From the newest, so last night always weighs 1 |
| 15 | Stress slots start at UTC midnight | At local midnight |
| 16 | TRIMP added up in random order | In time order |
| 17 | A calibration badge changes nothing | Provisional until settled: Recovery 14 nights, Stress 30 days |
| 18 | Single-precision arithmetic | Double |
| 19 | Sleep need rises with strain relative to the person's usual | With the day's own strain, and half the debt instead of a quarter |
| 20 | Training Load starts at zero and counts an unworn day as rest | Averages over measured days only (ADR 0006) |
| 21 | Walking reads as stress; Energy Bank jumps at a stress of 20 | Still minutes only; a straight line from 10 to 30 (ADR 0007) |
| 22 | Pulse Age jumps on birthdays; pace is Pulse Age over age | Straight lines between age bands; pace is a change (ADR 0008) |
| 23 | A vital is normal within one standard deviation of the last 30 nights, tonight included, which three ordinary nights in four break | Within two of Recovery's baseline from the nights before (ADR 0009) |
| 24 | Each habit is tested on its own at 70 %, so with ten habits nearly everyone is shown an effect that isn't there | Every habit of one score judged together; about one clear effect in ten is chance (ADR 0010) |

# Sleep regularity (Sleep Consistency)

Since `SCORING_VERSION` 39 the Sleep Consistency on every screen is the Sleep Regularity Index (SRI): how often you are in
the same state, asleep or awake, as 24 hours earlier.

`SRI = −100 + 200 × share of minutes in the same state 24 hours apart` (Phillips et al. 2017, Sci Rep 7:3216)

100 is the same sleep times every day and 0 is no pattern. A value below 0 is possible and shows as 0 (`sriDisplay`).

Code: `src/core/algorithms/sleepRegularity.ts` (the index), `sleepRegularity` in `src/pipeline/scores.ts` (the window and
its coverage), `engineSleepRow` in `src/pipeline/engine.ts` (what the screens read). `SleepRow.sri` keeps the raw value and
`SleepRow.consistency` the shown one, rounded to a tenth.

```mermaid
flowchart LR
  S[Sleep sessions: main sleeps and naps] --> P[7 periods, local noon to noon, ending on the day]
  P --> C{The middle of a main<br>sleep in the period?}
  C -->|both periods of a pair| M[Compare each minute with 24 h later]
  M --> R[Up to 6 pairs pooled: Sleep Consistency]
  M --> N[Newest pair: Pulse Age]
```

## The window

- **Noon to noon.** A night belongs to the day you wake up on, so a period that starts at noon holds the whole night. The
  measure before version 39 laid each night on its own midnight-to-midnight day, which dropped every minute asleep before
  midnight: 19:00 one night and 23:59 the next, up at 07:00, read 100. It reads 58.5 now.
- **Coverage.** A period counts when its night was recorded: the middle of a main sleep falls in it. A pair needs both of
  its periods, so it takes two nights in a row. A nap does not make a period count: with the band off that night, the whole
  night would read as awake. Heart rate does not decide either: halo asks for 720 minutes of it, which a band worn only to
  bed never reaches.
- **Naps count** as sleep.
- **Time awake during the night counts as asleep:** a session counts from its start to its end. On the 180-day demo seed that
  reads 2.1 points higher on average (7.7 at most) than the asleep stages alone. The study behind the marks below did count
  wakes.

## Pulse Age

Pulse Age averages 28 days, so it takes each day's newest pair only: last night against the night before. Averaging the
7-night values would count each pair of nights up to six times. Every pair has 1,440 minutes, so the mean of the pairs is
the SRI of the whole window. The reference, where the factor adds no years, is 70 (`src/core/engine/pulseAge.ts`).

## The marks, 80 and 70

Windred et al. 2024 (Sleep 47(1), PMC10782501) measured the SRI of 60,977 adults with a wrist accelerometer: the median was
81.0, the middle half 73.8 to 86.3, and the least regular fifth was below 71.65. So Optimal (80 and up) is about the more
regular half, and Poor (under 70) sits inside the least regular fifth. The Weekly Plan's target is 80 as well.

Do not compare it with every published SRI: Cribb et al. 2023 (eLife 12:RP88359) compute it another way and get a median
around 60.

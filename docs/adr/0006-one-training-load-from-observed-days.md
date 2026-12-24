# One training load, from the days that were observed

The Pulse engine follows a reference study, and its load model starts both averages at zero, reads a day the band was off
as rest and compares a four-day average with a three-week one. The same steady plan then reads three times too high in its
first week, one unworn week looks like detraining, and a plan repeated every week changes status about 75 times in three
months. The app also carried a second model with other windows and other marks for Training Readiness, Training Status and
the coach, and the two disagreed on 46 of 160 sample days. We keep one model: short-term load over 7 days and long-term over
42, each the mean of the days that were observed, and a ratio averaged over a week. Every reader uses its bands: 0.8, 1.25
and 1.45. The Strain Target's base counts every day the band was worn or whose load is known, once each. That is one day more
than the load model: a person's first day has no resting heart rate baseline yet, so its load is unknown, but its Strain is
measured.

## Considered options

- **Keep the study's averages and hide the first six weeks.** The ratio still swings with the weekday, and an unworn day
  still reads as rest.
- **halo's 7 and 28 day means.** They leave unworn days out, but a weekend-only plan swings between 0.57 and 1.53 for as
  long as it lasts.
- **7 and 42 days without the weekly mean.** It answers a doubled load on day 3 instead of day 7, but the weekend-only plan
  still swings between 0.72 and 1.30.
- **Fill an unworn day with the usual load.** It gives the same ratio, but stores a load nobody measured.

## Consequences

- The ratio answers a sudden change a few days later than before.
- Garmin's marks (0.8 to 1.5) no longer apply, because they belong to Garmin's ratio. Doubling the load peaks at 1.43 here.
- The words about injury risk go: the ratio describes load, and the evidence that it predicts injury does not hold up.
- The whole history is rescored once.

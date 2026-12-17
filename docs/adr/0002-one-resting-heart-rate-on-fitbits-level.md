# A day has one resting heart rate, on the level of Fitbit's value

Health Connect gives a day up to two readings of a heart at rest: Fitbit's value, and the sleeping pulse, which reads several bpm lower. Pulse put both under one name. A day without Fitbit's value took the sleeping pulse as it was, so a missing number looked like a very good night, pulled the person's usual range down for the days after it, and made the first weeks of Fitbit's values read as a raised pulse (Recovery 7 to 16 points too low on average). A day now has one resting heart rate, on the level of Fitbit's value, since that is the number the Fitbit app shows. A day without it takes a stand-in learned from the person's own earlier days: their usual sleeping pulse, plus the usual difference between the two readings, plus the share of last night's change that usually shows in Fitbit's value. The screens call it Estimated, and the day is scored again when Fitbit's value arrives. Someone Fitbit has never given a value keeps the sleeping pulse as their whole line, with no mark. When Fitbit's value starts later, the days before it keep the numbers they were shown with, and a later day is compared with them moved up by the usual difference.

## Considered options

The numbers are for simulated histories in which Fitbit's value moves as published Fitbit data does, on 64 days that lost it. The stand-in puts Recovery 4 points off on a typical one and 13 at most, and gives Health Monitor's status wrong on 14 of 65.

- **The sleeping pulse as it is, the rule until version 38.** 10 points off on a typical day and 30 at most, and a wrong status on 47.
- **Fitbit's last value carried forward.** 11 points off and 28 at most: it misses the one night that was different, which is the night Recovery is for.
- **One difference for everyone.** The difference is the person's own, and one day with both readings is enough to start learning it.
- **No value on such a day.** Recovery needs a resting heart rate, so it would be gone too, on every morning Fitbit's value comes late. We found nothing that says how late it usually comes.
- **A usual level read only from days with both readings.** It goes stale in a long run without Fitbit's value: 20 points off at most.
- **Estimated days left out of the usual range.** Slightly less accurate, and a long run without Fitbit's value would leave no usual range at all.
- **The days before Fitbit's value started moved up for good.** People's past numbers would change without anything new about those days. Only the comparison needs them on one level.

## Consequences

- A morning's Recovery can move when Fitbit's value arrives, by about the amounts above.
- Recovery, Health Monitor, Fitness Age, Pulse Age, Training Readiness, the reports, the day's zones and every graph and page read the same number from one place.
- Averages and graphs show the days from before Fitbit's value started moved up, and graphs mark them as estimates. So a graph can give such a day a higher number than the day's own page does.
- Three calculations still read Fitbit's value alone: the blood pressure and insulin signals, which were fitted on it; the Active Zone Minutes worked out at import, which copy Fitbit's own count; and the cardio load of a workout recorded in Pulse, which asks for a measured value.
- The daily export has one column for the resting heart rate and does not say which days are estimates.
- The whole history is rescored once. The rule has been tried on simulated histories only, not yet on a person's own.

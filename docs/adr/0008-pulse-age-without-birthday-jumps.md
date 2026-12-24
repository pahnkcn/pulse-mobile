# Pulse Age moves smoothly with age, and Pace of Aging compares a person with their own half year

The Pulse engine follows a reference study, whose reference tables step at every decade and whose pace is Pulse Age divided
by age. We leave it on both. A 30th birthday took 2.1 years off a man with a VO2 max of 42, although nothing about him had
changed, and the ratio never moved for a steady person whether they were getting fitter or not. Table values now stand at
the middle of their age band with straight lines between them. Pace of Aging is 1.0x plus this week's years against their
mean over the last 26 weeks, factor by factor, which is what the screen has said all along. Weekly cardio and strength
minutes come from the days the band was worn, and a short strength session can no longer add years, because the study
behind that curve compares training with none.

## Considered options

- **Keep the ratio and correct the copy.** It repeats the two ages shown beside it and says nothing about change.
- **The slope of Pulse Age over the calendar.** Honest units, but with 28-day windows a steady person swings by about a full
  point either way.
- **halo's scale of half a year for 1.0x.** Uneven training weeks alone then move the pace by about 0.5x.
- **Cap what a high VO2 max can take off.** The largest cohort found no upper limit, and the project already chose to leave
  it open (issue #84).

## Consequences

- There is no pace in the first eight weeks, and it is provisional until week 26.
- The half year is counted on the calendar. A week without a Pulse Age is an empty week: it holds its place, counts for
  nothing, and older weeks drop out behind it.
- A steady person reads about 1.0x at any Pulse Age. Being younger than your age and aging slowly are separate statements.
- Fewer than 14 worn days in 28 leaves cardio out of Pulse Age.
- A new user with a band alone gets the first Pulse Age on the day they reach 14 worn days, because cardio is their fifth
  factor. Until then it is worked out every day, not only on Sundays.
- The whole history is rescored once.

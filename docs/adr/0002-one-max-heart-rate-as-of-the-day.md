# One max heart rate, as of the day

The Pulse engine took its max heart rate from the reference study, 220 − age, while halo's extras used Tanaka's 208 − 0.7 × age raised to the highest heart rate the person's workouts had shown. One person had two sets of zones, and because both were read as of today, every birthday rescored the whole history. We leave the study here on purpose: there is one max heart rate, the person's own, else Tanaka's for their age on that day, raised to what their workouts had shown by that day.

## Considered options

- **Keep 220 − age for the engine.** It reads low past 40 (150 against 159 at 70), so older people sit in higher zones than they work in, and the learned max never reaches the scores people look at.
- **One value for the whole history, as of today.** Simple, but it breaks the rule that a later day never changes an earlier one.

## Consequences

- People over 40 without their own max heart rate see lower Strain; people under 40 see it a little higher.
- What the first check learns counts for every day, since a new install reads its history at once. Anything learned later counts from the day it was seen, even the first value: someone whose first hard workout comes months in keeps the scores they had.

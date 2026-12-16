# Day Strain counts work above the person's own sitting pulse

The Pulse engine follows a reference study, and the rule taken from it counts every waking minute from 50 % of max heart rate at full weight. That line falls with age while a sitting pulse does not, so the same day at a desk reads about 3 for a 30-year-old who sits at 65 bpm and about 70 for a 50-year-old who sits at 80 (simulated days). We leave the study here on purpose: outside a recorded workout, a minute counts only from the work line, 25 bpm above the sitting pulse of the 14 days before (or Zone 1, when that is higher), and a minute the heart counts earns nothing more from its steps. A waking reading stands for at most 10 minutes when the next one is late, not the study's 30. Day Strain, Time in zones, the Weekly Plan and Pulse Age all count the same minutes.

## Considered options

- **20 bpm above the sitting pulse.** Light housework, 11 to 19 bpm above sitting, then scores 26 instead of 12 for three hours, while a walk at 4.5 to 5.5 km/h, 27 to 47 bpm above, counts either way.
- **A share of the heart-rate range instead of a fixed distance.** A desk day reads up to 29 for an unfit 70-year-old, the people this decision is for.
- **A line that also follows today's own pulse.** A sick day then reads about 5, but Day Strain falls in the middle of the day on a third or more of the days spent standing or sick.
- **The person's own Zone 1 as the line.** The zone editor opens filled with the automatic zones, so changing only an upper zone would bring the old rule back for that person.
- **Steps on top of the heart, as in the study.** The same brisk walk scores 44 unrecorded and 36 recorded, and drops by itself when the workout arrives late.
- **A waking reading that stands for 30 minutes, or for 5.** Taking the watch off right after an unrecorded run scores 74 at 30 minutes and 65 at 10, where keeping it on scores 61. Five minutes gets that day right, but a brisk walk the watch reports every 10 minutes drops from 36 to 26.

## Consequences

- People whose sitting pulse is near Zone 1 see lower Day Strain on nearly every day, workout days included.
- Time in zones shows less than the raw time the pulse spent in a zone, so its explanation has to say so.
- The whole history is rescored once. A full rescore also changes the Training Effect of workouts older than 30 days, so that fault is fixed in the same release.
- The rule lives in this fork first. Upstream still follows the study until it has been tried on real data.

# Pulse Mobile

Pulse Mobile turns one person's heart rate, steps and sleep, kept on their phone, into daily scores. This file says what the words mean. How a score is computed lives in the code and in `docs/`.

## Language

### Days

**Worn day**:
A day on which heart rate was measured in at least twelve of its hours. What it lacks, a workout or minutes in a zone, the person really didn't do. What a shorter day lacks is unknown: neither rest nor zero. The wear streak asks for less: a single reading keeps it going.
_Avoid_: active day, full day (what the watch signals count, which needs steps and a night too)

### Load

**Day Strain**:
How hard a person worked on a day, as a percent: their recorded workouts, the waking minutes their pulse reached the work line, and the steps of the minutes neither of those counts. A day spent sitting reads low for everyone, whatever their age.
_Avoid_: Daily Strain, Effort (the older engine's score)

**Max heart rate**:
The fastest a person's heart can beat, as it stood on the day being scored: the figure they set themselves, else an estimate from their age that day, raised to the highest their recorded workouts had shown by then. Every zone, on every screen and in every score, is a share of this one figure.
_Avoid_: Peak heart rate (the highest reading of one workout), 220 − age

**Sitting pulse**:
A person's own usual heart rate while awake and still, learned from earlier days. It is higher than their resting heart rate, the lowest their body settles to.
_Avoid_: Waking floor, resting heart rate, normal pulse

**Work line**:
The pulse from which a waking minute outside a recorded workout counts as work: a fixed distance above the sitting pulse, or the start of Zone 1 when that is higher. It is the same all day, and the same rule for people who set their own zones.
_Avoid_: Waking floor, threshold, moderate floor

**Recorded workout**:
A workout saved with a start, an end and a sport, by the watch, another app or the person. All of it counts as work, however low the pulse; an activity Pulse only detected is not one.
_Avoid_: Exercise, session

**Zone minute**:
A minute of a recorded workout, or a waking minute at or above the work line, counted under the heart-rate zone its pulse is in; a minute of sitting is never one. Day Strain, Time in zones, the Weekly Plan and Pulse Age all count the same zone minutes.
_Avoid_: Active minute, Active Zone Minute (Fitbit's own count)

**Outside zones**:
The time of a day that is no zone minute although the watch measured it: under the work line while awake, or under Zone 1 in a recorded workout.
_Avoid_: Zone 0 (on one workout, its time under Zone 1), rest, inactive time

**Day ledger**:
The list of what each stretch of a day adds to its Day Strain, in time order, every second at most once. The day's score, its zone minutes and the curve of the score building up are all read from it.
_Avoid_: Breakdown, timeline

**Training load**:
How the last week of workout load compares with a person's own usual, the last six weeks. Both sides are averages of the measured days; a day the band was off is unknown, not rest. It describes how much a person trains, not what will happen to them.
_Avoid_: ACWR, injury risk

### Stress

**Still minute**:
A waking minute without steps, outside a workout and outside the half hour after one. The daytime Stress a person sees is read from still minutes alone; Energy Bank counts moving minutes too, because moving costs energy.
_Avoid_: resting minute, inactive minute

### Age

**Pace of Aging**:
This week's Pulse Age factors compared with the person's own average over the last half year. 1.0x means nothing has changed, whatever their Pulse Age; each year the factors add or take off moves it by 1.0x.
_Avoid_: aging rate, Pulse Age ratio

### Habits

**Clear effect**:
A difference between the scores after days with a habit and after days without it that is more than the days' own ups and downs would give, allowing for every habit compared at once. About one clear effect in ten is still chance, and none proves a cause. A kind of workout's recovery cost and what moves blood pressure or glucose are judged the same way.
_Avoid_: significant, proven

### Ranges

**Usual range**:
Where a person's own values fall on about two days in three: one standard deviation either side of their average. It describes a person; leaving it is ordinary.
_Avoid_: normal range (for medical limits), typical range

**Baseline**:
What Recovery takes as a person's own usual for one vital, and how far their nights ordinarily stray from it. It is learned from the nights before, recent ones count more, and one odd night can move it only so far. Health Monitor reads the same one.
_Avoid_: average (a plain one over fixed days), norm

**Health Monitor range**:
Where a night's vital sign is expected to fall: two standard deviations either side of the baseline Recovery keeps for it, learned from the nights before. About one ordinary night in twenty falls outside; a high heart rate variability never counts as outside.
_Avoid_: normal range (for medical limits), typical range

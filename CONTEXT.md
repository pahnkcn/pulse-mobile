# Pulse Mobile

Pulse Mobile turns one person's heart rate, steps and sleep, kept on their phone, into daily scores. This file says what the words mean. How a score is computed lives in the code and in `docs/`.

## Language

### Load

**Day Strain**:
How hard a person worked on a day, as a percent: their recorded workouts, the waking minutes their pulse reached the work line, and the steps of the minutes neither of those counts. A day spent sitting reads low for everyone, whatever their age.
_Avoid_: Daily Strain, Effort (the older engine's score)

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

### Resting heart rate

**Resting heart rate**:
A day's one number for how slowly a person's heart beats at rest. It is Fitbit's value, a stand-in on a day without one, or the sleeping pulse of someone Fitbit has given no value yet; a day with none of these has no resting heart rate. Every score, graph and page reads the same one.
_Avoid_: Daily RHR, nightly RHR, sleeping heart rate

**Fitbit's value**:
The resting heart rate Fitbit works out for a day and hands over. It can come later than the night itself, and some days never get one.
_Avoid_: Daily value, Google's value

**Sleeping pulse**:
The lowest steady heart rate of a night's sleep. It reads several bpm lower than Fitbit's value, by an amount that differs from person to person, so the two are never compared as they are.
_Avoid_: Session resting heart rate, night estimate

**Stand-in**:
The resting heart rate of a day without Fitbit's value: what Fitbit usually gives this person after a night like that one. People read it as "Estimated", and it goes when Fitbit's value arrives.
_Avoid_: Fallback, carried value, estimate (other numbers are estimates too)

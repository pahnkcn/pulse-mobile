# Stress reads sitting-still minutes, and Energy Bank has no step at 20

The Pulse engine follows a reference study, and its Stress ranks every waking minute outside a recorded workout by heart
rate. Walking to lunch ranks high, so on the sample data 55 % of the high-stress stretches are movement, and the day's
average falls with a longer night because sleep is averaged in. We leave the study here: the Stress people see reads only
minutes spent still, ranks them among the still minutes of the last 30 days, leaves out the half hour after a workout, and
averages waking time only, with sleep kept apart. Energy Bank keeps the study's Stress, because walking does cost energy,
but its rate now moves in a straight line between a stress of 10 and one of 30. The study switches from charging to
draining at 20, where a day at 19 ends 32 points above a day at 20.

## Considered options

- **Hide movement but keep ranking against the whole waking day.** Still minutes then rank low all day, and hardly anything
  reads high.
- **Take the walking out with a model of heart rate by steps.** It needs a fitted curve per person and fails on stairs, bags
  and sparse data.
- **Keep sleep in the day's average.** The number is then partly a measure of how long the night was.
- **Use still minutes for Energy Bank too.** Every walk would rank at the very top and drain at the highest rate.

## Consequences

- The Stress chart has gaps while a person moves and for half an hour after a workout. They mean "not measured".
- The line runs across gaps shorter than 30 minutes. Sitting still comes in short stretches, and a day drawn as dozens of
  separate dots can't be read.
- A day with less than an hour of still time has no average: a few minutes say nothing about a day.
- The day's average rises for most people, because low sleeping values no longer pull it down.
- Stress still compares a person with their own last 30 days, so a tense month becomes the new normal. The explainer says so.
- The whole history is rescored once.

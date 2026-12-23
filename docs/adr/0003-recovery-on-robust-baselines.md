# Recovery judges the night against a robust baseline, on a smooth curve

The reference study places HRV and resting heart rate on 0 to 100 by a straight line cut off at one standard deviation
of a flat 60-day average. About a third of ordinary nights fall outside one deviation, so those parts sat at 0 or 100 on
more than a third of the demo's days, one bpm could move Recovery by 15 points for a steady sleeper, and the second
night already read green or red. We leave the study on four points: HRV is judged as ln(RMSSD); each vital against a
winsorised running baseline whose spread has a floor; the part follows a logistic curve, 50 at the baseline, 88 one
deviation better, 12 one worse; and a low respiratory rate adds nothing. The weights (40, 30, 30) and the bands stay.

## Considered options

- **Keep the line and widen it to two deviations.** It still pins one night in twenty and flattens the middle, where most
  mornings are.
- **Keep the 60-day average and add a floor.** An illness two months ago then weighs as much as last night.
- **Use the baselines' outlier gate.** A lasting change past five spreads is then rejected every night and never learned.

## Consequences

- Fewer green and red mornings: on the demo 38, 51 and 11 % green, yellow and red, from 43, 40 and 17.
- Recovery is Provisional for 14 nights instead of 60 days.
- HRV's baseline takes nights down to 1 ms, the lowest Health Connect allows, where halo's stops at 8 ms: a person who
  always reads lower would otherwise never get a Recovery. The price is that a misread night of a few ms also counts; it
  hardly moves the centre, but widens the spread for some weeks.
- The respiratory penalty (from one deviation up, 5 points each, at most 10) is a design choice, not a published threshold.

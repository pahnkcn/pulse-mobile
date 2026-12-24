# Recovery judges the night against a robust baseline, on a smooth curve

The reference study places HRV and resting heart rate on 0 to 100 by a straight line cut off at one standard deviation
of a flat 60-day average. About a third of ordinary nights fall outside one deviation, so those parts sat at 0 or 100 on
more than a third of the demo's days, and one bpm could move Recovery by 15 points for a steady sleeper. We leave the
study on four points: HRV is judged as ln(RMSSD); each vital against a winsorised running baseline whose spread has a
floor; the part follows a logistic curve, 50 at the baseline, 88 one deviation better, 12 one worse; and a low
respiratory rate adds nothing. The weights (40, 30, 30) and the bands stay.

## Considered options

- **Keep the line and widen it to two deviations.** It still pins one night in twenty and flattens the middle, where most
  mornings are.
- **Keep the 60-day average and add a floor.** An illness two months ago then weighs as much as last night.
- **Use the baselines' outlier gate.** A lasting change past five spreads is then rejected every night and never learned.

## Consequences

- Fewer green and red mornings: on the demo the tests score, 38, 53 and 9 % green, yellow and red, from 40, 44 and 16.
- Recovery is Provisional for 14 nights instead of 60 days.
- The second night can read green or red; under the study, with no spread after one night, it always read yellow. One
  night says little about a person's usual, so a baseline's spread counts 1 + 1/n times as wide over n nights. Of 3,000
  simulated ordinary sleepers, 5 % then see a red first score, instead of 14 %.
- The 60-day average forgot a person who stayed away longer; these baselines do not. One without a night for over 14
  days goes back to 4 nights, so it adapts fast and is Provisional until it holds 14 again. Someone who comes back with
  a resting heart rate 8 bpm higher and a fifth less HRV still reads low at first: simulated, 37 on average in the first
  week and 45 in the second, instead of 30 and 35.
- The HRV and resting heart rate baselines take all their sources give (HRV from 1 to 1,000 ms, resting heart rate up to
  300 bpm), where halo's stop at 8 to 250 ms and at 30 to 120 bpm: a person who always reads outside would otherwise never
  get a Recovery. Health Connect itself stops at 200 ms; the nights above it come from the Google Health API
  (`docs/google-health-api.md`). The price is that a misread night also counts; it hardly moves the centre, but widens the
  spread for some weeks.
- The respiratory penalty (from one deviation up, 5 points each, at most 10) is a design choice, not a published threshold.

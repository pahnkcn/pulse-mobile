# Health Monitor judges by Recovery's baselines, and notifies on two vitals

The Pulse engine follows a reference study, whose vitals are normal within one standard deviation of the last 30 nights,
tonight included. With four vitals on the screen, something is out of range on about three ordinary nights in four, and each
rise sent a notification that named illness. We leave the study here. A vital is in range within two sigmas of the baseline
Recovery already keeps for it, from the nights before; a range appears after seven nights and is provisional until fourteen. A
notification needs two vitals out of range, or one past three sigmas. halo's illness signal is unchanged and still ranks first.

## Considered options

- **Keep the narrow range and explain it.** The explainer did, and people were still told that a normal night can be an early
  sign of illness.
- **halo's own ranges.** Two sigmas from earlier nights as well, but a second set of baselines, with an outlier gate that never
  learns a lasting change.
- **Widen to two standard deviations of the same 30 nights.** Tonight pulls its own range, and one bad week widens it for a
  month.

## Consequences

- About one ordinary night in eight shows a vital out of range, and about one in a hundred notifies.
- Recovery's contributors, the dashboard and Health Monitor agree on what is usual for a vital.
- A trend is coloured good or bad only when it is larger than the days' own ups and downs.

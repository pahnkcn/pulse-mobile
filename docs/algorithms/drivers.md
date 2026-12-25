# What moves it

`src/core/algorithms/drivers.ts` and `src/queries/drivers.ts`. Home blood pressure and glucose each set a daily
outcome (the morning's mean systolic; a sensor day's mean glucose) against yes/no factors of the day before, the way
journal impact (`engineJournalImpact` in `src/pipeline/engine.ts`) sets next-day Recovery against journal answers. One rule
says which differences are clear, there and here: `src/core/engine/compare.ts` (`docs/adr/0010`).

## Factors

For an outcome on day *d*:

| Factor | Yes when | No when |
|---|---|---|
| A journal behaviour | answered yes for *d* − 1 | answered no for *d* − 1 |
| Short night | the main sleep ending on *d* had under 7 hours asleep | 7 hours or more |
| Harder day | *d* − 1's day strain is above the median over the window | at or below |
| More stressful day | *d* − 1's average stress is above the median over the window | at or below |

A day without the data (no answer, no sleep, no score) is neither. Seven hours is the adult minimum of the AASM and
Sleep Research Society consensus (Watson et al. 2015). The medians are the person's own over the 90 days, so "harder"
means harder than usual for them.

## Effect

Over the 90 days ending on the latest day (`driversConfig`), with every factor of the outcome judged together
(`compareAll`):

- Δ = mean(yes) − mean(no), with at least 5 days of each; fewer is "not enough days".
- Welch's t sets Δ against how much the outcome varies within the yes days and within the no days. Days that move together
  count as fewer days (Bartlett's correction, up to 14 days apart).
- Benjamini–Hochberg then looks at all the factors at once, so about one in ten of the differences called clear is chance:
  the more factors, the stronger each one's evidence has to be.
- A clear Δ above zero is **higher**, below zero **lower**, otherwise **no clear difference**. The range shown is as wide as
  the rule needed, so it leaves out zero exactly when the difference is clear.

The list shows clear differences first (largest first), then up to five without a clear difference; factors short of
days are counted in one line. The page says it is the person's own days side by side, not a cause.

## Tests

`src/core/engine/compare.test.ts` (the rule: how often it misleads and how often it finds a real effect),
`src/core/algorithms/drivers.test.ts` (a clear difference, no clear difference, not enough days, window and order
independence) and the blood pressure query test (a journal behaviour the day before).

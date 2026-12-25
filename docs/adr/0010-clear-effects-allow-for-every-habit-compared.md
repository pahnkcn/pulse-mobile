# A clear effect allows for every habit compared

The Pulse engine follows a reference study, which tests each logged habit on its own at 70 %. The explainer called that loose
on purpose: three in ten habits with no effect look clear by chance. People log about ten habits, so nearly everyone was shown
at least one effect that was not there, and a habit kept for a stretch of good days was worse. We leave the study here. The
days after a yes and after a no are compared with Welch's t, days that move together count as fewer days, and
Benjamini–Hochberg looks at all the habits of one score together, so about one in ten of the effects called clear is chance.
The journal, Recovery's behaviour chips, the drivers of blood pressure and glucose, and Activity Cost all use this rule.

## Considered options

- **Keep 70 % and explain it.** The explainer did. A chip that says "Clear effect" is read before the explainer is.
- **90 % for each habit on its own.** Better, but ten habits still mislead most people.
- **halo's bootstrap.** The same 90 % per habit, a thousand resamples each, and it too takes a run of like days for as many
  observations.
- **One model with every habit in it.** It would separate habits that come together, and needs far more days than people log.

## Consequences

- Far fewer clear effects: about two of three real ones among ten habits after 90 days, and few after 30. The differences and
  the day counts still show.
- The interval is as wide as the rule needs, so it leaves out zero exactly when the effect is clear.
- Recovery's "86%+ Sleep Performance" chip goes: sleep is part of Recovery, so it could only say yes.

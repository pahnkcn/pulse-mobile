# First run

A new person sees Pulse working before it asks for much: a welcome with two ways in, a short profile, an explanation of what Pulse
reads, then Health Connect's own permission sheet and the first import. The tabs open once that first run has scored the history.

```mermaid
flowchart TD
  W[Welcome] -->|Explore with sample data| S[Build the sample person<br/>180 days, scored]
  S --> HS[Tabs, with the Sample data card]
  HS -->|Connect your data| CX["/connect: what Pulse reads"]
  CX -->|Not now| HS
  W -->|Connect| P[Profile: birth date, sex, time zone]
  P --> X[What Pulse reads]
  X -->|Not now| P
  X --> SH[Health Connect's sheet]
  CX --> SH
  SH -->|nothing allowed| R[Allow Health Connect]
  R -->|try again| SH
  SH -->|allowed, profile saved| I[First import, with progress]
  SH -->|allowed, no profile yet| P
  I --> H[Tabs]
  I -->|failed| E[Try again] --> I
```

## Why this order

- **The profile comes before the permissions,** because scoring needs it: age and sex set the maximum heart rate and the reference
  values. With it saved, the first import can score as soon as it has read. Height and an own maximum heart rate wait for Settings.
- **The explanation comes before the sheet,** because Health Connect lists every permission by name and doesn't say what Pulse does with
  it.
- **The sample stays until permission is given.** Turning the sheet down on `/connect` changes nothing.

## Where it lives

| Piece | Where |
|---|---|
| Steps, progress and the way back from a failure | `src/screens/onboarding/OnboardingScreen.tsx`. The first step comes from the app's state, so a closed app carries on where it was |
| Who sees it | `app/_layout.tsx`: a profile, a source and one finished run open the tabs |
| Explanation, waiting, refused | `ConnectFlow` in `src/screens/onboarding/Connect.tsx`. Also behind `/connect` |
| Permissions | `askPermissions` in `src/health/connect.ts`: every read type, past data and background reading, in one sheet |
| Sample person | `exploreSample` in `src/state/app.ts` and `seedDemo` in `src/data/seed.ts`. A profile saved earlier is set aside and comes back on connecting |
| Sample data card | `src/ui/shells/SampleCard.tsx`, at the top of every tab |
| Leaving the sample | `connectHealth` in `src/state/app.ts`: permissions, then the sample goes, then the import |
| Background sync offer | `BackgroundOffer`, under the first import's progress. It turns background sync on and opens the phone's battery setting, because phone makers pause apps in the background ([learning.md](learning.md), "Background sync that finishes") |
| The first weeks of Pulse Age | `src/screens/health/FirstAge.tsx`: measures ready out of 5, and worn days out of 14, until there is a Pulse Age |

A new Health Connect type also needs a place in `READS` (`Connect.tsx`), which says in plain words what Pulse reads.

When Health Connect isn't on the phone or needs an update, the explanation says so, and the button opens it where it can.

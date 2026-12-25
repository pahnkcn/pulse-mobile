# What each screen shows

Compare a changed screen with its row here, and change the row when the screen changes on purpose. The rows say what is there, in what
order, and what stands in its place without data. Sizes, colours and reasons are in [design/spec.md](design/spec.md); getting the app into
an emulator with sample data is in [testing.md](testing.md), "Looking at a screen".

Open a page with `pulse://` and its path, for example `pulse://metric/hrv?d=2026-12-22`. Pages about one day take `d`; without it they
show today.

```mermaid
flowchart LR
  subgraph Tabs
    Home
    Health
    Journal
    More
  end
  Home --> Sleep & Recovery & Strain
  Home --> Monitor[Health Monitor] & Stress
  Strain --> Activity
  Sleep & Recovery & Strain --> TV[Trend View]
  Health --> Monitor & Stress & Healthspan & Fitness & Energy[Energy Bank] & Nutrition & Extras[Labs, blood pressure, glucose, cycle, strength]
  Journal --> Checkin[Check-in] & Log & Insights[Behaviour insights]
  More --> Settings & Reports & Trends & Coach
```

## Every screen

- The first line sits below the header's fade at rest, and content slides under the fade when the page scrolls.
- Light, dark and black: the ground behind a moving page is the app's own, and every text can be read on it.
- Thai and German: nothing is cut off, no word is English that shouldn't be, and vowel and tone marks are whole.
- The largest text size: labels wrap, and no control is pushed off the screen.
- Loading keeps the final shape, so nothing jumps when the numbers arrive.
- A missing value shows its reason, or its card is not there. A value that may still change says **Provisional**.
- Back returns to the page it was opened from. Opened from a link, it goes to the page's own parent.
- Pulling down starts a sync: a round chip turns for a moment, then the ring round the band in the header shows the rest.
- A screen reader hears a name for every control, and a chart as one sentence.

## Home and the day

| Screen | Shows, top to bottom | Without data |
|---|---|---|
| Home `/` | Wordmark with share. Three dials: Sleep, Recovery, Strain. Then the modules in the person's order (the default is below). Edit Home at the end. The date pill or a swipe changes the day. When the dials have scrolled away, the header shows them as small rings | One line under the dials gives the reason. On a day without the band, "From your phone" tiles (steps, distance, calories, active minutes) stand in for the two monitor cards. During the first import, a line with the percent |
| Edit Home `/edit-home` | On Home: the modules with a handle to drag and a minus to hide. Hidden: a tap puts one back. Reset, Save | "Nothing under the dials" |
| Dashboard `/dashboard` | My Dashboard's metrics to drag and remove, a search, the rest by group | Metrics that never had a value say so |
| "+" `/plus` | Start activity, Strength trainer, Complete your journal | |
| Search `/search` | The field with the keyboard open; recent, then suggested; results in groups, best match first | "No match" with the words typed |
| Timeline `/timeline` | The cycle day and the journal's answers, then the day's events in order with their times | One line |

Home's modules in their default order:

1. **Health alerts**: vitals outside their range, or signs of illness. Only when there is one.
2. **Heart rate**, today: with the band live the number beats and draws the last 2 minutes; otherwise the newest reading, its age and the last
   30 minutes. Gone when there is no reading.
3. **Health Monitor and Stress**, side by side.
4. **Insights**: one card, or a stack whose tick sets the top card aside for the day.
5. **My Day**: a banner with the outlook or the review of the day, the day's activities (imported, recorded and detected, newest first),
   Start activity, and the way to the Timeline.
6. **Tonight's sleep**, today: a bedtime for Peak, Perform or Get by, the usual wake time, tonight's need.
7. **My Journal**: the last seven days as circles, and Behaviour insights.
8. **Energy Bank**, once it has a level.
9. **My Dashboard**: the chosen metrics as tiles, and Customize.
10. **Strain & recovery** over the week, from two scored days.
11. **Your week in review**, when there is a report.

## Scores

| Screen | Shows, top to bottom | Without data |
|---|---|---|
| Sleep `/sleep` | Dial with its status. Insight. Last night's sleep (hours, heart rate, stages, restorative sleep). Hours vs. needed. Sleep consistency. Sleep efficiency. Tonight's sleep with three bedtimes, the wake time and the need. Weekly Trends | The dial and each card give their reason. Tonight's sleep says how many nights it still needs |
| Nap `/sleep/nap/[id]` | Time asleep, heart rate, stages | A line when the band did not stage it |
| Recovery `/recovery` | Ring. A card with HRV, resting heart rate, breathing rate and Sleep Performance, the usual value under each, an arrow only where the value is outside it. Insight. What the journal says helped or hurt. HRV Status. Cycle note. Weekly Trends | The ring gives the reason, such as the nights still needed. Each row gives its own |
| Strain `/strain` | Ring in percent with the Strain Target band; the number may pass 100 while the ring stays full. Rows for the target, zones 1 to 3, zones 4 to 5, strength, steps and the rest. Insight. Goals. Weekly plan. Training Readiness and Training Status. Heart rate. Time in zones. Activities. Weekly Trends | A reason in place of the target. "No heart-rate zones" and "No activities" lines |
| Stress `/health/stress` | Gauge from 0 to 100 with the last update, or the day's average for a past day. Insight. The day's line. Time by level beside the weekday's usual. Breathe. 30-day trend | One line |
| Energy Bank `/health/energy` | Level, start, charged, drained, all beside the usual. The day's line. What charged it. The biggest drains | The reason |
| Healthspan `/health/healthspan` | The orb with Pulse Age, which shrinks into the header. Pace of Aging. Insight. History with a line for the person's age. What if. Sleep, Strain and Fitness factors that open in place. A switcher for earlier weeks | "Build your first Pulse Age": measures ready and worn days, as bars |

## Activities and training

| Screen | Shows, top to bottom | Without data |
|---|---|---|
| Activities `/activities` | The last 30 days in three numbers, a filter when there is more than one sport, Recovery cost, the days with their activities, Show older | "No workouts in the last month" |
| Activity `/activity/[id]` | Sport, name and times. Activity Strain in percent beside this sport's average. Steps for a run or walk. Heart rate and zones. Key statistics in a row that scrolls. Strength sets or the way to log them. Training Effect. Heart rate recovery after 1 and 2 minutes with one word. Recovery cost. Insight | One notice in place of the heart-rate parts. An unknown id says it is not available |
| Start `/workout/start`, live `/workout/live`, done `/workout/[id]` | [workout-tracker/whoop-ui.md](workout-tracker/whoop-ui.md) | |
| Sets `/workout/strength/[id]` | Exercises with their sets: reps, weight, effort | |
| Strength `/strength/history` | Freshness per muscle on a figure, 28 days, records, sessions, every exercise | |
| Goals `/goals`, Weekly plan `/weekly-plan` | Each goal or target with its bar and what is left; the plan adds the last 8 weeks | A goal without a value is left out |
| Breathe `/breathe` | Pace and length, the circle, then the session's result. Live heart rate and HRV with the band connected | It works without the band |

## Health tab

| Screen | Shows, top to bottom | Without data |
|---|---|---|
| Health `/health` | Stress Monitor. The Pulse Age orb with Pace of Aging. Health Monitor as icons with the count inside range. HRV Status. Energy Bank. Fitness. Heart rate. Nutrition. Then metabolic health, blood pressure, cycle, glucose and strength. Blood work | One line in stress, Pulse Age, Health Monitor (nights left), fitness and nutrition. Energy Bank, heart rate and the cards after nutrition are gone, except blood work |
| Health Monitor `/health/monitor` | Heart rate now, or a past day's average. Illness alert. Last night's vitals with their range. Heart rate through the day. Time in zones. Blood pressure. Cycle note. Heart rhythm, from ECG or irregular-rhythm records. Weight and body fat | Only tiles with a value. The range line says how many nights it needs |
| HRV and other metrics `/metric/[key]` | The day's value beside the 30-day average, the history over W, M, 6M and 1Y, that range's statistics, then the metric's own sections | A line that says where the value would come from |
| Fitness `/health/fitness` | VO2 max, its percentile and trend. Training Load with its ruler and sentence. Fitness, fatigue and form over 90 days | The reason for each |
| Blood pressure `/health/blood-pressure` | The watch's signal. With a cuff: this week, morning beside evening, 13 weeks, what moves it. The monthly trend from Google's app | Days so far and days to go for the signal; one line for the cuff |
| Metabolic health `/health/metabolic` | The watch's signal. Indices from the last fasting panel. Phenotypic Age. Monthly trends, typed in on `/trend-log` | Days so far and days to go; what a panel would need |
| Glucose `/health/glucose` | With a sensor, 14 days: average, GMI, ranges, the day's shape, meals, what moves it. With a meter: readings by meal | |
| Cycle `/health/cycle` | Today and the next period's window, statistics, usual values by phase, earlier cycles. Female profiles | What it still needs |
| Blood work `/labs`, `/labs/[id]`, `/labs/marker/[key]`, `/labs/add` | Panels, newest first. One panel's results against the report's or a guideline's range. One marker over time. The form, typed or read from a photo or PDF and checked before saving | How to add the first |
| ECG `/ecg`, irregular rhythm `/irn` | One recording with its strip and result; the records of the feature | |
| Nutrition `/nutrition` and Food `/food` | Calories on a ring; protein, carbohydrate and fat; averages; the month; today's food. Food by photo, by words or typed, with the estimate checked before saving | Without an AI key, the typed form |

## Trends and reports

| Screen | Shows, top to bottom | Without data |
|---|---|---|
| Trends `/trends` | The metric picker, the chart over W, M, 6M and 1Y, averages for each range beside the one before | The reason in the chart's place |
| Trend View `/trend/[key]` | Metric menu, average and change, the period stepper, a verdict where it adds something, the chart with the usual range, a breakdown | The verdict says there is no data |
| Chart `/chart` | One metric over its history or one day, with a second beside it: pinch, drag, hold for a value; average, low and high of what is in view | |
| Reports `/reports` | Weeks by month or months by year, each with its Recovery | One line |
| Report `/reports/[period]` | Three dials beside the period before, insight, Recovery breakdown, averages, training balance, top journal effects, best and worst day, share | A link to the latest report |

A change is coloured only when it is more than the days' own ups and downs, on every chip and arrow.

## Journal and coach

| Screen | Shows, top to bottom | Without data |
|---|---|---|
| Journal `/journal` | The day strip with a mark on checked days. Log tiles. Check-in. Behaviour insights: the strongest clear effect on Recovery. The last 7 days of water and food. History | Each section's own line. Insights say that no effect is clear yet, or how many days they need. The last 7 days are gone without water or food |
| Check-in `/checkin` | Day, questions by section with no and yes, a field for a new behaviour. Save is on once something changed. Leaving with changes asks first; Saved closes itself | |
| Insights `/journal/insights`, one behaviour `/journal/impact` | Behaviours by their effect on the next day's Recovery, HRV or sleep; days with and without, and whether the effect is clear | How many days with and without are still needed |
| Log `/log` | Water, weight, blood oxygen, mood, symptoms, period or ovulation, with its time | |
| Coach `/coach`, `/coach/chats`, `/coach/settings`, `/coach/memory` | Consent, then provider and key, then the chat with suggestions and the numbers an answer used; earlier chats; what it remembers | |

## More, settings and the first run

| Screen | Shows, top to bottom |
|---|---|
| More `/more` | Settings, Tools, Reports and trends, Help and data, About with the app's and the scoring version |
| Settings `/settings?s=` | `profile`: photo, the profile (edited on `/profile`), heart-rate zones. `source`: Health Connect's state, sync, the band's battery, data types, Google Health. `app`: theme, units, clock, blood pressure guideline, language, widgets, updates, privacy. `goals`: the daily goals, the sleep goal, nutrition, the weekly plan. `live`: the band over Bluetooth. `notifications` |
| Behaviours, Your data, How it works (`/more/…`) | What the check-in asks; export as CSV or JSON and delete everything; one page per score |
| Onboarding `/onboarding`, `/connect` | [onboarding.md](onboarding.md) |
| Report a problem `/report` | Opened by shaking the phone; what is sent is in [telemetry.md](telemetry.md) |

## The component kit

Development builds have a page with every component in every state, on fixed sample values: `pulse://dev/kit`, with `/metrics`, `/charts`,
`/home` and `/detail` under it, and `/dev/task` for form pages. A release build sends the person home from there. Look at a component's own
row after changing it: every reason code, loading, empty, Provisional and a value, in each theme. The entries are in `src/dev/kit/`, the
sample values in `src/ui/fixtures/kit.ts`.

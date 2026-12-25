# Pulse design spec

What the interface looks like, how it behaves and why. The app's code is the truth for values. This page has what code can't say: which
colour means what, which part to use where, and the decision behind a screen.

- [screen-rules.md](../screen-rules.md) is the short version. [screens-check.md](../screens-check.md) lists what each screen must show.
- [CONTEXT.md](../../CONTEXT.md) has the words, [engine.md](../engine.md) the numbers behind them.
- Code points here by section number and by the ids in §11. Keep both when you edit, and add a new number or id at the end of its list.

| § | What |
|---|---|
| [1](#1-direction) | Direction: the principles behind a choice |
| [2](#2-tokens) | Tokens: colours and their meaning, corners, spacing, materials, motion, icons |
| [3](#3-typography) | Type |
| [4](#4-shells) | Shells: headers, tabs, pages, overlays, states |
| [5](#5-components) | Components |
| [6](#6-copy-and-formatting) | Words and numbers |
| [7](#7-screens) | Screens |
| [8](#8-journeys) | Journeys |
| [9](#9-accessibility) | Accessibility |
| [10](#10-do-not) | What Pulse leaves out |
| [11](#11-decisions) | Decisions, by id |
| [12](#12-inferred) | Decisions nobody has confirmed yet |

## 0. Where this comes from

The first screens were ported from a web app, which was drawn after "the reference app", a commercial recovery app. Pulse has gone its own
way since. Three kinds of sentence in code comments go back to that time:

- **"The web's …"** names the class or component that a part was ported from. That app is not in this repository.
- **"The reference app's …"** names where a look came from. Its captures are not in this repository, apart from the pictures of a workout
  under `docs/workout-tracker/reference/`.
- **"halo's …"** names another app whose screen was the model.

They are history. When a screen should change, change it for the person using Pulse and write the new decision here.

## 1. Direction

One person looks at Pulse in bed in the morning, a few times in the day, and again at night, with one hand and often in a dark room. It
should answer "how am I today, and what now?" at a glance.

1. **The number is the hero.** A score is large, and everything around it explains it.
2. **Colour carries data.** Chrome is neutral. A colour always means the same thing (§2.3). The one coloured control is the round action's
   indigo rim.
3. **Three steps deep.** A score on Home, its reasons one tap away, the explanation behind an (i).
4. **Honest states.** Where a number can't be worked out, the screen says why and when it will come (§4.8, §5.14). An empty card hides.
5. **Depth by layer.** Ground, then opaque cards, then floating chrome, then overlays over a dim. A card never sits in a card: a row inside
   one steps down to a flat fill.
6. **The header follows the content.** When the dials scroll away, their state stays in the header.
7. **One moving thing per screen:** a dial's sweep, or the Pulse Age orb. Pages don't stage an entrance, and numbers don't count up.
8. **Every metric explains itself:** what it is, where it stands against the person's own usual, and what to do with it.

Uppercase labels with open tracking, white numerals in a DIN face, and a slate ground give the app its character in the dark theme. The
light and the black theme keep all of it except the ground.

## 2. Tokens

`global.css` holds every token, light in `:root`, dark in `.dark:root`, black in `.pure-black`. `src/ui/palette.ts` repeats them for Skia
and SVG, and `palette.test.ts` keeps the two equal. `tailwind.config.js` makes classes of them. Components use the class or `useTheme().c`,
never a hex value.

**Themes** (Settings › App): System, Light, Dark and AMOLED black. Black is the dark theme with a `#000` ground, cards, menus and bars, for
screens where a black pixel is off. There a 1 px white ring gives cards and menus their shape, and only small controls keep a dim fill.

### 2.1 Ground and surfaces

| Token | Use |
|---|---|
| `background-top`, `-mid`, `background` | The page's ground: a gradient over the first 740 px, then flat (`src/ui/Ground.tsx`). A header paints the same ground, so the two meet without a seam |
| `ground-healthspan` | Healthspan's flat ground, so that the orb is the only light on it |
| `card`, `card-top` | A card. In the dark themes it fades 2 to 4 % lighter toward its top edge (`CardFill`) |
| `secondary` | A row inside a card, a secondary button, the chosen segment |
| `inset` | A legend strip, a note, the insight card's fill |
| `popover` | Info cards, menus, tooltips, toasts |
| `field` | Inputs |
| `fill-faint`, `fill-hover`, `fill-pressed` | A pale step over whatever is below, at rest and pressed |
| `border`, `input` | Dividers and outlines |
| `dim`, `dim-strong` | Behind the calendar, and behind an info card or a question |

### 2.2 Text tiers

`foreground` for numbers, titles and labels, `foreground-body` for running text, `foreground-secondary` for a line that supports a number,
`muted-foreground` for captions, averages and axis ticks. All four keep 4.5 : 1 on a card in every theme. Text on a coloured fill uses
`on-color` (dark) or `on-strain` (white).

### 2.3 Data colours

A data colour has one meaning. A colour that is also set as text has a second, readable token (`recovery-red-text`, `strain-text`,
`optimal-text`, `warning-text`, `stress-*-text`): fills and rings use the first, words and numbers the second. `src/lib/bands.ts` turns a
value into its band, so a screen asks it and never compares numbers itself.

| Token | Means |
|---|---|
| `recovery-green`, `-yellow`, `-red` | Recovery and Energy Bank: from 67, 34 to 66, below 34, on the whole number that is shown |
| `strain` | Strain, whatever its value; heart rate lines; activities |
| `sleep`, `sleep-deep` | Sleep Performance, whatever its value; sleep and naps in charts and chips |
| `optimal` | Good: in range, helps, optimal, moving the good way, years younger |
| `warning` | Needs a look: out of range, hurts, poor, moving the wrong way |
| `recovery-red` outside Recovery | An alert, a failed sync, a high training load, zone 5, delete |
| `stress-low`, `-medium`, `-high` | Stress below 30, 30 to 59, from 60 |
| `stage-awake`, `-rem`, `-light`, `-deep` | Sleep stages, and nothing else |
| `bp-*` | Blood pressure's two series and its categories, a severity scale of its own |
| `energy-active`, `energy-resting` | Active calories over resting ones; workout distance over the rest |
| `orb-*` | Pulse Age against the person's age (§5.17) |
| `coach`, `insight-*` | Links in an insight, and the thin gradient edge of an insight card |
| `outlook-*`, `banner-*` | Home's day banner in the morning and in the evening, and the week in review |

Heart rate zones go from cool to hot: `sleep`, `strain`, `optimal`, `warning`, `recovery-red` (`ZONE_COLOR`). Training load follows
`LOAD_BANDS` in `src/core/engine/load.ts`: optimal, then warning, then red, and muted below the optimal range.

**A change is coloured only when it means something.** `deltaTone` in `src/lib/bands.ts` stays neutral inside the person's usual spread, and
for a metric that has no good direction (calories, strain, weight, body fat). [CONTEXT.md](../../CONTEXT.md) has "usual range".

### 2.4 Radii

| Class | Px | Use |
|---|---|---|
| `rounded-xs` (`BAR_CORNERS`) | 2 | Every bar, track, dash and legend swatch, whatever its height. A bar never has pill ends |
| `rounded-sm` | 4 | Small tinted squares, a skeleton's text bars |
| `rounded-md` | 8 | Chips, segments, skeleton blocks |
| `rounded-lg` | 10 | Rows inside a card, inputs |
| `rounded-xl` | 12 | Buttons, the date pill |
| `rounded-2xl` | 16 | Cards, banners, menus |
| `rounded-3xl` | 24 | The info card |
| `RADIUS["4xl"]` | 28 | The coach pill |
| `GLASS_RADIUS` | 22 | The tab bar and the round action |
| `rounded-full` | | Dots, tags, icon buttons, dials |

Corners are concentric: a row 6 px inside a 16 px card has 10 px corners, and an insight card's inner corner is 15 px under its 1 px edge.

### 2.5 Spacing and layout metrics

The scale is 4 px. A page has 16 px at its sides, 32 px between sections and 12 px between cards in a group. A card has 16 px of padding.

| Part | Size |
|---|---|
| Header row, and the fade under it | 44 px, 24 px |
| Home's ring row; Healthspan's second row | 40 px; 62 px |
| List row | 56 px at least |
| Tab bar and round action | 62 px tall, 12 px from the sides, 8 px apart; above the bottom edge by the safe area less 6 px, at least 12 px (`src/ui/shells/layout.ts`) |
| Touch target | 44 px at least. A smaller control grows its target with `hitSlop` |

Three narrow-phone steps, at 400, 380 and 356 px (`useNarrow`), tighten Home's header. Type scales as well (§3).

### 2.6 Materials and depth

| Material | Used by | What it is |
|---|---|---|
| Ground | Pages, headers | §2.1. A header ends in a 24 px fade, without blur |
| Card (`Card.tsx`) | Cards, banners | Opaque. A lit top edge in dark, a hairline ring and a soft shadow in light, a white ring in black |
| Glass (`Glass.tsx`) | The tab bar, the round action, the coach pill | Chrome that floats over scrolling content. Android draws the fill opaque ([learning.md](../learning.md), "Glass is opaque on Android") |
| Panel (`Panel.tsx`) | Menus, tooltips, toasts, the info card | Opaque popover fill, a 1 px ring and the overlay shadow |
| Flat panel | The calendar | The ground's colour with a thin lower edge |

Content is never glass. The only glow in the app is the Pulse Age orb's.

### 2.7 Motion

Durations and curves are in `src/ui/motion.ts`. All of it runs on the UI thread and follows the system's "Remove animations".

| What | How |
|---|---|
| Press | Scales to 0.96, or fills, in 150 ms (`Press`) |
| Dial fill | Sweeps from 0 in 700 ms when it appears, and from the last value when the day changes. A small dial in a header doesn't sweep |
| Mini ring fill, Chart draw | 500 ms, once. A chart draws from left to right |
| Header collapse | 220 ms: the second row fades in and rises (§4.3, §4.3a) |
| Day change | The content swaps in place, the dials sweep to the new value, and the date fades in over 150 ms |
| Tab change | The lens under the active tab slides in 150 ms. The old tab fades out, then the new one fades in ([learning.md](../learning.md), "Android screen transitions") |
| Page push | Fades in and rises over a still page. Starting a workout slides up from the bottom |
| Overlay in / out | 320 ms, 200 ms. **Info card open:** scales from 0.96 inside the native fade. The calendar drops from the top in 200 ms. A menu shows at once, because a fade read as lag |
| Skeleton | Pulses between full and half opacity every 2 s |

### 2.8 Icons

Lucide icons through `Icon` (`tone` names the colour), 1.75 stroke, 16, 20 or 24 px, outline at rest. The tab bar uses 26 px at 1.6. Pulse's
own wordmark, mark and band are drawn in `src/ui/brand.tsx`; `src/ui/icons.ts` says which icon stands for which activity and which reason.

### 2.9 Pattern

`Hatch` draws faint diagonal stripes as the empty part of a track: zone rows, impact rows and sleep stage rows. It says "this could fill
up". It is the only texture.

## 3. Typography

Figtree for words, Barlow for numerals. Both ship with the app, one file per weight. `src/ui/Text.tsx` reads the weight and the family from
the classes, gives Thai the line height it needs and takes tracking away from it. Type scales down with the width, to 92 % at 360 px and
below.

### 3.1 Faces

Barlow's digits have one width with `tabular-nums`, so a number that changes doesn't shift what is beside it. Every number that can change
has that class.

### 3.2 Roles

| Role | Face, size / line, weight |
|---|---|
| Large dial value | Barlow, sized from the ring's inner width (§5.1), 700 |
| Tile value; row value | Barlow 36 / 40, 700; Barlow 20 / 24, 700 |
| Unit | Figtree 13 / 16, 600, `foreground-secondary` |
| Section title | Figtree 22 / 28, 600, sentence case |
| Card title, row label, link, header title | Figtree 12, 700, uppercase, 0.1 em tracking |
| Group label over rows; button; info card title | Figtree 13, 13 and 15, 700, uppercase, 0.1 em |
| Body; caption | Figtree 15 / 22, 400; Figtree 12 / 16, 500, `muted-foreground` |
| Tab label | Figtree 11 / 13, 600 |

Uppercase is a style, not the text: the key holds sentence case, and a screen reader reads it as a word. `LABEL` and `CAPTION` in
`src/ui/metrics/primitives.tsx` and `HEADER_TITLE` in `src/ui/shells/Header.tsx` are the shared class strings.

### 3.3 Numeral rules

- `src/lib/format.ts` formats every number, date and spoken label. A format is named by a key, so a view model can carry it.
- A unit follows its value with a thin gap before a symbol and a wider one before a word (`ValueUnit`).
- A negative number has the real minus sign, a positive change a plus.
- No value reads `--`, in the place and the size the value would have.
- Units and clock follow the person's choice (`src/lib/units.ts`). Pulse stores metric and converts where a view model reads the value.
- A name that can grow gets `numberOfLines` and a parent that can shrink.

### 3.4 Header type

The date pill, the ring row and every header title share one role: uppercase, 700, 0.1 em, at 11 or 12 px, so a header never competes with
the page.

## 4. Shells

A shell owns the header, the scroll, the bottom room and the pull to sync. A screen fills it with cards.

```mermaid
flowchart TB
  P[Route in app/] --> S[Screen in src/screens]
  S --> PS["PageShell: the four tabs"]
  S --> DS["DetailShell: a page over the tabs"]
  S --> TP["TaskPage: a form that is saved"]
  PS --> SC["ScreenScroll: ground, scroll, pull to sync, keyboard, round action"]
  DS --> SC
  SC --> SE["SectionShell: a section or a card"]
  SE --> MS["MetricState: loading, empty, reason, provisional, value"]
  MS --> K[Kit components, §5]
```

### 4.1 Widths

Pulse is a phone app with one column. On a wide screen the column stretches; there is no second layout.

### 4.2 Tabs

`TabBar` floats over the four tab roots: **Home, Health, Journal, More**. The lens under the active tab slides with it, and also follows a
finger that slides along the bar. The tapped tab lights up before its page has rendered. While a workout is being recorded, its bar sits
above the tabs (`LiveWorkoutBar`).

Detail pages cover the tabs. Back goes to the page before. A page opened from a link or a notification has the tabs under it, and
`parentHref` in `src/lib/url.ts` names the tab that a route belongs to.

#### 4.2.1 The round action

One glass button with Pulse's mark, beside the tab bar and alone at the foot of a detail page. With a coach set up it opens the Coach.
Without one it opens the check-in for the day on screen. It stays away from Settings, the Coach and pages that float their own action.

### 4.3 Home's header

The top row always stays: the photo, which opens Settings, with the wear streak behind it; the date pill in the middle; search and the sync
status on the right. When the dials have scrolled under it, a second row fades in with three small rings, Sleep, Recovery and Strain, each a
link. The switch happens at the dials' lower edge, both ways.

The streak counts days in a row with the band worn. A past day shows none.

**Other tab roots** have a centred title, search on the left and the sync status on the right. Journal also has the date pill under its
title.

#### 4.3.1 Date pill

`‹ TODAY ›`. The chevrons step a day (a week on Healthspan), the next one is grey on today, and the label opens the calendar. Home also
steps with a sideways swipe across the page. The day is the route's `d`, replaced in place, so Back leaves the page rather than walking back
through days.

**The calendar** is a month that drops from the top. Each day's number has the colour of its score: Recovery by default, Strain and Sleep on
their own pages. The chosen day has a filled circle and today a dashed ring. From another day or month, a Today button at the foot goes back
to today. Days without a score are grey; days before the first record and days to come can't be chosen.

#### 4.3.2 Sync status

The band's battery when a reading less than 12 hours old exists, otherwise the age of the last sync ("Now", "12m", "3h"). A dot on the band
says the rest: green synced, amber out of date, red failed. While a sync runs, an arc turns around the band. A tap opens Settings › Data
source. Below 400 px Home shows the band alone.

### 4.3a The header that collapses

Healthspan's header grows a 62 px row once the orb has scrolled under it: the small orb in the middle, one number on each side. The title
fades and the content below doesn't move. A page opts in with `DetailShell collapse` and `stats`; every other detail page keeps the plain
bar, because its number is still a short scroll away. `ScoreDial compact` is the small form for a page that opts in later.

### 4.4 Detail header

Back on the left, the title in the middle, the (i) or another action on the right, and Share left of that where a page can be shared.
Recovery, Strain and Sleep have the **date** as their title, without chevrons, because the dial already names the score; a tap opens the
calendar. An activity's title stands left, beside its icon, over its times. A page with a subtitle grows to 52 px.

### 4.5 PageShell

The shell of the tab roots. It puts the sample-data card and the update card above the page's own content, and passes Home's rings to the
header.

### 4.6 DetailShell

The shell of a page over the tabs. Its parts come in this order: date pill, hero, summary, insight, primary, secondary, footer. The summary
card's small notch points at the dial above it. On a cold push the top renders first, the parts below the fold show their skeleton, and the
rest fades in when the transition has ended ([learning.md](../learning.md), "Screens open from memory").

### 4.7 SectionShell

A **section** is a 22 px title over cards. A **card** has a 12 px uppercase title on one line, which shrinks a little before it would wrap,
so cards side by side keep their heads level. Its right side holds one of: a small aside, a link ("See all"), a chevron when the whole card
is the link, and an (i). The explanation comes from `cardInfo(title)` unless the card brings its own.

### 4.8 Overlays, task pages and states

| Part | For | How |
|---|---|---|
| Info card (`InfoButton`, `InfoDialog`) | Every explanation | A centred card over a strong dim, at most 360 px wide, with one outline action at most. The dim, the X and Back close it |
| Menu (`MenuPanel`) | One choice out of a few | A panel under its button, or above it when there is no room below. It never covers the button |
| Question (`ConfirmDialog`) | Something that can't be undone, or answers that would be lost | A centred card that names what goes |
| Toast | A save, or a failure | One line at the foot for 4 seconds, with its haptic. A new one replaces it |
| Task page (`TaskPage`) | A form: the check-in, a log, a goal | A page like any other, with its buttons pinned above the navigation bar and lifted by the keyboard. `DoneScreen` confirms with a check and closes after 1.6 s |

Nothing slides up from the bottom as a sheet. A task is a page, so that Back, the header and the keyboard behave the same everywhere.

**States.** `MetricState` is the one place that decides what a metric shows:

| State | When | Shows |
|---|---|---|
| Loading | Nothing read yet | The component's own skeleton (§5.19) |
| Empty | There is no such thing in the history | One line that says what would fill it, sometimes with a button |
| Reason | There is no value, and a reason code says why | `ReasonPlaceholder` (§5.14) |
| Provisional | A value from few nights | The value and a "Provisional" tag |
| Value | Otherwise | The value, with "Baseline stale" or "Updated" where it applies |

A load that fails leaves the header in place and offers Try again: read `error` and `reload` from `useScreen` beside `data`, because a page
that reads `data` alone stays on its skeleton. A screen that throws shows the same page (`ScreenError`).

### 4.9 Pull to sync

Every page that shows days can be pulled down. A round chip follows the finger, and past the point where letting go syncs the phone ticks.
The chip turns for a second and a half and goes; the ring round the band in the header shows the sync from there (`PullToSync`).

## 5. Components

The kit is in `src/ui/metrics`, `src/ui/charts` and `src/ui/shells`. The kit screens show every part in every state (`/dev/kit`, development
builds; `src/dev`). Each part takes a `Metric` and draws all the states of §4.8, so a screen passes the metric on and never branches on it.

### 5.0 Shared marks

`src/lib/bands.ts` owns every mapping from a value to a meaning:

- **Bands** (`recoveryBand`, `stressLevel`, `sleepStatus`, …) work on the whole number that is shown, so a ring, its word and a calendar day
  never disagree.
- **Good directions** (`GOOD_DIRECTION`): up for HRV, sleep, steps, oxygen, VO2 max and lean mass; down for resting heart rate, breathing
  rate and stress; toward zero for skin temperature; none for strain, calories, weight and body fat.
- **Change** (`deltaTone`, `DeltaMark`): an 8 px triangle in the tone, or a grey dot when the value stands inside the usual spread. With no
  spread known, or no good direction, the triangle is grey.
- **Status chip** (`StatusChip`): a check, a triangle or a circle, a word and a tint. Colour never says it alone.
- **Tags**: Provisional, Baseline stale, Updated, So far, Estimate. A tag is text beside or under the value, never a replacement for it.

### 5.1 ScoreDial

The ring of a score: a track with a small gap at 12 o'clock, a clockwise fill with flat ends, and the number in the middle.

| Size | Ring | Where |
|---|---|---|
| `sm` | 52 px, 5 px thick | A report's best and worst day |
| `md` | 88 px, 6 px thick | Home, reports |
| `lg` | 252 px, 17 px thick, with the wordmark and the label inside | The hero of Recovery, Strain, Sleep, Stress and Nutrition |
| `compact` | 64 px | A collapsed header (§4.3a) |
| `MiniRing` | 22 px, 3 px thick, no number | Home's header row |

| Variant | Fill | Extra |
|---|---|---|
| `recovery` | The band's colour | No band word on screen: the colour says it, and the spoken name says it in words |
| `strain` | Strain blue. The ring is full at 100 and stays full; the label shows the real value | Today's target as a lighter arc with a tick |
| `sleep` | Sleep blue | The three-step status bar: poor, sufficient, optimal |
| `gauge` | A 250° arc from low to high stress with a needle | The level word, and the time of the reading |
| `stat` | The colour and the full mark that the page gives it | Nutrition's calories: full at the day's target, orange past it |

Type inside a dial is sized from the ring's inner width, so every size keeps the same proportions and clearance. Without a value the track
stays. A large dial holds the reason's icon and short words, with the long line under it; a Home dial shows `--`, and one reason line stands
under the three.

### 5.2 KeyStatRow

One metric with its value, its unit and the person's usual. `row` in lists, `tile` side by side, `card` on its own. A row can carry a change
mark, the three-step status, a chip, a sparkline with the usual range shaded, and a link. With a reason, the reason stands in place of the
value.

### 5.3 ContributorRow

One factor of Healthspan on a track: it runs from low to high with the good end green, "You" above it, the reference point below, and the
years it adds or takes on the right. A tap opens the factor's explanation. The `recovery` variant, with points against the usual range, is
only on the kit page now (§11 R34).

### 5.4 DriverList

Behaviours by their effect, as bars that grow from the middle of a hatched track: helps to the right in green, hurts to the left in orange.
The line under a bar says how many days had it and how many didn't, then *Clear effect* or *Unclear*, never an interval. An unclear effect
is grey. The `recovery` variant, in points, is only on the kit page now.

### 5.5 TrendChart

One metric over time, 200 px tall, with its headline and range switch.

- **Ranges:** W, M, 6M, and 1Y where the page has the history.
- **Bars or a line:** an amount (steps, strain, minutes) and a score use bars at W and M, and a line beyond. A level (HRV, resting heart
  rate, weight) is always a line on its own range, because bars from zero would hide its changes.
- **Trend View's own chart** (`TrendViewChart`, §11 R29) reads 6M and 1Y by month: one level line per calendar month over the faint daily
  trace.
- **Headline:** the range's average and the change against the period before, coloured only when it is more than the days' own ups and downs
  (`changeNoise`, §2.3). Scrubbing shows that day instead.
- **Shades:** the usual range, or the target band, never both.
- A day without data is a gap. A provisional day is fainter.

`TrendLegend` names the usual range, the parts of a stack or the two lines of a pair. `BreakdownBar` shows how many days or minutes fell in
each part.

### 5.6 Hypnogram

The night as one step line over four lanes: Awake, REM, Light, Deep. Dragging steps through the stretches and names the stage, its times and
its length. `SleepStages` puts it with heart rate through the night and one row per stage, each with the person's usual share.

### 5.7 IntradayHrChart

Heart rate over a day (200 px) or an activity (180 px). On Strain the day's line is grey and takes the zone colours only inside workouts. An
activity, and Health Monitor's day (`zoned`), colour all of it, because heart rate is their subject. Sleep and workouts are shaded with
their icon on top, and a dashed line marks now. Minutes without data are a gap, never joined up.

### 5.8 ZoneBars

- `rows`: one row per zone, hottest first, with its range in bpm, its share, its time and a bar over a hatched track. Zones nobody reached
  are left out, except during a live workout, where rows would jump. An activity also shows the person's usual share for that kind.
- `stacked`: one bar split into parts with a legend.

They are plain views. A chart's axes would add nothing to five rows (D5).

### 5.9 EnergyBankChart

The bank's level from waking to now, 140 px, in Recovery's band colours, with a dot at the three biggest drains and naps shaded.

### 5.10 StressChart

Stress through the day, blue under 30, green from 30 and orange from 60, as one line whose colour follows the level. `full` has axes and
scrubbing, `spark` is 44 px without either. Only minutes spent still or asleep carry a value
([ADR 0007](../adr/0007-stress-reads-sitting-still-minutes.md)), so the line has real gaps: a break under 30 minutes is bridged, a longer
one stays open.

### 5.11 DayStrip

The last 30 days as tiles, for Journal and the check-in: weekday, day, and a mark that says whether the day has a check-in. The chosen day
scrolls to the middle.

### 5.12 ActivityCard and SleepCard

One row on a day's timeline: a coloured chip with the icon and the strain, or the hours of sleep; the name, with distance and pace when
there is one; the start over the end. Both use `TimelineRow`, so sleep, naps and activities line up. A **detected** activity, one the heart
rate shows but nobody recorded, has a dashed, empty chip and a muted name. It has no page: a tap says what it is.

### 5.13 Connection

There is no banner about the connection. The band in the header carries it (§4.3.2), Settings › Data source explains it, and `SampleCard` on
the tab roots says when the numbers are sample data.

### 5.14 ReasonPlaceholder

The reason a value is missing, with an icon. Codes and copy live in `src/lib/reasons.ts`:

| Code | Says |
|---|---|
| `calibrating` | How many nights are left |
| `no_hrv_last_night` | No HRV last night (it needs about three hours of sleep) |
| `awaiting_sleep_sync` | Last night's sleep hasn't arrived yet |
| `insufficient_hr_data` | Not enough heart rate |
| `band_not_worn` | The band wasn't worn |
| `no_data` | Nothing is known, and any unknown code |

`sm` is a line, `md` a block inside a card, `lg` the middle of a dial.

### 5.15 InsightCard and TickScale

**InsightCard** is the one sentence that says what the numbers mean: at most a title, a sentence or two and one link, inside a 1 px gradient
edge. Rules or the person's own coach write it. Copy: second person, present tense, one idea, no exclamation mark. With nothing to say it
isn't drawn.

**TickScale** is a ruler of ticks. As a marker it places a value on a scale (Pace of Aging, Training Load with its bands), as a meter it
fills up to it (Energy Bank). Both are plain views (D5).

### 5.16 CalendarPanel

See §4.3.1. It draws numbers rather than rings, so a whole month reads in one look.

### 5.17 AgeOrb

Pulse Age as a living orb instead of a ring: its size never changes, its colour says how the age compares. Green is years younger, through
teal and cyan to blue at the person's own age; then blue over amber, amber, rust, and red at many years older. The stops are in `ORB` in
`src/screens/health/orb.ts`.

It breathes slowly, spins up under a held finger, and stops after 30 idle seconds, off screen, and under reduced motion. The number and the
difference are real text over it. How it is drawn: [learning.md](../learning.md), "The Pulse Age orb".

### 5.18 Healthspan header

The collapsed header (§4.3a) with the small orb in the middle, the years on its left and Pace of Aging on its right.

### 5.19 Skeletons

Nothing moves when the data arrives.

- A part's skeleton is the part itself with bars where the values go: same box, same padding, same line heights (`Skeleton`,
  `SkeletonText`).
- What is known already is real: titles, labels, icons, legends, tracks, the switch.
- A chart is one block of the chart's height.
- Headers, the tab bar and the round action never show a skeleton.
- A page's loading state is its own layout made of these parts.

### 5.20 Chart tooltips

Touch a chart and drag. The nearest point lights up and a card names it. The card sits above the marks when it fits, else below or beside
them, and never covers what it describes (`tooltipPlace`). A drag that turns vertical scrolls the page. Each new point ticks.

## 6. Copy and formatting

**Voice:** plain, second person, present tense, calm. Say what the number means and what to do. An error names the problem and the way out.
Every string is a key in nine languages: [i18n.md](../i18n.md) has the process, [CONTEXT.md](../../CONTEXT.md) the words.

| Thing | How |
|---|---|
| Score names | A name, with a capital: Recovery, Day Strain, Sleep Performance, Energy Bank, Pulse Age. Thai translates them |
| Percent scores | A whole number and `%`. Strain shows its real value above 100 |
| Strain target, usual range | "52 - 80%", "Usual 46 - 58 ms". No "±" and no "SD" on a screen |
| Durations | `7:42` in rows, "7 hours 42 minutes" in a sentence, `0:22:40` for an activity |
| Pulse Age, Pace of Aging | One decimal: "2.3 years younger", "0.8x" |
| Skin temperature | Signed, against the person's own usual |
| Dates | "Today", "Yesterday", then "Mon, Sep 28". The date pill keeps the language's own abbreviation |
| Clock and units | The person's choice in Settings › App |
| Sync age | "Now", "12m", "3h", "2d" |
| Pace change | "Slower vs. last week", "Faster vs. last week", "No change vs. last week" |
| Missing | `--` in a row of numbers, a reason anywhere else |
| Toasts | What happened: "Check-in saved" |

### 6.1 Rules for every screen

1. **Empty states.** A card whose source never had data is hidden. A screen without its main number shows one reason line and hides what
   depends on it. `--` never stands beside a reason. For a past day say "on this day", not "today".
2. **Length.** A line that is always there has 12 words at most, a caption 8. It repeats neither the title, nor the chip, nor the date.
   Statistics terms and sources stay behind the (i). One name per feature.
3. **The info button.** What a thing is, how it is worked out, limits and legends go behind the (i): two short paragraphs at most, plus a
   list of bands. A Metric or Trend page has it in its header. The medical line stands in About, on How Pulse works, and on the pages whose
   numbers read most like a diagnosis (ECG, irregular rhythm, blood pressure, glucose, metabolic health, cycle).

## 7. Screens

[screens-check.md](../screens-check.md) has each screen's parts from top to bottom and what stands there without data. This section has the
rules and the reasons.

**Every screen about a day** reads `d` from its route (`src/lib/url.ts`). Missing is today; a future, broken or very old day becomes today.
Links between such screens carry the day, and leave it out for today. Healthspan reads the week that holds `d`.

**Every screen** loads through `useScreen` and shows its own skeleton. A failed load should offer Try again (§4.8). Home, Sleep, a nap, the
Timeline, goals and the two heart rhythm pages don't do that yet.

### 7.1 Home

*How am I today, and what now?*

- The three dials are equal in size (Sleep, Recovery, Strain), so none claims to be the day's answer. They carry no tags; the dials' own
  pages do.
- Below them come **modules**, in the order the person sets in Edit Home. A module with nothing to show is absent, never an empty card.
  `HOME_MODULES` in `src/lib/homeLayout.ts` is the default order.
- **Row 7a, the day's banner.** Before 17:00 "Your daily outlook": Recovery, the Strain Target, sleep against need. From 17:00, and on any
  past day, "Your day in review": Strain against the target, activities, Recovery, time in high stress (`outlookOf`, §12 I15).
- **Row 8, My Dashboard.** The person's own metrics from one catalogue (`src/lib/dashboard.ts`), one tile each, with the usual value under
  it. Stored keys are never renamed (§11 CD1, CD2).
- **Row 10, the week in review.** A banner of the same shape, once there is a report.
- The insight card can hold several. A tap on the text opens its page; the tick sets that card aside for the day and shows the next, with
  the number that is left.
- The "+" on My Day starts an activity, opens Strength Trainer, or opens the check-in.
- On a day the phone counted but the band didn't, "From your phone" tiles stand in for the monitor cards.

### 7.2 Recovery

*Is my body ready?* The ring, then its inputs with the person's usual under each, then what to make of it.

- An input outside its usual range has a coloured arrow, one inside it a grey dot. A rise in breathing rate is bad, in resting heart rate as
  well (§11 R34).
- The insight's link opens the Trend View.
- **Behaviour insights** has a chip for each of three habits that held the day before: 33 % Strain or more, an early workout, a consistent
  wake time. A chip has a colour only when the habit has a clear effect on the next morning's Recovery
  ([ADR 0010](../adr/0010-clear-effects-allow-for-every-habit-compared.md)).
- Weekly Trends closes the page: each input over seven days, with a way into its Trend View.
- The (i) explains the weights in words. The numbers are in [engine.md](../engine.md).

### 7.3 Strain

*How much have I done, and how much is good today?*

- The ring is full at 100 % and the number may pass it. The target is a band on the ring and the first row of the summary; without one the
  row says why.
- **Strain Coach** speaks by position. Below the target: about how many minutes in zone 2 would reach it (zone 3 when that takes over an
  hour, and no minutes at all past 90). Inside it: enough. Past it: ease off. With a red Recovery it suggests rest whatever the target says.
- The day's Goals and the Weekly plan come before heart rate, because they are what the person can still act on (§11 D15).
- Today the rows have no arrow: a day that isn't over always reads low.
- **Start activity** stands with the day's activities, today only.

### 7.4 Activity

*How hard was it, and what did it do?*

- The title stands left with the sport's icon and its times. Activity Strain and steps are numbers with this sport's own average, not dials:
  a workout has no target.
- Heart rate and zones stand on the ground without cards. A dashed box on each zone's bar marks the person's usual share for the sport.
- Without heart rate one notice says why, and every part that needs it is gone.
- **Heart rate recovery** shows the fall after one and two minutes, with one word for both. A minute without a reading near it is left out.
- **Recovery cost** says how the morning after this kind of workout usually differs, with an arrow. When it hardly differs, or the
  difference isn't clear yet, there is a dot and a line that says which.
- A strength workout without sets offers to log them (§7.32).
- With a coach set up, its pill takes the insight's place at the foot (§11 R44).

### 7.5 Sleep

*Did I sleep enough, and when should I go to bed?*

- The dial carries a three-step status. Cards follow the parts of the score: last night, hours against need, consistency, efficiency.
- **Last night's sleep** has two views, Breakdown (a row per stage with the usual share boxed on its bar) and Timeline (§5.6). Choosing a
  stage lights it in the heart-rate chart above.
- Shares of REM, light and deep are of the time asleep; time awake is of the whole night.
- Before today's night has arrived the dial says so. The cards keep their places, and each gives its reason.
- **Tonight's sleep** counts back from the usual wake time and the person's own efficiency to three bedtimes: Peak, Perform and Get by. It
  needs seven nights. Home's card links straight to it (`?section=planner`).
- **A nap** has its own page with time asleep, heart rate and stages.

### 7.6 Health

*What should I look at?* Each card shows a reading, not a menu entry, and the card is the link.

- Stress first, then the orb with Pace of Aging, then Health Monitor and the rest (§11 R42).
- Health Monitor is a row of icons with a check or a triangle, and "4/5 within range" counts only vitals that have a range.
- VO2 max shows its category in words with the percentile.
- Pages for things that not everybody has (cuff, sensor, cycle, sets) appear once there is data. Blood work is always there, because it
  starts with typing.

### 7.7 Healthspan

*How old does my body behave, and what moves it?*

- It is a weekly page. The orb is the hero (§5.17), and the ground is flat behind it.
- **Pace of Aging** is a ruler from −1.0x to 3.0x. Close to 1.0x it reads as the normal rate, because the difference is noise
  ([ADR 0008](../adr/0008-pulse-age-without-birthday-jumps.md)).
- Before the first Pulse Age, "Build your first Pulse Age" lists the measures that are ready and the days still to go, as bars, and stands
  in for every other card.
- **What if** lists targets by how much they would change and how often the person already reached them.
- **Factors** open in place: value, reference, years and a short explanation with its source. A missing one says how to get it, and that it
  is left out.

### 7.8 Health Monitor

*Is anything unusual?* Last night's vitals against the range the person's own nights set
([ADR 0009](../adr/0009-health-monitor-judges-by-recoverys-baselines.md)).

- The hero is heart rate: live with the band connected, else the newest reading and its age.
- A tile has the value and a chip with the range: "Within 46 - 58", "Elevated, above 58", "Low, below 46". A high HRV is never flagged. The
  history is one tap away, on the metric's own page.
- Until a vital has seven nights its tile says how many are left, and it isn't counted. Until fourteen, a line says the ranges are
  provisional.
- The illness card says that several vitals moved together and suggests an easier day. It names no illness.
- Blood pressure, the cycle note, heart rhythm, weight and body fat follow, each only with data.

### 7.9 Stress

*How hard is my body working while I sit still?*

- Today the gauge shows the latest reading and its time; a past day shows the waking average, from an hour of still time on.
- Moving never counts as stress: walks, workouts and the half hour after them are left out
  ([ADR 0007](../adr/0007-stress-reads-sitting-still-minutes.md)).
- **Time by level** stands beside the same weekday's usual, counted up to the same time of day, so an unfinished day never reads low for
  that alone.
- Breathe is one tap away.

### 7.10 Fitness

*Am I getting fitter, and am I doing too much?*

- VO2 max with its percentile for age and sex, then its trend. The words are "for men your age", without an age band: the percentile is read
  between the bands, so a birthday doesn't move it.
- **Training Load** is a ruler with its bands and one sentence.
- Fitness, fatigue and form over 90 days share one chart, because only their distance means anything.

### 7.11 Journal

*What did I do that might matter tomorrow?*

- Log tiles come first: a drink or a weigh-in is two taps. Then the check-in, the insights and the history (§11 LG1). What was logged on the
  day is on the Timeline, one tap from the tiles.
- **The check-in** is a full page with the day, questions in sections, and No and Yes on each. No answer is a third state, and stays one.
  Save is off until something changed. Leaving with changes asks first.
- **The insights line** names the strongest clear effect on the next day's Recovery. With enough days and no clear effect it says that, and
  before that how many days it needs.
- A person can add their own behaviour, and choose which ones are asked (§7.18).

### 7.12 Behaviour insights

*Which habits change my next morning?*

- One list per outcome: Recovery, HRV or sleep. A row's bar shows the direction and the size (§5.4).
- The habits of a list are judged together, so that about one in ten effects called clear is chance
  ([ADR 0010](../adr/0010-clear-effects-allow-for-every-habit-compared.md)). Most effects stay unclear for weeks, and the page says so
  rather than guess.
- A tap opens the habit: the effect, the days with and without, and the average of each. HRV says Higher or Lower and gives no averages,
  because its effect is in standard deviations.
- An effect needs five days with and five without in the last 90. Below that, the behaviour waits under "Keep logging" with its progress.
- "Not a cause" stands behind the (i): these are differences between days.

### 7.13 Reports

*How was my week, or my month?*

- Built on the phone from the stored days, for an ISO week or a calendar month. The switcher steps from one to the next and stops at the
  newest. A period that isn't over says Partial.
- Each average stands beside the period before it.
- Best and worst day link to that day on Home.

### 7.14 More and Settings

- **More** is the way to everything that isn't on a tab: Settings, tools, reports and trends, help, the person's data, and About with the
  app's and the scoring version.
- **Settings** opens one section at a time (`/settings?s=`). A switch or a choice saves as it is made. Typed numbers that belong together
  (the profile, the person's own zones) have a Save button, and a wrong one says what is wrong with it.
- **Data source** says what Pulse reads, when it last did, and which permission is missing.
- Deleting everything is in More › Your data, says what goes, and can't be undone.

### 7.15 Info cards

Explanations are keys (`metrics:info.*` for cards, `cardInfo(title)`; a page's own in its namespace). A page about a score links to How
Pulse works, which holds the long form, so a rule change has one place for the long text and one for the short.

### 7.16 Reports archive

Weeks grouped by month, or months by year, newest first, each with its average Recovery as a small ring. The last months show first, and one
tap shows the rest.

### 7.17 Trends

One metric at a time, picked from sections. The range stays when the metric changes. Averages for each range stand beside the period before.

### 7.18 Behaviours

What the check-in asks: a search, tabs by kind, a tick per behaviour, and nothing written before Save. One that is no longer asked keeps its
past answers, and they still count in the insights.

### 7.19 Your data

Export as CSV or JSON, and delete everything. An export holds no key.

### 7.20 How Pulse works

One page per score in four parts: what goes in, how it is weighted, what the bands mean, the limits. The disclaimer stands here once.

### 7.21 Coach

The person's own AI provider, with their own key.

- **Setup.** First what is sent, to whom, at whose cost, and that it isn't medical advice, with Allow. Then the provider, the key and the
  model, tested before they are saved.
- **Chat.** An empty chat offers a few questions chosen from today's data. They are sent only when tapped.
- **Messages.** The person's in a bubble, the coach's on the ground. The numbers an answer used stand under it as kit cards that link to
  their page.
- **Chats.** Earlier chats by day. Deleting one asks first.
- **Settings › Coach.** Provider, model, key (its last four characters), remove key, delete chats, turn off, the morning brief, a note about
  the person, and what the coach remembers (`/coach/memory`), where each fact can be edited or deleted.

### 7.22 Nutrition and food

*What have I eaten against what I need?* Calories on a ring, then protein, carbohydrate and fat.

- Food comes in by photo, by words or typed. The estimate is a draft: every food can be changed, and nothing is saved before Save.
- A photo goes to the person's own provider and isn't kept.
- Without a key the typed form opens at once.

### 7.23 Breathe

Pace and length, then one circle that grows and shrinks, with the count in it. With the band connected it also shows live heart rate, and
the HRV before and after when the band sends the time between beats. The screen stays on while it runs.

### 7.24 Live workout

[workout-tracker/README.md](../workout-tracker/README.md) has the recorder and [whoop-ui.md](../workout-tracker/whoop-ui.md) the screens.
`/workout-live` leads to the running workout, else to Start.

### 7.25 Chart explorer

A full page for one metric's whole history or one day, for the questions a 200 px card can't answer. Pinch zooms around the fingers, a drag
pans, a hold reads a value, a double tap goes back to the range. A second metric can be laid over the first. **Explore** on a metric, a
trend, or Strain's heart rate opens it.

### 7.26 Goals and Weekly plan

- **Goals** are today's targets, with a streak and the last seven days. **The weekly plan** counts the days left in the week and says
  whether the pace is right.
- Both start from sensible targets, and Settings › Goals changes or switches off each one.
- A weekly habit names its effect on Pulse Age, which is why it is there.

### 7.27 Sharing

A score's page shares a picture of its dial; a report shares plain text. Both go through the phone's own share sheet.

### 7.28 Search

One field over every metric, screen, setting and help page (`src/screens/search/catalogue.ts`, ranked by `src/lib/search.ts`).

- Before typing: the last places opened, then the usual ones. What was typed is never stored.
- Names match in the language in use and in English, by abbreviation and without accents ("vo2", "rhr").
- Return opens the first row.

### 7.29 Blood work and Metabolic health

- **Blood work** holds panels from a lab, typed or read from a photo or a PDF by the person's own provider. The form asks to check every
  result, and nothing is saved before Save.
- A result shows the report's own range, or the guideline's and its name. A marker without a single limit says so.
- **Metabolic health** puts the watch's signal first, then the indices from the last fasting panel with the cut-off of the study behind
  each, or a line that there is no agreed one, then Phenotypic Age.

The formulas are in [algorithms/](../algorithms/labs.md).

### 7.30 Blood pressure and Glucose

- **Blood pressure:** the watch's signal says whether the month leans higher or lower than the person's usual, in words, never as mmHg. With
  a cuff come the home average over a week, morning beside evening, and what moves it. A wearable's estimate is called an estimate and never
  mixes with cuff readings in an average.
- **Glucose:** with a sensor, 14 days of time in range, the usual day, and each meal's rise. With a meter, readings by meal.
- "What moves it" lists factors with enough days, and says a difference isn't a cause.

### 7.31 Cycle

For a female profile with logged periods: today's day and phase, the next period, the body's usual values by phase. The next period is a day
("around Jan 4") with the window that about four in five starts fall in. The page says it isn't for contraception or diagnosis. For today,
Recovery and Health Monitor add one line with the cycle's day and phase.

### 7.32 Strength Trainer

Exercises with their sets: reps, weight and effort. A new set copies the last one. The page shows how fresh each muscle is on a plain figure
that Pulse draws itself, records, sessions and every exercise. Sets give a muscular load beside the workout's Strain; Strain itself stays
with heart rate.

### 7.33 Google Health: ECG, irregular rhythm, HRV

Off until the person connects it in Settings › Data source, only with their own Health Connect data. An ECG shows its strip, its result and
what else that day held. A night whose HRV came this way looks like any other. [google-health-api.md](../google-health-api.md) has the rest.

### 7.34 Timeline

Everything from one day in one list, by the time it began: the night, naps, activities, food and drink, logs, readings, the longest run of
high stress. A row with a page of its own opens it. The cycle day and the journal's answers stand above the list.

## 8. Journeys

A day changes in place (`setParams`), so Back leaves the page. Another page is a push. Back from a page opened by a link goes to its parent.

1. **Morning.** Home, the Recovery dial, its page. A link inside a card that points at the same page (`#…`) scrolls there and stays. Back
   finds Home where it was.
2. **Looking back.** The pill's chevron, the calendar or a swipe picks a day. The dials' pages open on that day, and Back returns to it.
3. **After a workout.** Strain, its activities, one activity. Back goes to Strain.
4. **Bedtime.** Home's Tonight's sleep: the three goals switch on the card and nothing is stored. Its arrow opens Sleep at the planner.
5. **Healthspan.** The Health tab, the orb, a factor that opens in place.
6. **An unusual night.** The alert on Home, Health Monitor on that day, the vital.
7. **Check-in.** The round action or the "+", from any page: it opens over that page and gives it back unchanged. The Journal, then
   Insights, show the result.
8. **The week.** Home's week in review, the report, the switch to the month, a best day back on Home.

## 9. Accessibility

- Text on a card keeps 4.5 : 1 in every theme, and coloured words use the `-text` token for that. No test measures it, so measure a new
  colour.
- In the light theme several mark colours stay under 3 : 1 on a card (Recovery's yellow is 1.7 : 1), so a mark never carries the meaning
  alone.
- Every control has a name and a 44 px target. A dial, a chart and a row each read as one sentence (`dialAriaLabel`, `statSentence`, a
  figure's `summary`); their parts are hidden from the reader.
- A colour always has a word, an icon or a position beside it.
- Text follows the system's size: labels wrap, a header title and a card title shrink a little, and no box has a fixed height around text.
- Reduced motion ends every animation at once, the orb included.
- A result that arrives by itself (search, sync, the coach's answer) is announced.

## 10. Do not

Reasons to say no when a change drifts there.

- A gradient, a glow or glass on content. Gradients belong to the ground, the banners and the insight's edge.
- A colour on a number that has no good direction, or inside the usual range.
- A card in a card, a bar with pill ends, a stroke down a card's side.
- A sheet that slides up, a custom scrollbar, a pull that does anything but sync.
- A number that counts up, a staged entrance, confetti.
- An empty card, a zero for a day without the band, an estimate without its word.
- A disclaimer under each card, a formula on a screen, a statistics word outside an (i).

## 11. Decisions

What was chosen where another way was open. The ids are the ones that code comments use. A row without a reason took its look from the
reference app (§0), so it can change when something serves the person better. An id that isn't here belonged to the web app or has been
replaced, and the git history of this file has it. Decisions about how a number is worked out are in [docs/adr/](../adr/).

### The whole app

| Id | Decision | Why |
|---|---|---|
| D5 | A meter inside a row (`ZoneBars`, `TickScale`, a contributor's track) is plain views. A chart with axes or time is Skia | They stay in the row's layout |
| D11 | The switch has the platform's size, 51 × 31, green when on | The web's smaller size read as odd on a phone (owner, 2026-10-11) |
| D14 | The person's photo or initials in the header, kept on the phone | There is no account to take a picture from, and initials keep a named person from looking anonymous (owner, 2026-10-11) |
| F6 | An insight on Home has its text 20 px in, and the counter pill 8 px from the corner | |
| F17 | A behaviour's name is in sentence case with a chevron, and its effect stands at the end of the bar | |
| F18 | A thin bar after the times on a timeline row: white for sleep, strain blue for activities | |
| F22 | A label over a group of rows is 13 px, uppercase, 0.1 em | |
| G5 | Mini rings sweep when they appear and from the last value when the day changes | The same rule as the dials |
| Segmented thumb | One fill slides under the chosen segment in 150 ms | A hard swap read as abrupt beside the sliding tab lens (owner, 2026-12-13) |

### Dials and headers

| Id | Decision | Why |
|---|---|---|
| F2 | Home's dials are 88 px rings, 6 px thick, in a 92 px box | |
| F11 | The large ring is 252 px, 17 px thick | |
| F23 | What stands in a dial is laid out in the square inside the ring and sized as a share of it | With fixed gaps the stack ran into the ring (owner, 2026-10-03) |
| F5 | The labels in Home's ring row are 11 px | |
| S3 | A dial docked in the header is already full | It is the dial itself, so starting again from 0 would break the continuity |
| M4 | On narrow phones Home's gaps tighten, and the sync text goes before the date pill moves | At about 360 px the streak ran under the date pill |
| M6 | The photo sits on the left end of the streak pill | Owner, 2026-10-03 |
| F19 | A bar title is 12 px, on the calendar as well | |
| CAL1 | The calendar is a flat panel that drops from the top, without a title | |
| CAL2 | The year shows only outside the current year | Inferred: the captures show the current year only |
| CAL3 | Weeks start on Monday | One default, and the ISO weeks of the reports |
| CAL4 | Strain and Sleep days are coloured numbers, with a dot from 41 % Strain and from 85 % Sleep | Inferred for Sleep, which no capture shows |
| CAL5 | The filled circle marks the chosen day | Inferred: in the captures the chosen day is today |
| CAL6 | The panel is as wide as the screen | One layout (§4.1) |
| UX1 | Away from today the calendar has a Today button, and today has a dashed ring | After stepping through days there was no quick way back (owner) |

### Home

| Id | Decision | Why |
|---|---|---|
| CD1 | My Dashboard is the person's own list. The three dials stay fixed | People asked for it |
| CD2 | Two lists: what is on Home, with a visible minus on each, and the rest by group with a search. A metric without values says so. A phone that never saw a band starts with steps, distance and calories, and on a day without the band "From your phone" leads | Phone data is Pulse's own addition |
| R41 | The editor is a page where a handle drags. The tiles show numbers without units, and the spoken name has them | |
| R24 | Stress on the dashboard is a chart, not a row | |
| D12 | Heart rate now has its own card, today only | Three dials leave no room beside them |
| SYM4 | Today is a gap in Strain & recovery until there is effort | A line that dives to 0 looks like a result |
| UX2 | The check-in is a page over the screen it was opened from, and closing it gives that screen back as it was | It used to open Journal and leave the person there (owner) |

### Sleep, Recovery, Strain

| Id | Decision | Why |
|---|---|---|
| V8, R9 | Last night's sleep is one card: hours asleep against the 30 nights before, heart rate through the night between bed and wake marks, then the stages. The chosen stage lights up on the line | |
| R33 | The night ends on a Restorative row (deep and REM together). The date label of the three score pages has no chevrons | |
| R34 | Recovery shows four inputs with the usual value under each. No band word under the ring. A rise in breathing rate counts as bad. A card says which behaviours held | |
| R32 | Each score page ends with **Weekly Trends**: a card per metric with its last seven days and a link to its Trend View | |
| F20 | The rows on Sleep have icons | |
| EX1 | Strain's rows go on after steps with distance, floors, active minutes, Active Zone Minutes and active calories | The everyday Fitbit numbers stand together |
| D15 | The day's goals and the weekly plan come before the charts on Strain | The first thing halo's activity tab shows |
| R44 | With a coach set up, its pill stands at the foot of an activity in place of the ready-made sentence. The night has one too | Owner |
| EX3 | A run, walk or ride shows its distance before its heart rate, a run or walk its pace too | Pace is the number a runner looks for |

### Trends and metric pages

| Id | Decision | Why |
|---|---|---|
| R29 | **Trend View** (`/trend/[key]`): one metric over W, M or 6M, a stepper through earlier periods, the average with its change, a one-sentence verdict, the chart with the usual range, a breakdown | |
| R30 | A change is a percentage of the period before. 6M and 1Y read by month. A running total leaves today out of the average | |
| R47 | Bed and wake times are one bar per night on W, one per week on M, one per month on 6M | 6M drew about 180 bars, and their times printed over each other (owner, 2026-10-09) |
| MD1 | Every metric without a richer page opens `/metric/[key]`: the day, the history, the range's statistics, then sections of its own | Each metric deserves its own page (owner, 2026-10-03) |
| D16 | The chart explorer is a page of its own (§7.25) | A whole history needs zoom and pan, which a card can't give |

### Health and Journal

| Id | Decision | Why |
|---|---|---|
| R42 | Health starts with Stress, then the orb on the bare page with Pace of Aging under it, then Health Monitor and the rest. Its loading state has the same cards in the same order | |
| R43 | A Healthspan factor opens in place under a heading: Outperforming, On track, Room to improve. Within 0.3 years it is on track | |
| LG1 | Journal opens with the Log tiles, then sections that fold: check-in, insights, history | A drink or a weigh-in is a two-tap job, the check-in an evening one |
| SYM1 | A day tile is sized by its contents | The mark sat on the tile's lower edge |
| SYM3 | The check-in card's button is full width at its foot | Before and after the check-in the card has one shape |
| R38 | Behaviours are chosen in one picker with a search and a Save | |

## 12. Inferred

Built without the owner's word or a model to follow. Ask before building on one, and move it to §11 once it is settled.

| Id | Decision |
|---|---|
| I4 | The wear streak counts days with any heart rate, and today once it has six hours of it |
| I15 | Home's banner turns from the outlook to the review at 17:00 |
| I19 | Breathe's circle has the colour of low stress |

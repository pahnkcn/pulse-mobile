# Home-screen widgets

Three sizes: Small (one metric), Medium (up to three) and Large (up to six, plus a heart-rate card). Each widget keeps its own choice from Recovery, Day
Strain, Sleep Performance, Steps, Calories, HRV, Resting heart rate, Stress and, on Small and Medium, Heart rate. Tapping a metric opens its page in Pulse.

A person adds one in Settings › App › Home screen widgets, or from the launcher's own list. The ⋮ on the widget changes what it shows.

| | Light | Dark |
|---|---|---|
| Small | ![Small, light](images/widgets/small-light.png) | ![Small, dark](images/widgets/small-dark.png) |
| Medium | ![Medium, light](images/widgets/medium-light.png) | ![Medium, dark](images/widgets/medium-dark.png) |
| Large | ![Large, light](images/widgets/large-light.png) | ![Large, dark](images/widgets/large-dark.png) |

## How a number gets there

```mermaid
flowchart LR
  A[A sync scored, a write,<br/>new live heart rate, a language change] --> B["refreshWidgets (src/widgets/publish.ts)<br/>getHome, as the Home screen reads it"]
  B --> C[buildWidgetSnapshot: nine metrics,<br/>labels, sync time]
  C --> D[(One private file, not backed up)]
  D --> E[Kotlin draws each widget]
  T[Android, about every 30 minutes] --> E
```

- **Kotlin never reads SQLite or Health Connect.** It draws what is in the file. The scores come from `getHome`, so a widget and Home show the same number.
- **Nothing runs when there is no widget.** `refreshWidgets` returns at once.
- **Android redraws from the file about every 30 minutes.** That updates the age of the data, not the data.

## Honest states

- A missing value shows `--` and its reason. A real zero shows zero.
- The footer shows when Health Connect was last read, or a warning once that is more than 3 hours ago.
- When the file is from an earlier day than today in the person's time zone, the values are hidden until Pulse refreshes them.
- The heart-rate card shows the latest **stored** reading with its own time, and the 30 minutes before it. Gaps stay gaps.
- A strain above 100 keeps its real number, and its ring stops at 100.
- Sample data is marked as such.

## Clearing

A reset, a change between sample and real data, and an app opened without any read permission all clear the file. A counter in the module (`epoch`) stops a
refresh that began before the clear from writing old values back. The launcher may keep showing what it last drew until the widget redraws.

## Light and dark

A widget can't use our fonts, so all text in Barlow or Figtree is a bitmap, and a bitmap can't change colour with the phone's theme. On Android 12 and later
each bitmap is therefore drawn twice, light and dark, and the launcher picks one. Older versions keep the theme of the last redraw. The background and the ⋮
are ordinary resources and always follow the theme.

## Changing something

| To change | Touch |
|---|---|
| A metric | `WIDGET_KEYS`, `SPEC` and `buildWidgetSnapshot` in `src/widgets/model.ts`. In Kotlin `METRIC_KEYS` and the count that `write` allows (`WidgetCache.kt`), and `metricLabel` (`PulseWidgetProvider.kt`). Its label in the `widgets` namespace |
| Words | `src/i18n/locales/{en,th}/widgets.json`, then write the output of `widgetStrings("en")` and `widgetStrings("th")` (`plugins/widgetResources.js`) into `values/strings.xml` and `values-th/strings.xml` of the module |
| Colours | `src/ui/palette.ts`, then `values/colors.xml` and `values-night/colors.xml` of the module |
| The wordmark | Regenerate `pulse_widget_wordmark.xml` from `build(STROKE.bold)` in `src/ui/brand.tsx` |
| Sizes, refresh period | `res/xml/pulse_widget_*_info.xml` |
| What the manifest declares | `plugins/withWidgets.js`, then prebuild |

`scripts/widgets.test.ts` fails when the words or colours of the module differ from the app's. The native tests ([testing.md](testing.md)) draw the real layouts in
both themes, at the smallest size and with large text, and leave pictures in `modules/pulse-widgets/android/build/widget-previews/`. Copy the new ones to
`docs/images/widgets/` when the look changes.

## Check on a phone

The tests can't show what a launcher does. After a change, on a phone or an emulator:

1. Add all three sizes, from Settings and from the launcher. Cancel one, resize one, remove one. Nothing is cut off at normal and at large text.
2. Choose different metrics on two widgets. Both keep their choice after a restart.
3. Switch the phone between light and dark. The whole widget follows without opening Pulse (Android 12 and later).
4. Tap each metric. It opens the right page.
5. Reset Pulse, or change to the sample data. No old value stays.

The picker itself: [dark](images/widget-picker-dark.png), [light with 200 % text](images/widget-picker-light-large-font.png).

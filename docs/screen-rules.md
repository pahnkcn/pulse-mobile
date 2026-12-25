# Building a screen

The short version. [design/spec.md](design/spec.md) has the decisions behind each screen and token.

## Parts

- **Build from `src/ui`:** shells, metric components, charts, `Text`, `Card`, `Button`, `Icon`, `Press`. Platform defaults such as
  system headers and Material components stay out. When something is missing, add it to the kit, not to the screen.
- **Pick the shell by the kind of page:** `PageShell` for a tab, `DetailShell` for a page that opens over the tabs, `TaskPage` for a form
  that is saved or dismissed (`DoneScreen` confirms it). Sections and cards are `SectionShell`.
- **`Text` is ours,** from `src/ui/Text.tsx`. It picks the font file from the classes and gives Thai the line height its marks need.
- **Colours come from the tokens** through classes, or `useTheme()` for Skia and icons. Colour means something here: `src/lib/bands.ts` says
  which band has which colour. The app has a light, a dark and a black theme.
- **Open a page with `push`** from `src/ui/navigate.ts`, which drops the second tap of a double tap.
- **Haptics** come from `src/ui/haptics.ts`, whose header lists when each one fires. Rows that only open a page have none.

## Data

- `useScreen((ctx) => getX(ctx, …), [key, …])` loads the view model. Reading and shaping happen in `src/queries`, writing in
  `src/actions`. After a write, call `dataChanged()`.
- Every metric goes through `MetricState`, which shows its loading, empty, reason and Provisional states. A card without data hides or
  says why. It never shows a made-up number.
- A day in a link is the parameter `d`, read with `parseDay` (`src/lib/url.ts`).
- Render maps the view model to props. Heavy shaping goes in the query.
- Import and scoring belong to the app's state. A screen can ask for a run, never do one itself.

## Speed

- Lists longer than about 30 rows use `FlatList`.
- Animate on the UI thread, with Reanimated shared values or Skia. A `setState` per frame drops frames.
- A page's heavy parts wait for its transition (`useScreenReady`). Pages start their loads on the first render, not later.
- No timers, except for a clock or a live reading, and those stop when the page isn't in front.
- Judge smoothness on a release build. A development build is slower.

## Words

- Every text is an i18n key ([i18n.md](i18n.md)). ESLint reports text written into a component.
- Every control has a spoken label, and a chart says its reading in one sentence.
- Leave room: Thai needs taller lines, German and Russian longer ones. Try the page at the largest text size.

## Before you call it done

- `scripts/renderSafety.test.ts` finds the two mistakes that crash a screen: a Skia element outside a canvas, and a `0` or an empty string
  rendered by `{a && <X />}`. Write `{!!a && …}` or a ternary.
- A new page is declared in `app/_layout.tsx` and can be found through Search ([architecture.md](architecture.md), "Common changes and the
  files they touch").
- Look at it in an emulator, with data and without ([testing.md](testing.md)).
- When the page changes what it shows, update its lines in [screens-check.md](screens-check.md).

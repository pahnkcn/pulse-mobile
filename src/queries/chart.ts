// The chart explorer `/chart?metric=&r=&d=&compare=` (mobile only): any daily metric the Trends and metric screens
// know, plus the trend cards that live outside that catalogue (sleep efficiency and debt, restorative sleep, workout
// duration, SpO2, skin temperature, VO2 max, Pulse Age, Energy Bank), over the whole stored history; and the intraday
// views behind the day charts (heart rate, Day Strain as it builds, stress, Energy Bank, the night's stages and heart
// rate). Built from the same day rows and series as the screens' own queries, so every number matches the card it was
// opened from.
import { i18n } from "@/i18n/config";
import { metricLabel } from "@/lib/metricLabels";
import { inUnits } from "@/lib/units";
import { addDays, fractionalYears } from "@/lib/time";
import { type FormatKey, GOOD_DIRECTION, type GoodDirection } from "./_lib";
import { bpHistory } from "./bloodPressure";
import { type DayRow, dayStartOf, daySpans, exercisesBetween, finite, firstDay, loadDays, loadSeries, ms, type QueryCtx, todayOf, usualOf, vo2Of, workoutMinutes } from "./common";
import { getHeartRate, getStress } from "./health";
import { energyBankVM } from "./home";
import { STEP_TARGET } from "./metric";
import { getSleep } from "./sleep";
import { TREND_GROUPS, TREND_METRICS, type TrendGroup } from "./trends";
import { monitorVital } from "./vitalsExtras";

export type ChartColorBy = "band" | "strain" | "sleep" | "single" | "stress";
/**
 * The intraday view a metric opens on a single day: its own picture of the day, which the explorer overlays with the
 * day's heart rate (`hr`: the heart-rate metrics and workouts; `strain`: Day Strain building minute by minute).
 */
export type DayView = "hr" | "strain" | "stress" | "sleep" | "energy";

export type ChartDef = {
  key: string;
  label: string;
  group: TrendGroup;
  unit?: string;
  format: FormatKey;
  colorBy: ChartColorBy;
  direction: GoodDirection;
  /** The day's value from its row (absent for workouts, which come from the exercise table). */
  pick?: (r: DayRow) => number | null | undefined;
  provisional?: (r: DayRow) => boolean;
  /** Accrues through the day: today is drawn as a running total ("so far") and kept out of every average. */
  partialToday?: boolean;
  /** Bars (daily totals, scores) or a line (readings) when zoomed in to weeks. */
  mark: "bar" | "line";
  /** Readings on some days only (weight, VO2 max): the line joins them across the empty days. */
  sparse?: boolean;
  /** Shade a range: Health Monitor's for a night vital, else mean ± 1 σ of the 30 days before today. */
  baseline?: boolean;
  /** A difference from a baseline (skin temperature): converts without a unit's offset (src/lib/units.ts). */
  deviation?: boolean;
  reference?: { y: number; label: string };
  /** A fixed y domain (band and stress metrics). */
  domain?: [number, number];
  /** The intraday view a single day of this metric opens. */
  day?: DayView;
  source?: "workouts";
};

const LINE = new Set(["hrv", "rhr", "resp", "weight", "body_fat", "avg_hr", "glucose", "core_temp"]);
const SPARSE = new Set(["weight", "body_fat", "glucose", "core_temp"]);
const BASELINE = new Set(["hrv", "rhr", "resp", "avg_hr", "glucose", "core_temp"]);
const DAY_OF: Record<string, DayView> = { rhr: "hr", avg_hr: "hr", strain: "strain", stress: "stress", sleep: "sleep", hours: "sleep", consistency: "sleep" };
const fixed = (colorBy: ChartColorBy): [number, number] | undefined => (colorBy === "band" ? [0, 100] : colorBy === "stress" ? [0, 100] : undefined);

const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

// Blood oxygen and skin temperature have their own entries below (one decimal, the signed skin key the chart cards open).
const OWN = new Set(["spo2", "skin"]);

/** Every metric the explorer charts, Trends' first (in its order), then the cards' own. */
export const CHART_METRICS: readonly ChartDef[] = [
  ...TREND_METRICS.filter((m) => !OWN.has(m.key)).map(
    (m): ChartDef => ({
      key: m.key,
      get label() { return m.label; },
      group: m.group,
      ...(m.unit && { unit: m.unit }),
      format: m.format,
      colorBy: m.colorBy,
      direction: m.direction,
      pick: m.pick,
      ...(m.deviation && { deviation: true }),
      ...(m.provisional && { provisional: m.provisional }),
      ...(m.partialToday && { partialToday: true }),
      mark: LINE.has(m.key) ? "line" : "bar",
      ...(SPARSE.has(m.key) && { sparse: true }),
      ...(BASELINE.has(m.key) && { baseline: true }),
      ...(m.key === "steps" && { reference: { y: STEP_TARGET, label: "7,000" } }),
      ...(fixed(m.colorBy) && { domain: fixed(m.colorBy) }),
      ...(DAY_OF[m.key] && { day: DAY_OF[m.key] }),
    }),
  ),
  { key: "calories", get label() { return metricLabel("calories"); }, group: "activity", unit: "kcal", format: "grouped", colorBy: "single", direction: "neutral", pick: (r) => r.metrics?.calories, partialToday: true, mark: "bar" },
  { key: "workouts", get label() { return i18n.t("trends:metric.workoutDuration"); }, group: "activity", format: "duration", colorBy: "strain", direction: "up", source: "workouts", partialToday: true, mark: "bar", day: "hr" },
  {
    key: "efficiency",
    get label() { return i18n.t("trends:metric.sleepEfficiency"); },
    group: "recovery",
    unit: "%",
    format: "int",
    colorBy: "sleep",
    direction: "up",
    pick: (r) => (r.sleep?.main ? r.sleep.main.efficiency * 100 : null),
    mark: "line",
    day: "sleep",
  },
  {
    key: "restorative",
    get label() { return i18n.t("trends:metric.restorativeSleep"); },
    group: "recovery",
    format: "duration",
    colorBy: "sleep",
    direction: "up",
    pick: (r) => (r.sleep?.main?.deepMin != null && r.sleep.main.remMin != null ? r.sleep.main.deepMin + r.sleep.main.remMin : null),
    mark: "bar",
    day: "sleep",
  },
  { key: "debt", get label() { return metricLabel("debt"); }, group: "recovery", unit: "h", format: "decimal1", colorBy: "sleep", direction: "down", pick: (r) => (r.sleep?.main ? r.sleep.debtMin / 60 : null), mark: "bar", day: "sleep" },
  // The level at wake: a past day's own value is where the evening left it, today's is now, so only waking compares days. A day without a sleep has no waking.
  { key: "energy", get label() { return i18n.t("trends:metric.energyOnWaking"); }, group: "recovery", unit: "%", format: "int", colorBy: "band", direction: "up", pick: (r) => (r.sleep?.main && r.energyBank?.value != null ? r.energyBank.startLevel : null), mark: "bar", domain: [0, 100], day: "energy" },
  { key: "spo2", get label() { return metricLabel("spo2"); }, group: "vitals", unit: "%", format: "decimal1", colorBy: "single", direction: "up", pick: (r) => r.metrics?.spo2Pct, mark: "line", baseline: true },
  { key: "skin_temp", get label() { return i18n.t("trends:metric.skinTempDeviation"); }, group: "vitals", unit: "°C", format: "signed1", colorBy: "single", direction: GOOD_DIRECTION.skin_temp, pick: (r) => r.recovery?.inputs.skinTempDev, mark: "line", baseline: true, deviation: true },
  { key: "vo2max", get label() { return metricLabel("vo2max"); }, group: "vitals", unit: "ml/kg/min", format: "decimal1", colorBy: "single", direction: "up", pick: (r) => vo2Of(r)?.value, mark: "line", sparse: true },
  {
    key: "pulse_age",
    get label() { return i18n.t("trends:metric.pulseAge"); },
    group: "body",
    format: "decimal1",
    colorBy: "single",
    direction: "down",
    // One result a week, at the ISO week's end (Pulse Age history's points).
    pick: (r) => (isSunday(r.day) && r.healthspan && r.healthspan.reason === null ? r.healthspan.pulseAge : null),
    mark: "line",
    sparse: true,
  },
];

/** The picker's sections, Trends' order, each with its metrics. */
export const CHART_GROUPS = TREND_GROUPS.map((group) => ({ group, metrics: CHART_METRICS.filter((m) => m.group === group) })).filter((g) => g.metrics.length > 0);

/** A metric as the explorer shows it: in the person's units (src/lib/units.ts), its unit and its values alike. */
export const chartDef = (key: string | undefined): ChartDef | null => {
  const def = CHART_METRICS.find((m) => m.key === key);
  return def ? inUnits(def) : null;
};

/** The day views' series names (the legend's and the readout's), units and formats. */
export const DAY_VIEW: Record<DayView, { label: string; unit?: string; format: FormatKey }> = {
  hr: { get label() { return i18n.t("trends:dayView.heartRate"); }, unit: "bpm", format: "int" },
  strain: { get label() { return i18n.t("trends:dayView.dayStrain"); }, unit: "%", format: "int" },
  stress: { get label() { return i18n.t("trends:metric.stress"); }, format: "int" },
  sleep: { get label() { return i18n.t("trends:dayView.nightHeartRate"); }, unit: "bpm", format: "int" },
  energy: { get label() { return i18n.t("trends:metric.energyBank"); }, unit: "%", format: "int" },
};

// ── Daily series ────────────────────────────────────────────────────────────

/** Up to five years back (the store keeps what the sync imported; most accounts hold months). */
const MAX_DAYS = 5 * 365 + 1;

export type ChartSeriesVM = {
  key: string;
  today: string;
  /** Every day from the first stored day to today, oldest first. */
  days: string[];
  values: (number | null)[];
  provisional: boolean[];
  /** Today's running total of a metric that accrues through the day: drawn, but not a day's value yet. */
  partial: boolean[];
  /** Blood pressure: the days a wearable's estimate fills. */
  estimated?: boolean[];
  /** The shaded range: Health Monitor's newest for a night vital, else mean ± 1 σ of the 30 days before today. */
  baseline: { mean: number; sd: number } | null;
  reference: { y: number; label: string } | null;
};

export async function getChartSeries(key: string, ctx: QueryCtx): Promise<ChartSeriesVM> {
  const def = chartDef(key) ?? inUnits(CHART_METRICS[0]);
  const today = todayOf(ctx);
  const earliest = addDays(today, -(MAX_DAYS - 1));
  const first = (await firstDay(ctx)) ?? today;
  // At least a week, so W always has a full window.
  let from = first < earliest ? earliest : first;
  if (from > addDays(today, -6)) from = addDays(today, -6);
  const [loaded, exs] = await Promise.all([loadDays(ctx, from, today), def.source === "workouts" ? exercisesBetween(ctx, from, today) : Promise.resolve([])]);
  const bp = def.key === "bp" ? await bpHistory(ctx, loaded) : null;
  const rows = bp?.rows ?? loaded;
  const workoutMin = workoutMinutes(exs);

  const days: string[] = [];
  const values: (number | null)[] = [];
  const provisional: boolean[] = [];
  const partial: boolean[] = [];
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const r = rows.get(d);
    let v: number | null | undefined = null;
    if (def.source === "workouts") v = r?.s1 ? (workoutMin.get(d) ?? 0) : (workoutMin.get(d) ?? null);
    else if (r && def.pick) v = def.pick(r);
    days.push(d);
    values.push(finite(v) ? v : null);
    provisional.push(!!(r && def.provisional?.(r)));
    partial.push(!!def.partialToday && d === today && finite(v));
  }

  let baseline: ChartSeriesVM["baseline"] = null;
  if (def.baseline) {
    // A night vital shades Health Monitor's newest range, as its own page does; the rest shade the 30 days before today.
    const vital = def.key === "skin_temp" ? "skin" : def.key;
    const { mean, sd } = days.map((d) => monitorVital(vital, rows.get(d))?.baseline).findLast(Boolean) ?? usualOf(values.slice(-31, -1));
    if (mean !== null && sd !== undefined) baseline = { mean, sd };
  }
  const reference = def.reference ?? (def.key === "pulse_age" ? { y: fractionalYears(ctx.profile.birthDate, today), label: i18n.t("trends:chart.yourAge") } : null);
  return { key: def.key, today, days, values, provisional, partial, ...(bp && { estimated: days.map((d) => bp.estimated.has(d)) }), baseline, reference };
}

// ── Intraday views ──────────────────────────────────────────────────────────

export type Stage = "awake" | "rem" | "light" | "deep";

export type ChartDayVM = {
  view: DayView;
  day: string;
  today: string;
  /** Local midnight of `day`, epoch ms: every x below is minutes from it (negative before midnight). */
  origin: number;
  /** The x extent shown, minutes. */
  from: number;
  to: number;
  xs: number[];
  ys: (number | null)[];
  /** The marked stretches: workouts, sleep and naps (minutes), in time order. */
  spans: { kind: "workout" | "sleep"; label: string; from: number; to: number }[];
  /** Heart-rate zones, ascending (hr view). */
  zones: { zone: number; label: string; min: number; max: number }[];
  /** The night's stages (sleep view), minutes. */
  stages: { stage: Stage; from: number; to: number }[];
  /** Bed and wake (sleep view), minutes. */
  bed: number | null;
  wake: number | null;
  /** Today: now, minutes. */
  now: number | null;
  /**
   * The day's values a heart-rate line is read against (hr view): its resting heart rate (Resting heart rate's own
   * value) and its average (Average heart rate's own value), each null when the day has none.
   */
  refs: { resting: number | null; average: number | null };
  /** A shaded range on the primary axis: the day's Strain Target (strain view). */
  band: { lo: number; hi: number } | null;
};

const toMin = (origin: number, t: number) => (t - origin) / 60_000;

export async function getChartDay(view: DayView, day: string, ctx: QueryCtx): Promise<ChartDayVM> {
  const today = todayOf(ctx);
  const origin = ms(dayStartOf(ctx, day));
  const m = (t: number) => toMin(origin, t);
  const base: ChartDayVM = { view, day, today, origin, from: 0, to: 1440, xs: [], ys: [], spans: [], zones: [], stages: [], bed: null, wake: null, now: null, refs: { resting: null, average: null }, band: null };
  const spansOf = (spans: { kind: "workout" | "sleep" | "nap"; label: string; start: number; end: number }[]) =>
    spans.map((s) => ({ kind: s.kind === "workout" ? ("workout" as const) : ("sleep" as const), label: s.label, from: m(s.start), to: m(s.end) })).sort((a, b) => a.from - b.from);

  if (view === "hr") {
    const [vm, rows] = await Promise.all([getHeartRate(day, ctx), loadDays(ctx, day, day)]);
    const row = rows.get(day);
    const spans = await daySpans(ctx, row, day, dayStartOf(ctx, day));
    const average = row?.extra.avg_hr;
    return {
      ...base,
      // A day the clocks went back has 25 hours: its last hour stays in view.
      to: Math.max(1440, m(vm.points.at(-1)?.t ?? 0)),
      xs: vm.points.map((p) => m(p.t)),
      ys: vm.points.map((p) => p.v),
      spans: spansOf(spans),
      zones: vm.zoneBands.map((z) => ({ zone: z.zone, label: z.label, min: z.min, max: z.max ?? vm.maxHr })),
      now: vm.isToday && vm.latest ? m(vm.latest.t) : null,
      refs: { resting: vm.restingHr, average: finite(average) ? average : null },
    };
  }
  if (view === "strain") {
    // Day Strain as scoring added it up (src/core/engine/dayLedger.ts): from zero at the first recorded minute, each
    // minute's value at its end. A past day keeps its last value to midnight; today stops at the last reading.
    const start = dayStartOf(ctx, day);
    const [rows, series] = await Promise.all([loadDays(ctx, day, day), loadSeries(ctx, day, "strain")]);
    const row = rows.get(day);
    const s1 = row?.s1 ?? null;
    const curve = series ?? [];
    const first = curve.findIndex((y) => y !== null);
    const startAt = first >= 0 ? first : curve.length > 0 && s1?.engine?.strain?.value === 0 ? 0 : -1;
    const last = day === today ? curve.length : Math.max(curve.length, Math.round((dayStartOf(ctx, addDays(day, 1)) - start) / 60));
    const xs = startAt < 0 ? [] : Array.from({ length: last - startAt + 1 }, (_, k) => startAt + k);
    const spans = await daySpans(ctx, row, day, start);
    const target = row?.strainTarget;
    return {
      ...base,
      // A day the clocks went back has 25 hours: its Strain's last point (the day's Strain) stays in view.
      to: Math.max(1440, xs.at(-1) ?? 0),
      xs,
      ys: xs.map((x) => (x === startAt ? 0 : (curve[Math.min(x, curve.length) - 1] ?? 0))),
      spans: spansOf(spans),
      now: day === today && s1?.lastHrTs != null ? m(ms(s1.lastHrTs)) : null,
      band: target && target.reason === null ? { lo: target.low, hi: target.high } : null,
    };
  }
  if (view === "stress") {
    const vm = await getStress(day, ctx);
    const chart = vm.chart.value;
    const xs = chart?.points.map((p) => m(p.t)) ?? [];
    const now = chart?.now ? m(chart.now) : null;
    const from = xs[0] ?? 0;
    return {
      ...base,
      from,
      to: Math.max(from + 60, now ?? xs[xs.length - 1] ?? 1440),
      xs,
      ys: chart?.points.map((p) => p.v) ?? [],
      spans: spansOf(chart?.spans ?? []),
      now,
    };
  }
  if (view === "energy") {
    const [rows, series] = await Promise.all([loadDays(ctx, day, day), loadSeries(ctx, day, "energy_bank")]);
    const eb = energyBankVM(ctx, rows.get(day), day, day === today, series).value;
    if (!eb) return base;
    const xs = eb.curve.map((p) => m(p.t));
    const from = xs[0] ?? 0;
    return {
      ...base,
      from,
      to: Math.max(from + 60, xs[xs.length - 1] ?? 1440),
      xs,
      ys: eb.curve.map((p) => p.v),
      spans: eb.naps.map((n) => ({ kind: "sleep" as const, label: i18n.t("trends:chart.nap"), from: m(n.start), to: m(n.end) })),
      now: day === today ? m(eb.until) : null,
    };
  }
  // The night: heart rate across the main sleep with its stages under it.
  const vm = await getSleep(day, ctx);
  const hr = vm.nightHr.value;
  const st = vm.stages?.value;
  const bed = hr?.bed ?? st?.bed ?? null;
  const wake = hr?.wake ?? st?.wake ?? null;
  const xs = hr?.points.map((p) => m(p.t)) ?? [];
  const lo = xs.length ? xs[0] : bed !== null ? m(bed) - 15 : 0;
  const hi = xs.length ? xs[xs.length - 1] : wake !== null ? m(wake) + 15 : 1440;
  return {
    ...base,
    from: lo,
    to: Math.max(hi, lo + 60),
    xs,
    ys: hr?.points.map((p) => p.v) ?? [],
    stages: st?.segments.map((s) => ({ stage: s.stage, from: m(s.start), to: m(s.end) })) ?? [],
    bed: bed !== null ? m(bed) : null,
    wake: wake !== null ? m(wake) : null,
  };
}

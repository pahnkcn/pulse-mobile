import { i18n } from "@/i18n/config";
import { formatDay } from "./format";
import { getLocale, shownYear } from "./locale";
import { addDays, type TrendRange } from "./url";

// The Trend View's arithmetic (spec §11 R29): period windows, the relative change, 6M month segments, weekly
// totals, the breakdown counts and the verdict sentence. Pure, so the query and the tests share it.

export const TREND_VIEW_RANGES = ["w", "m", "6m"] as const;
export type TrendViewRange = (typeof TREND_VIEW_RANGES)[number];

/** Daily metrics average their days; activity-time metrics (zones, strength) total each week. */
export type TrendAgg = "daily" | "weekly";

/** Days in a window. Weekly totals use whole weeks (4 and 26), as the reference app's "MAR 19 - APR 15" does. */
export function windowDays(range: TrendViewRange, agg: TrendAgg = "daily") {
  if (range === "w") return 7;
  if (range === "m") return agg === "weekly" ? 28 : 30;
  return 182;
}

export const parseTrendRange = (raw: string | string[] | undefined): TrendViewRange => {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (TREND_VIEW_RANGES as readonly string[]).includes(v ?? "") ? (v as TrendViewRange) : "m";
};

/** `?p=`: whole periods back from the latest one (0 = the period ending on `end`). */
export const parseOffset = (raw: string | string[] | undefined) => {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > 0 && n < 1000 ? n : 0;
};

/** The window `offset` periods before the one ending on `end`, inclusive. */
export function periodWindow(end: string, range: TrendViewRange, offset = 0, agg: TrendAgg = "daily") {
  const n = windowDays(range, agg);
  const to = addDays(end, -offset * n);
  return { from: addDays(to, -(n - 1)), to };
}

/** "Mar 17 - Apr 15, 26"; the first date carries its own year when the window crosses one ("Oct 18, 25 - …"). */
export function periodLabel(from: string, to: string) {
  const md = (d: string) => formatDay(d, { month: "short", day: "numeric" });
  const yy = (d: string) => String(shownYear(Number(d.slice(0, 4)))).slice(2);
  // Thai puts no comma before a year.
  const comma = getLocale().startsWith("th") ? "" : ",";
  return `${md(from)}${yy(from) === yy(to) ? "" : `${comma} ${yy(from)}`} - ${md(to)}${comma} ${yy(to)}`;
}

/** Whole-percent change of `now` against `prior`; null when there is no prior or it is zero with a non-zero now. */
export function relativeChange(now: number | null, prior: number | null) {
  if (now === null || prior === null) return null;
  if (prior === 0) return now === 0 ? 0 : null;
  return Math.round(((now - prior) / Math.abs(prior)) * 100);
}

export type DayValue = { day: string; value: number | null };

/** One Trend View column: a day, or a week (`from` < `to`) for weekly totals. */
export type TrendViewBar = { from: string; to: string; value: number | null; provisional?: boolean; parts?: Record<string, number> | null };

export const mean = (xs: readonly (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Values a change's noise is judged from: two weeks at least. */
const NOISE_MIN_DAYS = 14;

/**
 * The difference between two averages, of `n1` and `n2` days, that the days' own ups and downs explain nine times in ten;
 * null with too few days to tell. `values` is the history they come from, oldest first. Days that follow each other are
 * alike, which makes an average less certain than its count of days says: the lag-1 correlation widens the noise for it.
 */
export function changeNoise(values: readonly (number | null)[], n1: number, n2 = n1): number | null {
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x));
  if (v.length < NOISE_MIN_DAYS || !n1 || !n2) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const sumSq = v.reduce((a, x) => a + (x - m) ** 2, 0);
  // The same value every day: two averages of it differ by floating-point rounding alone.
  if (sumSq < 1e-9) return 1e-6;
  let cross = 0;
  for (let i = 1; i < values.length; i++) if (values[i] !== null && values[i - 1] !== null) cross += (values[i]! - m) * (values[i - 1]! - m);
  const r = Math.min(0.8, Math.max(0, cross / sumSq));
  return 1.64 * Math.sqrt((sumSq / (v.length - 1)) * (1 / n1 + 1 / n2) * ((1 + r) / (1 - r)));
}

type OfAKind = { value: number | null; estimated?: boolean };

/** Days as one average may take them: a wearable's blood pressure estimates (`estimated`) are blank beside a cuff's reading. */
export const oneKind = <T extends OfAKind>(days: readonly T[]): T[] =>
  days.some((d) => d.value !== null && !d.estimated) ? days.map((d) => (d.estimated ? { ...d, value: null } : d)) : [...days];

/** The last `n` days and the `n` before them, each of one kind; estimates and a cuff's readings are not compared either. */
export function windowsOf<T extends OfAKind>(days: readonly T[], n: number) {
  const now = oneKind(days.slice(-n));
  const before = oneKind(days.slice(-2 * n, -n));
  const [a, b] = [now, before].map((w) => w.find((d) => d.value !== null));
  return { now, before: a && b && !a.estimated !== !b.estimated ? [] : before };
}

/** A week's worth of a daily value: its mean × 7, over the days that have one. A day with the band off isn't a day of zero. */
export const weekWorth = (xs: readonly (number | null)[]) => {
  const m = mean(xs);
  return m === null ? null : m * 7;
};

/** Sums per 7-day week, oldest first, the last week ending on the last day. A week with no values is null. */
export function weeklyTotals(points: readonly DayValue[]) {
  const out: { from: string; to: string; value: number | null }[] = [];
  for (let end = points.length; end > 0; end -= 7) {
    const week = points.slice(Math.max(0, end - 7), end);
    const vs = week.flatMap((p) => (p.value === null ? [] : [p.value]));
    out.unshift({ from: week[0].day, to: week.at(-1)!.day, value: vs.length ? vs.reduce((a, b) => a + b, 0) : null });
  }
  return out;
}

/** `change`: whole percent from the month before; `real`: more than the days' own ups and downs explain (changeNoise). */
export type MonthSegment = { month: string; from: string; to: string; value: number | null; change: number | null; real: boolean };

/**
 * The ranges a period chart reads by month: 6M and 1Y draw one level segment per calendar month over the faint daily
 * trace (W reads each day, M each day against weekly ticks), as WHOOP's Trend View and the web's do.
 */
export const byMonth = (range: TrendRange) => range === "6m" || range === "1y";

/** The calendar months a window covers whole: a part month at its start is left out, and the first kept has no change. */
export function wholeMonths(segs: MonthSegment[]) {
  const out = segs[0] && !segs[0].from.endsWith("-01") ? segs.slice(1) : segs;
  return out.map((s, i) => (i === 0 ? { ...s, change: null, real: false } : s));
}

/** 6M: one segment per calendar month, its average (or mean weekly total) and the change from the month before. */
export function monthSegments(points: readonly DayValue[], agg: TrendAgg = "daily"): MonthSegment[] {
  const months = new Map<string, DayValue[]>();
  for (const p of points) months.set(p.day.slice(0, 7), [...(months.get(p.day.slice(0, 7)) ?? []), p]);
  const values = points.map((p) => p.value);
  const segs: MonthSegment[] = [];
  let before: { n: number; value: number | null } = { n: 0, value: null };
  for (const [month, ps] of months) {
    // A month's weekly total is its daily mean times seven, so a part-month compares fairly with a whole one.
    const known = ps.map((p) => p.value);
    const value = (agg === "weekly" ? weekWorth : mean)(known);
    const n = known.filter((v) => v !== null).length;
    const noise = changeNoise(values, n, before.n);
    const real = value !== null && before.value !== null && noise !== null && Math.abs(value - before.value) > noise * (agg === "weekly" ? 7 : 1);
    segs.push({ month, from: ps[0].day, to: ps.at(-1)!.day, value, change: relativeChange(value, before.value), real });
    before = { n, value };
  }
  return segs;
}

/** A breakdown band: values at or above `min` (and below the next band's) count here. Listed best/highest first. */
export type BreakdownBand = { key: string; label: string; min: number };

/** How many days fall in each band. */
export function bandCounts<B extends BreakdownBand>(values: readonly (number | null)[], bands: readonly B[]) {
  const counts = bands.map((b) => ({ ...b, count: 0 }));
  for (const v of values) {
    if (v === null) continue;
    const hit = counts.find((b) => v >= b.min);
    if (hit) hit.count++;
  }
  return counts;
}

/**
 * The one-sentence verdict. `typical` (what a usual week averages) wins for vitals on W, as the reference app words RHR;
 * otherwise the change against the prior period decides: under 1% reads "consistent with".
 */
export function verdict(o: {
  label: string;
  range: TrendViewRange;
  agg: TrendAgg;
  now: number | null;
  prior: number | null;
  fmt: (v: number) => string;
  typical?: [number, number] | null;
}) {
  const { label, range, now, prior, fmt } = o;
  const t = (key: string, v?: Record<string, unknown>) => i18n.t(`ui:verdict.${key}` as never, v as never) as unknown as string;
  const period = t(`periodThis.${range}`);
  if (now === null) return t("noData", { label, period });
  if (o.typical && range === "w") {
    const [lo, hi] = o.typical;
    const where = t(`where.${now < lo ? "below" : now > hi ? "above" : "within"}`);
    return t("typical", { label, where, lo: fmt(lo), hi: fmt(hi) });
  }
  const change = prior === null ? null : relativeChange(now, prior);
  const cmp = t(`cmp.${change === 0 || change === null ? "same" : change > 0 ? "above" : "below"}`);
  const value = fmt(now);
  if (o.agg === "weekly") {
    if (range === "w") return prior === null ? t("weeklyWeekNoPrior", { label, value }) : t("weeklyWeek", { label, value, cmp, prior: fmt(prior) });
    const weeks = t(`periodWeeks.${range}`);
    return prior === null ? t("weeklyNoPrior", { label, period: weeks, value }) : t("weekly", { label, period: weeks, value, cmp, priorName: t(`priorWeekly.${range}`), prior: fmt(prior) });
  }
  return prior === null ? t("avgNoPrior", { label, period, value }) : t("avg", { label, period, value, cmp, priorName: t(`priorAvg.${range}`), prior: fmt(prior) });
}

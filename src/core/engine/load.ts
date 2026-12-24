// Training Load: the last week's training against the usual, from each day's TRIMP. Departs from the reference study
// (strain-load.md § Cardio Load) in docs/adr/0006: averages that know how much data stands behind them, a day the band was
// off left out, and a status read from the ratio's weekly mean.

export type LoadStatus = "calibrating" | "detraining" | "maintaining" | "peaking" | "productive" | "fatigued" | "overtraining";

/** A running mean over the days that were observed: `s` the weighted sum, `w` the weight behind it, 0 to 1. */
export type Ewma = { s: number; w: number };
export const EMPTY_EWMA: Ewma = { s: 0, w: 0 };

/** One day forward: every day ages what came before; a day without a value (null) ages it and adds nothing. */
export const ewmaStep = (e: Ewma, x: number | null, tauDays: number): Ewma => {
  const keep = Math.exp(-1 / tauDays);
  return x == null ? { s: e.s * keep, w: e.w * keep } : { s: e.s * keep + x * (1 - keep), w: e.w * keep + (1 - keep) };
};

/** The mean of the observed days, whatever their number; null before any. */
export const ewmaValue = (e: Ewma): number | null => (e.w > 0 ? e.s / e.w : null);

/** Short-term load over about a week, long-term over about six. */
export const ATL_DAYS = 7;
export const CTL_DAYS = 42;
/** The ratio is its mean over a week, so a plan repeated every week reads steady on every weekday. */
export const RATIO_DAYS = 7;
/** Long-term load's trend: against this many days before, once that point itself rests on a month (1 − e^(−30/42) = 0.51). */
export const TREND_DAYS = 28;
const TREND_MIN_WEIGHT = 0.5;
/** A trend smaller than this percentage is the plan's own ripple (its SD on an unchanged random plan is about 11 %). */
export const TREND_PCT = 10;
/** No status before two weeks of data (1 − e^(−14/42) = 0.283). */
export const MIN_CONFIDENCE = 0.28;
/** Where the ratio reads low, high and very high. Every screen, Training Readiness and the coach use these. */
export const LOAD_BANDS = { low: 0.8, high: 1.25, veryHigh: 1.45 } as const;

export type LoadFold = { atl: Ewma; ctl: Ewma; ratios: (number | null)[]; ctls: (number | null)[] };
export const newLoadFold = (): LoadFold => ({ atl: EMPTY_EWMA, ctl: EMPTY_EWMA, ratios: [], ctls: [] });

export type Load = { atl: number | null; ctl: number | null; ratio: number | null; trendPct: number | null; confidence: number; status: LoadStatus };

/** Folds one day in. `load`: the day's TRIMP, 0 on a worn day without a workout, null on a day nothing is known about. */
export function loadDay(f: LoadFold, load: number | null, recovery: number | null): Load {
  f.atl = ewmaStep(f.atl, load, ATL_DAYS);
  f.ctl = ewmaStep(f.ctl, load, CTL_DAYS);
  const atl = ewmaValue(f.atl);
  const ctl = ewmaValue(f.ctl);
  f.ratios = [...f.ratios, atl != null && ctl != null && ctl > 0 ? atl / ctl : null].slice(-RATIO_DAYS);
  f.ctls = [...f.ctls, f.ctl.w >= TREND_MIN_WEIGHT ? ctl : null].slice(-(TREND_DAYS + 1));
  const known = f.ratios.filter((x): x is number => x != null);
  const ratio = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  const before = f.ctls.length > TREND_DAYS ? f.ctls[0] : null;
  const trendPct = ctl != null && before != null && before > 0 ? (ctl / before - 1) * 100 : null;
  return { atl, ctl, ratio, trendPct, confidence: f.ctl.w, status: loadStatus({ ratio, trendPct, confidence: f.ctl.w, recovery }) };
}

/**
 * The status: very high load, then high load (fatigued with a red Recovery), then low load (peaking when the long-term load
 * still rose over the month, else detraining), and in between the month's trend decides. It describes load, not injury risk.
 */
export function loadStatus(a: { ratio: number | null; trendPct: number | null; confidence: number; recovery: number | null }): LoadStatus {
  if (a.ratio == null || a.confidence < MIN_CONFIDENCE) return "calibrating";
  if (a.ratio >= LOAD_BANDS.veryHigh) return "overtraining";
  if (a.ratio >= LOAD_BANDS.high) return a.recovery != null && a.recovery < 34 ? "fatigued" : "productive";
  const trend = a.trendPct ?? 0;
  if (a.ratio < LOAD_BANDS.low) return trend > TREND_PCT ? "peaking" : "detraining";
  return trend > TREND_PCT ? "productive" : trend < -TREND_PCT ? "detraining" : "maintaining";
}

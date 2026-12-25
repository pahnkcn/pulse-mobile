// Which habits go with a different score. One rule for the journal, Recovery's behaviour chips, the drivers of blood pressure
// and glucose, and Activity Cost, where each had its own. It leaves the reference study (docs/adr/0010), whose test takes one
// habit at a time at 70 %: with ten habits logged, three look clear by chance alone. Here:
//   1. Welch's t compares the days after a "yes" with the days after a "no" (the two groups may vary differently).
//   2. Bartlett's correction counts independent days, not days: a holiday of ten days in one good fortnight says little more
//      than one day would.
//   3. Benjamini–Hochberg looks at every comparison made together: of the effects called clear, about one in ten is chance.
import { mean } from "./math";

/** Days of each answer a comparison needs. */
export const MIN_DAYS = 5;
/** The share of the clear effects that may be chance. */
export const FALSE_SHARE = 0.1;
/** Days apart over which two series can move together. */
const LAGS = 14;
/** Pairs of days a lag needs before its correlation counts. */
const MIN_PAIRS = 10;

/** A habit's answer for each day, in day order; null where there was none. */
export type Answers = readonly (boolean | null)[];
/** `ciLow`–`ciHigh` leaves out zero exactly when the effect is clear. */
export type Compared = { nYes: number; nNo: number; meanYes: number; meanNo: number; delta: number; ciLow: number; ciHigh: number; clear: boolean };

/** Every habit against one score, judged together: `score` is by day like each habit's answers. Null for a habit with under MIN_DAYS of either answer. */
export function compareAll(score: readonly (number | null)[], habits: readonly Answers[]): (Compared | null)[] {
  const rScore = autocorrelations(score);
  const stats = habits.map((yes) => {
    const arm = (answer: boolean) => score.filter((v, i): v is number => v !== null && yes[i] === answer);
    const [a, b] = [arm(true), arm(false)];
    if (a.length < MIN_DAYS || b.length < MIN_DAYS) return null;
    const rYes = autocorrelations(yes.map((v) => (v === null ? null : Number(v))));
    const inflation = Math.max(1, 1 + 2 * rYes.reduce((sum, r, k) => sum + (1 - (k + 1) / (LAGS + 1)) * r * rScore[k], 0));
    const [meanYes, meanNo] = [mean(a)!, mean(b)!];
    const [va, vb] = [sampleVar(a, meanYes) / a.length, sampleVar(b, meanNo) / b.length];
    const se = Math.sqrt((va + vb) * inflation);
    const df = se === 0 ? 1 : Math.max(3, (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1)) / inflation);
    const delta = meanYes - meanNo;
    return { nYes: a.length, nNo: b.length, meanYes, meanNo, delta, se, df, p: se === 0 ? (delta === 0 ? 1 : 0) : tPValue(delta / se, df) };
  });
  // Benjamini–Hochberg: the largest k whose k-th smallest p is within k / m of the share. Everything up to it is clear.
  const ps = stats.flatMap((s) => (s ? [s.p] : [])).sort((x, y) => x - y);
  const found = ps.reduce((last, p, i) => (p <= ((i + 1) / ps.length) * FALSE_SHARE ? i + 1 : last), 0);
  const level = (Math.max(1, found) / ps.length) * FALSE_SHARE;
  return stats.map((s) => {
    if (!s) return null;
    const { se, df, p, ...rest } = s;
    const half = se * tCritical(level, df);
    return { ...rest, ciLow: rest.delta - half, ciHigh: rest.delta + half, clear: p <= level };
  });
}

const sampleVar = (xs: readonly number[], m: number) => xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);

/** How alike days 1 … LAGS apart are; 0 where too few pairs are known. */
function autocorrelations(xs: readonly (number | null)[]): number[] {
  const known = xs.filter((x): x is number => x !== null);
  const m = mean(known) ?? 0;
  const c0 = known.reduce((a, x) => a + (x - m) ** 2, 0) / known.length;
  return Array.from({ length: LAGS }, (_, lag) => {
    let sum = 0;
    let n = 0;
    for (let i = lag + 1; i < xs.length; i++) {
      const a = xs[i];
      const b = xs[i - lag - 1];
      if (a === null || b === null) continue;
      sum += (a - m) * (b - m);
      n++;
    }
    return n < MIN_PAIRS || !c0 ? 0 : sum / n / c0;
  });
}

/** Two-sided p-value of a t statistic: Wallace's normal approximation, within 0.002 of the exact value from 3 degrees of freedom, the fewest compareAll uses. */
export function tPValue(t: number, df: number): number {
  const z = ((8 * df + 1) / (8 * df + 3)) * Math.sqrt(df * Math.log(1 + (t * t) / df));
  // 2 · (1 − Φ(z)), Abramowitz & Stegun 7.1.26.
  const x = z / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * x);
  return ((((1.061405429 * k - 1.453152027) * k + 1.421413741) * k - 0.284496736) * k + 0.254829592) * k * Math.exp(-x * x);
}

/** The t a two-sided p of `level` sits at: tPValue read backwards. */
function tCritical(level: number, df: number): number {
  let [lo, hi] = [0, 1000];
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (tPValue(mid, df) > level) lo = mid;
    else hi = mid;
  }
  return hi;
}

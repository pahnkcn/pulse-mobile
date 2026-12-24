// The strain family: Daily Strain (a percent), workout units and TRIMP, Cardio Load, Target Strain, heart-rate recovery
// after a workout and EPOC. Reference study, strain-load.md, and other-calculators.md § EPOC and cardio focus.
import { clamp, roundHalfAway } from "./math";

/** Lower bounds of zones 1–5 (bpm) and the max HR that tops zone 5. */
export type Zones = { lowest: [number, number, number, number, number]; maxHr: number };

/** The bpm a zone's own lower bound may take (Settings › Profile › Heart-rate zones). */
export const ZONE_BPM = { min: 40, max: 239 } as const;

/**
 * Why five lower bounds (bpm, zones 1 to 5) can't be the person's own zones, or null when they can: five whole numbers
 * in ZONE_BPM, each above the one before, and with `maxHr`, zone 5 starting below it.
 */
export function zoneBoundsError(own: readonly number[], maxHr?: number): "count" | "range" | "order" | "max" | null {
  if (own.length !== 5) return "count";
  if (!own.every((b) => Number.isInteger(b) && b >= ZONE_BPM.min && b <= ZONE_BPM.max)) return "range";
  if (!own.every((b, i) => i === 0 || b > own[i - 1]!)) return "order";
  return maxHr !== undefined && own[4]! >= maxHr ? "max" : null;
}

/**
 * Zones on % of max HR: each lower bound ceil(round1(maxHr · p)) for p = 50, 60, 70, 80, 90 % (§ Zone settings, method
 * maxHR). `own`: the person's own lower bounds in bpm (§ Zone settings, method manual), used when well formed
 * (zoneBoundsError without max HR); zone 5 then runs to max HR, or one bpm past its own start when that is higher.
 */
export function zonesOf(maxHr: number, own?: readonly number[] | null): Zones {
  if (own && zoneBoundsError(own) === null) return { lowest: [own[0]!, own[1]!, own[2]!, own[3]!, own[4]!], maxHr: Math.max(maxHr, own[4]! + 1) };
  const b = (p: number) => Math.ceil(roundHalfAway(maxHr * p, 1));
  return { lowest: [b(0.5), b(0.6), b(0.7), b(0.8), b(0.9)], maxHr };
}

/** 0 below zone 1, else the zone (5 at and above zone 5's lower bound). */
export function zoneOf(hr: number, z: Zones): number {
  if (hr >= 0 && hr < z.lowest[0]) return 0;
  for (let k = 1; k < 5; k++) if (hr < z.lowest[k]) return k;
  return 5;
}

/** (lower, upper) weight per zone 0–5, interpolated across each zone. */
const WEIGHTS: [number, number][] = [
  [0, 1],
  [2, 2],
  [3, 4],
  [4, 7],
  [7, 12],
  [12, 20],
];

/** Units per second at hr: the zone's weights interpolated over its bpm range. A reading above max HR weighs what max HR does. */
export function weight(reading: number, z: Zones): number {
  const hr = Math.min(reading, z.maxHr);
  const k = zoneOf(hr, z);
  const lo = k === 0 ? 0 : z.lowest[k - 1];
  const hi = k === 5 ? z.maxHr : z.lowest[k];
  const [wl, wu] = WEIGHTS[k];
  return lo === hi ? (wl + wu) / 2 : wl + ((hr - lo) / (hi - lo)) * (wu - wl);
}

export type Seg = { bpm: number; seconds: number };

/**
 * Heart-rate segments: each reading lasts until the next one (start to start), at most `cap` seconds; the last reading
 * has no successor and adds nothing. Workouts take no cap; the day's waking heart rate does (dayLedger.ts).
 */
export function segmentsOf(xs: readonly { ts: number; bpm: number }[], cap = Infinity): (Seg & { ts: number })[] {
  const out: (Seg & { ts: number })[] = [];
  for (let i = 0; i + 1 < xs.length; i++) out.push({ ts: xs[i].ts, bpm: xs[i].bpm, seconds: Math.min(cap, Math.max(0, xs[i + 1].ts - xs[i].ts)) });
  return out;
}

/** A workout's Strain units: Σ weight · seconds over its segments. */
export const units = (segs: readonly Seg[], z: Zones): number => segs.reduce((u, s) => u + weight(s.bpm, z) * s.seconds, 0);

/** Seconds per zone 0–5 over a workout's segments. */
export function zoneSeconds(segs: readonly Seg[], z: Zones): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  for (const s of segs) out[zoneOf(s.bpm, z)] += s.seconds;
  return out;
}

/** Strength-type workouts (strength, weights, calisthenics, HIIT): Pulse Age's strength minutes. */
export const STRENGTH_TYPES = /STRENGTH|WEIGHT|CALISTHENICS|HIGH_INTENSITY_INTERVAL/;

/**
 * Daily Strain, a percent: 16·atan(steps / 7000) + 66·atan(U / 20000), with U the day's heart-rate units and the steps
 * those units did not count (dayLedger.ts). 0–100 on most days, up to about 128.8.
 */
export const dayStrain = (steps: number, u: number) => 16 * Math.atan(steps / 7000) + 66 * Math.atan(u / 20000);

/** A workout's own strain from its units. */
export const workoutStrain = (u: number) => 66 * Math.atan(u / 20000);

/** The ring's share of a full turn: full at 100 and stays full above it (fix 2; the label shows the real value). */
export const strainRing = (v: number) => Math.min(1, Math.max(0, v / 100));

/** Morton et al. 1990's factor and exponent for the lactate curve; both differ by sex (core/scoring/strain.ts keeps the same table). */
const BANISTER = { male: { k: 0.64, b: 1.92 }, female: { k: 0.86, b: 1.67 } } as const;

/**
 * Banister TRIMP of a workout: Σ k·e^(b·x)·x·minutes over its segments, x = (round(bpm) − rest) / (max − rest), held to
 * 0–1 (a reading above max HR weighs what max HR does). Summed in time order in doubles (fix 16; the source summed per-bpm
 * bins in hash order in Float32). `rest` is the 60-day resting-HR baseline; null without one.
 */
export function trimp(segs: readonly Seg[], rest: number | null, maxHr: number, sex: "male" | "female"): number | null {
  if (rest == null || !segs.length || !(maxHr > rest)) return null;
  const { k, b } = BANISTER[sex];
  let total = 0;
  for (const s of segs) {
    const x = clamp((roundHalfAway(s.bpm) - rest) / (maxHr - rest), 0, 1);
    if (Number.isFinite(x)) total += k * Math.exp(b * x) * x * (s.seconds / 60);
  }
  return Number.isFinite(total) ? total : 0;
}

/** The heart-rate units a day needs to read `target` percent with `steps` uncounted steps; null when no amount of work gets there. */
export function unitsFor(target: number, steps: number): number | null {
  const share = (target - 16 * Math.atan(steps / 7000)) / 66;
  return share <= 0 ? 0 : share >= Math.PI / 2 ? null : 20000 * Math.tan(share);
}

/** Minutes of a workout in the middle of `zone` that lift a day to `target` percent; null when no amount gets there. */
export function minutesTo(target: number, day: { units: number; steps: number }, zone: 1 | 2 | 3 | 4 | 5, z: Zones): number | null {
  const need = unitsFor(target, day.steps);
  if (need == null) return null;
  const mid = (z.lowest[zone - 1] + (zone === 5 ? z.maxHr : z.lowest[zone])) / 2;
  return Math.max(0, need - day.units) / (60 * weight(mid, z));
}

export type CardioFocus = { lowAerobic: number; highAerobic: number; anaerobic: number };

/**
 * EPOC over a workout, its peak and the cardio focus (other-calculators.md § EPOC and cardio focus). Above 40 % of the
 * reserve EPOC grows 0.3·e^(4·(min(r, 1) − 0.4)) a minute; below resting HR it DECAYS 5 % a minute (fix 1: the source
 * added 5 %, a sign error, and credited it to low aerobic); in between it holds.
 */
export function epoc(segs: readonly Seg[], rest: number, maxHr: number): { peak: number; final: number; focus: CardioFocus } {
  let e = 0;
  let peak = 0;
  const focus: CardioFocus = { lowAerobic: 0, highAerobic: 0, anaerobic: 0 };
  for (const s of segs) {
    const r = (roundHalfAway(s.bpm) - rest) / (maxHr - rest);
    const perMin = r < 0 ? -0.05 * e : r <= 0.4 ? 0 : 0.3 * Math.exp(4 * (Math.min(r, 1) - 0.4));
    const inc = perMin * (s.seconds / 60);
    if (inc > 0) focus[r < 0.7 ? "lowAerobic" : r < 0.85 ? "highAerobic" : "anaerobic"] += inc;
    e = Math.max(0, e + inc);
    peak = Math.max(peak, e);
  }
  return { peak, final: e, focus };
}

/** Heart rate as a workout ends and how far it fell one and two minutes later, bpm (null where no reading is near). */
export type HrRecovery = { peak: number; after1: number | null; after2: number | null };

/** The peak is the highest reading of the workout's last minute. */
const PEAK_WINDOW_S = 60;
/** Two readings further apart than this say nothing about the moment between them. */
export const HRR_MAX_GAP_S = 60;

/**
 * Heart-rate recovery as the exercise-test studies measure it (Cole 1999, Shetler 2001): the peak at the end less the heart
 * rate one and two minutes later, read off the line between the two readings around that moment. `xs`: raw readings in time
 * order, from a minute before `end` to HRR_MAX_GAP_S past two minutes after it. Null when the workout ended below zone 4 (a
 * cool-down inside it has already spent the drop), no reading is near either moment, or heart rate had not fallen at one of
 * them: the body was still working, so the recorded end is not where the effort stopped.
 */
export function hrRecovery(xs: readonly { ts: number; bpm: number }[], end: number, z: Zones): HrRecovery | null {
  let peak = -Infinity;
  for (const x of xs) if (x.ts >= end - PEAK_WINDOW_S && x.ts <= end) peak = Math.max(peak, x.bpm);
  if (peak === -Infinity || zoneOf(peak, z) < 4) return null;
  const fall = (minutes: number): number | null => {
    const t = end + minutes * 60;
    const j = xs.findIndex((x) => x.ts >= t);
    if (j < 0) return null;
    const b = xs[j];
    if (b.ts === t) return roundHalfAway(peak - b.bpm);
    const a = xs[j - 1];
    if (!a || b.ts - a.ts > HRR_MAX_GAP_S) return null;
    return roundHalfAway(peak - (a.bpm + ((b.bpm - a.bpm) * (t - a.ts)) / (b.ts - a.ts)));
  };
  const r = { peak, after1: fall(1), after2: fall(2) };
  const falls = [r.after1, r.after2].filter((f) => f != null);
  return falls.length > 0 && falls.every((f) => f > 0) ? r : null;
}

// ── Cardio Load ─────────────────────────────────────────────────────────────

export type LoadStatus = "calibrating" | "detraining" | "maintaining" | "peaking" | "productive" | "fatigued" | "overtraining";

/** ATL and CTL after a day's load (the sum of its workouts' TRIMP): α 0.25 and 2/43, from a zero seed. */
export const loadStep = (prev: { atl: number; ctl: number }, load: number) => ({
  atl: prev.atl * 0.75 + load * 0.25,
  ctl: prev.ctl * (41 / 43) + load * (2 / 43),
});

/**
 * How sure the load status can be: min(training density, recency). Density: days over 5 TRIMP in the last 42, over
 * 28, at most 1. Recency: the last 28 loads before today, each active one in the last 16 days weighing 1 − ago/16, a
 * quarter of their sum, at most 1. `loads28` and `active42` include today.
 */
export function loadConfidence(loads28: readonly number[], active42: number): number {
  const density = Math.min(1, active42 / 28);
  const n = loads28.length;
  let acc = 0;
  for (let i = 0; i < n - 1; i++) {
    const ago = n - 2 - i;
    if (loads28[i] > 5 && ago <= 15) acc += 1 - 0.0625 * ago;
  }
  return Math.min(density, n < 2 ? 0 : Math.min(1, acc * 0.25));
}

/**
 * The status: calibrating under 0.35 confidence; above 1.4 ATL/CTL overtraining; above 1 productive (fatigued with
 * Recovery under 20); at or below 1, by CTL's trend over the last 5 days against the 5 before (±5 %).
 */
export function loadStatus(a: { atl: number; ctl: number; confidence: number; ctlTrendPct: number | null; recovery: number | null }): LoadStatus {
  if (a.confidence < 0.35) return "calibrating";
  let ratio = a.atl / a.ctl;
  if (!Number.isFinite(ratio)) ratio = 0;
  const gate: LoadStatus = ratio > 1.4 ? "overtraining" : a.recovery == null || a.recovery >= 20 ? "productive" : "fatigued";
  if (ratio > 1) return gate;
  if (a.ctlTrendPct != null && a.ctlTrendPct > 5) return "peaking";
  if (a.ctlTrendPct != null && a.ctlTrendPct < -5) return "detraining";
  return "maintaining";
}

// ── Target Strain ───────────────────────────────────────────────────────────

/** The base: an EWMA (0.75 / 0.25) over the last 14 days' strain, oldest first, a missing day as 0. */
export function targetBase(history: readonly (number | null)[]): number {
  const h = history.slice(-14);
  if (!h.length) return 0;
  let b = h[0] ?? 0;
  for (const v of h) b = b * 0.75 + (v ?? 0) * 0.25;
  return b;
}

/** Today's range from the base and today's Recovery: scaled ±30 % by Recovery, widened with it; low 20–120, high 40–120. */
export function targetRange(base: number, recovery: number | null): { low: number; high: number } {
  const c = recovery == null ? base : base * (((recovery - 50) / 100) * 0.6 + 1);
  const r = (recovery ?? 50) / 100;
  return { low: Math.max(20, Math.min(120, c - 5 - 5 * r)), high: Math.max(40, Math.min(120, c + 10 + 20 * r)) };
}

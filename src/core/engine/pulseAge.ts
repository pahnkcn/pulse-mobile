// Pulse Age: chronological age plus the years eight physiological factors add or take away, each a hazard ratio from a
// 28-day window turned into years as 10·ln(HR). Reference study, biological-age-muscular.md § Physiological factors and
// § Composite. Nutrition, alcohol, smoking and blood (PhenoAge) are left out: Health Connect has no data for them.
// Missing factors contribute zero years. The fixed overlap weights and the five-factor gate are in docs/engine-plan.md;
// the straight lines through the age tables and Pace of Aging are ours (docs/adr/0008).
import { clamp, mean } from "./math";
import type { Sex } from "./sleep";

export const PULSE_AGE_FACTORS = ["sleepHours", "sri", "steps", "cardio", "strength", "restingHr", "vo2max", "leanMass"] as const;
export type PulseAgeFactor = (typeof PULSE_AGE_FACTORS)[number];
export const MIN_FACTORS = 5;
export const WINDOW_DAYS = 28;
/** Worn days in the window before a week's cardio minutes are known. */
export const MIN_WORN_DAYS = 14;

// WEAR-ME log-hazard weights (Lee et al., arXiv:2611.08568 §4.1.3). Cardio is the study's one active-zone term, so its
// weight applies once. The study's optional factors and the Pulse-specific strength and lean-mass factors retain unit weight.
const OVERLAP_WEIGHT: Record<PulseAgeFactor, number> = {
  sleepHours: 0.8790, sri: 1, steps: 0.4773, cardio: 0.6950,
  strength: 1, restingHr: 0.7066, vo2max: 1, leanMass: 1,
};

/** A day's cardio minutes on the Active Zone Minutes rule: zones 2–3 once, zones 4–5 twice. Null when either is unknown. */
const cardioMin = (d: PulseAgeDay) => (d.zone13Min == null || d.zone45Min == null ? null : d.zone13Min + 2 * d.zone45Min);

/** One day of the window; null where the day has no value. */
export type PulseAgeDay = {
  /** The band was on for half the day or more: the minutes the day lacks were not there. */
  worn: boolean;
  sleepHours: number | null;
  /** The Sleep Regularity Index of the night against the one before, −100 to 100. */
  sri: number | null;
  steps: number | null;
  /** Minutes in zones 2–3 and 4–5, and strength-workout minutes. */
  zone13Min: number | null;
  zone45Min: number | null;
  strengthMin: number | null;
  restingHr: number | null;
};

type Knots = readonly (readonly [age: number, male: number, female: number])[];
/**
 * The study's age bands, each value standing at the middle of its band. Ages in between are on a straight line, so no
 * birthday moves Pulse Age (docs/adr/0008).
 */
const RHR_REF: Knots = [[21, 61, 65], [31, 61, 64], [41, 62, 64], [51, 63, 65], [61, 61, 64], [71, 62, 64]];
const VO2_REF: Knots = [[25, 48, 37.6], [35, 42.4, 30.2], [45, 37.8, 26.7], [55, 32.6, 23.4], [65, 28.2, 20], [75, 24.4, 18.3]];
/** Body fat %: the mean and the SD. */
const BF_MEAN: Knots = [[15, 17, 30], [30, 21.2, 32.5], [50, 25.2, 36.4], [70, 27.3, 38.9], [85, 27.3, 36.9]];
const BF_SD: Knots = [[15, 7.78, 6.82], [30, 6.82, 7.71], [50, 5.19, 6.45], [70, 5.26, 5.41], [85, 4.89, 5.56]];
/** Daily steps: 8,000 at 55, 6,000 from 65. */
const STEPS_REF: Knots = [[55, 8000, 8000], [65, 6000, 6000]];

/** A table's value at an age: straight lines between the knots, flat outside them. */
function atAge(rows: Knots, age: number, sex: Sex): number {
  const v = (r: Knots[number]) => (sex === "male" ? r[1] : r[2]);
  if (age <= rows[0][0]) return v(rows[0]);
  for (let i = 1; i < rows.length; i++) {
    if (age > rows[i][0]) continue;
    const [a, b] = [rows[i - 1], rows[i]];
    return v(a) + ((age - a[0]) / (b[0] - a[0])) * (v(b) - v(a));
  }
  return v(rows.at(-1)!);
}

/** Each factor's reference: the value whose hazard ratio is 1. */
export function references(age: number, sex: Sex): Record<PulseAgeFactor, number> {
  return {
    sleepHours: 7.5,
    sri: 70,
    steps: atAge(STEPS_REF, age, sex),
    cardio: 246 * Math.log(0.46 / 0.25),
    strength: 15.14 * Math.log(0.3348 / 0.173),
    restingHr: atAge(RHR_REF, age, sex),
    vo2max: atAge(VO2_REF, age, sex),
    leanMass: 100 - atAge(BF_MEAN, age, sex),
  };
}

/** Each factor's marginal hazard ratio (reference study, biological-age-muscular.md § Per-factor kernels). */
export function hazard(f: PulseAgeFactor, x: number, age: number, sex: Sex): number {
  switch (f) {
    case "sleepHours":
      return clamp(Math.exp(0.05 * (x - 7.5) * (x - 9)), 0.9802, 1.24608);
    case "sri":
      return clamp(Math.exp((70 - x) * (x > 70 ? 0.007 : 0.015)), 0.74082, 1.16183);
    case "steps": {
      const target = atAge(STEPS_REF, age, sex);
      return clamp((clamp(x, 1, target + 2000) / target) ** -0.26, 0.90484, 1.24608);
    }
    case "cardio":
      return clamp(0.75 + 0.46 * Math.exp(-x / 246), 0.74082, 1.10517);
    // Under the reference it is 1, the same as no session at all: a short session never adds years.
    case "strength":
      return clamp(0.827 + 0.3348 * Math.exp(-x / 15.14), 0.84366, 1);
    case "restingHr":
      return Math.min(1.2214, Math.exp(0.012 * Math.max(-10, x - atAge(RHR_REF, age, sex))));
    case "vo2max":
      return Math.min(1.28403, Math.exp(0.038 * (atAge(VO2_REF, age, sex) - x)));
    case "leanMass": {
      const z = (atAge(BF_MEAN, age, sex) - (100 - x)) / atAge(BF_SD, age, sex);
      return clamp(z < 0 ? 1 + 0.12 * z * z : 1 - Math.max(0, 0.005 * (age - 35)) * z, 0.95123, 1.49182);
    }
  }
}

export type FactorResult = { key: PulseAgeFactor; value: number | null; hazard: number | null; years: number | null; confidence: number };

const factorYears = (key: PulseAgeFactor, hr: number) => 10 * OVERLAP_WEIGHT[key] * Math.log(Math.max(Number.MIN_VALUE, hr));

type PlanFactor = "steps" | "sleepHours" | "cardio" | "strength";
/** A target in the factor's native units, its modeled score reduction, and its frequency in observed days or weeks. */
export type PulseAgePlanItem = { key: PlanFactor; target: number; benefitYears: number; reached: number; observed: number };
export type PulseAge = { pulseAge: number; deltaYears: number; confidence: number; present: number; factors: FactorResult[]; plan: PulseAgePlanItem[] };

/** Sum complete seven-day blocks ending at the score date. An unobserved day leaves that week's total unknown. */
function weeklyTotals(days: readonly PulseAgeDay[], of: (d: PulseAgeDay) => number | null): number[] {
  const totals: number[] = [];
  for (let end = days.length; end >= 7; end -= 7) {
    const week = days.slice(end - 7, end).map(of);
    if (week.every((v): v is number => v != null && Number.isFinite(v))) totals.push(week.reduce((sum, v) => sum + v, 0));
  }
  return totals;
}

/** Model one habit at a time, holding all other contributions fixed. Frequency and target use the same unit of time. */
function whatIfPlan(age: number, sex: Sex, days: readonly PulseAgeDay[], factors: FactorResult[], rawAge: number): PulseAgePlanItem[] {
  const refs = references(age, sex);
  const targets = { steps: refs.steps, sleepHours: refs.sleepHours, cardio: 150, strength: 40 };
  const plan: PulseAgePlanItem[] = [];
  for (const { key, value, years } of factors) {
    if (key !== "steps" && key !== "sleepHours" && key !== "cardio" && key !== "strength") continue;
    const target = targets[key];
    if (value == null || years == null || value >= target) continue;
    const observations = key === "cardio" || key === "strength"
      ? weeklyTotals(days, key === "cardio" ? cardioMin : (d) => d.strengthMin)
      : days.map((d) => d[key]).filter((v): v is number => v != null && Number.isFinite(v));
    const reached = observations.filter((v) => v >= target).length;
    if (reached === observations.length) continue; // No comparable periods, or every observed period met the target.
    const atTarget = factorYears(key, hazard(key, target, age, sex));
    const benefitYears = clamp(rawAge, 0, 150) - clamp(rawAge - years + atTarget, 0, 150);
    if (benefitYears < 0.005) continue; // Below the plan's display precision.
    plan.push({ key, target, benefitYears, reached, observed: observations.length });
  }
  const priority = (item: PulseAgePlanItem) => item.benefitYears * item.reached / item.observed;
  return plan.sort((a, b) => priority(b) - priority(a) || b.benefitYears - a.benefitYears);
}

/** The week's inputs: `age` is chronological age at W in years (365.25-day years), `days` the 28 calendar days before W. */
export type PulseAgeInput = { age: number; sex: Sex; days: readonly PulseAgeDay[]; vo2: readonly number[]; leanPct: readonly number[] };

/** Every factor for the week starting W, from the 28 calendar days before W (oldest first) and the VO2 max and lean-mass % readings in them. */
export function pulseAgeFactors(a: PulseAgeInput): FactorResult[] {
  const finite = (xs: (number | null)[]) => xs.filter((v): v is number => v != null && Number.isFinite(v));
  const daily = (key: Exclude<keyof PulseAgeDay, "worn">) => finite(a.days.map((d) => d[key]));
  const average = (values: readonly number[], fullConfidenceDays: number) => ({
    value: mean(values), confidence: Math.min(1, values.length / fullConfidenceDays),
  });
  // Minutes a week. A day the band was off counts as an average worn day, or as what it did record when that is more.
  // A strength session is logged with or without the band, so it counts before there are enough worn days.
  const weekly = (of: (d: PulseAgeDay) => number | null, logged = false) => {
    const worn = finite(a.days.map((d) => (d.worn ? of(d) : null)));
    const other = finite(a.days.map((d) => (d.worn ? null : of(d))));
    const known = worn.length >= MIN_WORN_DAYS;
    const usual = known ? mean(worn)! : 0;
    const total = worn.reduce((sum, v) => sum + v, 0) + other.reduce((sum, v) => sum + Math.max(v, usual), 0);
    // Without a recorded strength session the watch cannot distinguish missing logs from inactivity.
    if (logged ? total === 0 : !known) return { value: null, confidence: 0 };
    return { value: (total / Math.max(MIN_WORN_DAYS, worn.length + other.length)) * 7, confidence: Math.min(1, worn.length / 20) };
  };
  const inputs = {
    sleepHours: average(daily("sleepHours"), 20),
    sri: average(daily("sri"), 20),
    steps: average(daily("steps"), 20),
    cardio: weekly(cardioMin),
    strength: weekly((d) => d.strengthMin, true),
    restingHr: average(daily("restingHr"), 20),
    vo2max: average(a.vo2.filter(Number.isFinite), 1),
    leanMass: average(a.leanPct.filter(Number.isFinite), 1),
  };

  return PULSE_AGE_FACTORS.map((key) => {
    const { value, confidence } = inputs[key];
    const hr = value == null ? null : hazard(key, value, a.age, a.sex);
    return { key, value, hazard: hr, years: hr == null ? null : factorYears(key, hr), confidence };
  });
}

/** Pulse Age for the week starting W, from its factors. Null below MIN_FACTORS factors. */
export function pulseAge(a: PulseAgeInput, factors: FactorResult[] = pulseAgeFactors(a)): PulseAge | null {
  const present = factors.filter((f) => f.years != null);
  if (present.length < MIN_FACTORS) return null;
  const delta = present.reduce((s, f) => s + f.years!, 0);
  const pulse = clamp(a.age + delta, 0, 150);
  const plan = whatIfPlan(a.age, a.sex, a.days, factors, a.age + delta);
  return { pulseAge: pulse, deltaYears: pulse - a.age, confidence: mean(factors.map((f) => f.confidence))!, present: present.length, factors, plan };
}

/** One week's years per factor (FactorResult.years), without the factors that had no value; empty for a week without a Pulse Age. */
export type PulseAgeWeek = Partial<Record<PulseAgeFactor, number>>;
/** Pace of Aging looks back half a year, and needs eight weeks. */
export const PACE_WEEKS = 26;
export const PACE_MIN_WEEKS = 8;
/** Uneven weeks alone move a steady person's pace by about this much: closer than this is no change (docs/adr/0008). */
export const PACE_NOISE = 0.3;

/**
 * Pace of Aging: this week's years against their mean over the last half year, factor by factor. 1.0x means the factors
 * add and take what they usually do; each year more or less than that moves it by 1.0x. `weeks` is one entry per calendar
 * week, oldest first, this week last; a week without a Pulse Age is empty and counts for nothing. Null before eight weeks
 * with one, provisional before 26. A factor that has just appeared waits for eight weeks of its own.
 */
export function paceOfAging(weeks: readonly PulseAgeWeek[]): { pace: number; provisional: boolean } | null {
  const recent = weeks.slice(-PACE_WEEKS);
  const scored = recent.filter((w) => Object.keys(w).length > 0).length;
  if (scored < PACE_MIN_WEEKS) return null;
  const now = recent.at(-1)!;
  let change = 0;
  for (const key of PULSE_AGE_FACTORS) {
    const past = recent.map((w) => w[key]).filter((v): v is number => v != null);
    if (now[key] == null || past.length < PACE_MIN_WEEKS) continue;
    change += now[key]! - mean(past)!;
  }
  return { pace: clamp(1 + change, -1, 3), provisional: scored < PACE_WEEKS };
}

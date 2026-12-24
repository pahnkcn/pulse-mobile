// The sleep family: Sleep Score, Sleep Bank and Sleep Needed. Reference study, sleep.md; Sleep Needed follows WHOOP's
// published structure instead (fix 19, issue #71). Sleep Consistency is the Sleep Regularity Index
// (src/core/algorithms/sleepRegularity.ts), not the study's bin agreement.
import type { Stage } from "@/data/types";
import { clamp } from "./math";

export type Sex = "male" | "female";

/** A stage segment; "unspecified" is sleep without a stage (a night with no hypnogram). */
export type SleepSeg = { startTs: number; endTs: number; stage: Stage | "unspecified" };

export type StageSums = { total: number; asleep: number; awake: number; deep: number; rem: number; awakenings: number };

/** A stretch awake long enough to be noticed (National Sleep Foundation's indicator: awakenings of more than 5 minutes, Ohayon 2017). */
export const AWAKENING_S = 5 * 60;

/** Leading and trailing awake segments dropped (reference study, sleep.md § Score-side preprocessing, trimAwakeEdges). */
export function trimAwakeEdges(segs: readonly SleepSeg[]): SleepSeg[] {
  const first = segs.findIndex((s) => s.stage !== "awake");
  if (first < 0) return [];
  let last = segs.length - 1;
  while (segs[last].stage === "awake") last--;
  return segs.slice(first, last + 1);
}

/** Seconds per stage over the trimmed segments; awake segments that touch are one stretch, and only a long one is an awakening. */
export function stageSums(segs: readonly SleepSeg[]): StageSums {
  const s: StageSums = { total: 0, asleep: 0, awake: 0, deep: 0, rem: 0, awakenings: 0 };
  let stretch = 0;
  for (const g of trimAwakeEdges(segs)) {
    const d = g.endTs - g.startTs;
    s.total += d;
    if (g.stage === "awake") {
      s.awake += d;
      stretch += d;
      continue;
    }
    if (stretch > AWAKENING_S) s.awakenings++;
    stretch = 0;
    s.asleep += d;
    if (g.stage === "deep") s.deep += d;
    else if (g.stage === "rem") s.rem += d;
  }
  return s;
}

export const hasStages = (segs: readonly SleepSeg[]) => segs.some((g) => g.stage === "light" || g.stage === "deep" || g.stage === "rem");

/** Deep-sleep and heart-rate-dip targets by age and sex (sleep.md § Per-sex and per-age targets); REM is always 0.2. */
export function sleepTargets(age: number | null, sex: Sex | null): { deep: number; rem: number; hrDip: number } {
  if (age == null || sex == null) return { deep: 0.125, rem: 0.2, hrDip: 0.255 };
  const band = age < 30 ? 0 : age < 40 ? 1 : age < 50 ? 2 : age < 60 ? 3 : age < 70 ? 4 : 5;
  const male = sex === "male";
  if (band === 0) return { deep: 0.15, rem: 0.2, hrDip: 0.3 };
  return { deep: (male ? 0.14 : 0.15) - 0.01 * band, rem: 0.2, hrDip: (male ? 0.29 : 0.3) - 0.01 * band };
}

export const SLEEP_COMPONENTS = ["asleep", "deep", "rem", "hrDip", "efficiency", "continuity"] as const;
export type SleepComponent = (typeof SLEEP_COMPONENTS)[number];
const WEIGHT: Record<SleepComponent, number> = { asleep: 0.35, deep: 0.2, rem: 0.2, hrDip: 0.1, efficiency: 0.075, continuity: 0.075 };

/** Efficiency's marks: none at 70 %, full from 90 % (85 % and up is the usual line for good sleep, Ohayon 2017). */
export const EFFICIENCY = { zero: 0.7, full: 0.9 } as const;
/** A dip under 10 % is the usual "non-dipping" line (Ben-Dov 2007): no marks; full marks at the age's target. */
export const NON_DIP = 0.1;
/** One awakening is ordinary; each further one costs a quarter, so four or more read poor. */
export const continuity = (awakenings: number): number => clamp(1 - 0.25 * (awakenings - 1), 0, 1);

const linear = (x: number, zero: number, full: number) => clamp((x - zero) / (full - zero), 0, 1);
const power = (x: number, target: number, exp: number) => Math.min(1, (x / target) ** exp);

/** A component's raw input and the 0–1 value the score uses. */
export type ComponentResult = { input: number; value: number };

/**
 * The Sleep Score, 0–100: six components, 0 to 1 each, weighted (reference study, sleep.md § Kernel); missing ones (no
 * stages: deep and REM; no heart-rate dip) are dropped and the weights renormalized. Time asleep is judged against the
 * night's need; deep and REM against the person's goal, so a hard day or a debt, which raise the need, don't mark the same
 * night down three times. Heart-rate dip, efficiency and awakenings follow straight lines between published marks
 * (docs/adr/0004). Null with no sleep.
 */
export function sleepScore(a: {
  sums: StageSums;
  staged: boolean;
  needS: number;
  /** The person's sleep goal, seconds (SleepNeed.goalS). */
  goalS: number;
  /** 1 − sleeping HR / inactive-HR baseline, at least 0; null without either. */
  hrDip: number | null;
  age: number | null;
  sex: Sex | null;
}): { score: number | null; components: Record<SleepComponent, ComponentResult | null> } {
  const { sums: s, needS, goalS } = a;
  const t = sleepTargets(a.age, a.sex);
  const efficiency = s.total === 0 ? 1 : 1 - s.awake / s.total;
  const components: Record<SleepComponent, ComponentResult | null> = {
    asleep: { input: s.asleep / needS, value: power(s.asleep / needS, 1, 3) },
    deep: a.staged ? { input: s.deep / goalS, value: power(s.deep / goalS, t.deep, 2) } : null,
    rem: a.staged ? { input: s.rem / goalS, value: power(s.rem / goalS, t.rem, 2) } : null,
    hrDip: a.hrDip == null ? null : { input: a.hrDip, value: linear(a.hrDip, NON_DIP, t.hrDip) },
    efficiency: { input: efficiency, value: linear(efficiency, EFFICIENCY.zero, EFFICIENCY.full) },
    continuity: { input: s.awakenings, value: continuity(s.awakenings) },
  };
  let num = 0;
  let den = 0;
  for (const k of SLEEP_COMPONENTS) {
    const c = components[k];
    if (!c) continue;
    num += WEIGHT[k] * c.value;
    den += WEIGHT[k];
  }
  return { score: s.asleep === 0 ? null : (100 * num) / den, components };
}

/** The heart-rate dip: 1 − sleeping HR ÷ the inactive-HR baseline, at least 0 (sleep.md § HR dip producer). */
export const hrDip = (sleepingHr: number | null, inactiveBaseline: number | null) =>
  sleepingHr == null || inactiveBaseline == null || !(inactiveBaseline > 0) ? null : Math.max(0, 1 - sleepingHr / inactiveBaseline);

/**
 * The Sleep Bank in minutes over up to 7 days, oldest first: each day's sleep (main and naps, not awake) minus the goal,
 * weighted e^(0.3·(j − 6)) with j = 6 the NEWEST day (fix 14: the source counted j from the oldest, so a short history
 * gave last night a weight below 1). A day with no sleep is skipped but keeps its slot.
 */
export function sleepBank(asleepS: readonly number[], goalHours: number): number {
  const days = asleepS.slice(-7);
  let out = 0;
  days.forEach((t, j) => {
    if (t === 0) return;
    out += ((t - goalHours * 3600) / 60) * Math.exp(0.3 * (j - (days.length - 1)));
  });
  return out;
}

/** The night's need, seconds: the goal and its terms, held to 6.5–11 h or to a goal outside it (fix 19, WHOOP's published structure). */
export type SleepNeed = { goalS: number; strainS: number; debtS: number; needS: number };

/**
 * Sleep Needed follows WHOOP's published structure (patent US12318226B2; `core/algorithms/sleepPlanner.ts`) instead of
 * the study's strain z-score (issue #71): a day's strain adds sleep on its own absolute scale, so an ordinary day for a
 * person whose strain always runs high still asks for more sleep. The strain term is 1.7 h / (1 + e^((17 − S) / 3.5))
 * for Day Strain S on 0–21 (the engine's percent × 21 / 100); the debt term repays half the bank, at most an hour. The
 * need stays in 6.5–11 h, as WHOOP's planner does, unless the person's own goal is outside it.
 */
export const SLEEP_NEED = {
  strainMaxH: 1.7,
  strainMid: 17,
  strainWidth: 3.5,
  debtShare: 0.5,
  debtCapMin: 60,
  rangeH: [6.5, 11],
} as const;

/**
 * The engine's Day Strain percent on WHOOP's 0–21 scale: its ring fills at 100, the scale's maximum is 21 (the same
 * mapping as halo's Effort, core/scoring/strain.ts toStrainScale). Values above 100 stay above 21.
 */
const STRAIN_21_PER_PERCENT = 21 / 100;

/** The strain term, seconds, from the day's Daily Strain in percent (0–100 on most days, up to about 129). */
export function strainNeedS(dayStrain: number | null): number {
  if (dayStrain == null) return 0;
  const { strainMaxH, strainMid, strainWidth } = SLEEP_NEED;
  const strain21 = Math.max(0, dayStrain) * STRAIN_21_PER_PERCENT;
  return (strainMaxH * 3600) / (1 + Math.exp((strainMid - strain21) / strainWidth));
}

/** The debt term, seconds: half the negative bank, at most an hour. A surplus never lowers the need. */
export function debtNeedS(bankMin: number): number {
  return Math.min(Math.max(0, -bankMin) * SLEEP_NEED.debtShare, SLEEP_NEED.debtCapMin) * 60;
}

/** The night's need. `dayStrain`: the day before the night, a percent; `bankMin`: the bank before it. */
export function sleepNeeded(goalHours: number, dayStrain: number | null, bankMin: number): SleepNeed {
  const goalS = goalHours * 3600;
  const strainS = strainNeedS(dayStrain);
  const debtS = debtNeedS(bankMin);
  // The range bounds what strain and debt add; it never overrides a goal the person set outside it (Settings takes 4–12 h).
  const lo = Math.min(SLEEP_NEED.rangeH[0], goalHours) * 3600;
  const hi = Math.max(SLEEP_NEED.rangeH[1], goalHours) * 3600;
  const needS = clamp(goalS + strainS + debtS, lo, hi);
  return { goalS, strainS, debtS, needS };
}

/**
 * The sleep goal onboarding sets from age, hours (reference study, sleep.md § Goal setting, defaults and read path,
 * defaultGoalByAge): 8:00 under 30, 7:45 in the 30s, 7:30 from 40 to 59, 7:15 in the 60s, 7:00 from 70.
 */
export function defaultSleepGoal(age: number): number {
  if (age >= 70) return 7;
  if (age >= 60) return 7.25;
  if (age >= 40) return 7.5;
  if (age >= 30) return 7.75;
  return 8;
}

/** A night for the automatic goal: Recovery with the Sleep Score taken as 100, and the main sleep's asleep seconds. */
export type GoalNight = { recovery: number | null; asleepS: number | null };

/**
 * `sufficient` with 90 nights and 15 of them at Recovery 67 or more; `insufficient` still carries a goal. `nights`: the
 * nights ranked; `high`: the nights at 67 or more.
 */
export type AutoSleepGoal = { status: "sufficient" | "insufficient"; hours: number; nights: number; high: number };

/**
 * The automatic sleep goal (reference study, sleep.md § Automatic goal estimator, dynamicGoal): over the last 120 days,
 * oldest first, the last 90 nights with a Recovery and a main sleep, ranked by Recovery (ties keep their order); the mean
 * asleep time of the top 15 %, plus 30 s, in whole minutes. Null when no night ranks or none reaches 67.
 */
export function autoSleepGoal(days: readonly GoalNight[]): AutoSleepGoal | null {
  const last = days.filter((d) => d.recovery != null && d.asleepS != null).slice(-90);
  const k = Math.trunc(last.length * 0.15);
  const high = days.filter((d) => d.recovery != null && d.recovery >= 67).length;
  if (k === 0 || high === 0) return null;
  const top = [...last].sort((a, b) => b.recovery! - a.recovery!).slice(0, k);
  const total = Math.round(top.reduce((a, d) => a + d.asleepS!, 0) / k) + 30;
  const hours = Math.trunc(total / 3600) + (Math.trunc(total / 60) % 60) / 60;
  return { status: last.length >= 90 && high >= 15 ? "sufficient" : "insufficient", hours, nights: last.length, high };
}

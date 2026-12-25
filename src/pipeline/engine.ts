// Stage 2's Pulse engine scorers (docs/engine-plan.md), next to halo's in scores.ts: the sleep family and Recovery,
// Training Load and Target Strain, Stress and Energy Bank, and Pulse Age, from the per-day aggregates stage 1 keeps
// (Stage1Day.engine) and the baselines over the days before: pooled ones, and Recovery's own (docs/adr/0003). They fill the same daily_scores rows the screens read, so the screens keep
// their look. Every value for day D reads only D and earlier days.
import type { ReasonCode } from "@/lib/reasons";
import { addDays, daysBetween, fractionalYears } from "@/lib/time";
import { IMPACT_METRICS, type JournalDay, type OutcomeDay, type TagImpact } from "@/core/algorithms/journalImpact";
import { type SleepPlan, sleepPlan } from "@/core/algorithms/sleepPlanner";
import { sriDisplay, sriOf } from "@/core/algorithms/sleepRegularity";
import { healthMonitorConfig } from "@/core/algorithms/healthMonitor";
import { isTrusted, minNightsSeed, recoveryHRVLnCfg, respCfg, restingHRCfg, sigma, update } from "@/core/scoring/baselines";
import type { ChargeDriver, ChargeDriverVerdict } from "@/core/scoring/drivers";
import { band, lnHrv } from "@/core/scoring/recovery";
import type { BaselineState, MetricCfg } from "@/core/scoring/types";
import { type Agg, baseline, calibrated, chanMerge, mergeHist, STRESS_CALIBRATION_DAYS } from "@/core/engine/baselines";
import { compareAll, MIN_DAYS } from "@/core/engine/compare";
import { spanMinutes, timeline } from "@/core/engine/context";
import { DEFAULT_SLEEP_GOAL_HOURS } from "@/core/engine/days";
import { awakeSeconds, BLIND_S, type Drain, energyBand, energyStep, WARMUP_DAYS } from "@/core/engine/energyBank";
import { loadDay, newLoadFold } from "@/core/engine/load";
import { mean, roundHalfAway } from "@/core/engine/math";
import { judgeVital, MONITOR_BASELINE } from "@/core/engine/monitor";
import { PACE_WEEKS, paceOfAging, pulseAge, type PulseAgeDay, pulseAgeFactors, type PulseAgeWeek, references, WINDOW_DAYS } from "@/core/engine/pulseAge";
import { known, recovery, type RecoveryBaselines, type RecoveryResult, zOf } from "@/core/engine/recovery";
import {
  hasStages,
  hrDip,
  type SleepComponent,
  sleepBank,
  type SleepNeed,
  sleepNeeded,
  sleepScore,
  type SleepSeg,
  stageSums,
} from "@/core/engine/sleep";
import { STRENGTH_TYPES, targetBase, targetRange } from "@/core/engine/strain";
import {
  cdfOf,
  COOL_DOWN_S,
  coolingDown,
  displayStress,
  gapFill,
  HRV_LOOKBACK_S,
  isSleepSlot,
  SLOT_S,
  type SlotContext,
  slotContext,
  slotHr,
  slotsOf,
  slotStress,
  stillMinutes,
  stressLevel,
} from "@/core/engine/stress";
import { type Data, touching } from "./data";
import { RHR_GAP_DAYS } from "./restingHr";
import type { Day, Fold, Inputs, scorePlanner } from "./scores";
import type { BaselineSummary, CardioLoadRow, EnergyBankRow, HealthMonitorRow, HealthspanRow, PipelineOptions, RecoveryRow, SleepPlannerRow, SleepRow, Stage1Day, StrainTargetRow, StressRow } from "./types";

/** Aggregates kept per day for the pooled baselines (oldest first, at most BASELINE_DAYS). */
type DayAggRow = { averageHRV: Agg | null; inactiveHR: Agg | null; stillHR: Agg | null };

/** The engine's part of the stage-2 fold: plain arrays (the checkpoint clones it), bounded in length. */
export const newEngineFold = () => ({
  aggs: [] as DayAggRow[],
  /** Recovery's baselines over the nights before: HRV's in ln(ms), skin temperature's of its deviation. */
  base: { lnHrv: null, rhr: null, resp: null, temp: null } as RecoveryBaselines,
  /** The day's resting HR minus Pulse's estimate, on the last nights with an estimate (restingHr.ts dayRestingHr). */
  rhrGaps: [] as number[],
  /** Seconds asleep (main sleep and naps) per day, the last 7, for the bank. */
  asleepS: [] as number[],
  /** The day before's Daily Strain (a percent), for the need's strain term. */
  prevStrain: null as number | null,
  /** Sleep Scores of the last 60 days, the Sleep row's "typical night" in the drivers. */
  sleepScores: [] as number[],
  /** Training Load's running means, the last week's ratios and the last month's long-term load (core/engine/load.ts). */
  load: newLoadFold(),
  /** Daily Strain of the last 15 days (null on a day that wasn't measured), Target Strain's history. */
  strainHist: [] as (number | null)[],
  /** Stress: day numbers with a daily stress (the 30-day calibration), first and count. */
  stressFirst: null as number | null,
  stressDays: 0,
  /** The day before's HRV samples [ts, ms], for slots early in the day (an HRV reading counts for 36 minutes). */
  hrvPrev: [] as [number, number][],
  /** Energy Bank: the level at the end of the last full day, how many days it has run, and the last 7 days' sleep. */
  ebLevel: null as number | null,
  ebDays: 0,
  sleepS: [] as number[],
  /**
   * Pulse Age: the last 28 days' inputs (with their VO2 max and lean %), the last Sunday's result, and what each factor
   * gave on the last 26 Sundays, for Pace of Aging.
   */
  ageDays: [] as { day: PulseAgeDay; vo2: number | null; vo2Run: boolean; lean: number | null }[],
  ageWeek: null as { day: string; row: HealthspanRow } | null,
  ageWeeks: [] as PulseAgeWeek[],
});

const push = <T>(xs: T[], x: T, max: number) => {
  xs.push(x);
  if (xs.length > max) xs.splice(0, xs.length - max);
};

/** The profile's sleep goal, hours; 7.5 h when it sets none (shared-machinery.md § Sleep goal). */
const goalHours = (opts: PipelineOptions) => opts.profile.sleepGoalHours ?? DEFAULT_SLEEP_GOAL_HOURS;

/** The primary sleep's stage segments; a night without stages is unstaged sleep over its asleep minutes. */
function mainSegments(d: Day, inputs: Inputs): { segs: SleepSeg[]; staged: boolean } {
  const s = d.mainSession;
  if (!s) return { segs: [], staged: false };
  const staged = (inputs.segments.get(s.id) ?? []).slice().sort((a, b) => a.startTs - b.startTs || a.endTs - b.endTs);
  if (s.stagesStatus === "SUCCEEDED" && staged.length && hasStages(staged)) return { segs: staged, staged: true };
  const asleepS = s.asleepMin != null ? s.asleepMin * 60 : s.endTs - s.startTs;
  return { segs: [{ startTs: s.startTs, endTs: s.startTs + asleepS, stage: "unspecified" }], staged: false };
}

export type EngineSleep = {
  score: number | null;
  components: Record<SleepComponent, number | null>;
  need: SleepNeed;
  bankMin: number;
  sleepingHr: number | null;
  /** Seconds asleep today (main sleep and naps), for the fold. */
  asleepS: number;
};

/** The Sleep family for day D: score, need and bank. */
export function scoreEngineSleep(f: Fold, d: Day, inputs: Inputs, opts: PipelineOptions): EngineSleep {
  const e = f.engine;
  const goal = goalHours(opts);
  const previousBank = sleepBank(e.asleepS, goal);
  const need = sleepNeeded(goal, e.prevStrain, previousBank);
  const { segs, staged } = mainSegments(d, inputs);
  const sums = stageSums(segs);
  const sleepingHr = d.s1.engine?.restingHR?.avg ?? null;
  const inactiveBase = baseline(e.aggs.map((a) => a.inactiveHR));
  const r = d.mainSession
    ? sleepScore({ sums, staged, needS: need.needS, goalS: need.goalS, hrDip: hrDip(sleepingHr, inactiveBase?.avg ?? null), age: d.age.whole, sex: opts.profile.sex })
    : null;
  const asleepToday = sums.asleep + d.naps.reduce((a, n) => a + n.asleepMin * 60, 0);
  const bankMin = sleepBank([...e.asleepS, asleepToday], goal);

  const comp = (k: SleepComponent) => r?.components[k]?.input ?? null;
  return {
    score: r?.score ?? null,
    components: { asleep: comp("asleep"), deep: comp("deep"), rem: comp("rem"), hrDip: comp("hrDip"), efficiency: comp("efficiency"), continuity: comp("continuity") },
    need,
    bankMin,
    sleepingHr,
    asleepS: asleepToday,
  };
}

/**
 * The Sleep row with the engine's values in place of halo's: score, need and bank (as debt). Sleep Consistency is the Sleep
 * Regularity Index over the 7 nights ending on D (scores.ts sleepRegularity), shown on 0-100.
 */
export function engineSleepRow(row: SleepRow, s: EngineSleep): SleepRow {
  const r2 = (x: number | null) => (x == null ? null : roundHalfAway(x, 2));
  return {
    ...row,
    performance: s.score == null ? null : roundHalfAway(s.score, 1),
    reason: row.reason ?? (s.score == null && row.main ? "no_data" : null),
    parts: null,
    components: Object.fromEntries(Object.entries(s.components).map(([k, v]) => [k, r2(v)])) as EngineSleep["components"],
    needHours: s.need.goalS / 3600,
    needMin: roundHalfAway(s.need.needS / 60, 1),
    debtMin: roundHalfAway(Math.max(0, -s.bankMin), 1),
    bankMin: roundHalfAway(s.bankMin, 1),
    consistency: row.sri == null ? null : roundHalfAway(sriDisplay(row.sri), 1),
  };
}

/** A baseline as the screens show it: its centre and σ. */
const summary = (b: BaselineState | null): BaselineSummary =>
  known(b) ? { mean: roundHalfAway(b.baseline, 2), sd: roundHalfAway(sigma(b), 3), status: b.status, nValid: b.nValid } : null;

/** HRV's baseline is kept in ln(ms); shown in ms, its centre is the geometric mean and its σ the same share of it. */
const summaryMs = (b: BaselineState | null): BaselineSummary => {
  if (!known(b)) return null;
  const mean = Math.exp(b.baseline);
  return { mean: roundHalfAway(mean, 2), sd: roundHalfAway(mean * sigma(b), 3), status: b.status, nValid: b.nValid };
};

/** Recovery for day D, on the shape halo's RecoveryRow has. */
export function scoreEngineRecovery(f: Fold, d: Day, sleep: EngineSleep): RecoveryRow {
  const e = f.engine;
  const { base } = e;
  // Fitbit's values are the source of truth: HRV is the night's Fitbit reading (the import's mean of its records in the
  // main sleep) and resting HR the day's (dayRestingHr: Fitbit's daily value), not the study's own aggregates of the
  // night's samples, so Recovery, Health Monitor and every screen judge and show the numbers the Fitbit app shows.
  const hrv = d.dm?.hrvMs ?? null;
  const ln = lnHrv(hrv);
  const rhr = d.rhr;
  const resp = d.dm?.respBpm ?? null;
  const temp = tempDelta(d);
  const r = recovery({ lnHrv: ln, rhr, sleepScore: sleep.score, resp, temp, base });
  const settled = r.value != null && isTrusted(base.lnHrv!) && isTrusted(base.rhr!);
  let reason: ReasonCode | null = null;
  let nightsLeft: number | undefined;
  if (r.value == null) {
    if (!d.mainSession) reason = "band_not_worn";
    else if (!d.mainSession.processed) reason = "awaiting_sleep_sync";
    else if (r.missing.includes("hrv")) reason = "no_hrv_last_night";
    else if (r.missing.includes("hrvBaseline") || r.missing.includes("rhrBaseline")) {
      reason = "calibrating";
      nightsLeft = 1;
    } else reason = "no_data";
  } else f.recoveries.push(r.value);
  const value = r.value == null ? null : roundHalfAway(r.value, 1);
  const terms = r.value == null ? [] : ["hrv", "rhr", "sleep", ...(resp != null && known(base.resp) ? ["resp"] : []), ...(temp != null && known(base.temp) ? ["skinTemp"] : [])];
  const states = { hrv: base.lnHrv, rhr: base.rhr, resp: base.resp, skinTemp: base.temp };
  const prev = d.cache.recovery;
  return {
    value,
    reason,
    ...(nightsLeft !== undefined && { nightsLeft }),
    provisional: value != null && !settled,
    stale: (["hrv", "rhr", "resp", "skinTemp"] as const).filter((k) => terms.includes(k) && states[k]?.status === "stale"),
    terms,
    updated: value != null && prev?.value != null && (prev.updated || terms.some((t) => !prev.terms.includes(t))),
    inputs: {
      hrv: hrv == null ? null : roundHalfAway(hrv, 1),
      rhr: rhr == null ? null : roundHalfAway(rhr, 1),
      resp,
      sleepPerf: sleep.score == null ? null : roundHalfAway(sleep.score / 100, 3),
      skinTempDev: temp == null ? null : roundHalfAway(temp, 2),
    },
    baselines: { hrv: summaryMs(base.lnHrv), rhr: summary(base.rhr), resp: summary(base.resp), skinTemp: summary(base.temp) },
    hrvZ: ln != null && known(base.lnHrv) ? roundHalfAway(zOf(ln, base.lnHrv), 2) : null,
    drivers: r.value == null ? [] : drivers(r, { hrv, rhr, resp, temp, sleep: sleep.score }, base, mean(e.sleepScores)),
    forecast: null,
    forecastNightsLeft: Math.max(0, 14 - f.recoveries.length),
  };
}

/** Last night's skin-temperature delta, °C: Health Connect's nightly reading against its own baseline (fix 10); null without one. */
const tempDelta = (d: Day) => (d.dm?.nightlyTempC == null || d.dm.tempBaselineC == null ? null : d.dm.nightlyTempC - d.dm.tempBaselineC);

/**
 * "What shaped it": each term's points against that term at its baseline (HRV, resting HR and respiratory rate at z = 0,
 * temperature at or below baseline, the Sleep Score at the person's typical night), biggest mover first.
 */
function drivers(
  r: Extract<RecoveryResult, { value: number }>,
  cur: { hrv: number | null; rhr: number | null; resp: number | null; temp: number | null; sleep: number | null },
  base: RecoveryBaselines,
  typicalSleep: number | null,
): ChargeDriver[] {
  const verdict = (pts: number, above: boolean): ChargeDriverVerdict => {
    const dir = above ? "ABOVE" : "BELOW";
    if (Math.abs(pts) < 1) return "AT_BASELINE";
    const kind = pts > 0 ? "SUPPORTING" : "LIMITING";
    return (Math.abs(pts) < 3 ? `SLIGHTLY_${dir}_BASELINE_${kind}` : `${dir}_BASELINE_${kind}`) as ChargeDriverVerdict;
  };
  const pts = (x: number) => roundHalfAway(x);
  const out: ChargeDriver[] = [];
  if (cur.hrv != null && known(base.lnHrv)) {
    const p = pts((r.parts.hrv - 50) * 0.4);
    const usual = Math.exp(base.lnHrv.baseline);
    out.push({ label: "HEART_RATE_VARIABILITY", deltaPoints: p, value: roundHalfAway(cur.hrv, 1), baseline: roundHalfAway(usual, 1), unit: "MILLISECONDS", verdict: verdict(p, cur.hrv > usual) });
  }
  if (cur.rhr != null && known(base.rhr)) {
    const p = pts((r.parts.rhr - 50) * 0.3);
    out.push({ label: "RESTING_HEART_RATE", deltaPoints: p, value: roundHalfAway(cur.rhr, 1), baseline: roundHalfAway(base.rhr.baseline, 1), unit: "BEATS_PER_MINUTE", verdict: verdict(p, cur.rhr > base.rhr.baseline) });
  }
  if (cur.sleep != null) {
    const p = pts((cur.sleep - (typicalSleep ?? cur.sleep)) * 0.3);
    const v: ChargeDriverVerdict = p >= 3 ? "STRONG_NIGHT_SUPPORTING" : p <= -3 ? "BELOW_GOOD_NIGHT_LIMITING" : "TYPICAL_NIGHT";
    out.push({ label: "SLEEP_QUALITY", deltaPoints: p, value: roundHalfAway(cur.sleep), baseline: null, unit: "PERCENT", verdict: v });
  }
  if (cur.resp != null && known(base.resp) && r.parts.resp !== 0) {
    const p = pts(r.parts.resp);
    out.push({ label: "RESPIRATORY_RATE", deltaPoints: p, value: cur.resp, baseline: roundHalfAway(base.resp.baseline, 1), unit: "BREATHS_PER_MINUTE", verdict: verdict(p, cur.resp > base.resp.baseline) });
  }
  if (cur.temp != null && known(base.temp) && r.parts.temp < 0) {
    const p = pts(r.parts.temp);
    out.push({ label: "SKIN_TEMPERATURE", deltaPoints: p, value: roundHalfAway(cur.temp, 2), baseline: roundHalfAway(base.temp.baseline, 2), unit: "CELSIUS_DEVIATION", verdict: p === 0 ? "NEAR_BASELINE" : "WARMER_THAN_BASELINE_LIMITING" });
  }
  return out.sort((a, b) => Math.abs(b.deltaPoints) - Math.abs(a.deltaPoints));
}

/** Tonight's need: the goal, today's strain and half the bank. The planner adds the usual time awake when it sets bedtimes. */
export const engineTonight = (s: EngineSleep, strainToday: number | null): SleepNeed => sleepNeeded(s.need.goalS / 3600, strainToday, s.bankMin);

/**
 * Recovery's HRV and resting HR baselines: halo's, over all their sources give (HRV from 1 ms, and up to 1,000 ms for the
 * nights Google Health fills; resting HR to 300 bpm), in place of 8 to 250 ms and 30 to 120 bpm. A person whose nights all
 * fall outside would never get a baseline, and so never a Recovery.
 */
const HRV_LN_CFG: MetricCfg = { ...recoveryHRVLnCfg, minVal: 0, maxVal: Math.log(1000) };
const RHR_CFG: MetricCfg = { ...restingHRCfg, minVal: 1, maxVal: 300 };

/** Folds day D into the engine's state, after every scorer has read it. `measured`: the band was worn, or the day's load is known. */
export function foldEngineDay(f: Fold, d: Day, s: EngineSleep, strain: number | null, measured: boolean) {
  const e = f.engine;
  const a = d.s1.engine;
  // The hard-outlier gate stays off: with it, a lasting change of level past 5 spreads (a new watch, a new medicine) is
  // rejected every night and never learned. Winsorising at 3 spreads already bounds what one odd night can do.
  // A stale baseline goes back to 4 nights: whoever returns from a long break may have changed, and the old level at full
  // weight would judge them for weeks. It adapts fast again and is Provisional until it holds 14.
  const learn = (b: BaselineState | null, x: number | null, cfg: MetricCfg) =>
    update(b?.status === "stale" ? { ...b, nValid: minNightsSeed } : b, x, cfg, false);
  e.base = {
    lnHrv: learn(e.base.lnHrv, lnHrv(d.dm?.hrvMs), HRV_LN_CFG),
    rhr: learn(e.base.rhr, d.rhr, RHR_CFG),
    resp: learn(e.base.resp, d.dm?.respBpm ?? null, respCfg),
    temp: learn(e.base.temp, tempDelta(d), healthMonitorConfig.skinTempDevCfg),
  };
  push(e.aggs, { averageHRV: a?.averageHRV ?? null, inactiveHR: a?.inactiveHR ?? null, stillHR: a?.stillHR ?? null }, 60);
  if (d.rhr != null && d.cache.sessionRhr != null) push(e.rhrGaps, d.rhr - d.cache.sessionRhr, RHR_GAP_DAYS);
  push(e.asleepS, s.asleepS, 7);
  e.prevStrain = strain;
  if (s.score != null) push(e.sleepScores, s.score, 60);
  // Target Strain's base counts every day the band was worn or whose load is known: a first day has no load yet (no
  // resting-HR baseline), but its strain was measured. Any other day says nothing about the usual strain.
  push(e.strainHist, measured ? strain : null, 15);
}

/**
 * Tonight's plan on the engine's need (goal, strain and half the debt; naps count through the bank): halo's
 * planner turns it into bedtimes through the usual efficiency and time to fall asleep, and its parts become the engine's.
 */
export function enginePlan(f: Fold, d: Day, s: EngineSleep, planner: ReturnType<typeof scorePlanner>, strainToday: number | null) {
  const t = engineTonight(s, strainToday);
  const wakeDay = addDays(d.day, 1);
  const plan: SleepPlan = {
    ...sleepPlan({ baselineNeedHours: t.needS / 3600, strain: null, debtMin: 0, napMin: 0, nights: f.wakeNights, wakeDay }),
    parts: { baselineMin: t.goalS / 60, strainMin: t.strainS / 60, debtMin: t.debtS / 60, napMin: 0 },
  };
  f.prevPlan = { wakeDay, needMin: plan.needMin };
  const row: SleepPlannerRow = planner.row.reason === null ? { ...planner.row, ...plan } : { ...planner.row, needMin: plan.needMin };
  return { ...planner, row, plan };
}

/** Day D's Daily Strain on the engine (a percent), or null without one. */
export const engineStrain = (d: Day): number | null => d.s1.engine?.strain?.value ?? null;

/** A day whose heart rate covers half its hours or more: what it lacks (a workout, minutes in a zone) it really lacks. */
export const wornDay = (s1: Stage1Day): boolean => (s1.hrHours ?? 0) >= 12;

/**
 * The day's Training Load: its workouts' TRIMP (stage 1's, a second under two of them once). A finished, worn day without a
 * workout is a rest day, 0. Otherwise null, not known: a day the band was off, today before its first workout, a workout
 * without heart rate.
 */
function dayLoad(data: Data, d: Day): number | null {
  const load = d.s1.engine?.load;
  if (load != null) return load;
  return !data.exercisesByDay.get(d.day)?.length && d.day < data.last && wornDay(d.s1) ? 0 : null;
}

/** Training Load for day D (core/engine/load.ts); the status reads the same day's Recovery. No ratio while it calibrates. */
export function scoreCardioLoad(f: Fold, data: Data, d: Day, recoveryValue: number | null): CardioLoadRow {
  const load = dayLoad(data, d);
  const r = loadDay(f.engine.load, load, recoveryValue);
  const r4 = (x: number | null) => (x == null ? null : roundHalfAway(x, 4));
  return {
    load: r4(load),
    atl: r4(r.atl),
    ctl: r4(r.ctl),
    ratio: r.status === "calibrating" ? null : r4(r.ratio),
    trendPct: r.trendPct == null ? null : roundHalfAway(r.trendPct, 1),
    confidence: roundHalfAway(r.confidence, 4),
    status: r.status,
  };
}

/**
 * Target Strain for day D (strain-load.md § Target Strain): the measured days of the 14 before, weighted, scaled by today's
 * Recovery. On the percent scale; always present (a short history uses what there is).
 */
export function scoreEngineStrainTarget(f: Fold, recoveryValue: number | null): StrainTargetRow {
  const hist = f.engine.strainHist.slice(-14);
  const measured = hist.filter((v) => v != null).length;
  const base = targetBase(hist);
  const { low, high } = targetRange(base, recoveryValue);
  return {
    reason: null,
    low: roundHalfAway(low, 1),
    high: roundHalfAway(high, 1),
    base: measured ? roundHalfAway(base, 1) : null,
    band: band(recoveryValue ?? 50),
    // Seven measured days carry 87 % of the base's weight; with fewer it is an estimate.
    coldStart: measured < 7,
    acwrRule: null,
  };
}

// ── Stress and Energy Bank (Phase 5) ────────────────────────────────────────

/** One 6-minute slot: its start, context, display stress and raw stress for Energy Bank. */
type Slot = { ts: number; context: SlotContext; display: number | null; raw: number | null };

/**
 * Day D's slots on its local-midnight grid (stress.ts), against the 30 days' HRV and heart rate up to and including D.
 * - `display`, the Stress people see: a sleeping slot's heart rate, or a waking slot's sitting-still minutes, on the
 *   still minutes' distribution. A slot of movement or of a workout's cool-down has none; a slot without a reading takes
 *   its neighbours'.
 * - `raw`, for Energy Bank: every slot's mean heart rate on the whole waking day's distribution, movement included, for
 *   walking about does cost energy.
 * The HRV is the latest within 36 minutes (a workout's mean HRV in a workout slot).
 */
function slotsOfDay(f: Fold, d: Day, data: Data, inputs: Inputs): { slots: Slot[]; referenceHr: number | null } {
  const e = f.engine;
  const a = d.s1.engine;
  const sessions = touching(data.sessions, d.start - HRV_LOOKBACK_S, d.end);
  const tl = timeline({
    sessions,
    segments: sessions.flatMap((s) => (inputs.segments.get(s.id) ?? []).map((g) => ({ ...g }))),
    workouts: touching(data.exercises, d.start - COOL_DOWN_S, d.end),
  });
  const recent: DayAggRow[] = [...e.aggs.slice(-29), { averageHRV: a?.averageHRV ?? null, inactiveHR: a?.inactiveHR ?? null, stillHR: a?.stillHR ?? null }];
  const hrvBase = chanMerge(recent.flatMap((x) => (x.averageHRV ? [x.averageHRV] : [])));
  const pooled = (key: "inactiveHR" | "stillHR") => {
    const aggs = recent.flatMap((x) => x[key] ?? []);
    const hist = mergeHist(aggs.flatMap((x) => (x.hist ? [x.hist] : [])));
    return { cdf: hist.length ? cdfOf(hist) : null, mean: chanMerge(aggs)?.avg ?? null };
  };
  const awake = pooled("inactiveHR");
  const still = pooled("stillHR");
  const hrv: [number, number][] = [...e.hrvPrev, ...(a?.hrv ?? []).map(([o, ms]): [number, number] => [d.start + o, ms])];
  const starts = slotsOf(d.start, d.end);
  const contexts = starts.map((s) => slotContext(tl, s, s + SLOT_S));
  const perSlot = (minutes: (number | null)[]) =>
    starts.map((s) => {
      const lo = Math.round((s - d.start) / 60);
      return minutes.slice(lo, lo + SLOT_S / 60).filter((v): v is number => v != null);
    });
  const all = perSlot(inputs.hrSeries?.get(d.day) ?? []);
  const sitting = perSlot(inputs.stillHr.get(d.day) ?? []);
  const meanHr = gapFill(all.map((xs) => mean(xs)));
  // Workouts, movement and cool-down stay empty, so no slot takes its heart rate from them. Only a slot nothing was read
  // in is filled.
  const readable = starts.map((s, i) => {
    if (isSleepSlot(contexts[i])) return slotHr(all[i]);
    return contexts[i] !== "awake" || coolingDown(tl, s) ? null : slotHr(stillMinutes(sitting[i], all[i]) ?? []);
  });
  const shownHr = gapFill(readable).map((v, i) => (readable[i] == null && (all[i].length || coolingDown(tl, starts[i])) ? null : v));
  const slots = starts.map((s, i): Slot => {
    const end = s + SLOT_S;
    const context = contexts[i];
    const latest = hrv.findLast(([t]) => t > s - HRV_LOOKBACK_S && t < end)?.[1] ?? null;
    const ebReading = context === "workout" ? mean(hrv.filter(([t]) => t >= s - HRV_LOOKBACK_S && t < end).map(([, ms]) => ms)) : latest;
    return {
      ts: s,
      context,
      display: displayStress(slotStress({ hr: shownHr[i], cdf: still.cdf, hrv: latest, hrvBase }), context),
      raw: slotStress({ hr: meanHr[i], cdf: awake.cdf, hrv: ebReading, hrvBase }),
    };
  });
  return { slots, referenceHr: still.mean };
}

/** Per-minute values from per-slot ones (each minute takes its slot's), for the stored series. */
function perMinute(d: Day, slots: Slot[], pick: (s: Slot, i: number) => number | null): (number | null)[] {
  const n = Math.round((d.end - d.start) / 60);
  const out = new Array<number | null>(n).fill(null);
  slots.forEach((s, i) => {
    const v = pick(s, i);
    const m0 = Math.round((s.ts - d.start) / 60);
    for (let m = m0; m < Math.min(n, m0 + SLOT_S / 60); m++) out[m] = v == null ? null : roundHalfAway(v, 1);
  });
  return out;
}

/** Waking, still slots a day needs for an average: an hour. */
const MIN_WAKING_SLOTS = 10;

/** The engine's Stress row and series for day D (0–100), and the slots Energy Bank runs on. */
export function scoreEngineStress(f: Fold, d: Day, data: Data, inputs: Inputs) {
  const e = f.engine;
  const { slots, referenceHr } = slotsOfDay(f, d, data, inputs);
  const shown = slots.filter((s) => s.display != null);
  // The day's numbers are its waking ones: asleep the score is near 0, so a long night would hide a hard day.
  const waking = shown.filter((s) => !isSleepSlot(s.context));
  const today = daysBetween("1970-01-01", d.day);
  const average = waking.length >= MIN_WAKING_SLOTS ? mean(waking.map((s) => s.display!)) : null;
  if (average != null) {
    if (e.stressFirst == null) e.stressFirst = today;
    e.stressDays++;
  }
  const LEVELS = ["low", "medium", "high"] as const;
  const hours = Array.from({ length: Math.ceil((d.end - d.start) / 3600) }, (): [number, number, number] => [0, 0, 0]);
  for (const s of waking) hours[Math.floor((s.ts - d.start) / 3600)][LEVELS.indexOf(stressLevel(s.display!))] += SLOT_S / 60;
  const mins = (i: 0 | 1 | 2) => hours.reduce((a, h) => a + h[i], 0);
  let longestHigh: StressRow["longestHigh"] = null;
  let run: number | null = null;
  slots.forEach((s, i) => {
    const high = !isSleepSlot(s.context) && s.display != null && s.display >= 60;
    if (high && run == null) run = i;
    if ((!high || i === slots.length - 1) && run != null) {
      const endI = high ? i + 1 : i;
      const minutes = (endI - run) * (SLOT_S / 60);
      if (!longestHigh || minutes > longestHigh.minutes) longestHigh = { start: slots[run].ts, minutes };
      run = null;
    }
  });
  const last = shown.at(-1);
  const r1 = (x: number | null) => (x == null ? null : roundHalfAway(x, 1));
  const row: StressRow = {
    provisional: last != null && !calibrated(e.stressFirst ?? today, today, e.stressDays, STRESS_CALIBRATION_DAYS),
    average: r1(average),
    lowMin: mins(0),
    mediumMin: mins(1),
    highMin: mins(2),
    hours,
    latest: last ? { ts: last.ts, value: roundHalfAway(last.display!, 1) } : null,
    longestHigh,
    referenceHr: r1(referenceHr),
  };
  e.hrvPrev = (d.s1.engine?.hrv ?? []).map(([o, ms]): [number, number] => [d.start + o, ms]);
  return { row, series: perMinute(d, slots, (s) => s.display), slots };
}

/** Seconds of sleep (any session) inside [lo, hi): sessions split at local midnight. */
const sleepWithin = (data: Data, lo: number, hi: number) =>
  touching(data.sessions, lo, hi).reduce((a, s) => a + Math.min(hi, s.endTs) - Math.max(lo, s.startTs), 0);

/**
 * The engine's Energy Bank for day D: the state machine over the day's slots from where yesterday ended (from 0 on the
 * first day of history), shown from the eighth day it has run (fix 3). The last day runs to its last heart rate and
 * hands nothing on; every earlier day runs to midnight.
 */
export function scoreEngineEnergyBank(f: Fold, d: Day, data: Data, slots: Slot[], sleepGoalS: number): { row: EnergyBankRow; curve: (number | null)[] | null } {
  const e = f.engine;
  const full = d.day < data.last;
  const until = full ? d.end : d.s1.lastHrTs != null ? Math.min(d.end, d.s1.lastHrTs + 60) : d.start;
  const awakeS = awakeSeconds(e.sleepS);
  const fromLevel = e.ebLevel ?? 0;
  let level = fromLevel;
  const before: (number | null)[] = [];
  let charged = 0;
  let drained = 0;
  /** Waking seconds without a heart rate. */
  let blindS = 0;
  const drains: Drain[] = [];
  const names = new Map(touching(data.exercises, d.start, d.end).map((x) => [x, x.name ?? "Workout"]));
  for (const s of slots) {
    if (s.ts >= until) {
      before.push(null);
      continue;
    }
    before.push(level);
    if (s.raw == null && !isSleepSlot(s.context)) blindS += SLOT_S;
    const next = energyStep(level, { context: s.context, rawStress: s.raw, sleepGoalS, awakeS });
    const delta = next - level;
    if (delta > 0) charged += delta;
    else if (delta < 0) {
      drained -= delta;
      const w = s.context === "workout" ? [...names].find(([x]) => x.endTs > s.ts && x.startTs < s.ts + SLOT_S) : undefined;
      // Without a heart rate nothing says what the person did: the assumed drain counts, but isn't listed.
      if (w || s.raw != null) {
        // A walk drains as activity; only a still, tense stretch is stress.
        const kind: Drain["kind"] = w ? "workout" : s.display != null && s.display >= 60 ? "stress" : "activity";
        const label = w ? w[1] : kind === "stress" ? "Stress" : "Activity";
        const lastDrain = drains.at(-1);
        if (lastDrain && lastDrain.label === label && lastDrain.end === s.ts) {
          lastDrain.end = s.ts + SLOT_S;
          lastDrain.amount -= delta;
        } else drains.push({ label, kind, start: s.ts, end: s.ts + SLOT_S, amount: -delta });
      }
    }
    level = next;
  }
  e.ebDays++;
  if (full) e.ebLevel = level;
  push(e.sleepS, sleepWithin(data, d.start, d.end), 7);
  if (d.s1.hrCount === 0 && !d.main) return { row: { value: null, reason: "band_not_worn", provisional: false }, curve: null };
  if (e.ebDays <= WARMUP_DAYS) return { row: { value: null, reason: "calibrating", provisional: false }, curve: null };
  const wake = d.main ? Math.max(d.start, d.main.end) : d.start;
  const wakeI = Math.min(slots.length - 1, Math.max(0, Math.floor((wake - d.start) / SLOT_S)));
  const r1 = (x: number) => roundHalfAway(x, 1);
  return {
    row: {
      value: r1(level),
      reason: null,
      provisional: blindS >= BLIND_S,
      startLevel: r1(before[wakeI] ?? fromLevel),
      wake,
      until,
      charged: r1(charged),
      drained: r1(drained),
      topDrains: drains
        .sort((x, y) => y.amount - x.amount)
        .slice(0, 3)
        .map((x) => ({ ...x, amount: r1(x.amount) })),
      naps: d.naps.filter((x) => d.main == null || x.start >= d.main.end).map((x) => ({ start: x.start, end: x.end })),
      from: d.start,
      fromLevel: r1(Math.max(1, fromLevel)),
      band: energyBand(level),
    },
    curve: perMinute(d, slots, (_, i) => before[i]),
  };
}

// ── Pulse Age (Phase 6) ─────────────────────────────────────────────────────

const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

/**
 * Pulse Age for day D. The study computes the week starting Monday W from the 28 days before W; the screens show a
 * week on its Sunday, so the value is stored on that Sunday, from the 28 days ending with it (the same days), with the
 * age at W, and every day after carries it until the next Sunday. While the last Sunday has no Pulse Age, or none has
 * come yet, each day shows what its own 28 days give. Fitbit's VO2 max and body-fat readings feed VO2 max and lean %;
 * with no VO2 reading in the 28 days, the latest one from the last 90 days stands in. Pulse's local VO2 estimate reuses
 * activity and resting HR, so it belongs to Fitness Age only. `halo` supplies Fitness Age and body composition.
 */
export function scoreEnginePulseAge(f: Fold, d: Day, s: EngineSleep, halo: HealthspanRow, opts: PipelineOptions, data: Data): HealthspanRow {
  const e = f.engine;
  const fitnessEstimate = halo.fitnessEstimate;
  foldPulseAgeDay(f, d, s, data);
  if (isSunday(d.day) || e.ageWeek?.row.reason !== null) {
    const age = fractionalYears(opts.profile.birthDate, addDays(d.day, 1));
    // Fitbit writes VO2 max only after some GPS runs, so a quiet month carries the latest reading from 90 days.
    const inWindow = e.ageDays.flatMap((x) => (x.vo2 == null ? [] : [x.vo2]));
    const carried = inWindow.length ? undefined : f.hsRows.findLast((x) => (x.vo2maxRun ?? x.vo2maxDaily) != null && x.day >= addDays(d.day, -89));
    const vo2 = carried ? [(carried.vo2maxRun ?? carried.vo2maxDaily)!] : inWindow;
    const input = {
      age,
      sex: opts.profile.sex,
      days: e.ageDays.map((x) => x.day),
      vo2,
      leanPct: e.ageDays.flatMap((x) => (x.lean == null ? [] : [x.lean])),
    };
    const factors = pulseAgeFactors(input);
    const r = pulseAge(input, factors);
    // Every Sunday takes its place in the half year, with or without a Pulse Age.
    if (isSunday(d.day)) push(e.ageWeeks, r ? (Object.fromEntries(r.factors.flatMap((x) => (x.years == null ? [] : [[x.key, x.years]]))) as PulseAgeWeek) : {}, PACE_WEEKS);
    const pace = r && isSunday(d.day) ? paceOfAging(e.ageWeeks) : null;
    const refs = references(age, opts.profile.sex);
    // `worn` is there on every day, so it says nothing about data.
    const dataDays = e.ageDays.filter(({ day: { worn: _, ...x } }) => Object.values(x).some((v) => v != null)).length;
    const r2 = (v: number) => roundHalfAway(v, 2);
    const row: HealthspanRow = r
      ? {
          reason: null,
          age: r2(age),
          pulseAge: r2(r.pulseAge),
          deltaYears: r2(r.deltaYears),
          paceOfAging: pace && r2(pace.pace),
          paceAsOf: d.day,
          paceDays: dataDays,
          contributions: r.factors.flatMap((x) =>
            x.value == null || x.years == null ? [] : [{ key: x.key, value: r2(x.value), reference: r2(refs[x.key]), years: r2(x.years) }],
          ),
          plan: r.plan,
          vo2maxSource: (carried ? carried.vo2maxRun != null : e.ageDays.some((x) => x.vo2Run)) ? "run" : vo2.length ? "daily" : null,
          ...(carried && { vo2maxDay: carried.day }),
          bodyComposition: halo.reason === null ? halo.bodyComposition : null,
          dataDays,
          termsUsed: r.present,
          provisional: r.confidence < 0.5,
          paceProvisional: pace?.provisional ?? true,
          fitnessEstimate,
        }
      : { reason: "calibrating", dataDays, wornDays: e.ageDays.filter((x) => x.day.worn).length, known: factors.flatMap((x) => (x.years == null ? [] : [x.key])), fitnessEstimate };
    if (isSunday(d.day)) e.ageWeek = { day: d.day, row };
    else return row;
  }
  return { ...e.ageWeek!.row, fitnessEstimate };
}

/** Adds day D's Pulse Age inputs to the 28-day window. */
function foldPulseAgeDay(f: Fold, d: Day, s: EngineSleep, data: Data) {
  // Each factor uses its own source. A steps-only day has no observed time in HR zones. A logged strength session
  // counts even on a day without wearable data.
  const covered = d.s1.engine?.strain != null;
  const z = d.s1.hrCount > 1 ? d.s1.engine?.strain?.zoneS : null;
  const strength = strengthMinutes(data, d);
  const bodyFat = d.dm?.bodyFatPct;
  push(
    f.engine.ageDays,
    {
      day: {
        worn: wornDay(d.s1),
        sleepHours: d.mainSession ? s.asleepS / 3600 : null,
        // Last night against the night before: averaged over the window, each pair of nights counts once.
        sri: f.sriPair == null ? null : sriOf(f.sriPair.same, f.sriPair.pairs),
        steps: d.dm?.steps ?? null,
        zone13Min: z ? (z[2] + z[3]) / 60 : null,
        zone45Min: z ? (z[4] + z[5]) / 60 : null,
        strengthMin: covered || strength > 0 ? strength : null,
        restingHr: d.rhr,
      },
      vo2: d.dm?.vo2maxRun ?? d.dm?.vo2maxDaily ?? null,
      vo2Run: d.dm?.vo2maxRun != null,
      lean: bodyFat == null ? null : 100 - bodyFat,
    },
    WINDOW_DAYS,
  );
}

/** Minutes of strength-type workouts that started on day D. */
const strengthMinutes = (data: Data, d: Day) =>
  spanMinutes((data.exercisesByDay.get(d.day) ?? []).filter((x) => STRENGTH_TYPES.test(x.type)));

// ── Journal insights (docs/adr/0010) ────────────────────────────────────────

/** Days of check-ins looked at, ending the day before. */
const JOURNAL_DAYS = 90;

/**
 * Journal insights as of a day: every behaviour answered over JOURNAL_DAYS, against each score of the morning after, on the
 * engine's one rule (core/engine/compare.ts); clear effects are counted per score, as the screen shows one at a time. On
 * halo's TagImpact shape; by the size of the Recovery effect.
 */
export function engineJournalImpact(entries: JournalDay[], outcomes: OutcomeDay[], asOf: string): TagImpact[] {
  const days = Array.from({ length: JOURNAL_DAYS }, (_, i) => addDays(asOf, i - JOURNAL_DAYS));
  const answersOn = new Map(entries.map((e) => [e.day, e.tags]));
  const scoresOn = new Map(outcomes.map((o) => [o.day, o]));
  const tags = [...new Set(days.flatMap((d) => Object.keys(answersOn.get(d) ?? {})))].sort();
  const answers = tags.map((tag) =>
    days.map((d) => {
      const v = answersOn.get(d)?.[tag];
      return v === undefined ? null : Number(v) > 0;
    }),
  );
  const result: TagImpact[] = tags.map((tag, i) => {
    const nYes = answers[i].filter((v) => v === true).length;
    const nNo = answers[i].filter((v) => v === false).length;
    return { tag, status: nYes >= MIN_DAYS && nNo >= MIN_DAYS ? "ok" : "not_enough_data", nYes, nNo, effects: {} as TagImpact["effects"] };
  });
  for (const m of IMPACT_METRICS) {
    const dp = m === "hrvZ" ? 2 : 0;
    const score = days.map((d) => scoresOn.get(addDays(d, 1))?.[m] ?? null);
    compareAll(score, answers).forEach((c, i) => {
      const n = (answer: boolean) => score.filter((v, k) => v !== null && answers[i][k] === answer).length;
      const delta = c && roundHalfAway(c.delta, dp);
      result[i].effects[m] = {
        nYes: n(true),
        nNo: n(false),
        delta,
        ciLow: c && roundHalfAway(c.ciLow, dp + 1),
        ciHigh: c && roundHalfAway(c.ciHigh, dp + 1),
        label: !c ? "not_enough_data" : !c.clear || delta === 0 ? "no_clear_effect" : delta! > 0 ? "positive" : "negative",
      };
    });
  }
  const rank = (t: TagImpact) => (t.status !== "ok" ? -2 : t.effects.recovery.delta == null ? -1 : Math.abs(t.effects.recovery.delta));
  return result.sort((a, b) => rank(b) - rank(a) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
}

// ── Health Monitor (docs/adr/0009) ──────────────────────────────────────────

/** Health Monitor's vitals on the engine's rule (core/engine/monitor.ts), by the baselines `rec` was scored on; halo's illness signal stays. */
export function engineMonitor(row: HealthMonitorRow, rec: RecoveryRow): HealthMonitorRow {
  if (row.reason !== null) return row;
  const vitals = row.vitals.flatMap(({ key, value }) => (key === "spo2" ? [] : [judgeVital(key, value, rec.baselines[MONITOR_BASELINE[key]])]));
  return {
    ...row,
    vitals,
    inRange: vitals.filter((v) => v.status === "in_range").length,
    flagged: vitals.filter((v) => v.status === "high" || v.status === "low").length,
  };
}

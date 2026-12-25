// Stored shapes: the daily_scores JSON columns the queries read, and the options both stages take.
import type { ReasonCode } from "@/lib/reasons";
import type { ChargeDriver } from "@/core/scoring/drivers";
import type { BaselineState } from "@/core/scoring/types";
import type { Drain } from "@/core/engine/energyBank";
import type { BodyComposition } from "@/core/algorithms/bodyComposition";
import type { FitnessCategory, FitnessEstimate } from "@/core/algorithms/fitnessLevel";
import type { HealthMonitorResult } from "@/core/algorithms/healthMonitor";
import type { BloodPressureCategory } from "@/core/scoring/bloodPressure";
import type { TagImpact } from "@/core/algorithms/journalImpact";
import type { SleepPlan } from "@/core/algorithms/sleepPlanner";
import type { Interval } from "@/core/algorithms/stress";
import type { HrvStatus } from "@/core/algorithms/hrvStatus";
import type { PrimaryBenefit, TeLabel } from "@/core/algorithms/trainingEffect";
import type { TrainingReadiness } from "@/core/algorithms/trainingReadiness";
import type { TrainingStatus } from "@/core/algorithms/trainingStatus";
import type { RestingHrSource } from "./restingHr";
import type { RecoveryBand } from "@/core/scoring/recovery";
import type { Agg } from "@/core/engine/baselines";
import type { DayAggs } from "@/core/engine/days";
import type { LearnedMaxHr } from "@/core/engine/maxHr";
import type { PulseAgeFactor, PulseAgePlanItem } from "@/core/engine/pulseAge";
import type { LoadStatus } from "@/core/engine/load";
import type { HrRecovery } from "@/core/engine/strain";

/**
 * Bump on any scoring change; a mismatch at startup reruns both stages for every day.
 * 1: U5 scorers. 2: SRI consistency in sleep performance (U7), U10 pipeline. 3: one age helper
 * (healthspan and fitness age agree with whole years on birthdays). 4: local days open at the right instant
 * where DST starts at midnight (Santiago, Havana, Azores...), so the 23-hour day is the right one. 5: Pulse Age's
 * stored key is `pulseAge` (was a brand name), so stored healthspan rows rescore. 6: Google's inputs first (its daily
 * zones, resting HR, time in zones, skin-temperature baseline and personal ranges), four named zones. 7: five
 * display zones on heart-rate reserve (Strain's and WHOOP's 50/60/70/80/90%) in place of Google's four. 8: max HR
 * no longer from Google's PEAK zone (a flat 220), so zones and Strain use the person's own or Tanaka's.
 * 10 (mobile only; the web is at 9): resting HR carried up to 30 days, else estimated from the day's own still HR,
 * before the 60 bpm default (stage 1); Pulse Age's zone and strength terms only on days with 12 h of HR; Training
 * load leaves a day without an Effort out instead of counting 0; Pulse Age reports its term count, and its moderate-
 * activity input counts from 40 % of heart-rate reserve (stage 1's `moderateSeconds`), not from Zone 1's 50 %.
 * 11: Pulse Age rebuilt on WHOOP's Healthspan method (bout-counted zone minutes, `boutZoneSeconds`), and Fitness Age.
 * 12: its refinements (Paluch's step curves by age, a 60–80 % minute counted twice, 4.77 years per ln HR).
 * 13: Fitness Age's activity index reads real zone minutes, not Pulse Age's doubled ones; the sleep planner's wake times
 * are clock minutes on DST days (lib/time localMinutes).
 * 14: Pulse Age's sleep consistency pools its window's pairs of nights, each pair once, instead of averaging the daily
 * 7-day SRIs (which counted early nights several times).
 * 15 (WHOOP/Garmin alignment, docs/research/whoop-garmin.md, batch 1): zones on WHOOP's 2024 edges (Zone 1 from 40 % of
 * the reserve); Strain on continuous Banister TRIMP through 5.05 · ln(1 + 0.09 · TRIMP), with a waking floor for Day
 * Strain, 10-minute credit for quiet sparse readings and muscular load for strength-type sessions; max HR learned from
 * workout heart rate when the profile has none.
 * 16 (batch 2): Sleep Performance on WHOOP's 2025 four parts (hours against the night's full need, WHOOP-style 4-day
 * consistency, efficiency, Sleep Stress from sleeping heart rate); restorative sleep shown, not scored. Sleep need adds
 * WHOOP's patented strain sigmoid and a debt term capped at an hour (debt over 28 nights), within 6.5–11 h, and
 * bedtimes leave the typical minutes to fall asleep.
 * 17 (batch 3): Recovery on WHOOP's 2026 inputs: HRV z on ln(RMSSD) against a 21-night-half-life ln baseline, weights
 * 0.58 / 0.22 / 0.20, respiratory rate only lowering the score, skin temperature out (still in Health Monitor).
 * 18 (batch 4): Garmin's training load (linear TRIMP, a 10-day decaying acute load, a 28-day chronic load, ratio bands
 * 0.8 / 1.5 / 2.0; Strain Target's cap at 1.5); Energy Bank as a 24-hour Body Battery-style reserve (5–100, sleep charges
 * it, each day carries on from the last, a per-minute TRIMP drain); Halo Age counts zone minutes once, yoga, Pilates and
 * boot camp as strength, and publishes Pace of Aging on Mondays with 21 of 31 days scored for Recovery.
 * 19 (batch 5, new columns): HRV Status (`hrv_status`) and Garmin-style training (`training`: Aerobic Training Effect
 * from each workout's peak EPOC, which stage 1 now stores, Recovery Time, Training Readiness 1–100, Training Status);
 * VO2 max categories on Garmin's 40 / 60 / 80 / 95 percentiles; workouts auto-detected from 10 minutes (WHOOP, 2026).
 * 20 (the Pulse engine, docs/engine.md; Phase 3 of its plan): Sleep Score, Sleep Bank, Consistency and Need, and Recovery from
 * every HRV and heart-rate sample labelled by sleep stage, against 60-day pooled baselines (src/core/engine); stage 1
 * keeps each day's aggregates (Stage1Day.engine).
 * 21 (Phase 4): Daily Strain as a percent (awake steps, waking units above zone 1, workouts' units), each workout's
 * units, TRIMP on the 60-day resting-HR baseline, EPOC and heart-rate recovery (Stage1Activity.engine), Cardio Load
 * (training_load.cardio) and Target Strain on the percent scale; the sleep need's strain term reads the new strain.
 * 22 (Phase 5): Stress on 0–100 from 6-minute slots on the local grid (heart rate against the 30-day awake distribution,
 * night HRV against its 30-day baseline), and Energy Bank as the engine's charge and drain machine, continuous across
 * midnight and shown from its eighth day; stage 1 keeps each day's HRV samples (Stage1Day.engine.hrv).
 * 23 (Phase 6): Pulse Age on the engine's nine hazard factors over the 28 days before each Monday, renormalized over the
 * factors present (at least 5); stage 1 keeps each day's zone seconds on % of max HR (engine.strain.zoneS).
 * 24 (Phase 7): Health Monitor's normal band is ±1 SD of the last 30 nights, the night shown included; journal impact is
 * the engine's pooled t-test (a 70 % interval) in place of the bootstrap.
 * 25: back in line with the reference study: the engine's zones on its own max HR (the profile's, else 220 − age, not
 * Tanaka's), and Pulse Age's weekly minutes as the 28-day sum × 0.25 over every day with data.
 * 26: Pulse Age stored on the week's Sunday (the screens show a week on its Sunday; same 28 days), and Health Monitor
 * without SpO2 (Health Connect has none).
 * 27: each workout keeps its zone seconds on the engine's zones (Stage1Activity.engine.zoneS), and the reports' training
 * balance is the engine's Training Load (Fatigue ÷ Fitness and its status).
 * 28: Pulse Age's steps are the day's step count, not Strain's awake steps (which left out walks and runs).
 * 29: Fitbit's values are the source of truth for every vital: Recovery, its baselines, Health Monitor, HRV Status,
 * Pulse Age and the reports read Fitbit's nightly HRV and the day's resting HR (dayRestingHr: Fitbit's daily value, else
 * the sleep-session estimate) instead of the engine's own aggregates of the night's samples.
 * 30: Pulse Age's VO2 max falls back to Pulse's own daily estimate when the 28 days have no Fitbit VO2 max.
 * 31: Blood pressure in Health Monitor (causal spot readings persisted in health_monitor, AHA/ACC classifications).
 * 32: HRV Status shows from 21 nights of HRV, as its copy says: its baseline needs 14 nights before the 7-night week (it
 * needed 21 there, so 28 in all).
 * 33: Sleep Needed follows WHOOP's published structure (fix 19, issue #71): a sigmoid on the day's absolute strain in
 * place of the study's 2 %-per-SD z-score, and half the bank in place of a quarter, capped at an hour. Every Sleep Score,
 * the need and the planner move with it.
 * 34: Pulse Age corrects for overlap, leaves missing factors neutral and stores each week's what-if plan.
 * 35: Pulse Age counts cardio as one Active Zone Minutes term (zones 2–3 once, 4–5 twice) with its overlap weight once.
 * 36: Health Monitor's HRV is one-sided: a night above the band is in range, only a low night is flagged (issue #112).
 * 37: Pulse Age carries Fitbit's latest VO2 max from the last 90 days when its 28 days have none (issue #119).
 * 38: Day Strain counts work above the person's own sitting pulse (docs/adr/0001), every second once even under two
 * workouts (src/core/engine/dayLedger.ts), and its curve through the day is stored with it (the "strain" series). Training
 * Effect holds a reading for up to a minute, so it no longer drops once a workout's heart rate is kept per minute.
 * 39: Sleep Consistency is the Sleep Regularity Index over the 7 nights ending on the day (sleepRegularity in scores.ts),
 * in place of the engine's minute-by-minute agreement over local midnight-to-midnight days, which dropped every minute
 * asleep before midnight (19:00 one night and 23:59 the next read 100). A night counts when its main sleep was recorded,
 * whatever the heart rate around it. Pulse Age reads each night against the one before, so its window counts each pair of
 * nights once.
 * 40: one max HR for both engines, as of the day scored (src/core/engine/maxHr.ts, docs/adr/0002): the person's own, else
 * 208 − 0.7 × their age that day, raised to the highest their workouts had shown by then, in place of 220 − age for the
 * engine and today's value for every day. A day without Fitbit's resting HR takes Pulse's estimate moved up by the average
 * gap of the last 60 nights, so it is level with its baseline (restingHr.ts dayRestingHr). A night whose skin temperature
 * has no baseline has no deviation; it read as 34 °C above usual, cost Recovery and widened the normal range.
 * 41: Recovery on robust baselines and a smooth curve (docs/adr/0003): HRV as ln(RMSSD), each vital against a winsorised
 * running baseline whose spread has a floor (core/scoring/baselines.ts), in place of a 60-day mean and a line cut off at
 * ±1 SD that pinned a third of the nights at 0 or 100. A low respiratory rate adds nothing. Provisional until HRV's and
 * resting HR's baselines hold 14 nights (was 60 days). A baseline's spread counts as wider while it holds few nights, and
 * one without a night for over 14 days reads as stale and goes back to 4.
 * 42: Sleep Performance on published marks (docs/adr/0004): deep and REM against the sleep goal, not the night's need;
 * efficiency from none at 70 % to full at 90 %, in place of a fifteenth power; an awakening is over 5 minutes and the first
 * is free; the heart-rate dip from none at 10 %, in place of a cube. A sleep goal outside 6.5–11 h is no longer pulled into
 * that range, in the night's need and in tonight's plan. The weights and the age targets stay.
 * 43: heart-rate recovery is the fall one and two minutes after a workout ends, from the peak of its last minute, and only
 * when it ended in zone 4 or 5 (docs/adr/0005), in place of the largest drop anywhere in the workout. TRIMP takes a woman's
 * own factor (0.86, it was 0.64 for everyone), and a reading above max HR counts as max HR in TRIMP and in Day Strain.
 * 44: one Training Load, from the days that were observed (src/core/engine/load.ts, docs/adr/0006): short-term load over 7
 * days and long-term over 42, neither starting from zero, a day the band was off left out in place of a rest day, and a
 * ratio averaged over a week. Training Readiness, Training Status and Recovery Time read it too, in place of halo's
 * second model, which is no longer stored. The Strain Target's base counts each measured day once and leaves the others
 * out; stage 1 keeps the hours with heart rate (`hrHours`).
 * 45: Stress reads sitting-still minutes only, ranked among the still minutes of the last 30 days (stage 1 keeps them as
 * `stillHR`), with none while moving or in the half hour after a workout, and the day's numbers count waking time alone, an
 * hour of it at least for an average (docs/adr/0007). Energy Bank keeps every minute, but its rate moves in a straight line
 * between a stress of 10 and one of 30 in place of a jump at 20, a day with 3 waking hours or more without a heart rate is
 * an estimate, and such hours are no longer listed as a drain. A slot that only touches a workout, a night or a stage is
 * outside it.
 * 46: Pulse Age without birthday jumps, and a Pace of Aging that is a pace (docs/adr/0008): the age tables are read on
 * straight lines between their bands; weekly cardio and strength minutes come from the days the band was worn, so a day off
 * is an average day and cardio needs 14 worn days; a short strength session no longer adds years. Pace of Aging is this
 * week's factors against their own mean over the last 26 weeks, in place of Pulse Age over age. Until there is a Pulse Age
 * the row says which factors are ready and how many days were worn, and is worked out again every day.
 * 47: Health Monitor judges each vital by the baseline Recovery keeps for it over the nights before, ± 2 σ
 * (src/core/engine/monitor.ts, docs/adr/0009), HRV's as a ratio, in place of ±1 SD of the last 30 nights with this one among
 * them, which three ordinary nights in four broke. A vital has a range from 7 nights, provisional until 14, and keeps its
 * distance from the baseline in σ (`z`).
 * 48: one rule says which habits have a clear effect (src/core/engine/compare.ts, docs/adr/0010), in the journal, the reports
 * and Activity Cost, in place of a 70 % t-test on one habit at a time and of any difference over a point: Welch's t, days
 * that move together counted as fewer days, and every habit of one score judged together, so about one clear effect in ten
 * is chance. The differences and the day counts are the same. Activity Cost says whether a kind's change is clear (`clear`).
 * 49: a VO2 max percentile is read between the rows of its table, each at the middle of its decade (fitnessLevel.ts), so a
 * 30th or 40th birthday no longer moves it by up to 30 points. Lean and fat mass come from the same 28 days as the lean share
 * beside them, in place of 180. What no screen read is no longer stored: Recovery's `forecast` and `forecastNightsLeft`,
 * halo's heart-rate recovery of a workout (`hrr`; the engine's stays), and Energy Bank's `band`. No score moved.
 */
export const SCORING_VERSION = 49;

export type PipelineOptions = {
  timeZone: string;
  /** `waistCm` (mobile): optional, for the Nes 2011 VO2max estimate (fitnessLevel.ts). */
  profile: {
    birthDate: string;
    sex: "male" | "female";
    /** The person's own max HR, or null; a day's max HR is maxHrOn(profile, day), for both engines (docs/adr/0002). */
    maxHr: number | null;
    /** Max HRs learned from workouts, each from the day it was learned (src/pipeline/maxHr.ts). */
    learnedMaxHr?: readonly LearnedMaxHr[];
    heightCm?: number | null;
    waistCm?: number | null;
    /** The profile's sleep goal, hours; null for the engine's 7.5 h. */
    sleepGoalHours?: number | null;
    /** The person's own zone lower bounds, bpm (Profile.hrZones); null for 50–90 % of the engine's max HR. */
    hrZones?: number[] | null;
  };
};

export type BaselineSummary = { mean: number; sd: number; status: BaselineState["status"]; nValid: number } | null;

/** Stage 1, `daily_scores.strain`. */
export type Stage1Day = {
  /** Hash of the non-sample inputs; a change reruns stage 1 for the day. */
  key: string;
  hrCount: number;
  /** Minutes with HR before and after local noon (SRI coverage). */
  hrMinutesAm: number;
  hrMinutesPm: number;
  /** Hours of the day that hold a heart-rate reading: how much of it the band was on, however sparse its readings. Absent on older rows. */
  hrHours?: number;
  lastHrTs: number | null;
  restingHr: number;
  /**
   * Google's daily resting HR first, then Pulse's sleep-session estimate; then (mobile) the newest of either from the
   * 30 days before, an estimate from the day's own still HR, and 60 bpm (src/pipeline/restingHr.ts).
   */
  restingHrSource: RestingHrSource;
  maxHr: number;
  /** Effort 0–100 (Day Strain × 100 / 21), or null with too little HR. */
  effort: number | null;
  /**
   * The day's load in Banister TRIMP (version 15): heart rate above the waking floor outside workouts, all of it inside
   * them, plus the workouts' muscular load; what Day Strain maps and training load sums. Absent on older rows.
   */
  trimp?: number | null;
  /** This day's own median still waking heart rate as a share of the reserve (later days' floors read it); null with under 30 such minutes. */
  wakingHrr?: number | null;
  /** Version 38: the same median in bpm, the day's own sitting pulse (later days' work lines read it). */
  sittingHr?: number | null;
  /** The waking floor Effort used, a share of the reserve (src/core/scoring/strain.ts). */
  floorHrr?: number;
  /** Zones 1–5 on heart-rate reserve: lower bounds (bpm) and seconds. */
  zoneLower: number[];
  zoneSeconds: number[];
  /** Seconds below Zone 1 ("Zone 0"); absent on days stored before version 9. */
  zoneBelowSeconds?: number;
  /**
   * Mobile, versions 10–14: seconds at 40–50 % of heart-rate reserve (ACSM moderate, then inside Zone 0), which Pulse
   * Age's moderate-activity input added to zones 1–3. Not written since version 15, whose Zone 1 starts at 40 %.
   */
  moderateSeconds?: number;
  /**
   * Mobile: Fitness Age's zone time as [40–60 %, 60–80 %, ≥ 80 % of heart-rate reserve] seconds, counted only inside a
   * workout or in a bout of 10 minutes or more (zoneBouts.ts); older rows have the first two as one, or nothing.
   */
  boutZoneSeconds?: [number, number] | [number, number, number];
  /**
   * Version 16: last night's Sleep Stress (sleepStress.ts), % of its asleep minutes with heart rate in a high-stress state,
   * and how many such minutes there were; null without stages or heart rate.
   */
  sleepStress?: { pct: number; minutes: number } | null;
  /** Stress Monitor's resting daytime HR for the day (independent of the baseline). */
  dayAggregate: number | null;
  stillMinutes: number;
  /**
   * Version 20: the Pulse engine's per-day aggregates from labelled samples (src/core/engine/days.ts): last night's HRV and
   * heart rate in sleep, the day's HRV and awake heart rate (with its histogram). Stage 2 pools them into baselines.
   */
  engine?: EngineDayAggs;
};

/**
 * The sample-based part of the engine's DayAggs (respiratory rate and temperature come from the daily row in stage 2),
 * and (version 21) Daily Strain, a percent, with the heart-rate units and the steps it is made of (version 38,
 * src/core/engine/dayLedger.ts); null on a day with no heart rate or steps.
 */
export type EngineDayAggs = Pick<DayAggs, "restingHRV" | "averageHRV" | "restingHR" | "inactiveHR"> & {
  /**
   * `zoneS` (version 23): seconds outside the zones ([0]) and in zones 1–5 on % of max HR; since version 38 a waking minute
   * is in a zone only from `line`, the day's work line (bpm). `zones`: the lower bounds of zones 1–5 (bpm) the day was
   * scored on, kept only when the person has their own (Profile.hrZones); without it they are zonesOf(maxHr).
   */
  strain?: { value: number; steps: number; units: number; zoneS?: number[]; maxHr?: number; line?: number; zones?: number[] } | null;
  /** Version 38: the day's Training Load, its workouts' TRIMP with every second once; absent without a resting-HR baseline. */
  load?: number;
  /** Version 22: the day's HRV samples as [seconds after local midnight, ms], for Stress and Energy Bank in stage 2. */
  hrv?: [number, number][];
  /** Version 45: the day's sitting-still minutes with their histogram (awake, no steps within two minutes, no workout or its cool-down), for Stress. */
  stillHR?: Agg | null;
};

/**
 * Version 21: a workout on the Pulse engine: its cardio units and strain (a percent), Banister TRIMP on the 60-day
 * resting-HR baseline (null without one), peak EPOC and cardio focus, and heart-rate recovery one and two minutes after the
 * end (version 43; null when the workout ended below zone 4 or heart rate didn't fall after it).
 */
export type EngineWorkout = {
  units: number;
  /** Version 27: seconds in zones 0–5 on % of max HR (the engine's zones). */
  zoneS?: number[];
  strain: number;
  trimp: number | null;
  epocPeak: number | null;
  focus: { lowAerobic: number; highAerobic: number; anaerobic: number } | null;
  hrr: HrRecovery | null;
};

/** Stage 1, `daily_scores.activities`. */
export type Stage1Activity = {
  id: string;
  /** Activity Strain as Effort 0–100: the session's cardio TRIMP (no waking floor) plus its muscular TRIMP. */
  effort: number | null;
  /** Version 15: the heart-rate part of the session's load, Banister TRIMP; null with too little HR. */
  cardioTrimp?: number | null;
  /** Version 15: the muscular part (strength-type sessions, strain.ts muscularTrimp); 0 for other types. */
  muscularTrimp?: number;
  /** Version 19: peak EPOC, ml/kg (trainingEffect.ts), on `vo2max`; null with too little HR. */
  epocPeak?: number | null;
  vo2max?: number;
  /** Version 19: seconds under 80 %, at 80 % and over, and over 90 % of max HR (Training Effect's primary benefit). */
  maxHrSeconds?: { below80: number; from80: number; above90: number } | null;
  hrCount: number;
  avgHr: number | null;
  maxHr: number | null;
  zoneSeconds: number[];
  zoneBelowSeconds?: number;
  /** Version 21: the workout on the Pulse engine. */
  engine?: EngineWorkout;
};

export type RecoveryRow = {
  value: number | null;
  reason: ReasonCode | null;
  nightsLeft?: number;
  provisional: boolean;
  /** Inputs whose baseline is stale today. */
  stale: string[];
  /** Terms the score used (respiratory rate and skin temperature count only when raised). */
  terms: string[];
  /** The score gained a term after it was first shown. */
  updated: boolean;
  inputs: { hrv: number | null; rhr: number | null; resp: number | null; sleepPerf: number | null; skinTempDev: number | null };
  baselines: { hrv: BaselineSummary; rhr: BaselineSummary; resp: BaselineSummary; skinTemp: BaselineSummary };
  /** Last night's HRV z as Recovery scored it: ln(ms) against its own baseline in ln(ms) (version 41). */
  hrvZ: number | null;
  drivers: ChargeDriver[];
};

export type SleepRow = {
  reason: ReasonCode | null;
  main: {
    id: string;
    start: number;
    end: number;
    processed: boolean;
    staged: boolean;
    inBedMin: number;
    asleepMin: number;
    awakeMin: number;
    deepMin: number | null;
    remMin: number | null;
    lightMin: number | null;
    efficiency: number;
    wakeEvents: number | null;
    /** Version 16: minutes from getting into bed to the first sleep (staged nights), else null. */
    latencyMin?: number | null;
  } | null;
  naps: { id: string; start: number; end: number; asleepMin: number }[];
  /** 0–100: WHOOP's 2025 four parts (sleep.ts sleepPerformance) since version 16. */
  performance: number | null;
  /** Version 16: the four parts on 0–100 (null where the input was missing); null without a score. */
  parts?: { hours: number; consistency: number | null; efficiency: number; stress: number | null } | null;
  /** The personalised baseline need (upper quartile of 28 nights), hours; the debt ledger's need. */
  needHours: number;
  /** Version 16: the night's full need it was scored against (the evening's plan: baseline + strain + debt − naps), minutes. */
  needMin?: number;
  needNights: number;
  /** Main sleep plus yesterday's naps, the debt ledger's night. */
  creditedMin: number | null;
  debtMin: number;
  /** Raw SRI on [−100, 100] over the 7 nights ending on D; `consistency` is its display value. */
  sri: number | null;
  /**
   * Sleep Consistency, 0–100: since version 39 the 7-day SRI's display value (engineSleepRow in engine.ts). halo's own
   * scorer (scores.ts) fills it with the WHOOP-style 4-day measure, which the engine's row replaces.
   */
  consistency: number | null;
  /** Version 16: Sleep Stress, % of last night's asleep minutes in a high-stress state (sleepStress.ts); null without one. */
  stressPct?: number | null;
  /**
   * Version 20, the Pulse engine's Sleep Score inputs (src/core/engine/sleep.ts): time asleep as a share of the need, deep
   * and REM (since version 42) of the sleep goal, the heart-rate dip, efficiency and, as `continuity`, how many times the
   * person was awake for more than 5 minutes (since version 42); null where missing.
   */
  components?: Record<"asleep" | "deep" | "rem" | "hrDip" | "efficiency" | "continuity", number | null>;
  /** Version 20: the 7-day Sleep Bank, minutes, signed (debtMin is its negative part). */
  bankMin?: number;
};

/**
 * Stress, 0–100 (the training scorer's own row keeps halo's 0–3). Since version 45 every field but `latest` counts waking,
 * sitting-still slots only.
 */
export type StressRow = {
  provisional: boolean;
  /** Null under an hour of waking, still time. */
  average: number | null;
  lowMin: number;
  mediumMin: number;
  highMin: number;
  /** Low, medium and high minutes in each hour since local midnight, so today compares with other days by the same time. */
  hours?: [number, number, number][];
  latest: { ts: number; value: number } | null;
  longestHigh: { start: number; minutes: number } | null;
  referenceHr: number | null;
};

export type EnergyBankRow =
  | { value: null; reason: ReasonCode; provisional: boolean }
  | {
      value: number;
      reason: null;
      provisional: boolean;
      /** The level at wake. */
      startLevel: number;
      wake: number;
      until: number;
      /** Points gained (sleep, calm minutes) and lost (negative), before the 5–100 clamp. */
      charged: number;
      drained: number;
      topDrains: Drain[];
      naps: Interval[];
      /** Version 18: where the curve starts (local midnight when it carries on from yesterday, else wake) and its level there. */
      from?: number;
      fromLevel?: number;
    };

/** Training Load on the Pulse engine, the one load model (src/core/engine/load.ts). */
export type TrainingLoadRow = { cardio: CardioLoadRow };

/**
 * `training_load.cardio`: the day's TRIMP (null when nothing is known about the day), short- and long-term load, the
 * ratio's mean over the last week (null while calibrating), long-term load's trend over 28 days in percent, how much
 * data stands behind it (0–1) and the status.
 */
export type CardioLoadRow = { load: number | null; atl: number | null; ctl: number | null; ratio: number | null; trendPct: number | null; confidence: number; status: LoadStatus };

/**
 * Target Strain (version 21, the Pulse engine): today's range on the percent scale, the 14-day base it scales, the
 * Recovery band, and whether fewer than 7 measured days stood behind it. `acwrRule` is always null (halo's rule is gone).
 */
export type StrainTarget = { low: number; high: number; base: number | null; band: RecoveryBand; coldStart: boolean; acwrRule: null };

export type StrainTargetRow = ({ reason: null } & StrainTarget) | { reason: ReasonCode; nightsLeft?: number };

export type SleepPlannerRow =
  | ({ reason: null; wakeDay: string; nights: number } & SleepPlan)
  | { reason: ReasonCode; nightsLeft?: number; needMin: number };

export type HealthMonitorBP = {
  systolic: number;
  diastolic: number;
  category: BloodPressureCategory;
  readingId?: string;
  ts?: number;
};

export type HealthMonitorRow =
  | (HealthMonitorResult & { reason: null; stale: string[]; bloodPressure?: HealthMonitorBP | null })
  | { reason: ReasonCode; bloodPressure?: HealthMonitorBP | null };

/** One of Pulse Age's factors: its 28-day value in the factor's units, the target, and the years it adds. */
export type HealthspanContribution = { key: PulseAgeFactor; value: number; reference: number; years: number };

export type PulseAgeRow = {
  reason: null;
  /** Age on the day after the week, and Pulse Age beside it. */
  age: number;
  pulseAge: number;
  deltaYears: number;
  /**
   * Since version 46 the week ending on the Sunday `paceAsOf` against the half year before it (docs/adr/0008); null before
   * eight such weeks, and until the first Sunday.
   */
  paceOfAging: number | null;
  paceAsOf: string;
  /** Days of the 28 with any data. */
  paceDays: number;
  paceProvisional: boolean;
  contributions: HealthspanContribution[];
  /** Absent on rows stored before version 34. */
  plan?: PulseAgePlanItem[];
  vo2maxSource: "run" | "daily" | null;
  /** The VO2 max reading's day, when it is older than the 28 days. */
  vo2maxDay?: string;
  /** Lean and fat mass of the same 28 days as the lean share. */
  bodyComposition: BodyComposition | null;
  dataDays: number;
  termsUsed: number;
  provisional: boolean;
};

/**
 * Pulse Age; without one, `known` names the factors that are ready and `wornDays` counts the worn days of the last 28.
 * `fitnessEstimate` (mobile): Fitness Age and Pulse's own VO2max estimate for the day, shown on Fitness.
 */
export type HealthspanRow = (PulseAgeRow | { reason: ReasonCode; dataDays: number; wornDays?: number; known?: string[] }) & {
  fitnessEstimate?: FitnessEstimate | null;
};

export type FitnessRow =
  | { reason: null; vo2max: number; source: "run" | "daily"; sourceDay: string; percentile: number; category: FitnessCategory; age: number }
  | { reason: ReasonCode };

export type JournalImpactRow = { key: string; impacts: TagImpact[] };

/** Version 19: HRV Status (hrvStatus.ts), Garmin-style: the 7-day average against your baseline band. */
export type HrvStatusRow = HrvStatus;

/** Version 19: one workout's Garmin-style Aerobic Training Effect (trainingEffect.ts). */
export type TrainingSession = {
  id: string;
  /** 0–5, one decimal. */
  te: number;
  label: TeLabel;
  benefit: PrimaryBenefit;
  /** Peak EPOC, ml/kg. */
  epoc: number;
  /** Hours of Recovery Time it added on its own (before combining with what was left). */
  recoveryHours: number;
  /** Its end, unix seconds. */
  end: number;
};

/**
 * Version 19, `daily_scores.training`: Garmin-style training answers for the day. Recovery Time in hours at wake and at
 * `until` (the day's end, or the last heart rate today); Training Readiness at wake and now; Training Status.
 */
export type TrainingRow = {
  /** Activity class 0–10, what Training Effect is judged against. */
  activityClass: number;
  sessions: TrainingSession[];
  recoveryTime: { atWake: number; now: number; until: number };
  readiness: ({ reason: null; atWake: TrainingReadiness | null } & TrainingReadiness) | { reason: ReasonCode };
  status: ({ reason: null } & TrainingStatus) | { reason: ReasonCode };
};

/** One day's stage-2 columns, keyed by their daily_scores column name. */
export type Stage2Row = {
  recovery: RecoveryRow;
  sleep: SleepRow;
  training_load: TrainingLoadRow;
  strain_target: StrainTargetRow;
  sleep_planner: SleepPlannerRow;
  energy_bank: EnergyBankRow;
  stress: StressRow;
  health_monitor: HealthMonitorRow;
  healthspan: HealthspanRow;
  fitness: FitnessRow;
  journal_impact: JournalImpactRow;
  hrv_status: HrvStatusRow;
  training: TrainingRow;
};

/** Every Stage2Row key, once: `satisfies` fails the build when a column is added to one and not the other. */
export const STAGE2_COLUMNS = Object.keys({
  recovery: 1,
  sleep: 1,
  training_load: 1,
  strain_target: 1,
  sleep_planner: 1,
  energy_bank: 1,
  stress: 1,
  health_monitor: 1,
  healthspan: 1,
  fitness: 1,
  journal_impact: 1,
  hrv_status: 1,
  training: 1,
} satisfies Record<keyof Stage2Row, 1>) as (keyof Stage2Row)[];

// Stage 2's per-day scorers, one per daily_scores column. Each reads the day and the fold (state built
// from earlier days only) and returns its row; the few that feed later days push onto the fold.
// stage2.ts calls them in a fixed order, which the pushes depend on. From Pulse's src/server/pipeline/scores.ts; the
// mobile change (Pulse Age's HR coverage) is marked where it is.
import type { ReasonCode } from "@/lib/reasons";
import { addDays, fractionalYears, localMidnight, localMinutes, wholeYears } from "@/lib/time";
import { spanMinutes } from "@/core/engine/context";
import { maxHrOn } from "@/core/engine/maxHr";
import { creditedSleepMin, hypnogramMetrics, ledger, minNeedNights, personalizedNeedHours, sleepPerformance, sleepPerformanceParts } from "@/core/scoring/sleep";
import { toStrainScale } from "@/core/scoring/strain";
import { foldDaytimeBaseline } from "@/core/scoring/stressBase";
import { type FitnessEstimate, fitnessEstimate as fitnessEstimateOf, type FitnessEstimateDay, fitnessLevel } from "@/core/algorithms/fitnessLevel";
import { healthMonitor, type HealthMonitorDay } from "@/core/algorithms/healthMonitor";
import type { OutcomeDay } from "@/core/algorithms/journalImpact";
import type { ReportDay } from "@/core/algorithms/reports";
import { sleepPlan } from "@/core/algorithms/sleepPlanner";
import { laggedPairs, poolPairs, sriOf, sriPairs, type SriPair, WHOOP_CONSISTENCY_DAYS, whoopConsistency } from "@/core/algorithms/sleepRegularity";
import { stress } from "@/core/algorithms/stress";
import { hrvStatus } from "@/core/algorithms/hrvStatus";
import {
  activityClass,
  addRecovery,
  aerobicTE,
  countdownRate,
  primaryBenefit,
  sessionRecoveryHours,
  teLabel,
} from "@/core/algorithms/trainingEffect";
import { trainingReadiness, type TrainingReadinessInput } from "@/core/algorithms/trainingReadiness";
import { trainingStatus, trainingStatusConfig } from "@/core/algorithms/trainingStatus";
import { classifyBloodPressure } from "@/core/scoring/bloodPressure";
import { byteOrder, type Data, round, type Segment, type Session } from "./data";
import { newEngineFold } from "./engine";
import { dayRestingHr } from "./restingHr";
import type {
  CardioLoadRow,
  FitnessRow,
  HealthMonitorRow,
  HrvStatusRow,
  PipelineOptions,
  RecoveryRow,
  SleepPlannerRow,
  SleepRow,
  Stage1Activity,
  Stage1Day,
  StressRow,
  TrainingRow,
  TrainingSession,
} from "./types";

/** A day's stage-1 results as stage 2 reads them back, with the recovery it showed last run. */
export type Cached = { s1: Stage1Day; activities: Stage1Activity[]; sessionRhr: number | null; recovery: RecoveryRow | null };

/** What stage 2 reads once, besides `Data`. */
export type Inputs = {
  cached: Map<string, Cached>;
  /** Per-minute series, loaded a batch of days at a time by stage 2 (only the day being scored is ever asked for). */
  stillHr: Pick<Map<string, (number | null)[]>, "get">;
  /** Version 22: the day's minute heart rate (stage 1's "hr" series), for the engine's Stress and Energy Bank. */
  hrSeries?: Pick<Map<string, (number | null)[]>, "get">;
  segments: Map<string, Segment[]>;
  tagOn: (day: string, tag: string) => boolean;
};

/** State folded over the days before the current one (baselines before today's fold). */
export type Fold = ReturnType<typeof newFold>;
export const newFold = () => ({
  nights: [] as { day: string; hours: number }[],
  ledgerSeries: [] as [string, number | null][],
  monitorRows: [] as HealthMonitorDay[],
  /** Today's newest SRI pair (scoreSleep: last night against the night before), for Pulse Age (engine.ts foldPulseAgeDay). */
  sriPair: null as SriPair | null,
  /** Fitness Age's last 7 days: resting HR and the minutes in zone bouts. */
  fitnessDays: [] as FitnessEstimateDay[],
  outcomes: [] as OutcomeDay[],
  aggregates: [] as (number | null)[],
  reportRows: [] as ReportDay[],
  wakeNights: [] as { day: string; wakeMin: number; efficiency: number | null; latencyMin: number | null; inBedMin: number }[],
  /** The day before's Training Load ratio, what Training Readiness at wake reads. */
  prevLoadRatio: null as number | null,
  /** Tonight's need as the planner made it this evening, for scoring the night it plans (scoreSleep, the next day). */
  prevPlan: null as { wakeDay: string; needMin: number } | null,
  /** Version 19: nightly HRV (ms) one per day, and HRV Status by day, for HRV Status and Training Status. */
  hrvNights: [] as (number | null)[],
  hrvStatusHist: [] as { status: HrvStatusRow["status"]; direction: "high" | "low" | null }[],
  /** Version 19: Recovery Time left at the end of the last day run to midnight. */
  recoveryTime: null as { day: string; hours: number } | null,
  /** Version 19: Sleep Performance and mean awake stress by day, short-term loads, the last main sleep's end. */
  sleepPerfHist: [] as (number | null)[],
  stressHist: [] as (number | null)[],
  /** The days with a VO2max reading (scoreTraining), for Training Status, Pulse Age and Fitness. */
  vo2Days: [] as { day: string; run: number | null; daily: number | null }[],
  acuteHist: [] as (number | null)[],
  lastWake: null as number | null,
  lastWeight: null as number | null,
  /** Version 20: the Pulse engine's state (engine.ts). */
  engine: newEngineFold(),
});

/** One day's inputs. `rhrGaps`: the fold's, from the days before (restingHr.ts dayRestingHr). */
export type Day = ReturnType<typeof dayOf>;
export function dayOf(data: Data, inputs: Inputs, day: string, opts: PipelineOptions, rhrGaps: readonly number[]) {
  const cache = inputs.cached.get(day)!;
  const mainSession = data.mainOf.get(day);
  const main = mainSession ? nightOf(mainSession, inputs.segments.get(mainSession.id)) : null;
  const bpReadings = data.bloodPressureByDay.get(day) ?? [];
  // Representative daily blood pressure: latest reading on day D (sorted by ts descending, then id descending).
  // Standard clinical practice for spot measurements. If no reading on day D, bloodPressure is null
  // (no fabricated data; never carry forward into daily vitals).
  const bpLatest = bpReadings.length > 0
    ? bpReadings.slice().sort((a, b) => b.ts - a.ts || byteOrder(b.id, a.id))[0]
    : null;
  return {
    day,
    start: data.dayStart(day),
    end: data.dayStart(addDays(day, 1)),
    dm: data.metrics.get(day),
    rhr: dayRestingHr(data.metrics.get(day)?.rhrBpm, cache.sessionRhr, rhrGaps),
    cache,
    s1: cache.s1,
    worn: cache.s1.hrCount > 0,
    mainSession,
    main,
    naps: (data.sessionsByDay.get(day) ?? [])
      .filter((s) => s !== mainSession && !s.isMain)
      .map((s) => ({ id: s.id, start: s.startTs, end: s.endTs, asleepMin: s.asleepMin ?? 0 })),
    // noop truncates to whole years for sleep need; healthspan and fitness take the fraction.
    age: { whole: wholeYears(opts.profile.birthDate, day), years: fractionalYears(opts.profile.birthDate, day) },
    bpReadings,
    bpLatest,
  };
}

function nightOf(main: Session, segments: Segment[] | undefined): NonNullable<SleepRow["main"]> {
  const staged = main.stagesStatus === "SUCCEEDED" && !!segments?.length;
  const inBedS = Math.max(0, main.endTs - main.startTs);
  if (staged) {
    const h = hypnogramMetrics({
      start: main.startTs,
      end: main.endTs,
      stages: segments!.map((g) => ({ start: g.startTs, end: g.endTs, stage: g.stage })),
    });
    return {
      id: main.id,
      start: main.startTs,
      end: main.endTs,
      processed: main.processed,
      staged,
      inBedMin: h.tibS / 60,
      asleepMin: h.tstS / 60,
      awakeMin: (h.tibS - h.tstS) / 60,
      deepMin: h.deepMin,
      remMin: h.remMin,
      lightMin: h.lightMin,
      efficiency: h.efficiency,
      wakeEvents: h.disturbances,
      latencyMin: h.solS / 60,
    };
  }
  const asleepMin = main.asleepMin ?? 0;
  return {
    id: main.id,
    start: main.startTs,
    end: main.endTs,
    processed: main.processed,
    staged,
    inBedMin: inBedS / 60,
    asleepMin,
    awakeMin: main.awakeMin ?? Math.max(0, inBedS / 60 - asleepMin),
    deepMin: main.deepMin,
    remMin: main.remMin,
    lightMin: main.lightMin,
    efficiency: inBedS > 0 ? Math.min(1, (asleepMin * 60) / inBedS) : 0,
    wakeEvents: null,
    latencyMin: null,
  };
}

// ── Sleep ────────────────────────────────────────────────────────────────────

export function scoreSleep(data: Data, f: Fold, d: Day, tz: string): SleepRow {
  const { day, main, naps, mainSession } = d;
  const recentNights = f.nights.slice(-28).map((n) => n.hours);
  const needHours = personalizedNeedHours(recentNights, d.age.whole);
  const { sri, newest, consistency } = sleepRegularity(data, day, tz);
  f.sriPair = newest;
  // The night is scored against its full need, as the planner made it the evening before (baseline + strain + debt −
  // naps, WHOOP's Hours vs Needed); the first night, without a plan, against the baseline.
  const needMin = f.prevPlan?.wakeDay === day ? f.prevPlan.needMin : needHours * 60;
  const stressPct = main ? (d.s1.sleepStress?.pct ?? null) : null;
  const perfInput = main ? { asleepMin: main.asleepMin, needMin, efficiency: main.efficiency, consistency, stressPct } : null;
  const performance = perfInput ? sleepPerformance(perfInput) : null;
  const yesterdayNaps = (data.sessionsByDay.get(addDays(day, -1)) ?? []).filter((s) => !s.isMain);
  const creditedMin = creditedSleepMin(main?.asleepMin ?? null, yesterdayNaps.reduce((a, s) => a + (s.asleepMin ?? 0), 0));
  f.ledgerSeries.push([day, creditedMin]);
  const debtMin = ledger(f.ledgerSeries, needHours).magnitudeMin;
  const reason: ReasonCode | null = !mainSession
    ? "band_not_worn"
    : !mainSession.processed
      ? "awaiting_sleep_sync"
      : performance == null
        ? "no_data"
        : null;
  return {
    reason,
    main,
    naps,
    performance,
    parts: performance != null && perfInput ? sleepPerformanceParts(perfInput) : null,
    needHours,
    needMin,
    needNights: Math.min(recentNights.length, 28),
    creditedMin,
    debtMin,
    sri,
    consistency,
    stressPct,
  };
}

/**
 * SRI over the 7 nights ending on D: noon-to-noon periods, so tonight's sleep never counts toward today. Also the window's
 * newest pair (last night against the night before), which Pulse Age pools over its own window, each pair once; and
 * WHOOP-style Sleep Consistency (sleepRegularity.ts): the last 24 hours, noon to noon, against each of the 4 before.
 */
function sleepRegularity(data: Data, day: string, tz: string): { sri: number | null; newest: SriPair | null; consistency: number | null } {
  const noon = (d: string) => localMidnight(d, tz) + 12 * 3600;
  const windowStart = noon(addDays(day, -7));
  const sessions: { start: number; end: number }[] = [];
  for (let k = -7; k <= 0; k++) {
    for (const s of data.sessionsByDay.get(addDays(day, k)) ?? []) sessions.push({ start: s.startTs, end: s.endTs });
  }
  // (mobile) A period counts when its night was recorded: the middle of a main sleep falls in it. Any sleep won't do: after
  // a nap, a night off the wrist read as awake throughout. No heart-rate minimum either: a band worn only to bed never
  // reached halo's 720 minutes. With no sleep shared to Health Connect there is no value, not a "perfectly regular" 100.
  // ponytail: a nap that is its day's only sleep is its main one, so it covers the next night even if that is missing too.
  const nights = Array.from({ length: 8 }, (_, k) => data.mainOf.get(addDays(day, k - 7)));
  const covered = Array.from({ length: 7 }, (_, k) => nights.some((n) => n && Math.floor(((n.startTs + n.endTs) / 2 - windowStart) / 86_400) === k));
  const pairs = sriPairs(sessions, windowStart, covered);
  const all = poolPairs(pairs);
  // The last 5 of the 7 periods: the last 24 hours and the 4 before it.
  const recent = WHOOP_CONSISTENCY_DAYS + 1;
  const lagged = laggedPairs(sessions, windowStart + (7 - recent) * 86_400, covered.slice(7 - recent));
  return { sri: all === null ? null : sriOf(all.same, all.pairs), newest: pairs[pairs.length - 1] ?? null, consistency: whoopConsistency(lagged) };
}

// ── Sleep Planner (tonight) ──────────────────────────────────────────────────

export function scorePlanner(f: Fold, d: Day, sleep: SleepRow, tz: string): SleepPlannerRow {
  const { day, main } = d;
  if (main) {
    f.wakeNights.push({ day, wakeMin: localMinutes(main.end, tz), efficiency: main.efficiency, latencyMin: main.latencyMin ?? null, inBedMin: main.inBedMin });
    f.nights.push({ day, hours: main.asleepMin / 60 });
  }
  const plan = sleepPlan({
    baselineNeedHours: personalizedNeedHours(f.nights.slice(-28).map((n) => n.hours), d.age.whole),
    strain: d.s1.effort == null ? null : toStrainScale(d.s1.effort),
    debtMin: sleep.debtMin,
    napMin: d.naps.reduce((a, n) => a + n.asleepMin, 0),
    nights: f.wakeNights,
    wakeDay: addDays(day, 1),
  });
  f.prevPlan = { wakeDay: addDays(day, 1), needMin: plan.needMin };
  return f.wakeNights.length < minNeedNights
    ? { reason: "calibrating", nightsLeft: minNeedNights - f.wakeNights.length, needMin: plan.needMin }
    : { reason: null, wakeDay: addDays(day, 1), nights: Math.min(f.wakeNights.length, 14), ...plan };
}

// ── Stress (baseline from earlier days' aggregates) ──────────────────────────

export function scoreStress(f: Fold, d: Day, inputs: Inputs) {
  const { start, end } = d;
  const baseline = foldDaytimeBaseline(f.aggregates);
  f.aggregates.push(d.s1.dayAggregate);
  const still = inputs.stillHr.get(d.day) ?? [];
  const st = stress({
    start,
    end,
    hr: still.flatMap((bpm, m) => (bpm == null ? [] : [{ ts: start + m * 60, bpm }])),
    steps: [],
    excluded: [],
    baseline,
  });
  const last = st.minutes.findLastIndex((v) => v != null);
  const row: StressRow = {
    provisional: st.provisional,
    average: st.average,
    lowMin: st.lowMin,
    mediumMin: st.mediumMin,
    highMin: st.highMin,
    latest: last < 0 ? null : { ts: start + last * 60, value: st.minutes[last]! },
    longestHigh: longestRun(st.minutes, (v) => v != null && v >= 2, start),
    referenceHr: st.referenceHr,
  };
  return { row, minutes: st.minutes, series: st.minutes.map((v) => (v == null ? null : round(v, 2))) };
}

function longestRun(xs: (number | null)[], hit: (v: number | null) => boolean, start: number) {
  let best: { start: number; minutes: number } | null = null;
  let runStart = -1;
  for (let m = 0; m <= xs.length; m++) {
    if (m < xs.length && hit(xs[m])) {
      if (runStart < 0) runStart = m;
    } else if (runStart >= 0) {
      if (!best || m - runStart > best.minutes) best = { start: start + runStart * 60, minutes: m - runStart };
      runStart = -1;
    }
  }
  return best;
}

// ── HRV Status (Garmin-style, version 19) ──────────────────────────────────

/** HRV Status from the nights to today (hrvStatus.ts); its history feeds Training Status. */
export function scoreHrvStatus(f: Fold, rec: RecoveryRow): HrvStatusRow {
  f.hrvNights.push(rec.inputs.hrv);
  const row = hrvStatus(f.hrvNights.slice(-67));
  f.hrvStatusHist.push({ status: row.status, direction: row.status ? row.direction : null });
  return row;
}

// ── Training: Training Effect, Recovery Time, Training Readiness and Status (Garmin-style, version 19) ──

export function scoreTraining(
  data: Data,
  f: Fold,
  d: Day,
  rec: RecoveryRow,
  sleep: SleepRow,
  load: CardioLoadRow,
  stressRow: StressRow,
  stressMinutes: (number | null)[],
  hrv: HrvStatusRow,
  opts: PipelineOptions,
): TrainingRow {
  const { day, start, end, main, s1, dm } = d;
  if (dm?.vo2maxRun != null || dm?.vo2maxDaily != null) f.vo2Days.push({ day, run: dm.vo2maxRun ?? null, daily: dm.vo2maxDaily ?? null });
  // Activity class: the higher of the class from VO2max (Jackson's model on age, BMI and sex) and from the last 4 weeks'
  // training hours. BMI from the latest weight and the profile's height, else 25 (guess: no weight is known).
  if (dm?.weightKg != null) f.lastWeight = dm.weightKg;
  const h = opts.profile.heightCm;
  const bmi = f.lastWeight != null && h ? f.lastWeight / (h / 100) ** 2 : 25;
  let trainingMin = 0;
  for (let k = 0; k < 28; k++) trainingMin += spanMinutes(data.exercisesByDay.get(addDays(day, -k)) ?? []);
  const exs = new Map((data.exercisesByDay.get(day) ?? []).map((e) => [e.id, e]));
  const lastVo2 = f.vo2Days.at(-1);
  const vo2ForClass = d.cache.activities.find((a) => a.vo2max != null)?.vo2max ?? lastVo2?.run ?? lastVo2?.daily ?? null;
  const ac = round(activityClass(vo2ForClass ?? 35, d.age.years, bmi, opts.profile.sex === "male", trainingMin / 60 / 4), 2);
  const sessions: TrainingSession[] = [];
  for (const a of d.cache.activities) {
    const e = exs.get(a.id);
    if (!e || a.epocPeak == null) continue;
    const te = aerobicTE(a.epocPeak, ac);
    sessions.push({
      id: a.id,
      te,
      label: teLabel(te),
      benefit: primaryBenefit(te, a.maxHrSeconds ?? { below80: 0, from80: 0, above90: 0 }),
      epoc: a.epocPeak,
      recoveryHours: round(sessionRecoveryHours(te), 1),
      end: e.endTs,
    });
  }
  sessions.sort((x, y) => x.end - y.end || (x.id < y.id ? -1 : 1));

  // Recovery Time, minute by minute from midnight (carried on from yesterday's end): sessions add at their end, and
  // duplicates (two scored recordings overlapping by at least half the shorter one) add once, the longest rest any of
  // them asks for; it counts down faster asleep after a good night, slower in a stressed hour or after a poor night.
  const scored = sessions
    .map((s) => {
      const e = exs.get(s.id)!;
      return { startTs: e.startTs, endTs: e.endTs, hours: s.recoveryHours };
    })
    .sort((a, b) => a.startTs - b.startTs || b.endTs - a.endTs);
  const rests: { startTs: number; end: number; hours: number }[] = [];
  for (const s of scored) {
    const match = rests.find((g) => {
      const shorter = Math.min(s.endTs - s.startTs, g.end - g.startTs);
      return shorter > 0 && Math.min(s.endTs, g.end) - Math.max(s.startTs, g.startTs) >= 0.5 * shorter;
    });
    if (match) {
      match.startTs = Math.min(match.startTs, s.startTs);
      match.end = Math.max(match.end, s.endTs);
      match.hours = Math.max(match.hours, s.hours);
    } else {
      rests.push({ startTs: s.startTs, end: s.endTs, hours: s.hours });
    }
  }
  rests.sort((a, b) => a.end - b.end);
  const carried = f.recoveryTime?.day === addDays(day, -1) ? f.recoveryTime.hours : 0;
  f.recoveryTime = null;
  const full = day < data.last;
  const until = full ? end : s1.lastHrTs != null ? Math.min(end, s1.lastHrTs + 60) : end;
  const n = Math.max(0, Math.round((until - start) / 60));
  const asleepIn = (ts: number) => {
    if (main && ts >= main.start && ts < main.end) return "main" as const;
    const tonight = data.mainOf.get(addDays(day, 1));
    if (tonight && ts >= tonight.startTs && ts < tonight.endTs) return "tonight" as const;
    return d.naps.some((x) => ts >= x.start && ts < x.end) ? ("nap" as const) : null;
  };
  const hourStress = (m: number) => {
    const xs = stressMinutes.slice(Math.floor(m / 60) * 60, Math.floor(m / 60) * 60 + 60).filter((v): v is number => v != null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const stressByHour = new Map<number, number | null>();
  let left = carried;
  let atWake = main && main.end <= start ? carried : null;
  let ri = 0;
  for (let m = 0; m < n; m++) {
    const ts = start + m * 60;
    if (atWake === null && main && ts >= main.end) atWake = left;
    while (ri < rests.length && rests[ri].end <= ts) {
      left = addRecovery(left, rests[ri].hours, load.ratio);
      ri++;
    }
    const where = asleepIn(ts);
    const hour = Math.floor(m / 60);
    if (!stressByHour.has(hour)) stressByHour.set(hour, hourStress(m));
    const rate = countdownRate({
      asleep: where !== null,
      nightPerformance: where === "tonight" || where === "nap" ? null : sleep.performance,
      stress: where ? null : stressByHour.get(hour)!,
    });
    left = Math.max(0, left - rate / 60);
  }
  for (; ri < rests.length; ri++) left = addRecovery(left, rests[ri].hours, load.ratio);
  if (full) f.recoveryTime = { day, hours: left };
  const rt = { atWake: round(atWake ?? left, 1), now: round(left, 1), until };

  // Training Readiness at wake (yesterday's load ratio, the recovery time left at wake) and now.
  f.sleepPerfHist.push(sleep.performance);
  const hoursAwake = main && f.lastWake != null ? (main.start - f.lastWake) / 3600 : null;
  if (main) f.lastWake = main.end;
  const base: Omit<TrainingReadinessInput, "recoveryHours" | "loadRatio"> = {
    sleep: sleep.performance,
    hrvStatus: hrv.status ? { status: hrv.status, direction: hrv.direction } : null,
    sleepHistory: f.sleepPerfHist.slice(-3),
    stressHistory: f.stressHist.slice(-3),
    hoursAwake,
  };
  const now = trainingReadiness({ ...base, recoveryHours: rt.now, loadRatio: load.ratio });
  const wake = main ? trainingReadiness({ ...base, recoveryHours: rt.atWake, loadRatio: f.prevLoadRatio }) : null;
  f.stressHist.push(stressRow.average);

  // Training Status from the VO2max trend, the load and HRV Status.
  f.acuteHist.push(load.atl);
  const since = (k: number) => addDays(day, -k);
  const vo2 = f.vo2Days.filter((v) => v.day > since(trainingStatusConfig.vo2Days)).map((v) => ({ daysAgo: daysApart(v.day, day), value: (v.run ?? v.daily)! }));
  const status = trainingStatus({
    vo2,
    loadRatio: load.ratio,
    acute: load.atl,
    acuteWeekAgo: f.acuteHist.length > 7 ? f.acuteHist[f.acuteHist.length - 8] : null,
    acuteHistory: f.acuteHist.slice(-trainingStatusConfig.medianDays),
    hrv: f.hrvStatusHist.slice(-trainingStatusConfig.strainedHrvDays),
    hasRecentVo2: f.vo2Days.some((v) => v.day > since(30)),
  });

  return {
    activityClass: ac,
    sessions,
    recoveryTime: rt,
    readiness: now ? { reason: null, ...now, atWake: wake } : { reason: s1.hrCount === 0 && !main ? "band_not_worn" : "calibrating" },
    status: status ? { reason: null, ...status } : { reason: load.ratio == null ? "calibrating" : "no_data" },
  };
}

/** Whole days from a to b (yyyy-MM-dd). */
const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

// ── Health Monitor (nightly rows, oldest first) ──────────────────────────────

export function scoreHealthMonitor(f: Fold, d: Day, inputs: Inputs, rec: RecoveryRow): HealthMonitorRow {
  const { hrv, rhr, resp, skinTempDev } = rec.inputs;
  const spo2 = d.dm?.spo2Pct ?? null;
  f.monitorRows.push({ day: d.day, rhr, hrv, resp, spo2, skinTempDev });
  const hasVitals = rhr != null || hrv != null || resp != null || d.dm?.spo2Pct != null || skinTempDev != null;
  const yesterday = addDays(d.day, -1);
  const bp = d.bpLatest
    ? {
        systolic: d.bpLatest.systolicMmhg,
        diastolic: d.bpLatest.diastolicMmhg,
        category: classifyBloodPressure(d.bpLatest.systolicMmhg, d.bpLatest.diastolicMmhg),
        readingId: d.bpLatest.id,
        ts: d.bpLatest.ts,
      }
    : null;
  return !hasVitals
    ? { reason: d.mainSession ? "no_data" : "band_not_worn", bloodPressure: bp }
    : {
        reason: null,
        stale: rec.stale,
        bloodPressure: bp,
        ...healthMonitor(f.monitorRows, {
          alcohol: inputs.tagOn(yesterday, "alcohol"),
          sauna: inputs.tagOn(yesterday, "sauna"),
          travelPhaseJump: inputs.tagOn(yesterday, "travel"),
          alreadyUnwell: inputs.tagOn(yesterday, "illness"),
        }),
      };
}

// ── Fitness Age and Pulse's own VO2max estimate ─────────────────────────────

/** Minutes with heart rate a day needs before its zone minutes and steps count as the whole day's (12 h). */
export const HEALTHSPAN_MIN_HR_MINUTES = 720;

/**
 * Fitness Age and Pulse's own VO2max estimate from the last 7 days (fitnessLevel.ts, after noop's FitnessAgeEngine). Its
 * activity index takes real minutes: those of stage 1's bouts from 40 % of the reserve, and the share at 80 % and above.
 */
export function scoreFitnessAge(f: Fold, d: Day, opts: PipelineOptions): FitnessEstimate | null {
  const { s1 } = d;
  const covered = d.worn && s1.hrMinutesAm + s1.hrMinutesPm >= HEALTHSPAN_MIN_HR_MINUTES;
  const bouts = covered ? s1.boutZoneSeconds : undefined;
  const three = bouts?.length === 3;
  f.fitnessDays.push({
    restingHr: d.rhr,
    zone13Min: bouts ? (three ? bouts[0] + bouts[1] : bouts[0]) / 60 : null,
    zone45Min: bouts ? (three ? bouts[2]! : bouts[1]) / 60 : null,
  });
  if (f.fitnessDays.length > 7) f.fitnessDays.shift();
  return fitnessEstimateOf(f.fitnessDays, {
    age: d.age.years,
    sex: opts.profile.sex,
    maxHr: maxHrOn(opts.profile, d.day),
    waistCm: opts.profile.waistCm ?? null,
  });
}

// ── Fitness level: latest run VO2max in 90 days, else the latest daily value ──

export function scoreFitness(f: Fold, d: Day, opts: PipelineOptions): FitnessRow {
  const age = d.age.years;
  const cutoff = addDays(d.day, -89);
  const run = f.vo2Days.findLast((v) => v.run != null && v.day >= cutoff);
  const daily = f.vo2Days.findLast((v) => v.daily != null);
  const pick = run
    ? { v: run.run!, source: "run" as const, sourceDay: run.day }
    : daily
      ? { v: daily.daily!, source: "daily" as const, sourceDay: daily.day }
      : null;
  if (!pick) return { reason: "no_data" };
  return { reason: null, vo2max: pick.v, source: pick.source, sourceDay: pick.sourceDay, age, ...fitnessLevel(pick.v, age, opts.profile.sex) };
}

// ── Journal outcomes and the reports' day rows ───────────────────────────────

export function recordOutcomes(f: Fold, d: Day, rec: RecoveryRow, sleep: SleepRow, load: CardioLoadRow) {
  const { day, main, s1 } = d;
  f.outcomes.push({ day, recovery: rec.value, hrvZ: rec.hrvZ, sleepPerf: sleep.performance });
  f.reportRows.push({
    day,
    recovery: rec.value,
    // Daily Strain on the Pulse engine, a percent.
    strain: s1.engine?.strain?.value ?? null,
    sleepPerf: sleep.performance,
    sleepHours: main ? (main.asleepMin + d.naps.reduce((a, n) => a + n.asleepMin, 0)) / 60 : null,
    hrv: rec.inputs.hrv,
    rhr: d.rhr,
    acwr: load.ratio,
    loadStatus: load.status,
    sleepConsistency: sleep.consistency,
  });
}

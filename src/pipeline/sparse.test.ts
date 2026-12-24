// The pipeline on the kind of data Health Connect often gives (mobile additions): heart rate without Fitbit's resting
// HR or any sleep session, one resting-HR reading in 50 days, a few short-HR days, and an unfit, heavier person
// (27 years, 173 cm, 89.8 kg at 27 % fat, resting HR 78, max HR 189 by Tanaka).
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type HrSample, type Metrics, type Profile, type StepsMinute } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { getHealthspan } from "@/queries/health";
import type { QueryCtx } from "@/queries/ctx";
import { runPipeline, type HealthspanRow, type Stage1Day, type TrainingLoadRow } from "@/pipeline";
import { wornDay } from "./engine";

const TZ = "UTC";
const TODAY = "2026-10-07";
const DAYS = 50;
const FIRST = addDays(TODAY, 1 - DAYS);
const PROFILE: Profile = { birthDate: "1999-06-01", sex: "male", maxHr: null, heightCm: 173, timeZone: TZ };
const dayAt = (i: number) => addDays(FIRST, i);
/** The only resting-HR reading: Fitbit's daily value on day 5. */
const RHR_DAY = 5;
/** HR from 08:00 to 14:00 only (6 h): too little for the day's zone and strength minutes in Pulse Age. */
const SHORT_DAY = 20;
/** Ten HR samples: too few for an Effort. */
const SCRAP_DAY = 21;
/** A swim from 12:00 to 13:00 with the band off, on a day worn otherwise. */
const SWIM_DAY = 10;

/** A day's minute HR: 78 bpm asleep to 07:00 (no session written), 92 awake, a 30-minute walk at 128 bpm at 18:00. */
const bpmAt = (m: number) => (m < 420 ? 78 : m >= 1080 && m < 1110 ? 128 : 92);
/** Steps: 110 a minute on the walk, 30 every 20th awake minute. */
const stepsAt = (m: number) => (m >= 1080 && m < 1110 ? 110 : m >= 420 && m % 20 === 0 ? 30 : 0);

async function build() {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  const metrics: Metrics[] = [];
  for (let i = 0; i < DAYS; i++) {
    const day = dayAt(i);
    const start = localMidnight(day, TZ);
    const hr: HrSample[] = [];
    const steps: StepsMinute[] = [];
    for (let m = 0; m < 1440; m++) {
      const inShort = m >= 480 && m < 840;
      if (i === SWIM_DAY && m >= 720 && m < 780) continue;
      if (i === SCRAP_DAY ? m >= 600 && m < 610 : i !== SHORT_DAY || inShort) hr.push({ ts: start + m * 60, bpm: bpmAt(m) });
      if (stepsAt(m)) steps.push({ ts: start + m * 60, v: stepsAt(m) });
    }
    await store.putHr(hr);
    await store.putSteps(steps);
    metrics.push({
      ...emptyMetrics(day),
      steps: steps.reduce((a, s) => a + s.v, 0),
      rhrBpm: i === RHR_DAY ? 78 : null,
      ...(i === 2 && { weightKg: 89.8, bodyFatPct: 27 }),
    });
  }
  await store.upsertMetrics(metrics);
  const noon = localMidnight(dayAt(SWIM_DAY), TZ) + 12 * 3600;
  await store.upsertExercises([{ id: "swim", day: dayAt(SWIM_DAY), startTs: noon, endTs: noon + 3600, type: "SWIMMING_POOL", name: null, calories: null, distanceM: null }]);
  return store;
}

let store: MemoryStore;
const s1 = async (i: number) => (await store.getScores(dayAt(i)))!.strain as Stage1Day;
beforeAll(async () => {
  store = await build();
  await runPipeline(store, PROFILE, { today: TODAY });
}, 120_000);

describe("resting HR without Fitbit's daily value or a sleep session", () => {
  it("is estimated from the day's still HR before any reading, then the reading, then carried 30 days, then estimated", async () => {
    for (const i of [0, 4]) expect(await s1(i)).toMatchObject({ restingHr: 78, restingHrSource: "estimated" });
    expect(await s1(RHR_DAY)).toMatchObject({ restingHr: 78, restingHrSource: "daily" });
    for (const i of [6, SHORT_DAY, 35]) expect(await s1(i)).toMatchObject({ restingHr: 78, restingHrSource: "carried" });
    expect(await s1(36)).toMatchObject({ restingHr: 78, restingHrSource: "estimated" });
  });

  it("puts the zones on it: the 128 bpm walk (45 % of the reserve) is Zone 1, from 122.4 bpm, not Zone 2 on 60 bpm", async () => {
    const d = await s1(40);
    expect(d.maxHr).toBe(189);
    expect(d.zoneLower[0]).toBe(122.4);
    expect(d.zoneSeconds).toEqual([30 * 60, 0, 0, 0, 0]);
    // The walk is above the waking floor (92 bpm awake, 13 % of the reserve), so it earns some Strain.
    expect(d.effort).toBeGreaterThan(0);
  });

  it("an unchanged rerun redoes nothing", async () => {
    expect(await runPipeline(store, PROFILE, { today: TODAY })).toEqual({ days: DAYS, stage1Reran: 0 });
  });
});

describe("Pulse Age on sparse data", () => {
  it("scores daily steps and a logged strength session without assigning any cardio minutes to a day without HR", async () => {
    const bare = new MemoryStore();
    const sunday = "2026-10-04";
    const start = localMidnight(sunday, TZ) + 3600;
    await bare.upsertMetrics([{ ...emptyMetrics(sunday), steps: 6000, rhrBpm: 65, vo2maxRun: 40, bodyFatPct: 23 }]);
    await bare.putSteps([{ ts: start, v: 20 }]); // Enough for a Strain row, but no time in HR zones.
    await runPipeline(bare, PROFILE, { today: sunday });
    expect((await bare.getScores(sunday))!.healthspan).toMatchObject({ reason: "calibrating" });

    await bare.upsertExercises([{ id: "strength", day: sunday, startTs: start, endTs: start + 1800, type: "STRENGTH_TRAINING", name: null, calories: null, distanceM: null }]);
    await runPipeline(bare, PROFILE, { today: sunday });
    const hs = (await bare.getScores(sunday))!.healthspan as HealthspanRow;
    if (hs.reason !== null) throw new Error(hs.reason);
    expect(hs.termsUsed).toBe(5);
    expect(hs.contributions.map((c) => c.key)).toEqual(["steps", "strength", "restingHr", "vo2max", "leanMass"]);
    expect(hs.contributions[0].value).toBe(6000);
  });

  it("puts the walk (68 % of max HR) in zone 2 on the engine's zones, every full day", async () => {
    expect((await s1(40)).engine?.strain?.zoneS?.[2]).toBe(30 * 60);
    expect((await s1(SHORT_DAY)).hrMinutesAm + (await s1(SHORT_DAY)).hrMinutesPm).toBe(360);
  });

  it("has no sleep consistency without recorded sleep (it read a perfectly regular 100 from heart rate alone)", async () => {
    for (const i of [10, 40]) expect(((await store.getScores(dayAt(i)))!.sleep as { sri: number | null }).sri).toBeNull();
  });

  it("shows no Pulse Age with fewer than five measured factors", async () => {
    // Only steps and the two zone bands. There are no sleep or strength sessions, and the resting HR and body-fat
    // readings are outside the 28 days. The local VO2 estimate supplies no additional measurement.
    const hs = (await store.getScores(TODAY))!.healthspan as HealthspanRow;
    expect(hs).toMatchObject({ reason: "calibrating" });
    const ctx: QueryCtx = { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: localMidnight(TODAY, TZ) + 20 * 3600, sync: { lastSyncTs: null, firstDay: FIRST, lastError: null } };
    expect((await getHealthspan(TODAY, ctx)).result.value).toBeNull();
  });
});

describe("a new user's first Pulse Age, from the band alone", () => {
  // Monday 2026-09-07 is the first day. Nights, heart rate, steps and resting HR; no VO2 max, no scale, no strength work.
  const START = "2026-09-07";
  /** The band is off all of these days, one of them a Sunday: no heart rate, no night, no steps. */
  const OFF = [3, 6];

  it("moves its checklist every day, past Sundays too, and arrives on the fourteenth worn day", async () => {
    const store = new MemoryStore();
    const seen: { worn: number; known: string[]; pulseAge: number | null; left: number | undefined }[] = [];
    for (let i = 0; i < 18; i++) {
      const day = addDays(START, i);
      const midnight = localMidnight(day, TZ);
      if (OFF.includes(i)) await store.upsertMetrics([emptyMetrics(day)]);
      else {
        const [startTs, endTs] = [midnight, midnight + 7 * 3600];
        await store.upsertSessions(
          [{ id: `s-${day}`, day, startTs, endTs, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 420, awakeMin: 0, deepMin: 90, lightMin: 210, remMin: 120 }],
          [
            { sessionId: `s-${day}`, startTs, endTs: startTs + 90 * 60, stage: "deep" },
            { sessionId: `s-${day}`, startTs: startTs + 90 * 60, endTs: startTs + 210 * 60, stage: "rem" },
            { sessionId: `s-${day}`, startTs: startTs + 210 * 60, endTs, stage: "light" },
          ],
        );
        await store.putHr(Array.from({ length: 1440 }, (_, m) => ({ ts: midnight + m * 60, bpm: bpmAt(m) })));
        await store.putSteps(Array.from({ length: 1440 }, (_, m) => ({ ts: midnight + m * 60, v: stepsAt(m) })).filter((s) => s.v));
        await store.upsertMetrics([{ ...emptyMetrics(day), steps: 6000, rhrBpm: 70 }]);
      }
      await runPipeline(store, PROFILE, { today: day });
      const vm = await getHealthspan(day, { store, profile: PROFILE, timeZone: TZ, today: day, now: midnight + 23 * 3600, sync: { lastSyncTs: null, firstDay: START, lastError: null } });
      seen.push({ worn: vm.wornDays, known: vm.known, pulseAge: vm.result.value?.pulseAge ?? null, left: vm.result.nightsLeft });
    }
    // Worn days: every day but the two off, up to the 14 a Pulse Age needs.
    const worn = Array.from({ length: 18 }, (_, i) => Math.min(14, i + 1 - OFF.filter((o) => o <= i).length));
    expect(seen.map((s) => s.worn)).toEqual(worn);
    // Sleep consistency needs a night before; cardio needs the fourteen worn days.
    expect(seen.map((s) => s.known.length)).toEqual(worn.map((w, i) => (i === 0 ? 3 : w < 14 ? 4 : 5)));
    expect(seen[15].known).toEqual(["sleepHours", "sri", "steps", "cardio", "restingHr"]);
    // The first one comes on day 16, a Tuesday, and the days after show their own until Sunday.
    expect(seen.map((s) => s.pulseAge !== null)).toEqual(worn.map((w) => w === 14));
    expect(seen.slice(0, 15).map((s) => s.left)).toEqual(worn.slice(0, 15).map((w) => 14 - w));
  });
});

describe("Pace of Aging after months without a Pulse Age", () => {
  it("counts the weeks since on the calendar, so old weeks aren't compared", async () => {
    // Ten weeks with five factors, none of them from heart rate, then 26 weeks with nothing, then ten weeks more.
    const store = new MemoryStore();
    const first = "2026-01-05"; // a Monday
    const on = Array.from({ length: 46 * 7 }, (_, i) => i).filter((i) => i < 10 * 7 || i >= 36 * 7);
    await store.upsertMetrics(on.map((i) => ({ ...emptyMetrics(addDays(first, i)), steps: 7000, rhrBpm: 65, vo2maxRun: i < 10 * 7 ? 35 : 45, bodyFatPct: 23 })));
    await store.putSteps(on.map((i) => ({ ts: localMidnight(addDays(first, i), TZ) + 3600, v: 20 })));
    await store.upsertExercises(
      on.map((i) => {
        const startTs = localMidnight(addDays(first, i), TZ) + 9 * 3600;
        return { id: `w-${i}`, day: addDays(first, i), startTs, endTs: startTs + 1800, type: "STRENGTH_TRAINING", name: null, calories: null, distanceM: null };
      }),
    );
    const last = addDays(first, 46 * 7 - 1);
    await runPipeline(store, PROFILE, { today: last });
    const weeks = (await store.scoresIn({ from: first, to: last })).filter((r) => new Date(`${r.day}T00:00:00Z`).getUTCDay() === 0).map((r) => r.healthspan as HealthspanRow | null);
    const back = weeks.slice(36);
    expect(back.map((h) => h?.reason)).toEqual(Array(10).fill(null));
    const pace = back.map((h) => (h?.reason === null ? h.paceOfAging : undefined));
    expect(pace.slice(0, 7)).toEqual(Array(7).fill(null));
    // The fitter VO2 max would read far under 1.0x beside the ten old weeks.
    for (const p of pace.slice(7)) expect(p).toBeCloseTo(1, 1);
  });
});

describe("Training load on sparse data", () => {
  it("a day with a scrap of heart rate has no known load; a covered day without a workout is a rest day", async () => {
    const load = async (i: number) => ((await store.getScores(dayAt(i)))!.training_load as TrainingLoadRow).cardio.load;
    expect((await s1(SCRAP_DAY)).hrCount).toBe(10);
    expect(await load(SCRAP_DAY)).toBeNull();
    expect((await s1(SHORT_DAY)).hrHours).toBeLessThan(12);
    expect(await load(SHORT_DAY)).toBeNull();
    expect(await load(SCRAP_DAY + 1)).toBe(0);
  });

  it("a workout without heart rate and a day that isn't over have no known load, however long the band was on", async () => {
    const load = async (i: number) => ((await store.getScores(dayAt(i)))!.training_load as TrainingLoadRow).cardio.load;
    for (const i of [SWIM_DAY, DAYS - 1]) {
      expect(wornDay(await s1(i)), String(i)).toBe(true);
      expect(await load(i), String(i)).toBeNull();
    }
    expect(await load(DAYS - 2)).toBe(0);
  });

  it("counts a day as worn from 12 hours with heart rate", () => {
    const day = (hrHours?: number) => wornDay({ hrHours } as Stage1Day);
    expect([day(12), day(11), day()]).toEqual([true, false, false]);
  });
});

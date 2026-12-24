// Stress reads sitting-still minutes only (docs/adr/0007), on synthetic days: a night, desk hours at 70–74 bpm, a walk
// nobody recorded, one tense hour at the desk, and a workout with its cool-down. The screens' side of it too: a day that
// is not over is read against the same weekday by the same time.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type HrSample, type Profile, type StepsMinute } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import type { QueryCtx } from "@/queries/ctx";
import { getHealthHub, getStress } from "@/queries/health";

const TZ = "UTC";
const TODAY = "2026-10-07";
const DAYS = 14;
const dayAt = (i: number) => addDays(TODAY, i - DAYS + 1);
const PROFILE: Profile = { birthDate: "1990-06-01", sex: "male", maxHr: 184, heightCm: 178, timeZone: TZ };
const WALK = [720, 760];
const TENSE = [900, 960];
const RUN = [1080, 1125];
/** The band is off from 09:00 to 13:00 on this day. */
const OFF_DAY = 12;
/** The band goes on at 22:12 on this day: 48 waking minutes before the night. */
const LATE_DAY = 10;
/** No readings in the six minutes before the run on this day. */
const GAP_DAY = 9;
const inside = (m: number, [a, b]: number[]) => m >= a && m < b;
const bpmAt = (m: number) =>
  m < 420 || m >= 1380 ? 54 : inside(m, WALK) ? 100 : inside(m, TENSE) ? 90 : inside(m, RUN) ? 150 : inside(m, [1125, 1155]) ? 100 - (m - 1125) / 2 : 70 + (m % 5);

/** The days scored, today's recorded up to minute `until`. */
async function build(until = 1440) {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  for (let i = 0; i < DAYS; i++) {
    const day = dayAt(i);
    const t0 = localMidnight(day, TZ);
    const hr: HrSample[] = [];
    const steps: StepsMinute[] = [];
    for (let m = 0; m < 1440; m++) {
      if ((i === OFF_DAY && inside(m, [540, 780])) || (i === LATE_DAY && m < 1332) || (i === GAP_DAY && inside(m, [RUN[0] - 6, RUN[0]])) || (i === DAYS - 1 && m >= until)) continue;
      hr.push({ ts: t0 + m * 60, bpm: bpmAt(m) });
      if (inside(m, WALK)) steps.push({ ts: t0 + m * 60, v: 105 });
    }
    await store.putHr(hr);
    await store.putSteps(steps);
    await store.upsertMetrics([{ ...emptyMetrics(day), rhrBpm: 54 }]);
    const s = { id: `n${i}`, day, startTs: t0 - 3600, endTs: t0 + 7 * 3600, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 480, awakeMin: 0, deepMin: 90, lightMin: 290, remMin: 100 };
    await store.upsertSessions([s as never], [{ sessionId: s.id, startTs: s.startTs, endTs: s.endTs, stage: "light" } as never]);
    await store.upsertExercises([{ id: `x${i}`, day, startTs: t0 + RUN[0] * 60, endTs: t0 + RUN[1] * 60, type: "RUNNING", name: null, calories: null, distanceM: null }]);
  }
  await runPipeline(store, PROFILE, { today: TODAY });
  return store;
}

let store: MemoryStore;
beforeAll(async () => void (store = await build()), 60_000);

const row = async (i: number) => (await store.getScores(dayAt(i)))!;
const ctxOf = (s: MemoryStore, minute: number): QueryCtx => {
  const now = localMidnight(TODAY, TZ) + minute * 60;
  return { store: s, profile: PROFILE, timeZone: TZ, today: TODAY, now, sync: { lastSyncTs: now, firstDay: dayAt(0), lastError: null } };
};
const D = 11;

describe("Stress on still minutes", () => {
  it("shows none on a walk, in a workout or in its cool-down, and scores the tense hour high", async () => {
    const xs = (await store.getSeries(dayAt(D), "stress"))!;
    const part = (a: number, b: number) => xs.slice(a, b);
    for (const v of [...part(WALK[0], WALK[1] - 4), ...part(RUN[0], RUN[1] + 30)]) expect(v).toBeNull();
    for (const v of part(TENSE[0], TENSE[1])) expect(v).toBeGreaterThanOrEqual(60);
    for (const v of part(480, 700)) expect(v).toBeLessThan(60);
  });

  it("a slot without a reading before a workout takes no heart rate from it", async () => {
    const xs = (await store.getSeries(dayAt(GAP_DAY), "stress"))!;
    expect(xs.slice(RUN[0] - 6, RUN[0])).toEqual(Array(6).fill(null));
    expect((await row(GAP_DAY)).stress!.highMin).toBe(60);
  });

  it("the day's numbers are its waking ones", async () => {
    const st = (await row(D)).stress!;
    const xs = (await store.getSeries(dayAt(D), "stress"))!;
    const waking = xs.slice(420, 1380).filter((v): v is number => v != null);
    expect(st.average).toBeCloseTo(waking.reduce((a, b) => a + b, 0) / waking.length, 0);
    expect(st.lowMin + st.mediumMin + st.highMin).toBe(waking.length);
    expect(st.highMin).toBe(60);
    expect(st.longestHigh).toMatchObject({ minutes: 60 });
    expect(st.hours!.map((h) => h[2]).findIndex((h) => h > 0)).toBe(15);
  });

  it("Energy Bank still pays for the walk, as activity", async () => {
    const eb = (await row(D)).energy_bank!;
    if (eb.reason !== null) throw new Error(eb.reason);
    const t0 = localMidnight(dayAt(D), TZ);
    const xs = (await store.getSeries(dayAt(D), "energy_bank"))!;
    expect(xs[WALK[0]]! - xs[WALK[1]]!).toBeGreaterThan(1);
    expect(eb.topDrains.find((x) => x.start < t0 + WALK[1] * 60 && x.end > t0 + WALK[0] * 60)?.kind).toBe("activity");
    expect(eb.provisional).toBe(false);
  });

  it("four waking hours without the band make the day's Energy Bank an estimate: they drain it, and are not listed as activity", async () => {
    const eb = (await row(OFF_DAY)).energy_bank!;
    expect(eb).toMatchObject({ reason: null, provisional: true });
    if (eb.reason !== null) throw new Error(eb.reason);
    const t0 = localMidnight(dayAt(OFF_DAY), TZ);
    const xs = (await store.getSeries(dayAt(OFF_DAY), "energy_bank"))!;
    expect(xs[540]! - xs[779]!).toBeGreaterThan(5);
    expect(eb.topDrains.length).toBeGreaterThan(0);
    for (const x of eb.topDrains) expect(x.end <= t0 + 540 * 60 || x.start >= t0 + 780 * 60, `${x.label} ${x.start - t0}`).toBe(true);
  });

  it("under an hour of waking, still time gives no average, but keeps its minutes and the line", async () => {
    const st = (await row(LATE_DAY)).stress!;
    expect(st.average).toBeNull();
    expect(st.lowMin + st.mediumMin + st.highMin).toBe(48);
    const vm = await getStress(dayAt(LATE_DAY), ctxOf(store, 1439));
    expect(vm.chart.value).not.toBeNull();
    expect(vm.gauge.value).toBeNull();
    expect(vm.insight).toBeNull();
  });
});

describe("Stress on a day that is not over", () => {
  it.each([
    ["09:00, before the tense hour", 540, 0],
    ["15:30, halfway through it", 930, 30],
  ])("at %s, the high stress is the same weekday's by then, so no arrow", async (_, until, high) => {
    const ctx = ctxOf(await build(until), until);
    const hub = (await getHealthHub(ctx)).stress.value!;
    expect([hub.highMin, hub.typicalHighMin]).toEqual([high, high]);
    const levels = (await getStress(TODAY, ctx)).levels.value!;
    expect(levels.typicalDeltaMin).toBe(0);
    expect(levels.typical).toEqual({ lowMin: levels.lowMin, mediumMin: levels.mediumMin, highMin: levels.highMin });
  });

  it("a day scored before version 45 has no hours yet, so it is left out instead of read as 0", async () => {
    const s = await build(930);
    const old = (await s.getScores(addDays(TODAY, -7)))!;
    await s.putScores({ ...old, stress: { ...old.stress!, hours: undefined } });
    const ctx = ctxOf(s, 930);
    expect((await getHealthHub(ctx)).stress.value).toMatchObject({ highMin: 30, typicalHighMin: null });
    expect((await getStress(TODAY, ctx)).levels.value).toMatchObject({ typical: null, typicalDeltaMin: null });
  });

  it("on waking, the night's line and the latest reading show before there is an average", async () => {
    const ctx = ctxOf(await build(420), 420);
    expect((await getHealthHub(ctx)).stress).toMatchObject({ value: null, reason: "no_data" });
    const vm = await getStress(TODAY, ctx);
    expect(vm.gauge).toMatchObject({ value: { dayAverage: false }, provisional: true }); // 14 days of data, not 30
    expect(vm.chart.value!.points.filter((p) => p.v != null)).toHaveLength(210);
    expect(vm.insight).toBeNull();
  });

  it("half an hour after waking, the Health hub's card counts the minutes there are", async () => {
    const ctx = ctxOf(await build(450), 450);
    expect((await getHealthHub(ctx)).stress.value).toMatchObject({ highMin: 0 });
    expect((await getStress(TODAY, ctx)).insight).toBeNull();
  });
});

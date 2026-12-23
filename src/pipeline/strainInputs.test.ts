// Strain's inputs from history (version 15): the max HR learned from workout heart rate, and Day Strain's waking floor.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import type { Exercise, HrSample, Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { maxHrOn } from "@/core/engine/maxHr";
import { lastRun, pipelineOptions, runPipeline, type Stage1Day } from "./index";
import { LEARNED_MAX_HR_CHECKED_KEY, learnedMaxHrs, learnMaxHr } from "./maxHr";
import { wakingFloorFrom } from "./stage1";

const TZ = "UTC";
const TODAY = "2026-10-07";
/** 40 on TODAY: Tanaka's 208 − 0.7 × 40 = 180. */
const PROFILE: Profile = { birthDate: "1986-06-01", sex: "male", maxHr: null, heightCm: 180, timeZone: TZ };

/** A 20-minute workout on `day` at 1 Hz: 1,190 readings climbing to 10 under `peak`, then ten at `peak` (the top 0.8 %). */
async function workout(store: MemoryStore, day: string, peak: number, id = `w-${day}`) {
  const start = localMidnight(day, TZ) + 18 * 3600;
  const hr: HrSample[] = Array.from({ length: 1200 }, (_, i) => ({ ts: start + i, bpm: i < 1190 ? peak - 50 + Math.floor((i * 40) / 1190) : peak }));
  await store.putHr(hr);
  const e: Exercise = { id, day, startTs: start, endTs: start + 1199, type: "RUNNING", name: null, calories: null, distanceM: null };
  await store.upsertExercises([e]);
}

describe("learned max HR", () => {
  it("is the 99.5th percentile of workout heart rate when it beats Tanaka's 180", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 196);
    expect(await learnMaxHr(store, PROFILE, TODAY)).toEqual([{ day: "", bpm: 196 }]);
    const { profile } = await pipelineOptions(store, PROFILE, TODAY);
    expect(profile).toMatchObject({ maxHr: null, learnedMaxHr: [{ day: "", bpm: 196 }] });
    expect(maxHrOn(profile, TODAY)).toBe(196);
  });

  it("ignores heart rate outside workouts: a spike while not exercising never moves it", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 186);
    const night = localMidnight(TODAY, TZ) + 3 * 3600;
    await store.putHr(Array.from({ length: 900 }, (_, i) => ({ ts: night + i, bpm: 215 })));
    expect(await learnMaxHr(store, PROFILE, TODAY)).toEqual([{ day: "", bpm: 186 }]);
  });

  it("stays at Tanaka's while workouts never reach it", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 175);
    const learned = await learnMaxHr(store, PROFILE, TODAY);
    expect(maxHrOn({ ...PROFILE, learnedMaxHr: learned }, TODAY)).toBe(180);
  });

  it("checks weekly, rises only by 2 bpm or more, and never falls", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 196);
    const first = [{ day: "", bpm: 196 }];
    expect(await learnMaxHr(store, PROFILE, TODAY)).toEqual(first);
    // A harder workout two days later (the first one since deleted in Fitbit) isn't read until a week has passed.
    await store.deleteExercises([`w-${TODAY}`]);
    await workout(store, addDays(TODAY, 2), 199, "w2");
    expect(await learnMaxHr(store, PROFILE, addDays(TODAY, 2))).toEqual(first);
    const both = [...first, { day: addDays(TODAY, 7), bpm: 199 }];
    expect(await learnMaxHr(store, PROFILE, addDays(TODAY, 7))).toEqual(both);
    // One bpm more is too small a change to move the zones for.
    await workout(store, addDays(TODAY, 8), 200, "w3");
    await store.deleteExercises(["w2"]);
    expect(await learnMaxHr(store, PROFILE, addDays(TODAY, 14))).toEqual(both);
    // A year on, with no hard workout left in the window, it keeps the highest it learned.
    expect(await learnMaxHr(store, PROFILE, addDays(TODAY, 400))).toEqual(both);
    expect(await learnedMaxHrs(store)).toEqual(both);
    const latest = await store.dailyValues({ from: "latest", to: "latest" });
    expect(latest.find((v) => v.key === LEARNED_MAX_HR_CHECKED_KEY)).toBeDefined();
  });

  it("reads the one value kept before version 40 as the first", async () => {
    const store = new MemoryStore();
    await store.upsertDailyValues([{ day: "latest", key: "learned_max_hr", value: 191 }]);
    expect(await learnedMaxHrs(store)).toEqual([{ day: "", bpm: 191 }]);
    await workout(store, TODAY, 196);
    expect(await learnMaxHr(store, PROFILE, TODAY)).toEqual([{ day: "", bpm: 191 }, { day: TODAY, bpm: 196 }]);
  });

  it("scores the engine's zones, and a later rise never rescores an earlier day", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 196);
    await runPipeline(store, PROFILE, { today: TODAY });
    const before = (await store.getScores(TODAY))!;
    expect((before.strain as Stage1Day).engine!.strain!.maxHr).toBe(196);
    const later = addDays(TODAY, 7);
    await store.deleteExercises([`w-${TODAY}`]);
    await workout(store, later, 201);
    await runPipeline(store, PROFILE, { today: later });
    expect(((await store.getScores(later))!.strain as Stage1Day).engine!.strain!.maxHr).toBe(201);
    expect(((await store.getScores(TODAY))!.strain as Stage1Day).engine!.strain!.maxHr).toBe(196);
  });

  it("leaves the days before alone when only the learned one rises", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 196);
    await runPipeline(store, PROFILE, { today: TODAY });
    const before = (await store.getScores(TODAY))!;
    const later = addDays(TODAY, 7);
    await workout(store, later, 201);
    // The rise as the weekly check keeps it.
    await store.upsertDailyValues([{ day: "latest", key: `learned_max_hr:${later}`, value: 201 }]);
    await runPipeline(store, PROFILE, { today: later });
    expect(((await store.getScores(later))!.strain as Stage1Day).maxHr).toBe(201);
    expect(lastRun.stage1Days).not.toContain(TODAY);
    const after = (await store.getScores(TODAY))!;
    for (const k of ["strain", "activities", "strain_target", "training_load"] as const) expect(after[k], k).toEqual(before[k]);
  });

  it("counts even the first from its own day when an earlier check found none", async () => {
    const store = new MemoryStore();
    // Heart rate, but no workout yet.
    await workout(store, TODAY, 170);
    await store.deleteExercises([`w-${TODAY}`]);
    await runPipeline(store, PROFILE, { today: TODAY });
    const before = (await store.getScores(TODAY))!;
    const later = addDays(TODAY, 7);
    await workout(store, later, 196);
    await runPipeline(store, PROFILE, { today: later });
    expect(await learnedMaxHrs(store)).toEqual([{ day: later, bpm: 196 }]);
    expect(((await store.getScores(later))!.strain as Stage1Day).maxHr).toBe(196);
    expect(lastRun.stage1Days).not.toContain(TODAY);
    expect((await store.getScores(TODAY))!.strain).toEqual(before.strain);
  });

  it("waits with the first check until there is data, so a history that arrives later is still read at once", async () => {
    const store = new MemoryStore();
    await runPipeline(store, PROFILE, { today: TODAY });
    await workout(store, addDays(TODAY, -3), 196);
    await runPipeline(store, PROFILE, { today: TODAY });
    expect(await learnedMaxHrs(store)).toEqual([{ day: "", bpm: 196 }]);
  });

  it("is not used, nor stored, with the profile's own max HR", async () => {
    const store = new MemoryStore();
    await workout(store, TODAY, 196);
    const own = { ...PROFILE, maxHr: 185 };
    expect(await learnMaxHr(store, own, TODAY)).toEqual([]);
    expect(maxHrOn((await pipelineOptions(store, own, TODAY)).profile, TODAY)).toBe(185);
    expect(await store.dailyValues({ from: "latest", to: "latest" })).toEqual([]);
  });

  it("needs 600 workout readings", async () => {
    const store = new MemoryStore();
    const start = localMidnight(TODAY, TZ) + 18 * 3600;
    await store.putHr(Array.from({ length: 500 }, (_, i) => ({ ts: start + i, bpm: 198 })));
    await store.upsertExercises([{ id: "short", day: TODAY, startTs: start, endTs: start + 499, type: "RUNNING", name: null, calories: null, distanceM: null }]);
    expect(await learnMaxHr(store, PROFILE, TODAY)).toEqual([]);
  });
});

describe("a birthday", () => {
  it("moves max HR from that day on, and stage 1 redoes no day before it", async () => {
    // 39 until 2026-10-09 (208 − 27.3 = 181), 40 from the 10th (180).
    const profile = { ...PROFILE, birthDate: "1986-10-10" };
    const store = new MemoryStore();
    const dayHr = (day: string) => store.putHr(Array.from({ length: 1440 }, (_, m) => ({ ts: localMidnight(day, TZ) + m * 60, bpm: m < 420 ? 55 : 80 })));
    const maxHr = async (day: string) => (await store.getScores(day))!.strain!.engine!.strain!.maxHr;
    const eve = "2026-10-09";
    for (let k = 4; k >= 0; k--) await dayHr(addDays(eve, -k));
    await runPipeline(store, profile, { today: eve });
    expect(await maxHr(eve)).toBe(181);

    await dayHr("2026-10-10");
    await dayHr("2026-10-11");
    const r = await runPipeline(store, profile, { today: "2026-10-11" });
    expect(lastRun.stage1Days).toEqual(["2026-10-10", "2026-10-11"]);
    expect(r).toEqual({ days: 7, stage1Reran: 2 });
    expect([await maxHr(eve), await maxHr("2026-10-10"), await maxHr("2026-10-11")]).toEqual([181, 180, 180]);
  });
});

describe("a very long workout (issue #70)", () => {
  // 300,000 readings in one session (a workout left running for days at 1 Hz). Spreading them into one call's arguments
  // (push(...xs), Math.max(...xs)) overflowed the stack, "Maximum call stack size exceeded", and the history never scored.
  const N = 300_000;
  async function longWorkout(store: MemoryStore) {
    const day = addDays(TODAY, -4);
    const start = localMidnight(day, TZ) + 18 * 3600;
    await store.putHr(Array.from({ length: N }, (_, i) => ({ ts: start + i, bpm: 120 + (i % 77) })));
    await store.upsertExercises([{ id: "long", day, startTs: start, endTs: start + N - 1, type: "RUNNING", name: null, calories: null, distanceM: null }]);
  }

  it("learns max HR from it", async () => {
    const store = new MemoryStore();
    await longWorkout(store);
    expect(await learnMaxHr(store, PROFILE, TODAY)).toEqual([{ day: "", bpm: 196 }]);
  });

  it("scores the days it spans", async () => {
    const store = new MemoryStore();
    await longWorkout(store);
    await expect(runPipeline(store, PROFILE, { today: TODAY })).resolves.toBeDefined();
  });
});

describe("Day Strain's waking floor", () => {
  it("is the median of the days before, at 3 dp, missing days skipped", () => {
    expect(wakingFloorFrom([0.12, null, 0.15, undefined, 0.13])).toBe(0.13);
    expect(wakingFloorFrom([0.12, 0.13])).toBe(0.125);
    expect(wakingFloorFrom([0.12345])).toBe(0.123);
  });

  it("is capped at 40 % of the reserve, and null without any day", () => {
    expect(wakingFloorFrom([0.5, 0.6, 0.45])).toBe(0.4);
    expect(wakingFloorFrom([])).toBeNull();
    expect(wakingFloorFrom([null, undefined])).toBeNull();
  });
});

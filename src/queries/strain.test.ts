// What the pages say about a day's effort, over the demo seed: the Time in zones rows and the note under them, and the
// time of a workout two apps saved, which counts once on every page.
import { beforeAll, describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "@/core/algorithms/weeklyPlan";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Exercise, Profile } from "@/data/types";
import { addDays } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import { getActivities } from "./activities";
import { getActivity } from "./activity";
import { getChartSeries } from "./chart";
import { type DayRow, loadDays } from "./common";
import type { QueryCtx } from "./ctx";
import { getHeartRate } from "./health";
import { getHomeDashboard } from "./homeExtras";
import { dayZoneNote, getStrain, zoneRows } from "./strain";
import { getTrendView } from "./trendView";
import { getWeeklyPlan } from "./weeklyPlan";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const NOW = Date.parse("2026-10-02T14:00:00+05:30") / 1000;
const DAYS = 35;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };

/** The demo, scored; with `copy`, as a second app would have saved it too. */
async function demo(copy?: (e: Exercise) => Exercise | null): Promise<QueryCtx> {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW, days: DAYS });
  if (copy) await store.upsertExercises((await store.allExercises()).flatMap((e) => copy(e) ?? []));
  await runPipeline(store, PROFILE, { today: TODAY });
  return { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: { lastSyncTs: NOW, firstDay: addDays(TODAY, 1 - DAYS), lastError: null } };
}

let ctx: QueryCtx;
let lift: Exercise;
let row: DayRow;
beforeAll(async () => {
  ctx = await demo();
  lift = (await ctx.store.allExercises()).filter((e) => e.type === "STRENGTH_TRAINING").at(-1)!;
  row = (await loadDays(ctx, lift.day, lift.day)).get(lift.day)!;
});

describe("time in zones", () => {
  it("calls a day's time under the work line Outside zones, with no range, and a workout's Zone 0 as before", async () => {
    const day = (await getStrain(lift.day, ctx)).zones.value!;
    expect(day.map((z) => z.label)).toEqual(["Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5", "Outside zones"]);
    expect(day.at(-1)).toMatchObject({ zone: 0, max: null });
    expect(day.at(-1)!.seconds).toBe(Math.round(row.s1!.zoneBelowSeconds!));
    expect((await getHeartRate(lift.day, ctx)).zones.value).toEqual(day);

    const workout = (await getActivity(lift.id, ctx))!.zones.value!;
    expect(workout.at(-1)).toMatchObject({ zone: 0, label: "Zone 0", max: workout[0].min - 1 });
    // The workout's own zone time is part of the day's.
    for (const [i, z] of workout.slice(0, 5).entries()) expect(z.seconds, z.label).toBeLessThanOrEqual(day[i].seconds + 1);
  });

  it("has no such row on a day stored before its time was kept", () => {
    const { zoneBelowSeconds: _, ...s1 } = row.s1!;
    expect(zoneRows({ ...row, s1 }).value!.map((z) => z.zone)).toEqual([1, 2, 3, 4, 5]);
  });

  it("says from which pulse a minute outside workouts counts, on the day's pages only", async () => {
    const { line, maxHr } = row.s1!.engine!.strain!;
    const zones = `Zones on % of your max heart rate (${maxHr} bpm): zone 1 from 50%, zone 5 from 90%.`;
    const note = `${zones} Outside workouts, a minute counts from ${line} bpm: 25 above your usual sitting pulse.`;
    expect((await getStrain(lift.day, ctx)).zoneNote).toBe(note);
    expect((await getHeartRate(lift.day, ctx)).zoneNote).toBe(note);
    expect((await getActivity(lift.id, ctx))!.zoneNote).toBe(zones);
  });

  it("says so in other words when that is where zone 1 starts, for own zones, and not before the day is rescored", () => {
    const withStrain = (over: object): DayRow => ({ ...row, s1: { ...row.s1!, engine: { ...row.s1!.engine!, strain: { ...row.s1!.engine!.strain!, ...over } } } });
    const zone1 = row.s1!.zoneLower[0];
    expect(dayZoneNote(withStrain({ line: zone1 }), ctx)).toMatch(new RegExp(`Outside workouts, a minute counts from ${zone1} bpm, where zone 1 starts\\.$`));
    expect(dayZoneNote(withStrain({ zones: [100, 120, 140, 155, 170], line: 112 }), ctx)).toBe(
      "Your own zones, set in Settings › Profile. Outside workouts, a minute counts from 112 bpm: 25 above your usual sitting pulse.",
    );
    expect(dayZoneNote(withStrain({ line: undefined }), ctx)).not.toContain("Outside workouts");
    expect(dayZoneNote(undefined, ctx)).not.toContain("Outside workouts");
  });
});

describe("the summary's arrows", () => {
  it("wait until the day is over", async () => {
    for (const s of (await getStrain(TODAY, ctx)).summary) expect(s.direction, s.key).toBe("none");
    for (const s of (await getStrain(addDays(TODAY, -1), ctx)).summary) expect(s.direction, s.key).not.toBe("none");
  });
});

describe("a workout two apps saved", () => {
  it("keeps both cards and counts its minutes once on every page", async () => {
    // The other app started each one 5 minutes late, and stopped with it.
    const twice = await demo((e) => ({ ...e, id: `${e.id}-copy`, startTs: e.startTs + 300 }));
    const pages = async (c: QueryCtx) => {
      const strain = await getStrain(lift.day, c);
      const trend = await getTrendView("strength", lift.day, "w", 0, c);
      return {
        strength: strain.summary.find((s) => s.key === "strength")!.metric.value,
        workouts: strain.workouts.points.map((p) => p.value),
        trend: trend.value,
        byType: trend.breakdown,
        home: (await getHomeDashboard(lift.day, c, ["strength"])).keyStats[0].metric.value,
        chart: (await getChartSeries("workouts", c)).values,
        activities: (await getActivities(30, c)).groups.map((g) => g.minutes),
        plan: (await getWeeklyPlan(TODAY, c, PLAN_DEFAULTS)).items.find((i) => i.key === "strength")!.value,
      };
    };
    const once = await pages(ctx);
    expect(once.strength).toBe((lift.endTs - lift.startTs) / 60);
    expect(await pages(twice)).toEqual(once);
    expect((await getStrain(lift.day, twice)).activities).toHaveLength(2 * (await getStrain(lift.day, ctx)).activities.length);
  });

  it("credits shared strength minutes to the recording that started first", async () => {
    const twice = await demo((e) => (e.id === lift.id ? { ...e, id: "other", type: "WEIGHTLIFTING", name: "Weights", startTs: e.startTs + 300, endTs: e.endTs + 600 } : null));
    const items = (await getTrendView("strength", lift.day, "w", 0, twice)).breakdown!.items;
    const alone = (await getTrendView("strength", lift.day, "w", 0, ctx)).breakdown!.items;
    // Only the 10 minutes the second one went on for are its own.
    expect(items).toHaveLength(alone.length + 1);
    expect(items.map((i) => i.value)).toEqual([...alone.map((i) => i.value), 10]);
  });
});

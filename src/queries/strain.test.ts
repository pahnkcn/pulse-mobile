// What the pages say about a day's effort, over the demo seed: the Time in zones rows and the note under them, and the
// time of a workout two apps saved, which counts once on every page.
import { beforeAll, describe, expect, it } from "vitest";
import { PLAN_DEFAULTS } from "@/core/algorithms/weeklyPlan";
import { unitsFor } from "@/core/engine/strain";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Exercise, Profile } from "@/data/types";
import { addDays } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import { getActivities } from "./activities";
import { getActivity, hrrWord } from "./activity";
import { getChartSeries } from "./chart";
import { type DayRow, loadDays, ok } from "./common";
import type { QueryCtx } from "./ctx";
import { getHeartRate } from "./health";
import { getHomeDashboard } from "./homeExtras";
import { coach, dayZoneNote, getStrain, wayTo, zoneRows } from "./strain";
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
    expect(dayZoneNote(withStrain({ line: zone1 }), 183)).toMatch(new RegExp(`Outside workouts, a minute counts from ${zone1} bpm, where zone 1 starts\\.$`));
    expect(dayZoneNote(withStrain({ zones: [100, 120, 140, 155, 170], line: 112 }), 183)).toBe(
      "Your own zones, set in Settings › Profile. Outside workouts, a minute counts from 112 bpm: 25 above your usual sitting pulse.",
    );
    expect(dayZoneNote(withStrain({ line: undefined }), 183)).not.toContain("Outside workouts");
    expect(dayZoneNote(undefined, 183)).not.toContain("Outside workouts");
  });
});

describe("the summary's arrows", () => {
  it("wait until the day is over", async () => {
    for (const s of (await getStrain(TODAY, ctx)).summary) expect(s.direction, s.key).toBe("none");
    for (const s of (await getStrain(addDays(TODAY, -1), ctx)).summary) expect(s.direction, s.key).not.toBe("none");
  });
});

describe("the Strain Coach's minutes", () => {
  /** The day at `from` percent after 4,000 steps, on a max HR of 184 (zone 2 from 111 bpm, zone 3 from 129). */
  const at = (from: number): DayRow => ({
    ...row,
    recovery: null,
    s1: { ...row.s1!, engine: { ...row.s1!.engine!, strain: { value: from, steps: 4000, units: unitsFor(from, 4000)!, maxHr: 184 } } },
  });

  it("follow the Strain curve: the easiest zone that gets there, none when even zone 3 takes over 90 minutes", () => {
    expect(wayTo(30, at(20))).toEqual({ minutes: 20, zone: 2 }); // 15.4, rounded up
    expect(wayTo(60, at(30))).toEqual({ minutes: 40, zone: 3 }); // 62 minutes in zone 2
    expect(wayTo(70, at(60))).toEqual({ minutes: 35, zone: 2 });
    expect(wayTo(90, at(80))).toEqual({ minutes: 65, zone: 3 }); // the same 10 points, the curve is flat up here
    expect(wayTo(100, at(80))).toBeNull();
    expect(wayTo(115, at(90))).toBeNull(); // out of reach by any workout
    expect(wayTo(30, at(29.9))).toEqual({ minutes: 5, zone: 2 });
    expect(wayTo(30, undefined)).toBeNull();
  });

  it("are in the line with their zone, or the line says to build up over the week", () => {
    expect(coach(ok(30), { low: 60, high: 85 }, at(30))).toBe("Your target today is 60 - 85%. You are at 30%, so a workout of about 40 minutes in zone 3 would put you in range.");
    expect(coach(ok(80), { low: 100, high: 120 }, at(80))).toBe(
      "Your target today is 100 - 120%. You are at 80%, and getting there would take a long or hard workout. Build up over the week instead.",
    );
  });
});

describe("a workout's heart-rate recovery", () => {
  const word = (after1: number | null, after2: number | null) => hrrWord({ after1, after2 });

  it("is judged after one minute, and after two only as typical or low", () => {
    expect([word(20, 22), word(19, 60), word(13, 60), word(12, 60)].map((w) => w.label)).toEqual(["Good", "Typical", "Typical", "Low"]);
    expect([word(null, 60), word(null, 22), word(null, 21)]).toEqual([{ tone: "neutral", label: "Typical" }, { tone: "neutral", label: "Typical" }, { tone: "warning", label: "Low" }]);
  });

  it("shows both falls when the workout ended in zone 4 or 5, and no card when it ended below", async () => {
    const seen = { shown: 0, below: 0 };
    for (const e of await ctx.store.allExercises()) {
      const day = (await loadDays(ctx, e.day, e.day)).get(e.day)!;
      const zone4 = day.s1!.zoneLower[3];
      const peak = Math.max(...(await ctx.store.readHr(e.endTs - 60, e.endTs + 1)).map((x) => x.bpm));
      const { hrr } = (await getActivity(e.id, ctx))!;
      if (peak < zone4) {
        expect(hrr, e.id).toMatchObject({ value: null, reason: "insufficient_hr_data" });
        seen.below++;
      } else if (hrr.value) {
        expect(hrr.value.after2, e.id).toBeTypeOf("number");
        seen.shown++;
      }
    }
    expect(seen.shown).toBeGreaterThan(3);
    expect(seen.below).toBeGreaterThan(3);
  });

  it("shows no card from a row stored before version 43, until it is rescored", async () => {
    const drop = { drop: 48, startHr: 170, endHr: 122, startTs: lift.startTs, endTs: lift.startTs + 120 };
    const scores = (await ctx.store.getScores(lift.day))!;
    const activities = scores.activities!.map((a) => (a.id === lift.id ? { ...a, engine: { ...a.engine!, hrr: drop as never } } : a));
    const store = Object.assign(Object.create(ctx.store) as typeof ctx.store, { scoresIn: async () => [{ ...scores, activities }] });
    expect((await getActivity(lift.id, { ...ctx, store }))!.hrr).toMatchObject({ value: null, reason: "insufficient_hr_data" });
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

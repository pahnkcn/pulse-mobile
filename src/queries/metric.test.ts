// The metric detail query on the demo seed, at 09:00 on its last day.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Profile } from "@/data/types";
import { runPipeline } from "@/pipeline";
import { addDays } from "@/lib/time";
import type { QueryCtx } from "./ctx";
import { getMetricDetail, isDetailKey, STEP_TARGET, WEEKLY_TARGET } from "./metric";
import { getStrain } from "./strain";
import { getTrends, TREND_METRICS } from "./trends";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const NOW = Date.parse("2026-10-02T09:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };

let ctx: QueryCtx;
beforeAll(async () => {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  await runPipeline(store, PROFILE, { today: TODAY });
  ctx = { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: await store.getSyncState() };
});

describe("Average heart rate", () => {
  it("is today's so far until the day ends: kept out of the averages and the outliers", async () => {
    const vm = await getMetricDetail("avg_hr", TODAY, ctx);
    // At 09:00 the day's samples are mostly the night's, well under a whole day's average.
    expect(vm.value.value).toBeTypeOf("number");
    expect(vm.value.value!).toBeLessThan(vm.average! - 2 * vm.sd!);
    expect(vm.soFar).toBe(true);
    if (vm.history.value === null) throw new Error("no history");
    expect(vm.history.value.at(-1)).toMatchObject({ day: TODAY, provisional: true });
    const out = vm.sections.find((s) => s.kind === "outliers");
    if (!out || out.kind !== "outliers") throw new Error("no outliers section");
    expect(out.items.map((i) => i.day)).not.toContain(TODAY);
  });

  it("leaves today's so-far value out of Trends' week average", async () => {
    const t = await getTrends("avg_hr", ctx);
    if (t.points.value === null) throw new Error("no points");
    const last7 = t.points.value.slice(-7);
    expect(last7.at(-1)).toMatchObject({ day: TODAY, partial: true });
    const sixDays = last7.slice(0, -1).map((p) => p.value!);
    expect(t.periods[0].average.value).toBeCloseTo(sixDays.reduce((a, b) => a + b, 0) / sixDays.length, 9);
  });
});

describe("a range's change", () => {
  it("has the same noise on the metric's page and in Trends, and none with nothing before it", async () => {
    const [vm, t] = [await getMetricDetail("rhr", TODAY, ctx), await getTrends("rhr", ctx)];
    for (const p of t.periods.filter((x) => x.range === "w" || x.range === "m")) {
      expect(p.noise, p.range).toBeGreaterThan(0);
      expect(vm.ranges[p.range].noise, p.range).toBeCloseTo(p.noise!, 9);
    }
    // The demo has no 6 months before these 6.
    expect(vm.ranges["6m"].noise).toBeNull();
  });
});

describe("metric links", () => {
  it("open a metric that has a screen", () => {
    const keys = TREND_METRICS.filter((m) => m.href.startsWith("/metric/")).map((m) => m.href.replace("/metric/", ""));
    expect(keys.filter((k) => !isDetailKey(k))).toEqual([]);
  });
});

describe("Calories history", () => {
  it("splits each day into the resting and active parts its chart stacks, adding up to the total", async () => {
    const vm = await getMetricDetail("calories", TODAY, ctx);
    const split = (vm.history.value ?? []).filter((p) => p.parts);
    expect(split.length).toBeGreaterThan(100);
    for (const p of split) {
      expect(Object.keys(p.parts!).sort(), p.day).toEqual(["active", "resting"]);
      expect(p.parts!.resting + p.parts!.active, p.day).toBeCloseTo(p.value!, 6);
    }
  });
});

describe("Blood pressure detail", () => {
  it("carries diastolic beside systolic: the hero, its average, each history point and the range stats", async () => {
    const store = new MemoryStore();
    await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
    const reading = (day: string, systolic: number, diastolic: number) => ({ id: `bp-${day}`, day, ts: Date.parse(`${day}T08:00:00+05:30`) / 1000, systolicMmhg: systolic, diastolicMmhg: diastolic, quality: "manual" as const, importedAt: 1 });
    await store.upsertBloodPressure([reading("2026-09-29", 120, 78), reading("2026-09-30", 124, 82), reading("2026-10-01", 130, 86)]);
    await runPipeline(store, PROFILE, { today: TODAY });
    const vm = await getMetricDetail("bp", TODAY, { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: await store.getSyncState() });

    expect(vm.label).toBe("Blood pressure");
    expect(vm.chart).toMatchObject({ pair: true, baseline: null });
    expect(vm.valueDay).toBe("2026-10-01");
    expect(vm.value.value).toBe(130);
    expect(vm.pair).toMatchObject({ value: 86, average: 80 });
    expect(vm.average).toBe(122);
    expect(vm.history.value!.filter((p) => p.parts)).toEqual([
      { day: "2026-09-29", value: 120, parts: { diastolic: 78, systolic: 120 } },
      { day: "2026-09-30", value: 124, parts: { diastolic: 82, systolic: 124 } },
      { day: "2026-10-01", value: 130, parts: { diastolic: 86, systolic: 130 } },
    ]);
    expect(vm.pair!.ranges.w).toMatchObject({ average: 82, high: { day: "2026-10-01", value: 86 }, low: { day: "2026-09-29", value: 78 }, withData: 3 });
  });
});

describe("the person's own targets", () => {
  it("counts step days and weekly minutes against their goals, else Pulse's references", async () => {
    const goal = async (own?: Parameters<typeof getMetricDetail>[3]) => (await getMetricDetail("steps", TODAY, ctx, own)).sections.find((s) => s.kind === "goal")!;
    expect(await goal()).toMatchObject({ target: STEP_TARGET, own: false });
    const own = await goal({ steps: 12_000, azmWeek: 300, protein: null });
    expect(own).toMatchObject({ target: 12_000, own: true });
    expect((own as { met: number }).met).toBeLessThan((await goal() as { met: number }).met);
    const weekly = async (key: "azm" | "active_minutes") => (await getMetricDetail(key, TODAY, ctx, { steps: null, azmWeek: 300, protein: null })).sections.find((s) => s.kind === "weekly");
    const zoneMinutes = await weekly("azm");
    expect(zoneMinutes).toMatchObject({ target: 300 });
    if (zoneMinutes?.kind === "weekly") expect(zoneMinutes.met).toBe(zoneMinutes.weeks.filter((w) => (w.value ?? 0) >= 300).length);
    // Active minutes are another unit: the zone-minutes goal is not theirs.
    expect(await weekly("active_minutes")).toMatchObject({ target: WEEKLY_TARGET });
  });

  it("shows the protein target the Nutrition screen uses", async () => {
    const protein = async (own?: Parameters<typeof getMetricDetail>[3]) => {
      const macros = (await getMetricDetail("protein", TODAY, ctx, own)).sections.find((s) => s.kind === "macros");
      return macros?.kind === "macros" ? macros.rows.find((r) => r.key === "protein_target") : undefined;
    };
    const kg = (await ctx.store.allMetrics()).filter((m) => m.weightKg != null).sort((a, b) => a.day.localeCompare(b.day)).at(-1)!.weightKg!;
    expect((await protein())!.metric.value).toBe(Math.round(1.6 * kg));
    expect((await protein({ steps: null, azmWeek: null, protein: 140 }))!.metric.value).toBe(140);
  });
});

describe("Minutes by intensity", () => {
  it("draw no arrow until the day is over", async () => {
    for (const key of ["azm", "active_minutes"] as const) {
      const arrows = async (day: string) => (await getMetricDetail(key, day, ctx)).sections.flatMap((s) => (s.kind === "intensity" ? s.rows.map((r) => r.direction) : []));
      expect(new Set(await arrows(TODAY)), key).toEqual(new Set(["none"]));
      expect(await arrows(addDays(TODAY, -1)), key).not.toContain("none");
    }
  });
});

describe("Active zone minutes", () => {
  it("splits the day into its heart-rate zones, which the import has, not Fitbit's own split, which it doesn't", async () => {
    const day = addDays(TODAY, -1);
    const rows = (await getMetricDetail("azm", day, ctx)).sections.find((s) => s.kind === "intensity");
    if (rows?.kind !== "intensity") throw new Error("no intensity section");
    const strain = (await getStrain(day, ctx)).summary;
    for (const key of ["zones13", "zones45"]) expect(rows.rows.find((r) => r.key === key)!.metric.value, key).toBe(strain.find((r) => r.key === key)!.metric.value);
  });
});

describe("Weight", () => {
  it("measures its change between week averages, so one odd weigh-in doesn't make a trend", async () => {
    const store = new MemoryStore();
    // Flat at 70 kg, weighed every day, and 71.4 kg this morning.
    const days = Array.from({ length: 100 }, (_, k) => addDays(TODAY, -k));
    await store.upsertMetrics(days.map((day) => ({ day, weightKg: day === TODAY ? 71.4 : 70 }) as never));
    const vm = await getMetricDetail("weight", TODAY, { ...ctx, store });
    const readings = vm.sections.find((s) => s.kind === "readings");
    if (readings?.kind !== "readings") throw new Error("no readings section");
    expect(readings.changes.map((c) => c.metric.value)).toEqual([expect.closeTo(0.2, 6), expect.closeTo(0.2, 6)]);
  });
});

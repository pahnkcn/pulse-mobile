import { describe, expect, it } from "vitest";
import { trendDigest } from "@/coach/tools";
import { MemoryStore } from "@/data/memory";
import type { BloodPressureReading } from "@/data/types";
import { addDays } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import { getBloodPressureSummary } from "./bloodPressure";
import { getChartSeries } from "./chart";
import type { QueryCtx } from "./common";
import { getMetricDetail } from "./metric";
import { dailyTable } from "./settings";
import { getTrends } from "./trends";

const TZ = "UTC";

async function makeCtx(store: MemoryStore, today = "2026-05-15"): Promise<QueryCtx> {
  return {
    store,
    timeZone: TZ,
    profile: { birthDate: "1990-01-01", sex: "male", maxHr: 185, heightCm: 175, timeZone: TZ },
    today,
    now: Date.parse(`${today}T12:00:00Z`) / 1000,
    sync: await store.getSyncState(),
  };
}

function makeReading(
  id: string,
  day: string,
  timeStr: string,
  sys: number,
  dia: number,
): BloodPressureReading {
  return {
    id,
    day,
    ts: Date.parse(`${day}T${timeStr}Z`) / 1000,
    systolicMmhg: sys,
    diastolicMmhg: dia,
    bodyPosition: "sitting",
    measurementLocation: "left_upper_arm",
    quality: "direct",
    importedAt: Date.now() / 1000,
  };
}

describe("getBloodPressureSummary", () => {
  it("returns no_data when no readings exist", async () => {
    const store = new MemoryStore();
    const ctx = await makeCtx(store);
    const summary = await getBloodPressureSummary("2026-05-15", ctx);

    expect(summary.day).toBe("2026-05-15");
    expect(summary.isToday).toBe(true);
    expect(summary.latest.value).toBeNull();
    expect(summary.latest.reason).toBe("no_data");
    expect(summary.latestPrior).toBeNull();
    expect(summary.readings).toEqual([]);
    expect(summary.history).toHaveLength(30);
    expect(summary.history.every((p) => p.systolic === null && p.diastolic === null)).toBe(true);
    expect(summary.distribution).toEqual({
      normal: 0,
      elevated: 0,
      stage1: 0,
      stage2: 0,
      crisis: 0,
    });
  });

  it("extracts readings on day, selects latest, and computes the 30-day distribution", async () => {
    const store = new MemoryStore();
    const readings: BloodPressureReading[] = [
      // Day 1 (prior reading within 30-day window)
      makeReading("r-1", "2026-05-01", "09:00:00", 116, 76),
      // Day 2 (prior reading within 30-day window) - stage 1
      makeReading("r-2", "2026-05-05", "10:00:00", 132, 84),
      // Day 3 (prior reading within 30-day window) - elevated
      makeReading("r-3", "2026-05-10", "08:00:00", 124, 78),
      // Target day: 2 readings
      makeReading("r-4", "2026-05-15", "07:30:00", 118, 77),
      makeReading("r-5", "2026-05-15", "18:30:00", 122, 79), // later -> selected
    ];

    await store.upsertBloodPressure(readings);
    const ctx = await makeCtx(store, "2026-05-15");
    const summary = await getBloodPressureSummary("2026-05-15", ctx);

    // Latest reading on day
    expect(summary.latest.value).toMatchObject({
      id: "r-5",
      systolic: 122,
      diastolic: 79,
      category: "elevated",
      time: "18:30",
      bodyPosition: "sitting",
      measurementLocation: "left_upper_arm",
    });

    // All readings on target day (newest first)
    expect(summary.readings).toHaveLength(2);
    expect(summary.readings[0].id).toBe("r-5");
    expect(summary.readings[1].id).toBe("r-4");

    // Distribution:
    // r-1: 116/76 (normal)
    // r-2: 132/84 (stage1)
    // r-3: 124/78 (elevated)
    // r-4: 118/77 (normal)
    // r-5: 122/79 (elevated)
    expect(summary.distribution).toEqual({
      normal: 2,
      elevated: 2,
      stage1: 1,
      stage2: 0,
      crisis: 0,
    });

    // History contains points for the days with readings
    const ptMay1 = summary.history.find((p) => p.day === "2026-05-01");
    expect(ptMay1).toBeDefined();
    expect(ptMay1?.systolic).toBe(116);
    expect(ptMay1?.diastolic).toBe(76);
    expect(ptMay1?.category).toBe("normal");

    const ptMay15 = summary.history.find((p) => p.day === "2026-05-15");
    expect(ptMay15?.systolic).toBe(122);
    expect(ptMay15?.diastolic).toBe(79);
  });

  it("provides latestPrior when target day has no readings", async () => {
    const store = new MemoryStore();
    const readings: BloodPressureReading[] = [
      makeReading("r-1", "2026-05-10", "09:00:00", 118, 78),
    ];
    await store.upsertBloodPressure(readings);

    const ctx = await makeCtx(store, "2026-05-15");
    const summary = await getBloodPressureSummary("2026-05-15", ctx);

    expect(summary.latest.value).toBeNull();
    expect(summary.latest.reason).toBe("no_data");
    expect(summary.latestPrior).toMatchObject({
      id: "r-1",
      day: "2026-05-10",
      systolic: 118,
      diastolic: 78,
      category: "normal",
      time: "09:00",
    });
  });
});

describe("getBloodPressureSummary with the ESH guideline", () => {
  it("classifies every reading, the history and the breakdown in ESH categories when the person picks them", async () => {
    const store = new MemoryStore();
    await store.upsertBloodPressure([
      makeReading("r-1", "2026-05-13", "09:00:00", 118, 76),
      makeReading("r-2", "2026-05-14", "09:00:00", 125, 82),
      makeReading("r-3", "2026-05-15", "08:00:00", 135, 86),
      makeReading("r-4", "2026-05-15", "20:00:00", 150, 80),
    ]);
    const base = await makeCtx(store);
    const aha = await getBloodPressureSummary("2026-05-15", base);
    const esh = await getBloodPressureSummary("2026-05-15", { ...base, profile: { ...base.profile, display: { units: "metric", hours: 24, bp: "esh" } } });

    expect(aha.guideline).toBe("aha");
    expect(aha.readings.map((r) => r.category)).toEqual(["stage2", "stage1"]);
    expect(esh.guideline).toBe("esh");
    expect(esh.readings.map((r) => r.category)).toEqual(["isolatedSystolic", "highNormal"]);
    expect(esh.history.slice(-3).map((p) => p.category)).toEqual(["optimal", "normal", "isolatedSystolic"]);
    expect(esh.distribution).toEqual({ optimal: 1, normal: 1, highNormal: 1, grade1: 0, isolatedSystolic: 1, grade2: 0, grade3: 0 });
  });
});

describe("getBloodPressureSummary with a wearable's estimates", () => {
  const estimate = (id: string, day: string, time: string, sys: number, dia: number) => ({ ...makeReading(id, day, time, sys, dia), quality: "derived" as const });

  it("lists them, and leaves them out of the history while there are cuff readings", async () => {
    const store = new MemoryStore();
    await store.upsertBloodPressure([
      makeReading("c-0", "2026-05-10", "09:00:00", 130, 84),
      estimate("w-0", "2026-05-11", "09:00:00", 112, 70),
      makeReading("c-1", "2026-05-15", "08:00:00", 134, 86),
      estimate("w-1", "2026-05-15", "10:00:00", 114, 72),
    ]);
    const s = await getBloodPressureSummary("2026-05-15", await makeCtx(store));
    expect(s.readings.map((r) => [r.id, r.estimated])).toEqual([["w-1", true], ["c-1", false]]);
    expect(s.latest.value).toMatchObject({ id: "c-1", systolic: 134 });
    expect(s.history.filter((p) => p.systolic !== null).map((p) => p.day)).toEqual(["2026-05-10", "2026-05-15"]);
    expect(Object.values(s.distribution).reduce((a, b) => a + (b ?? 0), 0)).toBe(2);
  });

  it("shows the same readings on the card, the page it opens, Trends, the chart explorer, the coach and the export", async () => {
    const TODAY = "2026-05-15";
    const store = new MemoryStore();
    await store.upsertBloodPressure([
      makeReading("c-0", "2026-05-10", "09:00:00", 130, 84),
      estimate("w-0", "2026-05-12", "09:00:00", 112, 70),
      makeReading("c-1", TODAY, "08:00:00", 134, 86),
      estimate("w-1", TODAY, "10:00:00", 114, 72),
    ]);
    const base = await makeCtx(store);
    await runPipeline(store, base.profile, { today: TODAY });
    const ctx = await makeCtx(store);

    const page = await getMetricDetail("bp", TODAY, ctx);
    expect([page.valueDay, page.value.value, page.pair!.value, page.pair!.estimated]).toEqual([TODAY, 134, 86, false]);
    expect([page.average, page.pair!.average]).toEqual([130, 84]);
    const cuff = [["2026-05-10", 130], [TODAY, 134]];
    expect(page.history.value!.filter((p) => p.value !== null).map((p) => [p.day, p.value])).toEqual(cuff);
    expect(page.ranges.m).toMatchObject({ average: 132, withData: 2 });
    expect((await getTrends("bp", ctx)).points.value!.filter((p) => p.value !== null).map((p) => [p.day, p.value])).toEqual(cuff);
    const chart = await getChartSeries("bp", ctx);
    expect(chart.days.flatMap((d, i) => (chart.values[i] === null ? [] : [[d, chart.values[i]]]))).toEqual(cuff);
    expect((await trendDigest(ctx, "bp")).points.filter((p) => p.value !== null).map((p) => [p.day, p.value])).toEqual(cuff);
    const table = await dailyTable({ ...ctx, sync: { ...ctx.sync, firstDay: "2026-05-10" } });
    const col = table.columns.indexOf("blood_pressure_systolic_mmhg");
    expect(table.rows.filter((r) => r[col] !== null).map((r) => [r[0], r[col]])).toEqual(cuff);

    // On every day, a day with only an estimate and the days after a reading included, the page's number is the card's.
    for (let day = "2026-05-10"; day <= TODAY; day = addDays(day, 1)) {
      const card = await getBloodPressureSummary(day, ctx);
      const shown = card.latest.value ?? card.latestPrior!;
      const vm = await getMetricDetail("bp", day, ctx);
      expect([vm.valueDay, vm.value.value, vm.pair!.value], day).toEqual([shown.day, shown.systolic, shown.diastolic]);
    }
    // The day after both kinds: the most recent reading is still the cuff's.
    expect((await getBloodPressureSummary("2026-05-16", await makeCtx(store, "2026-05-16"))).latestPrior).toMatchObject({ id: "c-1" });
  });

  it("shows a month of them when the last cuff reading is older than that, and never averages the two kinds together", async () => {
    const TODAY = "2026-05-15";
    const store = new MemoryStore();
    const days = Array.from({ length: 70 }, (_, k) => addDays(TODAY, k - 69));
    await store.upsertBloodPressure([makeReading("c-0", addDays(TODAY, -45), "08:00:00", 140, 90), ...days.map((d, i) => estimate(`w-${i}`, d, "09:00:00", 112 + (i % 5), 72))]);
    const base = await makeCtx(store);
    await runPipeline(store, base.profile, { today: TODAY });
    const ctx = await makeCtx(store);

    const page = await getMetricDetail("bp", TODAY, ctx);
    expect(page.average).toBeCloseTo(114, 0);
    expect(page.pair!.estimated).toBe(true);
    expect([page.ranges.w.withData, page.ranges.m.withData]).toEqual([7, 30]);
    const { points, periods } = await getTrends("bp", ctx);
    const trends = points.value!.filter((p) => p.value !== null);
    const chart = await getChartSeries("bp", ctx);
    expect([trends.at(-1)!.day, chart.values.at(-1)]).toEqual([TODAY, page.value.value]);
    // The 30 days around the cuff reading still leave the estimates out.
    expect(trends.filter((p) => p.day >= addDays(TODAY, -59) && p.day <= addDays(TODAY, -30)).map((p) => p.value)).toEqual([140]);

    // A range with both keeps the cuff's reading alone, and a month of estimates isn't compared with a month of the cuff's.
    expect([page.ranges.m.prior, page.pair!.ranges.m.prior]).toEqual([null, null]);
    expect(page.ranges["6m"]).toMatchObject({ average: 140, low: { value: 140 }, withData: 1 });
    expect(page.pair!.ranges["6m"].average).toBe(90);
    expect(page.sections).toEqual([]); // no "unusual" cuff reading among the estimates
    expect(periods.map((p) => [p.range, Math.round(p.average.value!), p.prior && Math.round(p.prior)])).toEqual([["w", 114, 114], ["m", 114, null], ["6m", 140, null], ["1y", 140, null]]);
    // The coach is told so: the month before isn't empty, and neither are the estimated days beside the cuff's reading.
    const coach = async (back: number, end = TODAY) => {
      const { average, observedDays, previous, points } = await trendDigest(ctx, "bp", addDays(TODAY, -back), end);
      return [Math.round(average.value!), observedDays, previous.average.value, previous.otherKind, points.at(-1)!.value, points.at(-1)!.estimated];
    };
    expect([await coach(29), await coach(89)]).toEqual([[114, 30, null, true, 116, true], [140, 1, null, undefined, null, true]]);
    expect(await coach(69, addDays(TODAY, -60))).toEqual([114, 10, null, undefined, 116, true]); // truly nothing before

    // The card's 30 days: the last day with the cuff reading still in them, and the day after. Both have it in the 30 days before.
    for (const [back, n] of [[16, 1], [15, 30]]) {
      const day = addDays(TODAY, -back);
      const card = (await getBloodPressureSummary(day, ctx)).history.filter((p) => p.systolic !== null).length;
      const vm = await getMetricDetail("bp", day, ctx);
      expect([card, vm.ranges.m.withData, vm.average], day).toEqual([n, n, 140]);
    }
  });

  it("falls back to them for a person without a cuff", async () => {
    const store = new MemoryStore();
    await store.upsertBloodPressure([estimate("w-0", "2026-05-14", "09:00:00", 112, 70), estimate("w-1", "2026-05-15", "09:00:00", 116, 74)]);
    const s = await getBloodPressureSummary("2026-05-15", await makeCtx(store));
    expect(s.latest.value).toMatchObject({ id: "w-1", estimated: true });
    expect(s.history.slice(-2).map((p) => p.systolic)).toEqual([112, 116]);
  });
});

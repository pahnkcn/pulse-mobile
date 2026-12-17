/// <reference types="node" />
// The resting heart rate as the screens' queries read it (docs/adr/0002): one number for a day on every page, said to be
// an estimate where Fitbit gave none, and one level on both sides of the day Fitbit's value started.
import { beforeAll, describe, expect, it } from "vitest";
import { dayDigest, trendDigest } from "@/coach/tools";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Profile } from "@/data/types";
import type { Metric } from "@/lib/reasons";
import { addDays } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import { getChartSeries } from "./chart";
import { loadDays, priorStats, rowsAsOf } from "./common";
import type { QueryCtx } from "./ctx";
import { getMonitor } from "./health";
import { getHomeDashboard } from "./homeExtras";
import { getMetabolic } from "./metabolic";
import { getMetricDetail } from "./metric";
import { getRecoveryExtras } from "./mobileExtras";
import { getRecovery } from "./recovery";
import { getReport } from "./reports";
import { dailyTable } from "./settings";
import { getTrends, TREND_METRICS } from "./trends";
import { getTrendView } from "./trendView";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const FIRST = "2026-04-06";
const NOW = Date.parse("2026-10-02T14:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };
/** Fitbit's value starts here in the late history: Monday 2026-08-03, the first day of a week's report. */
const LATE = addDays(FIRST, 119);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The demo history scored with Fitbit's value only on the days `has` says. */
async function ctxWith(has: (day: string) => boolean): Promise<QueryCtx> {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  await store.upsertMetrics((await store.allMetrics()).filter((m) => !has(m.day)).map((m) => ({ ...m, rhrBpm: null })));
  await runPipeline(store, PROFILE, { today: TODAY });
  return { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: await store.getSyncState() };
}

let full: QueryCtx;
let gaps: QueryCtx;
let late: QueryCtx;
beforeAll(async () => {
  full = await ctxWith(() => true);
  gaps = await ctxWith((d) => d !== TODAY && d !== addDays(TODAY, -4));
  late = await ctxWith((d) => d >= LATE);
}, 120_000);

/** A day's resting HR as each page gives it. */
async function shown(day: string, ctx: QueryCtx): Promise<Record<string, Metric<number>>> {
  const [recovery, extras, monitor, detail, home] = await Promise.all([
    getRecovery(day, ctx),
    getRecoveryExtras(day, ctx),
    getMonitor(day, ctx),
    getMetricDetail("rhr", day, ctx),
    getHomeDashboard(day, ctx, ["rhr"]),
  ]);
  return {
    recovery: recovery.contributors.find((c) => c.key === "rhr")!.metric,
    recoveryRow: extras.summary.find((s) => s.key === "rhr")!.metric,
    monitor: monitor.vitals.find((v) => v.key === "restingHr")!.metric,
    detail: detail.value,
    home: home.keyStats.find((s) => s.key === "rhr")!.metric,
  };
}

describe("a day's resting HR on the pages", () => {
  it("is one number, named an estimate on Recovery, Health Monitor and its own page without Fitbit's value", async () => {
    const row = (await loadDays(gaps, TODAY, TODAY)).get(TODAY)!;
    expect(row.metrics!.rhrBpm).toBeNull();
    expect(row).toMatchObject({ rhr: row.s1!.restingHr, rhrSource: "standIn" });
    expect(row.recovery!.inputs.rhr).toBe(row.rhr);
    expect(row.rhr).not.toBe(row.sessionRhr);
    const { home, ...tagged } = await shown(TODAY, gaps);
    for (const [page, m] of Object.entries(tagged)) {
      expect(m.value, page).toBe(row.rhr);
      expect(m.tags, page).toContain("estimated");
    }
    // Home's tiles carry no tags.
    expect(home.value).toBe(row.rhr);
    expect(home.tags ?? []).toEqual([]);
    const column = TREND_METRICS.findIndex((m) => m.key === "rhr") + 1;
    expect((await dailyTable(gaps)).rows.at(-1)![column]).toBe(row.rhr);
  });

  it("has no tag on a day with Fitbit's value, nor on any day of someone Fitbit gives none", async () => {
    for (const [ctx, day] of [[gaps, addDays(TODAY, -1)], [late, addDays(LATE, -1)]] as const) {
      const row = (await loadDays(ctx, day, day)).get(day)!;
      for (const [page, m] of Object.entries(await shown(day, ctx))) {
        expect(m.value, `${day} ${page}`).toBe(row.rhr);
        expect(m.tags ?? [], `${day} ${page}`).not.toContain("estimated");
      }
    }
  });

  it("marks the estimated days in every graph, and counts them in the averages", async () => {
    const day = addDays(TODAY, -4);
    const rows = await loadDays(gaps, addDays(TODAY, -6), TODAY);
    const week = [...rows.values()].map((r) => r.rhr!);
    expect(week.every((v) => v !== null)).toBe(true);

    const detail = await getMetricDetail("rhr", TODAY, gaps);
    const trend = await getTrendView("rhr", TODAY, "w", 0, gaps);
    const trends = await getTrends("rhr", gaps);
    const series = await getChartSeries("rhr", gaps);
    const flagged = {
      detail: detail.history.value!.slice(-7).filter((p) => p.estimated).map((p) => p.day),
      trend: trend.bars.filter((b) => b.estimated).map((b) => b.from),
      trends: trends.points.value!.slice(-7).filter((p) => p.estimated).map((p) => p.day),
      chart: series.days.slice(-7).filter((d) => series.estimated[series.days.indexOf(d)]),
    };
    for (const [graph, days] of Object.entries(flagged)) expect(days.filter((d) => d >= addDays(TODAY, -6)), graph).toEqual([day, TODAY]);
    expect(detail.ranges.w.average).toBeCloseTo(mean(week), 9);
    expect(trends.periods[0].average.value).toBeCloseTo(mean(week), 9);
  });

  it("tells the coach which numbers are estimates", async () => {
    const digest = await dayDigest(gaps, TODAY);
    expect(digest.recovery.contributors.filter((c) => "estimated" in c)).toHaveLength(1);
    const points = (await trendDigest(gaps, "rhr", addDays(TODAY, -6), TODAY)).points;
    expect(points.filter((p) => "estimated" in p).map((p) => p.day)).toEqual([addDays(TODAY, -4), TODAY]);
  });

  it("is Fitbit's the moment it is in, with no tag, before the day is scored again", async () => {
    const other = await ctxWith((d) => d !== TODAY);
    const real = (await full.store.allMetrics()).find((m) => m.day === TODAY)!;
    await other.store.upsertMetrics([real]);
    for (const [page, m] of Object.entries(await shown(TODAY, other))) {
      expect(m.value, page).toBe(real.rhrBpm);
      expect(m.tags ?? [], page).not.toContain("estimated");
    }
  });
});

describe("the days before Fitbit's value started", () => {
  const onPage = addDays(LATE, 5);

  it("keep their own numbers, on their own pages and in the export", async () => {
    const rows = await loadDays(late, addDays(LATE, -40), TODAY);
    const before = rows.get(addDays(LATE, -1))!;
    expect(before).toMatchObject({ rhr: before.sessionRhr, rhrSource: "session" });
    const column = TREND_METRICS.findIndex((m) => m.key === "rhr") + 1;
    expect((await dailyTable(late)).rows.find((r) => r[0] === before.day)![column]).toBe(before.sessionRhr);
    // A day from then compares itself with days on its own level, so there is nothing to move.
    const asOfThen = await loadDays(late, addDays(LATE, -40), before.day);
    expect(rowsAsOf(asOfThen, before.day)).toBe(asOfThen);
    expect(priorStats(rows, before.day, (r) => r.rhr).mean).toBeCloseTo(mean(Array.from({ length: 30 }, (_, k) => rows.get(addDays(before.day, -1 - k))!.sessionRhr).filter((v) => v !== null)), 9);
  });

  it("are on Fitbit's level in a later day's averages and graphs, where they are estimates", async () => {
    const [got, always] = [await getMetricDetail("rhr", onPage, late), await getMetricDetail("rhr", onPage, full)];
    // The sleeping pulse is about 4 bpm lower: without the move the average was that much off, and the day looked high.
    expect(Math.abs(got.average! - always.average!)).toBeLessThan(1);
    const before = got.history.value!.filter((p) => p.day < LATE && p.value !== null);
    expect(before.length).toBeGreaterThan(100);
    expect(before.every((p) => p.estimated)).toBe(true);
    expect(got.history.value!.filter((p) => p.day >= LATE).some((p) => p.estimated)).toBe(false);
    const was = new Map(always.history.value!.map((p) => [p.day, p.value]));
    expect(Math.abs(mean(before.map((p) => p.value! - was.get(p.day)!)))).toBeLessThan(1);

    const [a, b] = [await getMonitor(onPage, late), await getMonitor(onPage, full)].map((m) => m.vitals.find((v) => v.key === "restingHr")!);
    expect(a.status).toBe(b.status);
    const points = (v: typeof a) => v.trend.points.flatMap((p) => (p.value === null ? [] : [p.value]));
    expect(Math.abs(mean(points(a)) - mean(points(b)))).toBeLessThan(1);
  });

  it("make no jump in a report, the month table or a trend's comparison", async () => {
    const week = "2026-W32";
    const [a, b] = [await getReport(week, late), await getReport(week, full)].map((r) => r!.averages.find((s) => s.key === "rhr")!);
    expect(a.metric.value).toBe(b.metric.value);
    expect(Math.abs(a.average! - b.average!)).toBeLessThan(1);

    const months = async (ctx: QueryCtx) => new Map((await getMetabolic(ctx)).months.map((m) => [m.month, m.rhr]));
    const [got, always] = [await months(late), await months(full)];
    for (const month of ["2026-06", "2026-07"]) expect(Math.abs(got.get(month)! - always.get(month)!), month).toBeLessThan(1);

    const view = async (ctx: QueryCtx) => (await getTrendView("rhr", addDays(LATE, 6), "w", 0, ctx)).prior;
    expect(Math.abs((await view(late))! - (await view(full))!)).toBeLessThan(1);
  });
});

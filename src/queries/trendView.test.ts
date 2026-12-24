// The Trend View over the 180-day demo seed (halo's seed and pipeline, the in-memory Store).
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Profile } from "@/data/types";
import { addDays } from "@/lib/time";
import { weekWorth } from "@/lib/trend";
import { runPipeline } from "@/pipeline";
import { loadDays } from "./common";
import type { QueryCtx } from "./ctx";
import { getTrendView, isTrendViewKey, TREND_VIEW, type TrendViewKey, zoneSum } from "./trendView";
import { getStrain } from "./strain";
import { dayHref } from "@/lib/url";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const NOW = Date.parse("2026-10-02T14:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };
let ctx: QueryCtx;
beforeAll(async () => {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  await runPipeline(store, PROFILE, { today: TODAY });
  ctx = { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: { lastSyncTs: NOW, firstDay: addDays(TODAY, -179), lastError: null } };
}, 120_000);

// The seeded range starts on Monday 2026-04-06 (day index 0); today is day 179.
const dayAt = (i: number) => addDays("2026-04-06", i);


describe("getTrendView", () => {
  it("opens each strain zone summary in its own trend while preserving the day", async () => {
    const day = dayAt(150);
    const vm = await getStrain(day, ctx);
    for (const key of ["zones13", "zones45"] as const) {
      const href = vm.summary.find((s) => s.key === key)!.href!;
      expect(dayHref(href, day, TODAY)).toBe(`/trend/${key}?d=${day}`);
      expect(isTrendViewKey(key)).toBe(true);
    }
  });

  it("every metric builds a window, a prior and a verdict", async () => {
    for (const key of Object.keys(TREND_VIEW) as TrendViewKey[]) {
      if (!isTrendViewKey(key)) continue;
      const vm = await getTrendView(key, dayAt(150), "w", 0, ctx);
      expect(vm.bars, key).toHaveLength(7);
      expect(vm.to, key).toBe(dayAt(150));
      expect(vm.verdict, key).toMatch(/\.$/);
      expect(vm.options.map((o) => o.key), key).toContain(key);
    }
  });

  it("VO2 max and lean body mass are a Health pair of line charts with a typical range", async () => {
    const vo2 = await getTrendView("vo2max", dayAt(150), "m", 0, ctx);
    expect(vo2.options.map((o) => o.key)).toEqual(["vo2max", "lean_mass"]);
    expect(vo2.value).toBeGreaterThan(20);
    expect(vo2.typical![0]).toBeLessThan(vo2.typical![1]);
  });

  it("steps back whole periods and compares with the one before", async () => {
    const now = await getTrendView("hrv", dayAt(150), "m", 0, ctx);
    const back = await getTrendView("hrv", dayAt(150), "m", 1, ctx);
    expect(back.to).toBe(dayAt(120));
    expect(now.prior).toBeCloseTo(back.value!, 6);
    expect(now.typical![0]).toBeLessThan(now.typical![1]);
    expect(now.period).toMatch(/^\w{3} \d+ - \w{3} \d+, \d{2}$/);
  });

  it("colours the week that was ill, and leaves an ordinary one grey", async () => {
    // The demo's illness is 58 days before today: eight weeks back.
    for (const key of ["recovery", "rhr", "steps"] as const) expect((await getTrendView(key, TODAY, "w", 8, ctx)).tone, key).toBe("bad");
    expect((await getTrendView("recovery", TODAY, "w", 0, ctx)).tone).toBe("neutral");
  });

  it("6M has month segments; weekly metrics total by week", async () => {
    const six = await getTrendView("recovery", dayAt(150), "6m", 0, ctx);
    expect(six.segments!.length).toBeGreaterThanOrEqual(6);
    expect(six.segments![0]).toMatchObject({ change: null, real: false });
    const zones = await getTrendView("zones13", dayAt(150), "m", 0, ctx);
    expect(zones.bars).toHaveLength(4);
    expect(zones.caption).toBe("Avg. weekly total");
    const sum = zones.breakdown!.items.reduce((a, i) => a + i.value, 0);
    expect(sum).toBeCloseTo(zones.value!, 6);
  });

  it("an average week counts the days with a value, so a day without the band isn't a day of zero", async () => {
    // Two days of every week without a heart rate.
    const store = new MemoryStore();
    await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW, days: 75 });
    await runPipeline(store, PROFILE, { today: TODAY });
    const end = addDays(TODAY, -1);
    const days = Array.from({ length: 28 }, (_, k) => addDays(end, -k));
    const off = new Set(days.filter((_, k) => k % 7 === 2 || k % 7 === 5));
    for (const r of await store.scoresIn({ from: days.at(-1)!, to: end })) if (off.has(r.day)) await store.putScores({ ...r, strain: { ...r.strain!, hrCount: 0 } });
    const thin: QueryCtx = { ...ctx, store };
    const vm = await getTrendView("zones13", end, "m", 0, thin);
    const rows = await loadDays(thin, days.at(-1)!, end);
    const minutes = days.flatMap((d) => (off.has(d) ? [] : [zoneSum(0, 3)(rows.get(d)!)!]));
    expect(minutes).toHaveLength(20);
    expect(vm.value).toBeCloseTo((minutes.reduce((a, b) => a + b, 0) / 20) * 7, 6);
    expect(vm.breakdown!.items.reduce((a, i) => a + i.value, 0)).toBeCloseTo(vm.value!, 6);
    // One week shows what it recorded, and compares only with a week of as many days.
    const week = await getTrendView("zones13", end, "w", 0, thin);
    expect(week.value).toBeCloseTo(days.slice(0, 7).reduce((a, d) => a + (off.has(d) ? 0 : zoneSum(0, 3)(rows.get(d)!)!), 0), 6);
    expect(week.prior).not.toBeNull();
    const whole = await getTrendView("zones13", addDays(end, -28), "w", 0, thin);
    expect(whole.prior).not.toBeNull();
    const mixed = await getTrendView("zones13", addDays(end, -21), "w", 0, thin);
    expect(mixed.prior).toBeNull();
    expect(mixed.change).toBeNull();
  }, 60_000);

  it("an average week leaves today's unfinished minutes out of its total and its breakdown", async () => {
    const startTs = Date.parse(`${TODAY}T09:00:00+05:30`) / 1000;
    await ctx.store.upsertExercises([{ id: "today", day: TODAY, startTs, endTs: startTs + 3600, type: "STRENGTH_TRAINING", name: "Strength", calories: null, distanceM: null }]);
    const zones = await getTrendView("zones13", TODAY, "m", 0, ctx);
    const past = await loadDays(ctx, zones.from, addDays(TODAY, -1));
    expect(zones.value).toBeCloseTo(weekWorth([...past.values()].map(zoneSum(0, 3)))!, 6);
    for (const vm of [zones, await getTrendView("strength", TODAY, "m", 0, ctx)]) expect(vm.breakdown!.items.reduce((a, i) => a + i.value, 0), vm.key).toBeCloseTo(vm.value!, 6);
  });

  it("breakdown days add up to the days with a value", async () => {
    const vm = await getTrendView("consistency", dayAt(150), "m", 0, ctx);
    const days = vm.bars.filter((b) => b.value !== null).length;
    expect(vm.breakdown!.items.reduce((a, i) => a + i.value, 0)).toBe(days);
  });

  it("time in bed carries bed and wake; the flagged sleep stress is not a key", async () => {
    const vm = await getTrendView("time_in_bed", dayAt(150), "w", 0, ctx);
    const last = vm.bars.at(-1)!;
    expect(last.parts!.bed).toBeLessThan(last.parts!.wake);
    expect(isTrendViewKey("sleep_stress")).toBe(false);
  });

  it("time in bed draws one bar per whole week in M and per whole month in 6M", async () => {
    const m = await getTrendView("time_in_bed", dayAt(150), "m", 0, ctx);
    expect(m.bars).toHaveLength(4);
    for (const b of m.bars) expect((Date.parse(b.to) - Date.parse(b.from)) / 864e5).toBe(6);
    const six = await getTrendView("time_in_bed", dayAt(150), "6m", 0, ctx);
    expect(six.segments).toBeNull();
    for (const b of six.bars) expect([b.from.slice(8), b.from.slice(0, 7)]).toEqual(["01", b.to.slice(0, 7)]);
    const last = six.bars.at(-1)!;
    expect(last.parts!.bed).toBeLessThan(last.parts!.wake);
  });
});

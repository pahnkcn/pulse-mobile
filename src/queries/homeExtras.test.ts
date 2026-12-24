// My Dashboard's rows over the 180-day demo seed: what each arrow compares, and a weekly row's usual week.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import { emptyMetrics, type Profile } from "@/data/types";
import { GOOD_DIRECTION } from "@/lib/bands";
import { addDays } from "@/lib/time";
import { weekWorth } from "@/lib/trend";
import { runPipeline } from "@/pipeline";
import { loadDays } from "./common";
import type { QueryCtx } from "./ctx";
import { getHome } from "./home";
import { getHomeDashboard } from "./homeExtras";
import { getStrain } from "./strain";
import { trendMetric } from "./trends";
import { getTrendView, zoneSum } from "./trendView";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const YESTERDAY = addDays(TODAY, -1);
const NOW = Date.parse("2026-10-02T10:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };

let ctx: QueryCtx;
beforeAll(async () => {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  await runPipeline(store, PROFILE, { today: TODAY });
  ctx = { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: await store.getSyncState() };
}, 120_000);

const row = async (day: string, key: string, c = ctx) => (await getHomeDashboard(day, c, [key])).keyStats[0];

describe("My Dashboard", () => {
  it("draws no arrow on today's running totals, and one again once the day is over", async () => {
    for (const key of ["steps", "calories", "strain", "stress"]) {
      const today = await row(TODAY, key);
      expect(today.average, key).not.toBeNull();
      expect(today.direction, key).toBe("none");
      expect((await row(YESTERDAY, key)).direction, key).not.toBe("none");
    }
    // A night's reading is whole in the morning.
    expect((await row(TODAY, "hrv")).direction).toBe("up");
  });

  it("points every metric the same way as the Trends page and the Trend View", async () => {
    expect((await row(YESTERDAY, "resp")).direction).toBe(GOOD_DIRECTION.respiratory_rate);
    expect(trendMetric("resp").direction).toBe(GOOD_DIRECTION.respiratory_rate);
    expect((await getTrendView("resp", YESTERDAY, "m", 0, ctx)).direction).toBe(GOOD_DIRECTION.respiratory_rate);
    expect((await row(YESTERDAY, "body_fat")).direction).toBe(GOOD_DIRECTION.body_fat);
    expect(trendMetric("body_fat").direction).toBe(GOOD_DIRECTION.body_fat);
    expect((await row(YESTERDAY, "lean_mass")).direction).toBe(GOOD_DIRECTION.lean_mass);
    expect((await getTrendView("lean_mass", YESTERDAY, "m", 0, ctx)).direction).toBe(GOOD_DIRECTION.lean_mass);
  });

  it("reads a night vital against the baseline Recovery and Health Monitor judge it by, and names it", async () => {
    const { baselines } = (await loadDays(ctx, YESTERDAY, YESTERDAY)).get(YESTERDAY)!.recovery!;
    for (const key of ["hrv", "rhr", "resp"] as const) expect(await row(YESTERDAY, key), key).toMatchObject({ average: baselines[key]!.mean, sd: baselines[key]!.sd, averageLabel: "usual" });
    expect(await row(YESTERDAY, "sleep")).not.toHaveProperty("averageLabel");
    // Before the baseline has a week of nights, the days before are all there is.
    const day3 = addDays(TODAY, -176);
    expect((await row(day3, "hrv")).average).toBeGreaterThan(0);
    expect(await row(day3, "hrv")).not.toHaveProperty("averageLabel");
    expect(await row(day3, "hrv")).not.toHaveProperty("sd");
  });

  it("sets a week's minutes against whole weeks that share no day with it", async () => {
    const rows = await loadDays(ctx, addDays(YESTERDAY, -60), YESTERDAY);
    // The demo leaves the band off on some days: a week is worth the mean of its worn days × 7.
    const week = (end: string) => weekWorth(Array.from({ length: 7 }, (_, k) => zoneSum(0, 3)(rows.get(addDays(end, -k))!)))!;
    const s = await row(YESTERDAY, "zones13");
    expect(s.metric.value).toBeCloseTo(week(YESTERDAY), 6);
    const typical = Array.from({ length: 30 }, (_, k) => week(addDays(YESTERDAY, -7 - k)));
    expect(s.average).toBeCloseTo(typical.reduce((a, b) => a + b, 0) / 30, 6);
  });

  it("doesn't call a week with the band off two days a light week", async () => {
    // Two worn days of the last week lose their heart rate: the total shows what was recorded, with no arrow.
    const thin = new MemoryStore();
    await seedDemo(thin, { today: TODAY, timeZone: TZ, now: NOW, days: 60 });
    await runPipeline(thin, PROFILE, { today: TODAY });
    for (const r of await thin.scoresIn({ from: addDays(YESTERDAY, -3), to: addDays(YESTERDAY, -2) })) await thin.putScores({ ...r, strain: { ...r.strain!, hrCount: 0 } });
    const s = await row(YESTERDAY, "zones13", { ...ctx, store: thin });
    expect(s.metric.value).toBeGreaterThan(0);
    expect(s.direction).toBe("none");
  });

  it("counts a phone-only person's days without a workout into a week of strength, and draws no arrow on today's steps", async () => {
    // Steps and no band: an hour of strength every Monday, Wednesday and Friday for 200 days.
    const store = new MemoryStore();
    const days = Array.from({ length: 200 }, (_, k) => addDays(TODAY, -k));
    await store.upsertMetrics(days.map((day) => ({ ...emptyMetrics(day), steps: 7000 })));
    await store.upsertExercises(
      days.filter((day) => [1, 3, 5].includes(new Date(day).getUTCDay())).map((day) => {
        const startTs = Date.parse(`${day}T18:00:00+05:30`) / 1000;
        return { id: day, day, startTs, endTs: startTs + 3600, type: "STRENGTH_TRAINING", name: "Strength", calories: null, distanceM: null };
      }),
    );
    await runPipeline(store, PROFILE, { today: TODAY });
    const phone = { ...ctx, store };
    const home = await row(YESTERDAY, "strength", phone);
    expect([home.metric.value, home.average]).toEqual([180, 180]);
    for (const range of ["m", "6m"] as const) {
      const { value } = await getTrendView("strength", YESTERDAY, range, 0, phone);
      expect(Math.abs(value! - 180), range).toBeLessThan(15);
    }
    // Strain's row is one day: Wednesday's hour, then Thursday's rest.
    const strain = async (day: string) => (await getStrain(day, phone)).summary.find((s) => s.key === "strength")!.metric.value;
    expect([await strain(addDays(TODAY, -2)), await strain(YESTERDAY)]).toEqual([60, 0]);
    // The phone's own tiles: today's steps are still being counted.
    expect((await getHome(TODAY, phone)).phone!.map((s) => s.direction)).toEqual(["none"]);
    expect((await getHome(YESTERDAY, phone)).phone!.map((s) => s.direction)).toEqual(["up"]);
  });
});

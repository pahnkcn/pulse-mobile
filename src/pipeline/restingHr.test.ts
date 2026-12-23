// The resting-HR chain for days without Fitbit's daily value or a sleep-session estimate (mobile addition), and the day's
// own value on one scale.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import { addDays } from "@/lib/time";
import { loadDays } from "@/queries/common";
import { runPipeline } from "./index";
import { carriedRestingHr, dayRestingHr, estimateRestingHr, resolveRestingHr } from "./restingHr";

const START = 1_790_000_000 - (1_790_000_000 % 60);

describe("carriedRestingHr", () => {
  const known = new Map([
    ["2026-09-01", 70],
    ["2026-09-20", 78],
  ]);
  it("takes the newest known value of the 30 days before, never the day's own", () => {
    expect(carriedRestingHr("2026-09-21", known)).toBe(78);
    expect(carriedRestingHr("2026-09-20", known)).toBe(70); // its own value is not "carried"
    expect(carriedRestingHr("2026-10-20", known)).toBe(78); // 30 days on
    expect(carriedRestingHr("2026-10-21", known)).toBeNull(); // 31 days on
    expect(carriedRestingHr("2026-09-01", known)).toBeNull();
  });
});

describe("estimateRestingHr", () => {
  /** A 1,440-minute day: `night` bpm for the first 7 h, `day` bpm after, with steps on every 10th awake minute. */
  const day = (night: number | null, awake: number) => {
    const hr: (number | null)[] = Array.from({ length: 1440 }, (_, m) => (m < 420 ? night : awake));
    const steps: number[] = Array.from({ length: 1440 }, (_, m) => (m >= 420 && m % 10 === 0 ? 40 : 0));
    return { hr, steps };
  };

  it("is the lowest 30-minute mean of still minutes, the night included", () => {
    const { hr, steps } = day(64, 88);
    expect(estimateRestingHr(hr, steps, START, [])).toBe(64);
  });

  it("leaves out minutes near steps and inside workouts", () => {
    // Awake only: every 10th minute has steps, so 5 of each 10 minutes are still (±2 minutes): 15 in a 30-minute window,
    // under the 20 needed. Nothing qualifies.
    const { hr, steps } = day(null, 88);
    expect(estimateRestingHr(hr, steps, START, [])).toBeNull();
    // Without the steps the awake hours qualify.
    expect(estimateRestingHr(hr, new Array(1440).fill(0), START, [])).toBe(88);
    // A quiet hour of 70 bpm inside a workout doesn't count.
    const quiet = hr.map((v, m) => (m >= 600 && m < 660 ? 70 : v));
    const noSteps = new Array(1440).fill(0);
    expect(estimateRestingHr(quiet, noSteps, START, [])).toBe(70);
    expect(estimateRestingHr(quiet, noSteps, START, [{ start: START + 600 * 60, end: START + 660 * 60 }])).toBe(88);
  });

  it("needs 20 resting minutes in a window and a plausible 30–120 bpm result", () => {
    const sparse: (number | null)[] = Array.from({ length: 1440 }, (_, m) => (m % 2 === 0 ? 60 : null)); // 15 per window
    expect(estimateRestingHr(sparse, [], START, [])).toBeNull();
    expect(estimateRestingHr(new Array(1440).fill(25), [], START, [])).toBeNull();
    expect(estimateRestingHr(new Array(1440).fill(125), [], START, [])).toBeNull();
    expect(estimateRestingHr([], [], START, [])).toBeNull();
  });
});

describe("dayRestingHr", () => {
  it("is Fitbit's value whenever there is one", () => {
    expect(dayRestingHr(58, 52, [])).toBe(58);
    expect(dayRestingHr(58, null, [6, 6])).toBe(58);
    expect(dayRestingHr(null, null, [6, 6, 6, 6, 6])).toBeNull();
  });
  it("moves the estimate up by the average gap of the nights before, so a late value doesn't lift Recovery", () => {
    expect(dayRestingHr(null, 52, [5, 6, 6, 7, 6])).toBe(58);
    expect(dayRestingHr(null, 52, [5, 5, 6, 6, 5, 6])).toBe(58); // 5.5, whole bpm
  });
  it("keeps the plain estimate under 5 nights, and for someone whose days never carry Fitbit's value", () => {
    expect(dayRestingHr(null, 52, [])).toBe(52);
    expect(dayRestingHr(null, 52, [6, 6, 6, 6])).toBe(52);
    expect(dayRestingHr(null, 52, [0, 0, 0, 0, 0])).toBe(52);
  });
});

describe("a day whose Fitbit value is missing, through the pipeline", () => {
  const [TODAY, TZ, DAYS] = ["2026-10-02", "Asia/Kolkata", 20];
  /** The demo's last `days` with Fitbit's resting HR kept on `keep` days (0 the first); today's row and what the screens load. */
  async function scored(keep: (i: number) => boolean, days = DAYS) {
    const store = new MemoryStore();
    const profile = await seedDemo(store, { today: TODAY, timeZone: TZ, days });
    const fitbit = (await store.allMetrics()).find((m) => m.day === TODAY)!.rhrBpm!;
    const kept = new Set(Array.from({ length: days }, (_, i) => i).filter(keep).map((i) => addDays(TODAY, i + 1 - days)));
    await store.upsertMetrics((await store.allMetrics()).map((m) => (kept.has(m.day) ? m : { ...m, rhrBpm: null })));
    await runPipeline(store, profile, { today: TODAY });
    const row = (await store.getScores(TODAY))!;
    const ctx = { store, profile, timeZone: TZ, today: TODAY, now: 0, sync: { lastSyncTs: null, firstDay: null, lastError: null } };
    return { fitbit, estimate: row.sessionRhrBpm!, recovery: row.recovery!, monitor: row.health_monitor!, shown: (await loadDays(ctx, TODAY, TODAY)).get(TODAY)!.rhr };
  }

  it("scores and shows the estimate on Fitbit's scale, so Recovery stays near where Fitbit's own value puts it", async () => {
    const [late, onTime] = [await scored((i) => i < DAYS - 1), await scored(() => true)];
    expect(late.fitbit - late.estimate).toBeGreaterThanOrEqual(3);
    const rhr = late.recovery.inputs.rhr!;
    expect(Math.abs(rhr - late.fitbit)).toBeLessThanOrEqual(1);
    expect(late.shown).toBe(rhr);
    if (late.monitor.reason !== null) throw new Error("no health monitor");
    expect(late.monitor.vitals.find((v) => v.key === "restingHr")?.value).toBe(rhr);
    expect(onTime.shown).toBe(onTime.fitbit);
    expect(Math.abs(late.recovery.value! - onTime.recovery.value!)).toBeLessThan(5);
  });

  it("still has a resting HR and a Recovery for someone who got Fitbit's value on a few days only", async () => {
    const r = await scored((i) => i < 3);
    expect(r.recovery.value).toBeTypeOf("number");
    expect(r.recovery.inputs.rhr).toBeGreaterThanOrEqual(r.estimate);
    expect(r.shown).toBe(r.recovery.inputs.rhr);
  });

  it("stays level with its baseline when Fitbit's value comes now and then: no drop in Recovery at the fifth", async () => {
    // Every 12 days, the fifth nine days before today.
    const rare = await scored((i) => i > 0 && i % 12 === 0, 70);
    const never = await scored(() => false, 70);
    expect(Math.abs(rare.recovery.value! - never.recovery.value!)).toBeLessThan(5);
  });

  it("keeps the plain estimate, and a Recovery on it, for someone whose days never carry Fitbit's", async () => {
    const r = await scored(() => false);
    expect(r.recovery.inputs.rhr).toBe(r.estimate);
    expect(r.recovery.value).toBeTypeOf("number");
    expect(r.shown).toBe(r.estimate);
  });
});

describe("resolveRestingHr", () => {
  const est = (v: number | null) => () => v;
  it("daily → session → carried → estimated → default", () => {
    expect(resolveRestingHr(70, 66, 75, est(80), 60)).toEqual({ restingHr: 70, source: "daily" });
    expect(resolveRestingHr(null, 66, 75, est(80), 60)).toEqual({ restingHr: 66, source: "session" });
    expect(resolveRestingHr(null, null, 75, est(80), 60)).toEqual({ restingHr: 75, source: "carried" });
    expect(resolveRestingHr(null, null, null, est(80), 60)).toEqual({ restingHr: 80, source: "estimated" });
    expect(resolveRestingHr(null, null, null, est(null), 60)).toEqual({ restingHr: 60, source: "default" });
  });
});

// Recovery's baselines in the fold: a lasting change of level is learned, a single odd night barely counts.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type Metrics, type Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline, type RecoveryRow } from "@/pipeline";

const TZ = "UTC";
const TODAY = "2026-10-07";
const PROFILE: Profile = { birthDate: "1990-06-01", sex: "male", maxHr: null, heightCm: 180, timeZone: TZ };

/** A level ± 8 %. */
const around = (level: number) => (i: number) => level * (1 + 0.08 * Math.sin(i * 2.1));

/** `days` nights of 8 h; resting HR from `rhrAt(i)`, HRV from `hrvAt(i)`, ms, null for a night without. */
async function recoveries(days: number, rhrAt: (i: number) => number, hrvAt: (i: number) => number | null = around(50)) {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  const first = addDays(TODAY, 1 - days);
  const metrics: Metrics[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(first, i);
    const wake = localMidnight(day, TZ) + 7 * 3600;
    const bed = wake - 8 * 3600;
    await store.upsertSessions(
      [{ id: `s-${day}`, day, startTs: bed, endTs: wake, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 480, awakeMin: 0, deepMin: 80, lightMin: 290, remMin: 110 }],
      [
        { sessionId: `s-${day}`, startTs: bed, endTs: bed + 80 * 60, stage: "deep" },
        { sessionId: `s-${day}`, startTs: bed + 80 * 60, endTs: bed + 190 * 60, stage: "rem" },
        { sessionId: `s-${day}`, startTs: bed + 190 * 60, endTs: wake, stage: "light" },
      ],
    );
    await store.putHr(Array.from({ length: 480 }, (_, m) => ({ ts: bed + m * 60, bpm: 55 })));
    metrics.push({ ...emptyMetrics(day), hrvMs: hrvAt(i), rhrBpm: rhrAt(i), respBpm: 15 });
  }
  await store.upsertMetrics(metrics);
  await runPipeline(store, PROFILE, { today: TODAY });
  return Promise.all(metrics.map(async (m) => (await store.getScores(m.day))!.recovery as RecoveryRow));
}

describe("Recovery's baselines", () => {
  it("learn a lasting change of level instead of judging every later night against the old one", async () => {
    const rows = await recoveries(100, (i) => (i < 40 ? 58 : 72) + (i % 3) - 1);
    expect(rows[39].baselines.rhr!.mean).toBeCloseTo(58, 0);
    expect(rows[99].baselines.rhr!.mean).toBeGreaterThan(70);
  });

  it("barely move on one odd night", async () => {
    const rows = await recoveries(42, (i) => (i === 40 ? 85 : 58 + (i % 3) - 1));
    expect(Math.abs(rows[41].baselines.rhr!.mean - rows[40].baselines.rhr!.mean)).toBeLessThan(0.5);
  });

  it("are Provisional until both HRV's and resting HR's hold 14 nights", async () => {
    const rows = await recoveries(20, () => 58);
    expect(rows[0]).toMatchObject({ value: null, reason: "calibrating" });
    expect(rows[1].value).toBeTypeOf("number");
    expect(rows[13].provisional).toBe(true);
    expect(rows[14].provisional).toBe(false);
  });

  it("read as stale after more than 14 nights without a value, then learn anew, Provisional until they hold 14 again", async () => {
    const rows = await recoveries(46, () => 58, (i) => (i < 20 ? around(50)(i) : i < 35 ? null : around(40)(i)));
    expect(rows[20]).toMatchObject({ value: null, reason: "no_hrv_last_night" });
    expect(rows[35]).toMatchObject({ stale: ["hrv"], provisional: true });
    expect(rows[36]).toMatchObject({ stale: [], provisional: true });
    expect(rows[40].baselines.hrv!.mean).toBeLessThan(45); // five nights back: past half way from 50 to 40
    expect(rows[44].provisional).toBe(true);
    expect(rows[45].provisional).toBe(false);
  });

  it("learn a resting HR that is always under 30 or over 120", async () => {
    for (const bpm of [28, 125]) {
      const rows = await recoveries(16, () => bpm);
      expect(rows[1].value).toBeTypeOf("number");
      expect(rows[15].provisional).toBe(false);
    }
  });

  it("learn an HRV that is always low, down to Health Connect's lowest, 1 ms", async () => {
    const low = await recoveries(30, () => 58, around(6));
    expect(low.slice(1).every((r) => typeof r.value === "number")).toBe(true);
    expect(low[29].baselines.hrv!.mean).toBeCloseTo(6, 0);
    expect(low[29].provisional).toBe(false);
    expect((await recoveries(3, () => 58, () => 1))[2].value).toBeTypeOf("number");
  });

  it("learn an HRV that is always high, past Health Connect's 200 ms, as Google Health gives it", async () => {
    const high = await recoveries(30, () => 58, around(300));
    expect(high.slice(1).every((r) => typeof r.value === "number")).toBe(true);
    expect(high[29].baselines.hrv!.mean / 300).toBeCloseTo(1, 1);
    expect(high[29].provisional).toBe(false);
  });

  it("are shown in ms and bpm: HRV's centre is e to its ln centre, its σ the same share of it", async () => {
    const { hrv, rhr } = (await recoveries(40, () => 58))[39].baselines;
    expect(hrv!.mean).toBeCloseTo(50, 0);
    expect(hrv!.sd / hrv!.mean).toBeCloseTo(0.1, 2); // the floor: 1.253 × 0.08
    expect(rhr).toMatchObject({ mean: 58, sd: 2.506 });
  });
});

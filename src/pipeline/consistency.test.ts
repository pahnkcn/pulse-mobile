// Sleep Consistency through the pipeline: it must see bedtimes before midnight as well as after it.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline, type SleepRow } from "@/pipeline";

const TZ = "UTC";
const TODAY = "2026-10-07";
const PROFILE: Profile = { birthDate: "1986-06-01", sex: "male", maxHr: null, heightCm: 178, timeZone: TZ };

/**
 * Ten nights; `night(i)` gives bed and wake in hours after the wake day's midnight (a bed before midnight is negative), or
 * null for a night that wasn't recorded. `nap(i)`: half an hour asleep at 14:00. `worn(m)`: the minutes with heart rate.
 */
async function sleepRow(
  night: (i: number) => { bed: number; wake: number } | null,
  { nap = () => false, worn = () => true }: { nap?: (i: number) => boolean; worn?: (minute: number) => boolean } = {},
): Promise<SleepRow> {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  for (let i = 0; i < 10; i++) {
    const day = addDays(TODAY, i - 9);
    const midnight = localMidnight(day, TZ);
    await store.putHr(Array.from({ length: 1440 }, (_, m) => ({ ts: midnight + m * 60, bpm: m < 420 ? 55 : 75 })).filter((_, m) => worn(m)));
    await store.upsertMetrics([{ ...emptyMetrics(day), steps: 6000, rhrBpm: 58, hrvMs: 45 }]);
    if (nap(i)) {
      const startTs = midnight + 14 * 3600;
      await store.upsertSessions([{ id: `nap-${i}`, day, startTs, endTs: startTs + 1800, isMain: false, processed: true, stagesStatus: null, asleepMin: 30, awakeMin: 0, deepMin: null, lightMin: null, remMin: null }], []);
    }
    const slept = night(i);
    if (!slept) continue;
    const [startTs, endTs] = [midnight + slept.bed * 3600, midnight + slept.wake * 3600];
    const id = `night-${i}`;
    await store.upsertSessions(
      [{ id, day, startTs, endTs, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: (endTs - startTs) / 60, awakeMin: 0, deepMin: 60, lightMin: (endTs - startTs) / 60 - 160, remMin: 100 }],
      [
        { sessionId: id, startTs, endTs: startTs + 3600, stage: "deep" },
        { sessionId: id, startTs: startTs + 3600, endTs: startTs + 9600, stage: "rem" },
        { sessionId: id, startTs: startTs + 9600, endTs, stage: "light" },
      ],
    );
  }
  await runPipeline(store, PROFILE, { today: TODAY });
  return (await store.getScores(TODAY))!.sleep as SleepRow;
}

describe("Sleep Consistency", () => {
  it("reads 100 for the same bed and wake time every night", async () => {
    expect((await sleepRow(() => ({ bed: -1, wake: 7 }))).consistency).toBe(100);
  });

  it("falls when the bedtime swings before midnight and the wake time does not", async () => {
    // 19:00 one night, 23:59 the next: nearly five hours apart.
    const swings = await sleepRow((i) => ({ bed: i % 2 ? -5 : -1 / 60, wake: 7 }));
    expect(swings.consistency).toBeLessThan(70);
  });

  it("is the Sleep Regularity Index, on 0-100", async () => {
    const s = await sleepRow((i) => ({ bed: i % 2 ? -3 : -0.25, wake: 7 }));
    expect(s.consistency).toBeCloseTo(s.sri!, 0);
  });

  it("keeps its value when the band is worn only to bed", async () => {
    const s = await sleepRow(() => ({ bed: -1, wake: 7 }), { worn: (m) => m < 8 * 60 || m >= 22 * 60 });
    expect(s.consistency).toBe(100);
  });

  it("skips a night that wasn't recorded, also after an afternoon nap", async () => {
    // With the nap counted as that night's sleep, the night read as awake from end to end: 76.
    const s = await sleepRow((i) => (i === 8 ? null : { bed: -1, wake: 7 }), { nap: (i) => i === 7 });
    expect(s.consistency).toBe(100);
  });

  it("has no value without a recorded night", async () => {
    // Heart rate alone would read as awake at every minute: a perfectly regular 100.
    expect((await sleepRow(() => null)).consistency).toBeNull();
  });
});

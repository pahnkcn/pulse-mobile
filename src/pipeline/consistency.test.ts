// Sleep Consistency through the pipeline: it must see bedtimes before midnight as well as after it.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline, type SleepRow } from "@/pipeline";

const TZ = "UTC";
const TODAY = "2026-10-07";
const PROFILE: Profile = { birthDate: "1986-06-01", sex: "male", maxHr: null, heightCm: 178, timeZone: TZ };

/** Ten nights; `night(i)` gives bed and wake in hours after the wake day's midnight (a bed before midnight is negative). */
async function sleepRow(night: (i: number) => { bed: number; wake: number }): Promise<SleepRow> {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  for (let i = 0; i < 10; i++) {
    const day = addDays(TODAY, i - 9);
    const midnight = localMidnight(day, TZ);
    const { bed, wake } = night(i);
    const [startTs, endTs] = [midnight + bed * 3600, midnight + wake * 3600];
    const id = `night-${i}`;
    await store.putHr(Array.from({ length: 1440 }, (_, m) => ({ ts: midnight + m * 60, bpm: m < 420 ? 55 : 75 })));
    await store.upsertMetrics([{ ...emptyMetrics(day), steps: 6000, rhrBpm: 58, hrvMs: 45 }]);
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
});

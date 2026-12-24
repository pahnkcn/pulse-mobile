// A night above Health Connect's 200 ms, filled from the Google Health API: it scores as if Health Connect had carried
// it, Health Connect's own value wins, and a re-import keeps it.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type HealthRecord, type Metrics, type Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { lastRun, runPipeline } from "@/pipeline";

const TZ = "Asia/Bangkok";
const TODAY = "2026-10-12";
const PROFILE: Profile = { birthDate: "1990-06-01", sex: "male", maxHr: null, heightCm: 180, timeZone: TZ };
const DAYS = Array.from({ length: 37 }, (_, i) => addDays(TODAY, i - 36));
/** The first night and the last are above 200 ms, the rest around 150. */
const HRV = new Map(DAYS.map((d, i) => [d, i === 0 ? 231 : i === 36 ? 214 : Math.round(150 + 30 * Math.sin(i * 2.1))]));

/** Each day's night, resting HR and breathing; HRV as Health Connect passes it on. */
async function phone(hrvOf: (ms: number) => number | null) {
  const store = new MemoryStore();
  const metrics: Metrics[] = [];
  for (const day of DAYS) {
    const endTs = localMidnight(day, TZ) + 6 * 3600;
    const startTs = endTs - 8 * 3600;
    await store.upsertSessions([{ id: `s-${day}`, day, startTs, endTs, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 480, awakeMin: 0, deepMin: 90, lightMin: 270, remMin: 120 }], [
      { sessionId: `s-${day}`, startTs, endTs: startTs + 90 * 60, stage: "deep" },
      { sessionId: `s-${day}`, startTs: startTs + 90 * 60, endTs: startTs + 210 * 60, stage: "rem" },
      { sessionId: `s-${day}`, startTs: startTs + 210 * 60, endTs, stage: "light" },
    ]);
    await store.putHr(Array.from({ length: 480 }, (_, m) => ({ ts: startTs + m * 60, bpm: 50 })));
    metrics.push({ ...emptyMetrics(day), hrvMs: hrvOf(HRV.get(day)!), rhrBpm: 52, respBpm: 15 });
  }
  await store.upsertMetrics(metrics);
  return { store, metrics };
}
const upTo200 = (ms: number) => (ms <= 200 ? ms : null);
const fromGoogle = (day: string, ms: number): HealthRecord => ({ id: `hrv:${day}`, kind: "hrv", ts: localMidnight(day, TZ), day, data: { ms } });
const run = (store: MemoryStore) => runPipeline(store, PROFILE, { today: TODAY });
const scores = async (store: MemoryStore) => JSON.stringify(await store.scoresIn({ from: DAYS[0], to: TODAY }));
const recovery = async (store: MemoryStore, day: string) => (await store.getScores(day))!.recovery!;

describe("a night's HRV from Google Health", () => {
  it("scores the night, and every day after it, as Health Connect's would", async () => {
    const { store } = await phone(upTo200);
    await run(store);
    expect(await recovery(store, TODAY)).toMatchObject({ value: null, reason: "no_hrv_last_night" });

    // Last night alone resumes near the end; an old night replays every day.
    await store.upsertHealthRecords([fromGoogle(TODAY, 214)]);
    await run(store);
    expect(lastRun.stage2From > addDays(TODAY, -20)).toBe(true);
    expect((await recovery(store, TODAY)).inputs.hrv).toBe(214);
    expect((await recovery(store, TODAY)).value).toBeGreaterThan(50);
    await store.upsertHealthRecords([fromGoogle(DAYS[0], 231)]);
    await run(store);
    expect(lastRun.stage2From <= DAYS[0]).toBe(true);

    const { store: whole } = await phone((ms) => ms);
    await run(whole);
    expect(await scores(store)).toBe(await scores(whole));
  });

  it("gives way to Health Connect's own value, outlives a re-import, and goes when it is removed", async () => {
    const { store, metrics } = await phone(upTo200);
    // Yesterday has Health Connect's value; the first night has none.
    const yesterday = addDays(TODAY, -1);
    await store.upsertHealthRecords([fromGoogle(yesterday, 999), fromGoogle(DAYS[0], 231)]);
    await run(store);
    expect((await recovery(store, yesterday)).inputs.hrv).toBe(HRV.get(yesterday));
    expect((await recovery(store, DAYS[0])).inputs.hrv).toBe(231);

    await store.clearImported({ from: DAYS[0], to: TODAY }, localMidnight(DAYS[0], TZ) - 86_400, localMidnight(addDays(TODAY, 1), TZ));
    const { store: fresh } = await phone(upTo200);
    await store.upsertSessions(await fresh.allSessions(), []);
    await store.upsertMetrics(metrics);
    await run(store);
    expect((await recovery(store, DAYS[0])).inputs.hrv).toBe(231);

    await store.deleteHealthRecords();
    await run(store);
    expect((await recovery(store, DAYS[0])).inputs.hrv).toBeNull();
  });
});

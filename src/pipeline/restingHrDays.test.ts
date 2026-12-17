/// <reference types="node" />
// The resting heart rate line (restingHr.ts) through the whole pipeline, over the 180-day demo seed: days without
// Fitbit's value, the value arriving late, and the value starting partway through the history.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { ScoreRow } from "@/data/store";
import type { Metrics, Profile } from "@/data/types";
import { addDays } from "@/lib/time";
import { lastRun, runPipeline } from "@/pipeline";
import { ownRestingHr } from "./restingHr";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const FIRST = "2026-04-06";
const NOW = Date.parse("2026-10-02T14:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };
/** Fitbit's value starts here in the late history. */
const LATE = addDays(FIRST, 120);

const run = (store: MemoryStore) => runPipeline(store, PROFILE, { today: TODAY });
const rowsOf = (store: MemoryStore) => store.scoresIn({ from: "0000-00-00", to: "9999-99-99" });
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The demo history, keeping Fitbit's value only on the days `has` says. */
async function seeded(has: (day: string) => boolean) {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  await store.upsertMetrics((await store.allMetrics()).filter((m) => !has(m.day)).map((m) => ({ ...m, rhrBpm: null })));
  return store;
}

let full: MemoryStore;
let want: Map<string, ScoreRow>;
let fitbit: Map<string, Metrics>;
beforeAll(async () => {
  full = await seeded(() => true);
  await run(full);
  want = new Map((await rowsOf(full)).map((r) => [r.day, r]));
  fitbit = new Map((await full.allMetrics()).map((m) => [m.day, m]));
}, 60_000);

/** Every day's Recovery against the full history's, on the days `on` says. */
const recoveryOff = (rows: ScoreRow[], on: (day: string) => boolean) =>
  rows.flatMap((r) => (on(r.day) && r.recovery?.value != null && want.get(r.day)?.recovery?.value != null ? [r.recovery.value - want.get(r.day)!.recovery!.value!] : []));
const rhrStatus = (r: ScoreRow | undefined) => (r?.health_monitor?.reason === null ? r.health_monitor.vitals.find((v) => v.key === "restingHr")?.status : undefined);

describe("days without Fitbit's value", () => {
  // Every seventh day, and the newest ones, which is where a late value is missed.
  const missing = (day: string) => day > addDays(TODAY, -4) || (Date.parse(day) / 86_400_000) % 7 === 3;
  let store: MemoryStore;
  let rows: ScoreRow[];
  beforeAll(async () => {
    store = await seeded((d) => !missing(d));
    await run(store);
    rows = await rowsOf(store);
  }, 60_000);

  it("are scored on a stand-in close to what Fitbit would have said", () => {
    // Recovery read 9.5 points too high on these days while they were scored on the sleeping pulse.
    const days = rows.filter((r) => missing(r.day) && r.sessionRhrBpm != null && r.day > FIRST);
    expect(days.length).toBeGreaterThan(20);
    for (const r of days) expect(ownRestingHr(null, r.strain)?.source, r.day).toBe("standIn");
    const off = days.flatMap((r) => (fitbit.get(r.day)?.rhrBpm == null ? [] : [r.strain!.restingHr - fitbit.get(r.day)!.rhrBpm!]));
    expect(mean(off.map(Math.abs))).toBeLessThan(1.5);

    const recovery = recoveryOff(rows, missing);
    expect(mean(recovery.map(Math.abs))).toBeLessThan(3);
    expect(Math.abs(mean(recovery))).toBeLessThan(1.5);
    const judged = days.filter((r) => rhrStatus(want.get(r.day)));
    expect(judged.filter((r) => rhrStatus(r) !== rhrStatus(want.get(r.day))).length).toBeLessThanOrEqual(2);
  });

  it("leave the other days' usual range where it was", () => {
    const recovery = recoveryOff(rows, (d) => !missing(d));
    expect(Math.abs(mean(recovery))).toBeLessThan(0.5);
  });

  it("settle: a second run redoes no day", async () => {
    const before = JSON.stringify(rows);
    expect((await run(store)).stage1Reran).toBe(0);
    expect(JSON.stringify(await rowsOf(store))).toBe(before);
  });

  it("take Fitbit's value when it comes, today's in an incremental run, and end up as if it had never been late", async () => {
    await store.upsertMetrics([...fitbit.values()].filter((m) => missing(m.day) && m.day !== TODAY));
    await run(store);
    const first = lastRun.stage2From;
    expect(ownRestingHr(null, (await store.getScores(TODAY))!.strain)?.source).toBe("standIn");

    await store.upsertMetrics([fitbit.get(TODAY)!]);
    await run(store);
    // Only today rested on the value, and nothing before it is scored again.
    expect(lastRun.stage1Days).toEqual([TODAY]);
    expect(lastRun.stage2From > first).toBe(true);
    expect(JSON.stringify(await rowsOf(store))).toBe(JSON.stringify(await rowsOf(full)));
    expect(JSON.stringify(await store.getReports())).toBe(JSON.stringify(await full.getReports()));
  }, 60_000);

  it("follow an earlier night that changes, and an incremental run ends where a full one does", async () => {
    const day = addDays(TODAY, -3);
    const withoutToday = () => seeded((d) => d !== TODAY);
    /** Three nights ago gains two hours of a much lower pulse, all after midnight. */
    const change = async (s: MemoryStore) => {
      const main = (await s.allSessions()).find((x) => x.day === day && x.isMain)!;
      await s.putHr(Array.from({ length: 720 }, (_, i) => ({ ts: main.endTs - 3 * 3600 + i * 10 + 1, bpm: 35 })));
      await s.markIntradayDirty([day]);
    };
    const inc = await withoutToday();
    await run(inc);
    const before = { night: (await inc.getScores(day))!.sessionRhrBpm!, today: (await inc.getScores(TODAY))!.strain!.restingHr };
    await change(inc);
    await run(inc);
    // The usual night fell with it, so last night stands higher above the usual one.
    expect((await inc.getScores(day))!.sessionRhrBpm).toBeLessThan(before.night);
    expect((await inc.getScores(TODAY))!.strain!.restingHr).toBeGreaterThan(before.today);

    const once = await withoutToday();
    await change(once);
    await run(once);
    const [a, b] = [await rowsOf(inc), await rowsOf(once)];
    for (const [i, r] of b.entries()) expect(a[i], r.day).toEqual(r);
  }, 60_000);
});

describe("Fitbit's value starting partway", () => {
  let late: ScoreRow[];
  let never: ScoreRow[];
  let store: MemoryStore;
  beforeAll(async () => {
    store = await seeded((d) => d >= LATE);
    await run(store);
    late = await rowsOf(store);
    const without = await seeded(() => false);
    await run(without);
    never = await rowsOf(without);
  }, 120_000);

  it("is never an estimate for someone Fitbit gave no value: the sleeping pulse is their line", () => {
    for (const r of never) {
      const own = ownRestingHr(null, r.strain);
      expect(own, r.day).toEqual(r.sessionRhrBpm == null ? null : { bpm: r.sessionRhrBpm, source: "session" });
      expect(r.recovery!.inputs.rhr, r.day).toBe(own?.bpm ?? null);
    }
  });

  it("changes nothing in the days before it", () => {
    const before = (rows: ScoreRow[]) => JSON.stringify(rows.filter((r) => r.day < LATE).map((r) => [r.day, r.strain!.restingHr, r.recovery!.value, r.recovery!.inputs, r.health_monitor, r.healthspan]));
    expect(before(late)).toBe(before(never));
  });

  it("is no change in the person: Recovery and Health Monitor carry on as if it had always been there", () => {
    // The first month read 7 to 16 points too low, and Health Monitor flagged most of the first week as high.
    const month = recoveryOff(late, (d) => d >= LATE && d < addDays(LATE, 30));
    expect(month.length).toBeGreaterThan(20);
    expect(Math.abs(mean(month))).toBeLessThan(2);
    const firstWeek = late.filter((r) => r.day >= LATE && r.day < addDays(LATE, 7));
    const high = (rows: (ScoreRow | undefined)[]) => rows.filter((r) => rhrStatus(r) === "high").length;
    expect(high(firstWeek)).toBeLessThanOrEqual(high(firstWeek.map((r) => want.get(r.day))) + 1);
  });

  it("is no change in the reports: the week it starts is compared with the one before on one level", async () => {
    const reports = async (s: MemoryStore) => new Map((await s.getReports()).map((r) => [r.period, r.data]));
    const [got, always] = [await reports(store), await reports(full)];
    const around = [...always.values()].filter((r) => r.end >= LATE && r.start <= addDays(LATE, 35) && r.deltas.rhr !== null);
    expect(around.length).toBeGreaterThan(4);
    for (const r of around) expect(Math.abs(got.get(r.period)!.deltas.rhr! - r.deltas.rhr!), r.period).toBeLessThan(1.5);
  });
});

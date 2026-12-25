// Pulse Mobile's extras on halo's queries, over the 180-day demo seed.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Profile } from "@/data/types";
import { addDays } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import { dayStrainOf } from "./common";
import type { QueryCtx } from "./ctx";
import { getNap, getRecoveryExtras, getSleepExtras } from "./mobileExtras";
import { getSleep } from "./sleep";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const NOW = Date.parse("2026-10-02T14:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };
let store: MemoryStore;
let ctx: QueryCtx;

beforeAll(async () => {
  store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  await runPipeline(store, PROFILE, { today: TODAY });
  ctx = { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: { lastSyncTs: NOW, firstDay: addDays(TODAY, -179), lastError: null } };
}, 120_000);

describe("getRecoveryExtras", () => {
  it("gives the four rows against your usual, each opening its Trend View, and chips from the day before", async () => {
    const day = addDays(TODAY, -1);
    const { summary, behaviors } = await getRecoveryExtras(day, ctx);
    expect(summary.map((k) => k.key)).toEqual(["hrv", "rhr", "resp", "sleep"]);
    for (const k of summary) expect(k.href).toBe(`/trend/${k.key}`);
    // The night vitals against the baselines Recovery scored them by, named so; Sleep Performance against its 30 days.
    const { baselines } = (await store.scoresIn({ from: day, to: day }))[0].recovery!;
    for (const [i, key] of (["hrv", "rhr", "resp"] as const).entries()) expect(summary[i], key).toMatchObject({ average: baselines[key]!.mean, averageLabel: "usual" });
    expect(summary[3].average).toBeGreaterThan(0);
    expect(summary[3]).not.toHaveProperty("averageLabel");
    for (const c of behaviors) expect(["up", "down", "neutral"]).toContain(c.effect);
  });

  it("tones a chip by the behaviour's clear effect on the next day's Recovery, and leaves it neutral without one", async () => {
    const rows = await store.scoresIn({ from: addDays(TODAY, -121), to: TODAY });
    const hard = new Set(rows.filter((r) => Math.round(dayStrainOf(r.strain) ?? 0) >= 33).map((r) => r.day));
    const day = rows.findLast((r) => hard.has(addDays(r.day, -1)) && r.recovery?.value != null)!.day;
    // Recovery swings 0 to 16 points whatever was done, and moves by `effect` on the morning after a hard day.
    const chip = async (effect: number) => {
      for (const [i, r] of rows.entries()) if (r.recovery?.value != null) await store.putScores({ ...r, recovery: { ...r.recovery, value: 50 + (i % 5) * 4 + (hard.has(addDays(r.day, -1)) ? effect : 0) } });
      return (await getRecoveryExtras(day, ctx)).behaviors.find((b) => b.key === "strain7")?.effect;
    };
    const said = [await chip(20), await chip(-20), await chip(0)];
    for (const r of rows) await store.putScores(r);
    expect(said).toEqual(["up", "down", "neutral"]);
  });
});

describe("getSleepExtras", () => {
  it("gives restorative minutes and the efficiency card, with wake spells inside the night", async () => {
    const day = addDays(TODAY, -1);
    const sleep = await getSleep(day, ctx);
    const { restorative, efficiency } = await getSleepExtras(day, ctx, sleep.stages);
    expect(restorative.value!.minutes).toBeGreaterThan(0);
    const e = efficiency.value!;
    expect(e.pct).toBeGreaterThan(0);
    expect(e.pct).toBeLessThanOrEqual(100);
    for (const w of e.wakes) {
      expect(w.at).toBeGreaterThan(0);
      expect(w.at + w.width).toBeLessThanOrEqual(1);
    }
  });
});

describe("getNap", () => {
  it("opens a nap and refuses a main sleep or an unknown id", async () => {
    const sessions = await store.allSessions();
    const main = sessions.find((s) => s.isMain)!;
    expect(await getNap(main.id, ctx)).toBeNull();
    expect(await getNap("nope", ctx)).toBeNull();
    const nap = sessions.find((s) => !s.isMain);
    if (nap) expect((await getNap(nap.id, ctx))!.hours.value!.asleepMin).toBeGreaterThan(0);
  });

  it("measures a nap's stages as the Sleep page measures a night's", async () => {
    const day = addDays(TODAY, -1);
    const night = (await store.allSessions()).find((s) => s.isMain && s.day === day)!;
    const segments = (await store.segmentsFor([night.id])).map((g) => ({ ...g, sessionId: "nap" }));
    await store.upsertSessions([{ ...night, id: "nap", isMain: false }], segments);
    expect((await getNap("nap", ctx))!.stages!.value!.rows).toEqual((await getSleep(day, ctx)).stages!.value!.rows);
  });
});

// Sleep's stages and marks over 60 days of the demo seed.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import type { Profile } from "@/data/types";
import { SLEEP_MARKS, sleepStatus } from "@/lib/bands";
import { addDays } from "@/lib/time";
import { runPipeline } from "@/pipeline";
import type { QueryCtx } from "./ctx";
import { getSleep } from "./sleep";
import { getTrendView } from "./trendView";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const NOW = Date.parse("2026-10-02T10:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };

let ctx: QueryCtx;
beforeAll(async () => {
  const store = new MemoryStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW, days: 60 });
  await runPipeline(store, PROFILE, { today: TODAY });
  ctx = { store, profile: PROFILE, timeZone: TZ, today: TODAY, now: NOW, sync: await store.getSyncState() };
}, 120_000);

describe("the stages card", () => {
  it("gives REM, light and deep as shares of sleep, and time awake as a share of the night", async () => {
    const vm = await getSleep(TODAY, ctx);
    const rows = Object.fromEntries(vm.stages!.value!.rows.map((r) => [r.stage, r]));
    expect(rows.rem.pct + rows.light.pct + rows.deep.pct).toBeCloseTo(100, 6);
    const asleep = rows.rem.minutes + rows.light.minutes + rows.deep.minutes;
    expect(rows.deep.pct).toBeCloseTo((rows.deep.minutes / asleep) * 100, 6);
    expect(rows.awake.pct).toBeCloseTo((rows.awake.minutes / (asleep + rows.awake.minutes)) * 100, 6);
  });
});

describe("Sleep's marks", () => {
  it("call a night the same on the Sleep page and in the Trend View", async () => {
    for (const [stat, view] of [["hours", "hours_need"], ["consistency", "consistency"], ["efficiency", "efficiency"]] as const) {
      const trend = await getTrendView(view, TODAY, "m", 0, ctx);
      expect(trend.breakdown!.items.map((i) => i.detail)[0]).toBe(`${SLEEP_MARKS[view][0]}%+`);
      const counts = { optimal: 0, sufficient: 0, poor: 0 };
      for (let d = trend.from; d <= trend.to; d = addDays(d, 1)) {
        const row = (await getSleep(d, ctx)).summary.find((s) => s.key === stat)!;
        if (row.metric.value === null) continue;
        expect(row.status).toBe(sleepStatus(view, row.metric.value));
        counts[row.status!]++;
      }
      expect(Object.fromEntries(trend.breakdown!.items.map((i) => [i.key, i.value])), view).toEqual(counts);
    }
  }, 60_000);
});

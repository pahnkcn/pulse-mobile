import { expect, it } from "vitest";
import { openMemoryStore } from "@/data/memory";
import { emptyMetrics } from "@/data/types";
import { loadWorkoutStart } from "./workoutStart";

it("counts calories with the weight logged in Pulse, over an older one from Health Connect", async () => {
  const store = openMemoryStore();
  await store.upsertMetrics([{ ...emptyMetrics("2026-12-01"), weightKg: 80, rhrBpm: 55 }]);
  const ctx = {
    store,
    profile: { birthDate: "1990-01-01", sex: "male" as const, maxHr: null, heightCm: 180, timeZone: "UTC" },
    timeZone: "UTC",
    today: "2026-12-04",
    now: Date.parse("2026-12-04T09:00:00Z") / 1000,
    sync: { lastSyncTs: null, firstDay: null, lastError: null },
  };
  expect((await loadWorkoutStart(ctx)).body).toEqual({ age: 36, weightKg: 80, sex: "male" });
  await store.addLoggedEntries([{ id: "w-1", type: "weight", ts: ctx.now - 86_400, day: "2026-12-03", data: { kg: 84 }, createdAt: 0, source: "pulse" }]);
  expect(await loadWorkoutStart(ctx)).toMatchObject({ body: { weightKg: 84 }, restingHr: 55 });
});

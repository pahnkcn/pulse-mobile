// What a stat's arrow compares: whole days with whole days.
import { describe, expect, it } from "vitest";
import { against, RUNNING } from "./common";

describe("against", () => {
  it("carries the average, the range and the metric's good direction", () => {
    expect(against("down", { mean: 4, sd: 2 })).toEqual({ average: 4, sd: 2, direction: "down" });
    expect(against("up", { mean: 4 })).toEqual({ average: 4, direction: "up" });
  });
  it("keeps the average and drops the arrow for a running total", () => {
    expect(against("up", { mean: 9000, sd: 1500 }, true)).toEqual({ average: 9000, sd: 1500, direction: "none" });
  });
  it("knows which dashboard metrics build up through the day", () => {
    for (const key of ["steps", "calories", "strain", "stress", "azm", "active_minutes"]) expect(RUNNING.has(key), key).toBe(true);
    for (const key of ["hrv", "rhr", "sleep", "resp", "weight"]) expect(RUNNING.has(key), key).toBe(false);
  });
});

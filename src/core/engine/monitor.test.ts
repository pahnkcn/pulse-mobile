import { describe, expect, it } from "vitest";
import { judgeVital, nightsToRange } from "./monitor";

const rhr = { mean: 55, sd: 2, status: "trusted", nValid: 40 };
const hrv = { mean: 50, sd: 10, status: "trusted", nValid: 40 }; // σ of 0.2 in ln(ms)

describe("Health Monitor", () => {
  it("is in range within 2 σ of the nights before", () => {
    expect(judgeVital("restingHr", 58.9, rhr)).toEqual({ key: "restingHr", value: 58.9, range: { low: 51, high: 59 }, rangeSource: "pulse", status: "in_range", z: 1.95 });
    expect(judgeVital("restingHr", 59.1, rhr).status).toBe("high");
    expect(judgeVital("restingHr", 50.9, rhr).status).toBe("low");
  });
  it("reads HRV as a ratio, and never flags a high one", () => {
    const r = judgeVital("hrv", 90, hrv);
    expect(r.range).toEqual({ low: 33.52, high: 74.59 });
    expect(r.status).toBe("in_range");
    expect(judgeVital("hrv", 33, hrv).status).toBe("low");
  });
  it("has no range for a week, and a provisional one until two", () => {
    expect(judgeVital("restingHr", 70, null)).toMatchObject({ range: null, status: "no_data" });
    expect(judgeVital("restingHr", 70, { ...rhr, nValid: 6, status: "provisional" })).toMatchObject({ range: null, status: "no_data" });
    expect(judgeVital("restingHr", 70, { ...rhr, nValid: 7, status: "provisional" })).toMatchObject({ status: "high", provisional: true });
    expect(judgeVital("restingHr", 70, rhr).provisional).toBeUndefined();
  });
  it("counts the nights to a range down from seven, and never to none", () => {
    expect([null, { ...rhr, nValid: 1 }, { ...rhr, nValid: 6 }, rhr].map(nightsToRange)).toEqual([7, 6, 1, 1]);
  });
  it("keeps the range when last night has no value", () => {
    expect(judgeVital("restingHr", null, rhr)).toMatchObject({ value: null, range: { low: 51, high: 59 }, status: "no_data", z: null });
  });
});

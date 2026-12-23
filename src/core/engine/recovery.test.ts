import { describe, expect, it } from "vitest";
import type { BaselineState } from "@/core/scoring/types";
import { recovery, recoveryBand, respAdjust, squash, tempAdjust, zOf } from "./recovery";

/** A settled baseline whose σ is `sd` (the stored spread is σ / 1.253). */
const b = (baseline: number, sd: number): BaselineState => ({ baseline, spread: sd / 1.253, nValid: 30, nightsSinceUpdate: 0, status: "trusted" });
const base = { lnHrv: b(Math.log(50), 0.2), rhr: b(58, 3), resp: b(15, 0.7), temp: b(0, 0.4) };

describe("components", () => {
  it("place z on a curve that is steepest at the baseline and never reaches 0 or 100", () => {
    expect(squash(0)).toBe(50);
    expect(squash(1)).toBeCloseTo(88.08, 2);
    expect(squash(-1)).toBeCloseTo(11.92, 2);
    expect(squash(2.5)).toBeLessThan(100);
    expect(squash(-2.5)).toBeGreaterThan(0);
  });

  it("a raised respiratory rate or skin temperature only lowers the score; a low one is neutral", () => {
    expect([-2, 0, 1, 2, 3, 5].map(respAdjust).map(Math.abs)).toEqual([0, 0, 0, 5, 10, 10]);
    expect(Math.abs(tempAdjust(-1))).toBe(0);
    expect(tempAdjust(1)).toBeCloseTo(-2.99, 2);
    expect(tempAdjust(3)).toBeCloseTo(-8.74, 2);
    expect(tempAdjust(100)).toBe(-30);
  });
});

describe("recovery", () => {
  it("golden: HRV half an SD up, resting HR at baseline, sleep 80, respiration two SDs up", () => {
    // z counts 30/31 of itself over 30 nights: 0.4 · 72.47 + 0.3 · 50 + 0.3 · 80 − 4.68 = 63.31
    const r = recovery({ lnHrv: Math.log(50) + 0.1, rhr: 58, sleepScore: 80, resp: 16.4, base });
    expect(r.value).toBeCloseTo(63.31, 1);
  });

  it("a 1 bpm change in resting HR moves it by a few points, not by fifteen", () => {
    const at = (rhr: number) => recovery({ lnHrv: Math.log(50), rhr, sleepScore: 75, base }).value!;
    expect(at(57) - at(58)).toBeGreaterThan(0);
    expect(at(57) - at(58)).toBeLessThan(6);
  });

  it("tells a very good morning from a good one", () => {
    const at = (z: number) => recovery({ lnHrv: Math.log(50) + 0.2 * z, rhr: 58, sleepScore: 75, base }).value!;
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(-2)).toBeLessThan(at(-1));
  });

  it("more HRV never lowers Recovery; a higher resting HR never raises it", () => {
    const at = (hrv: number, rhr: number) => recovery({ lnHrv: Math.log(hrv), rhr, sleepScore: 75, base }).value!;
    for (let h = 20; h < 90; h += 2) expect(at(h + 2, 58)).toBeGreaterThanOrEqual(at(h, 58));
    for (let r = 50; r < 70; r++) expect(at(50, r + 1)).toBeLessThanOrEqual(at(50, r));
  });

  it("lists what it lacks; a baseline without a night counts as lacking and the adjustments never gate", () => {
    const none = { lnHrv: null, rhr: { ...b(75, 2), nValid: 0 }, resp: null, temp: null };
    expect(recovery({ lnHrv: null, rhr: 60, sleepScore: null, base: none })).toEqual({ value: null, missing: ["hrv", "hrvBaseline", "rhrBaseline", "sleepScore"] });
    expect(recovery({ lnHrv: Math.log(50), rhr: 58, sleepScore: 70, resp: null, base: { ...base, resp: null } }).value).toBeCloseTo(56);
  });

  it("clamps to [1, 100]", () => {
    expect(recovery({ lnHrv: 2, rhr: 99, sleepScore: 0, temp: 9, base }).value).toBe(1);
  });

  it("z is measured on the baseline's floored spread, twice as wide after one night", () => {
    expect(zOf(61, b(58, 3))).toBeCloseTo(30 / 31);
    expect(zOf(61, { ...b(58, 3), nValid: 1 })).toBeCloseTo(1 / 2);
  });

  it("a second night a little worse than the first is not red: one night says little about a person's usual", () => {
    const first = (value: number, floor: number): BaselineState => ({ baseline: value, spread: floor, nValid: 1, nightsSinceUpdate: 0, status: "calibrating" });
    const second = recovery({ lnHrv: Math.log(38), rhr: 60, sleepScore: 75, base: { lnHrv: first(Math.log(45), 0.08), rhr: first(58, 2), resp: null, temp: null } });
    expect(recoveryBand(second.value!)).toBe("medium");
  });
});

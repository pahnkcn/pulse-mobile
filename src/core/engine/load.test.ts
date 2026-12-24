import { describe, expect, it } from "vitest";
import { EMPTY_EWMA, ewmaStep, ewmaValue, type Load, loadDay, loadStatus, newLoadFold } from "./load";

/** The row after each day of `loads`, Recovery 60 unless given. */
const run = (loads: (number | null)[], recovery = 60): Load[] => {
  const f = newLoadFold();
  return loads.map((l) => loadDay(f, l, recovery));
};
const days = (n: number, load: (i: number) => number | null) => Array.from({ length: n }, (_, i) => load(i));

describe("the running mean", () => {
  it("is the mean of what was observed from the first day on, and keeps it across missing days", () => {
    let e = EMPTY_EWMA;
    expect(ewmaValue(e)).toBeNull();
    for (let i = 0; i < 3; i++) e = ewmaStep(e, 60, 42);
    expect(ewmaValue(e)).toBeCloseTo(60, 10);
    const w = e.w;
    for (let i = 0; i < 5; i++) e = ewmaStep(e, null, 42);
    expect(ewmaValue(e)).toBeCloseTo(60, 10);
    expect(e.w).toBeLessThan(w); // less sure, not lower
  });
});

describe("Training Load", () => {
  it("a steady plan reads 1.00 from the first day, not three times too high", () => {
    for (const r of run(days(60, () => 60))) expect(r.ratio).toBeCloseTo(1, 6);
  });
  it("a plan repeated every week stays in band and in one status, on every weekday", () => {
    const rows = run(days(120, (i) => (i % 7 >= 5 ? 90 : 0))).slice(60); // weekends only
    for (const r of rows) expect(r.ratio).toBeGreaterThan(0.95);
    for (const r of rows) expect(r.ratio).toBeLessThan(1.05);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["maintaining"]));
  });
  it("a week with the band off changes nothing; a week of rest lowers it", () => {
    const before = days(90, () => 60);
    expect(run([...before, ...days(7, () => null)]).at(-1)!.ratio).toBeCloseTo(1, 6);
    expect(run([...before, ...days(7, () => 0)]).at(-1)!.status).toBe("detraining");
  });
  it("doubling the load reads high within a week, and never very high; tripling does", () => {
    const step = (k: number) => run([...days(90, () => 60), ...days(28, () => 60 * k)]).slice(90);
    const two = step(2);
    expect(two.findIndex((r) => r.ratio! >= 1.25)).toBe(6); // day 7
    expect(Math.max(...two.map((r) => r.ratio!))).toBeLessThan(1.45);
    expect(step(3).some((r) => r.status === "overtraining")).toBe(true);
  });
  it("gives no status before two weeks of data", () => {
    const rows = run(days(20, () => 60));
    expect(rows.findIndex((r) => r.status !== "calibrating")).toBe(13);
  });
  it("gives no status without a workout, however many days were worn, and one from the first workout on", () => {
    const rows = run([...days(60, () => 0), 60]);
    expect(rows.slice(0, 60).every((r) => r.ratio === null && r.status === "calibrating")).toBe(true);
    expect(rows[60].ratio).not.toBeNull();
    expect(rows[60].status).not.toBe("calibrating");
  });
  it("status", () => {
    const s = (ratio: number, trendPct: number | null, recovery: number | null = 60) => loadStatus({ ratio, trendPct, confidence: 1, recovery });
    expect(loadStatus({ ratio: 1, trendPct: null, confidence: 0.2, recovery: null })).toBe("calibrating");
    expect(s(1.5, null)).toBe("overtraining");
    expect(s(1.3, null)).toBe("productive");
    expect(s(1.3, null, 20)).toBe("fatigued");
    expect(s(1, 15)).toBe("productive");
    expect(s(1, 0)).toBe("maintaining");
    expect(s(1, -15)).toBe("detraining");
    expect(s(0.7, 15)).toBe("peaking");
    expect(s(0.7, 0)).toBe("detraining");
  });
});

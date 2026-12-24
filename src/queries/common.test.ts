// What a stat's arrow compares: whole days with whole days; Stress by the same time of day, and its line.
import { afterEach, describe, expect, it } from "vitest";
import { i18n } from "@/i18n/config";
import type { StressRow } from "@/pipeline/types";
import { against, type DayRow, hoursSoFar, RUNNING, shownName, stressBy, stressNow, stressPoints, usualOf } from "./common";

describe("against", () => {
  it("carries the average, the range and the metric's good direction", () => {
    expect(against("down", { mean: 4, sd: 2 })).toEqual({ average: 4, sd: 2, direction: "down" });
    expect(against("up", { mean: 4 })).toEqual({ average: 4, direction: "up" });
    expect(against("up", { mean: 4, label: "usual" })).toEqual({ average: 4, averageLabel: "usual", direction: "up" });
  });
  it("keeps the average and drops the arrow for a running total", () => {
    expect(against("up", { mean: 9000, sd: 1500 }, true)).toEqual({ average: 9000, sd: 1500, direction: "none" });
  });
  it("knows which dashboard metrics build up through the day", () => {
    for (const key of ["steps", "calories", "strain", "stress", "azm", "active_minutes"]) expect(RUNNING.has(key), key).toBe(true);
    for (const key of ["hrv", "rhr", "sleep", "resp", "weight"]) expect(RUNNING.has(key), key).toBe(false);
  });
});

describe("usualOf", () => {
  it("has a mean from the first value, and a spread from a week of them", () => {
    expect(usualOf([])).toEqual({ mean: null, sd: undefined });
    expect(usualOf([1, 2, 3, 4, 5, 6, null, undefined])).toEqual({ mean: 3.5, sd: undefined });
    expect(usualOf([1, 2, 3, 4, 5, 6, 7, null])).toEqual({ mean: 4, sd: expect.closeTo(2.16, 2) });
  });
});

describe("Stress by the time of day", () => {
  const hours: NonNullable<StressRow["hours"]> = [[60, 0, 0], [30, 18, 12], [0, 0, 60]];
  const row = (stress: Partial<StressRow>, lastHrTs: number | null = 0) => ({ s1: { hrCount: 9, lastHrTs }, stress: { provisional: false, average: null, latest: null, ...stress } }) as DayRow;

  it("stressBy adds up the hours so far, the running one by its share", () => {
    expect(stressBy(hours, 0)).toEqual({ lowMin: 0, mediumMin: 0, highMin: 0 });
    expect(stressBy(hours, 1.5)).toEqual({ lowMin: 75, mediumMin: 9, highMin: 6 });
    expect(stressBy(hours, 25)).toEqual({ lowMin: 90, mediumMin: 18, highMin: 72 });
  });
  it("hoursSoFar is today up to the last reading's minute, and all of any other day", () => {
    expect(hoursSoFar(row({}, 1000 + 7 * 3600 - 60), 1000, true)).toBe(7);
    expect(hoursSoFar(row({}, 1000 + 7 * 3600 - 60), 1000, false)).toBe(25);
    expect(hoursSoFar(row({}, null), 1000, true)).toBe(25);
    expect(hoursSoFar(undefined, 1000, true)).toBe(25);
  });
  it("stressNow shows today's latest reading before the day has an average; a past day needs one", () => {
    const r = row({ latest: { ts: 600, value: 12 } });
    expect(stressNow(r, true).value).toEqual({ value: 12, level: "low", at: 600_000, dayAverage: false });
    expect(stressNow(r, false)).toMatchObject({ value: null, reason: "no_data" });
    expect(stressNow(row({ average: 64, latest: { ts: 600, value: 12 } }), false).value).toEqual({ value: 64, level: "high", at: null, dayAverage: true });
  });
});

describe("stressPoints", () => {
  /** An hour read, `gap` minutes without, an hour read, then `end` minutes without. */
  const line = (gap: number, end = 0) => stressPoints([...Array(60).fill(20), ...Array(gap).fill(null), ...Array(60).fill(40), ...Array(end).fill(null)], 0);
  it("runs across a 24-minute break and leaves a 30-minute one open", () => {
    expect(line(24).map((p) => p.v)).toEqual([...Array(30).fill(20), ...Array(30).fill(40)]);
    expect(line(24)[30].t).toBe(84 * 60_000);
    expect(line(30).map((p) => p.v)).toEqual([...Array(30).fill(20), ...Array(15).fill(null), ...Array(30).fill(40)]);
  });
  it("keeps the day's empty ends, however short, so the axis spans the day", () => {
    expect(line(24, 10).slice(-5).every((p) => p.v === null)).toBe(true);
    expect(stressPoints([null, null, null, null, 5, 5], 0).map((p) => p.v)).toEqual([null, null, 5]);
    expect(stressPoints(null, 0)).toEqual([]);
  });
});

describe("shownName", () => {
  afterEach(async () => void (await i18n.changeLanguage("en")));
  it("translates the plain English names and leaves the person's own", async () => {
    expect(shownName(" Easy run ")).toBe("Easy run");
    expect(shownName("  ")).toBeNull();
    await i18n.changeLanguage("th");
    expect(shownName("Easy run")).toBe("วิ่งเบา");
    expect(shownName("Walk")).toBe("เดิน");
    expect(shownName("วิ่งกับแม่")).toBe("วิ่งกับแม่");
    expect(shownName("constructor")).toBe("constructor");
  });
});

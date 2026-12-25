import { describe, expect, it } from "vitest";
import { zoneBoutSeconds } from "./zoneBouts";

describe("zone time in bouts (WHOOP counts zone time in activities)", () => {
  const start = 1_000_000;
  const mins = (xs: (number | null)[]) => xs;
  // 40 %, 60 % and 80 % of the reserve.
  const b = { moderate: 120, brisk: 140, vigorous: 160 };

  it("counts a run of 10 or more minutes at 40 % of the reserve, not one of 9", () => {
    expect(zoneBoutSeconds(mins([...Array(9).fill(130), 90]), start, b, [])).toEqual([0, 0, 0]);
    expect(zoneBoutSeconds(mins([90, ...Array(10).fill(130), 90]), start, b, [])).toEqual([600, 0, 0]);
  });

  it("splits a bout's minutes into 40–60 %, 60–80 % and 80 %+ of the reserve", () => {
    expect(zoneBoutSeconds(mins([...Array(4).fill(130), ...Array(4).fill(150), ...Array(4).fill(170)]), start, b, [])).toEqual([240, 240, 240]);
  });

  it("counts any minute inside a workout, however short", () => {
    expect(zoneBoutSeconds(mins([90, 130, 150, 170, 90]), start, b, [{ start: start + 60, end: start + 240 }])).toEqual([60, 60, 60]);
  });

  it("bridges one minute without heart rate, not two, and never a minute under the floor", () => {
    expect(zoneBoutSeconds(mins([...Array(5).fill(130), null, ...Array(5).fill(130)]), start, b, [])).toEqual([600, 0, 0]);
    expect(zoneBoutSeconds(mins([...Array(5).fill(130), null, null, ...Array(5).fill(130)]), start, b, [])).toEqual([0, 0, 0]);
    expect(zoneBoutSeconds(mins([...Array(5).fill(130), 100, ...Array(5).fill(130)]), start, b, [])).toEqual([0, 0, 0]);
  });
});

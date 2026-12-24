import { describe, expect, it } from "vitest";
import {
  dayStrain,
  epoc,
  hrRecovery,
  loadConfidence,
  loadStatus,
  loadStep,
  minutesTo,
  segmentsOf,
  strainRing,
  targetBase,
  targetRange,
  trimp,
  units,
  unitsFor,
  weight,
  zoneBoundsError,
  zoneOf,
  zonesOf,
} from "./strain";

const z = zonesOf(190);

describe("zones and weights", () => {
  it("zones on % of max HR", () => expect(z.lowest).toEqual([95, 114, 133, 152, 171]));
  it("interpolates each zone's weights", () => {
    expect(weight(47.5, z)).toBe(0.5);
    expect(weight(95, z)).toBe(2);
    expect(weight(133, z)).toBe(4);
    expect(weight(142.5, z)).toBe(5.5);
    expect(weight(190, z)).toBe(20);
    expect(weight(205, z)).toBe(20);
    expect(zoneOf(200, z)).toBe(5);
  });
  it("segments run start to start, capped", () => {
    const segs = segmentsOf([{ ts: 0, bpm: 90 }, { ts: 60, bpm: 120 }, { ts: 4000, bpm: 100 }], 1800);
    expect(segs).toEqual([{ ts: 0, bpm: 90, seconds: 60 }, { ts: 60, bpm: 120, seconds: 1800 }]);
    expect(units(segs, z)).toBeCloseTo(weight(90, z) * 60 + weight(120, z) * 1800);
  });
});

describe("the person's own zones", () => {
  const own = [100, 125, 140, 155, 170];
  it("uses own lower bounds in bpm, and the weights follow them", () => {
    const mine = zonesOf(190, own);
    expect(mine).toEqual({ lowest: own, maxHr: 190 });
    expect([99, 100, 124, 125, 139, 140, 154, 155, 169, 170].map((hr) => zoneOf(hr, mine))).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
    expect(weight(100, mine)).toBe(2);
    expect(weight(140, mine)).toBe(4);
    expect(weight(147.5, mine)).toBe(5.5);
    expect(weight(190, mine)).toBe(20);
    // 120 bpm is zone 2 on the defaults (from 114) but zone 1 here.
    expect(weight(120, mine)).toBeLessThan(weight(120, z));
  });
  it("keeps today's zones without own bounds or with malformed ones", () => {
    expect(zonesOf(190, null)).toEqual(z);
    expect(zonesOf(190, [100, 120, 140, 160])).toEqual(z);
    expect(zonesOf(190, [100, 120, 120, 160, 180])).toEqual(z);
    expect(zonesOf(190, [30, 120, 140, 160, 180])).toEqual(z);
    expect(zonesOf(190, [100, 120.5, 140, 160, 180])).toEqual(z);
  });
  it("zone 5 runs one bpm past its own start when max HR is lower", () => expect(zonesOf(180, [100, 120, 140, 160, 185]).maxHr).toBe(186));
  it("says why bounds can't be zones", () => {
    expect(zoneBoundsError(own, 190)).toBeNull();
    expect(zoneBoundsError([100, 120], 190)).toBe("count");
    expect(zoneBoundsError([39, 120, 140, 160, 180], 190)).toBe("range");
    expect(zoneBoundsError([100, 120, 240, 250, 260])).toBe("range");
    expect(zoneBoundsError([100, 140, 120, 160, 180], 190)).toBe("order");
    expect(zoneBoundsError([100, 120, 140, 160, 190], 190)).toBe("max");
    expect(zoneBoundsError([100, 120, 140, 160, 190])).toBeNull();
  });
});

describe("Daily Strain, a percent", () => {
  it("16·atan(steps/7000) + 66·atan(U/20000)", () => {
    expect(dayStrain(7000, 20000)).toBeCloseTo((82 * Math.PI) / 4);
    expect(dayStrain(0, 0)).toBe(0);
    expect(dayStrain(1e9, 1e12)).toBeCloseTo((82 * Math.PI) / 2, 2);
  });
  it("the ring is full at 100 and stays full above it (fix 2)", () => {
    expect(strainRing(42)).toBe(0.42);
    expect(strainRing(112)).toBe(1);
  });
});

describe("TRIMP", () => {
  it("golden: an hour at 100 of a 140 bpm reserve, male", () => {
    const x = 100 / 140;
    expect(trimp([{ bpm: 150, seconds: 3600 }], 50, 190, "male")).toBeCloseTo(0.64 * Math.exp(1.92 * x) * x * 60, 10);
    expect(trimp([{ bpm: 150, seconds: 3600 }], 50, 190, "female")).toBeCloseTo(0.86 * Math.exp(1.67 * x) * x * 60, 10);
    expect(trimp([{ bpm: 205, seconds: 60 }], 50, 190, "male")).toBe(trimp([{ bpm: 190, seconds: 60 }], 50, 190, "male"));
    expect(trimp([{ bpm: 40, seconds: 3600 }], 50, 190, "female")).toBe(0);
    expect(trimp([{ bpm: 150, seconds: 60 }], null, 190, "male")).toBeNull();
    expect(trimp([{ bpm: 150, seconds: 60 }], 100, 100, "male")).toBeNull(); // no reserve to work in
  });
  it("sums in doubles in time order (fix 16, fix 18): not a Float32 value", () => {
    const t = trimp([{ bpm: 131, seconds: 37 }, { bpm: 163, seconds: 59 }], 55, 188, "male")!;
    expect(t).not.toBe(Math.fround(t));
  });
});

describe("EPOC", () => {
  it("decays below resting HR instead of growing (fix 1)", () => {
    const e = epoc([{ bpm: 190, seconds: 600 }, { bpm: 40, seconds: 600 }], 50, 190);
    expect(e.peak).toBeCloseTo(0.3 * Math.exp(4 * 0.6) * 10);
    expect(e.final).toBeLessThan(e.peak);
    // The source added 5 % a minute here and credited it to low aerobic.
    expect(e.focus.lowAerobic).toBe(0);
    expect(e.focus.anaerobic).toBeCloseTo(e.peak);
  });
  it("holds between rest and 40 % of the reserve", () => {
    const e = epoc([{ bpm: 190, seconds: 60 }, { bpm: 90, seconds: 600 }], 50, 190);
    expect(e.final).toBe(e.peak);
  });
});

describe("heart-rate recovery", () => {
  // Max HR 190: zone 4 from 152. The workout ends at 600 s, readings every 15 s.
  const at = (ts: number, bpm: number) => ({ ts, bpm });
  const steady = [at(540, 168), at(570, 172), at(600, 170), at(615, 160), at(630, 150), at(645, 142), at(660, 136), at(690, 126), at(720, 120), at(735, 118)];
  it("the peak of the last minute less the heart rate one and two minutes after the end", () => {
    expect(hrRecovery(steady, 600, z)).toEqual({ peak: 172, after1: 36, after2: 52 });
  });
  it("reads between two readings up to a minute apart, and not across a longer gap", () => {
    expect(hrRecovery([at(600, 170), at(640, 150), at(680, 130), at(760, 110)], 600, z)).toEqual({ peak: 170, after1: 30, after2: null });
    expect(hrRecovery([at(600, 170), at(700, 120)], 600, z)).toBeNull();
  });
  it("a rest in the middle of the workout doesn't count, nor does a cool-down inside it", () => {
    const intervals = [at(100, 175), at(160, 120), at(560, 158), at(600, 156), at(660, 150), at(720, 146)];
    expect(hrRecovery(intervals, 600, z)).toEqual({ peak: 158, after1: 8, after2: 12 });
    expect(hrRecovery([at(100, 175), at(560, 120), at(600, 118), at(660, 110), at(720, 105)], 600, z)).toBeNull();
  });
  it("has no value when heart rate had not fallen a minute or two after the recorded end", () => {
    expect(hrRecovery([at(600, 158), at(660, 165), at(720, 168)], 600, z)).toBeNull();
    expect(hrRecovery([at(600, 158), at(660, 158), at(720, 140)], 600, z)).toBeNull();
    expect(hrRecovery([at(600, 158), at(660, 150), at(720, 160)], 600, z)).toBeNull();
    expect(hrRecovery([at(600, 158), at(660, 157), at(720, 156)], 600, z)).toEqual({ peak: 158, after1: 1, after2: 2 });
  });
});

describe("minutes to a target", () => {
  it("the units a target needs, and the minutes of a zone that bring them", () => {
    expect(unitsFor(0, 4000)).toBe(0);
    expect(dayStrain(4000, unitsFor(60, 4000)!)).toBeCloseTo(60, 10);
    expect(unitsFor(125, 0)).toBeNull(); // 66·π/2 is the most heart rate can bring
    const day = { units: 2000, steps: 4000 };
    const min = minutesTo(60, day, 3, z)!;
    expect(dayStrain(4000, 2000 + min * 60 * weight(142.5, z))).toBeCloseTo(60, 10);
    expect(minutesTo(60, day, 2, z)!).toBeGreaterThan(min);
    expect(minutesTo(10, { units: 20000, steps: 4000 }, 2, z)).toBe(0);
  });
});

describe("Cardio Load", () => {
  it("ATL α 0.25, CTL α 2/43 from zero", () => {
    expect(loadStep({ atl: 0, ctl: 0 }, 100)).toEqual({ atl: 25, ctl: 200 / 43 });
  });
  it("confidence: density and recency", () => {
    expect(loadConfidence([], 0)).toBe(0);
    expect(loadConfidence([10, 10, 10, 10, 0], 28)).toBeCloseTo(Math.min(1, 0.25 * (1 + 0.9375 + 0.875 + 0.8125)));
  });
  it("status", () => {
    const s = (atl: number, ctl: number, trend: number | null, recovery: number | null = 60) => loadStatus({ atl, ctl, confidence: 1, ctlTrendPct: trend, recovery });
    expect(loadStatus({ atl: 1, ctl: 1, confidence: 0.3, ctlTrendPct: null, recovery: null })).toBe("calibrating");
    expect(s(150, 100, null)).toBe("overtraining");
    expect(s(120, 100, null)).toBe("productive");
    expect(s(120, 100, null, 10)).toBe("fatigued");
    expect(s(90, 100, 6)).toBe("peaking");
    expect(s(90, 100, -6)).toBe("detraining");
    expect(s(90, 100, 0)).toBe("maintaining");
  });
});

describe("Target Strain", () => {
  it("the study's worked ranges for a base of 60", () => {
    expect(targetRange(60, 50)).toEqual({ low: 52.5, high: 80 });
    expect(targetRange(60, 100)).toEqual({ low: 68, high: 108 });
    const r0 = targetRange(60, 0);
    expect(r0.low).toBeCloseTo(37);
    expect(r0.high).toBeCloseTo(52);
    expect(targetRange(targetBase([]), null)).toEqual({ low: 20, high: 40 });
  });
  it("the base folds the last 14 days, a missing day as 0", () => {
    expect(targetBase([40])).toBe(40);
    expect(targetBase(Array(20).fill(50))).toBeCloseTo(50);
    expect(targetBase([50, null])).toBeCloseTo((50 * 0.75 + 50 * 0.25) * 0.75);
  });
});

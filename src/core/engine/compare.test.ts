import { describe, expect, it } from "vitest";
import { type Answers, compareAll, tPValue } from "./compare";

/** What compareAll takes: a score by day, and each habit's answers over the same days. */
type Days = [score: (number | null)[], habits: Answers[]];

/** Seeded uniforms and normals (mulberry32, Box–Muller): the same people every run. */
function rng(seed: number) {
  let s = seed;
  const u = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

/** 90 days of ten habits and a score of 60 ± 19. `stay`: the chance a habit repeats yesterday; `slow`: how much the score does. */
function person(seed: number, effects: number[], stay = 0, slow = 0): Days {
  const { u, n } = rng(seed);
  const habits = effects.map(() => {
    const share = 0.2 + 0.4 * u();
    const days: boolean[] = [];
    for (let i = 0; i < 90; i++) days.push(i && u() < stay ? days[i - 1] : u() < share);
    return days;
  });
  let x = n();
  const score = Array.from({ length: 90 }, (_, i) => {
    x = slow * x + Math.sqrt(1 - slow ** 2) * n();
    return 60 + 19 * x + effects.reduce((a, e, k) => a + (habits[k][i] ? e : 0), 0);
  });
  return [score, habits];
}
const NONE = Array.from({ length: 10 }, () => 0);
/** Of 300 people, the share told that a habit without an effect has a clear one. */
const misled = (effects: number[], stay = 0, slow = 0) => {
  let hits = 0;
  for (let p = 0; p < 300; p++) if (compareAll(...person(p, effects, stay, slow)).some((r, k) => effects[k] === 0 && r?.clear)) hits++;
  return hits / 300;
};

describe("compareAll", () => {
  /** One habit: the scores after a yes, then the scores after a no. */
  const two = (a: number[], b: number[]): Days => [[...a, ...b], [[...a.map(() => true), ...b.map(() => false)]]];

  it("needs five days of each answer, and skips days without an answer or a score", () => {
    expect(compareAll(...two([60, 61, 62, 63], [50, 51, 52, 53, 54]))).toEqual([null]);
    const [r] = compareAll([60, 999, 62, 58, 61, 59, 50, 52, 48, 51, 49], [[true, null, true, true, true, true, false, false, false, false, false]]);
    expect(r).toMatchObject({ nYes: 5, nNo: 5, meanYes: 60, meanNo: 50, delta: 10, clear: true });
    expect(compareAll([60, 61, 62, null, 63, 50, 51, 52, 53, 54], [[true, true, true, true, true, false, false, false, false, false]])).toEqual([null]);
  });

  it("golden: Welch's t with the interval at the level the effect was judged at", () => {
    const [r] = compareAll(...two([60, 62, 58, 61, 59], [50, 52, 48, 51, 49]));
    // Means 60 and 50, SE 1, 8 df: t 10 against 1.860, the two-sided 10 % point.
    expect(r!.ciLow).toBeCloseTo(8.14, 1);
    expect(r!.ciHigh).toBeCloseTo(11.86, 1);
  });

  it("golden: the explainer's example, a month of alcohol against the next morning's Recovery", () => {
    const yes = new Set([2, 5, 6, 12, 13, 19, 23, 27]);
    const recovery = [71, 84, 55, 58, 76, 41, 62, 49, 66, 73, 61, 88, 48, 70, 52, 70, 79, 63, 55, 57, 68, 74, 47, 36, 82, 60, 65, 71, 58];
    const [r] = compareAll(recovery, [recovery.map((_, i) => yes.has(i))]);
    expect(r).toMatchObject({ nYes: 8, nNo: 21, clear: true });
    expect([r!.delta, r!.ciLow, r!.ciHigh].map((x) => x.toFixed(2))).toEqual(["-11.62", "-20.85", "-2.39"]);
  });

  it("the interval leaves out zero exactly when the effect is clear", () => {
    for (let p = 0; p < 100; p++)
      for (const r of compareAll(...person(p, [15, 10, -12, 0, 0, 0, 0, 0, 0, 0]))) if (r) expect(r.ciLow > 0 || r.ciHigh < 0).toBe(r.clear);
  });

  it("ten habits without an effect mislead about one person in ten, not nearly everyone", () => {
    expect(misled(NONE)).toBeLessThan(0.15);
    expect(misled(NONE, 0, 0.5)).toBeLessThan(0.15);
  });

  it("counts a run of like days in a slow stretch as few days", () => {
    expect(misled(NONE, 0.8, 0.85)).toBeLessThan(0.22);
  });

  it("finds a real 15-point effect among nine habits without one", () => {
    let found = 0;
    for (let p = 0; p < 300; p++) if (compareAll(...person(p, [15, ...NONE.slice(1)]))[0]?.clear) found++;
    expect(found / 300).toBeGreaterThan(0.65);
  });
});

describe("tPValue", () => {
  it("matches the t table within 0.002", () => {
    for (const [t, df, p] of [[2.776, 4, 0.05], [2.262, 9, 0.05], [2.045, 29, 0.05], [3.169, 10, 0.01], [1.812, 10, 0.1]]) expect(Math.abs(tPValue(t, df) - p), `t ${t} df ${df}`).toBeLessThan(0.002);
  });
});

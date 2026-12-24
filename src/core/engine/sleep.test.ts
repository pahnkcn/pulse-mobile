import { describe, expect, it } from "vitest";
import { autoSleepGoal, continuity, defaultSleepGoal, hrDip, sleepBank, sleepNeeded, sleepScore, sleepTargets, stageSums, strainNeedS, type SleepSeg } from "./sleep";

const H = 3600;
/** Consecutive segments from [stage, hours] pairs, from t = 0. */
function night(...parts: [SleepSeg["stage"], number][]): SleepSeg[] {
  let t = 0;
  return parts.map(([stage, h]) => {
    const g = { startTs: t, endTs: t + h * H, stage };
    t += h * H;
    return g;
  });
}

describe("stage sums", () => {
  it("drops awake edges; an awakening is a stretch of more than 5 minutes, touching segments counted as one", () => {
    const s = stageSums(night(["awake", 0.25], ["light", 2], ["awake", 0.1], ["deep", 1], ["awake", 3 / 60], ["awake", 3 / 60], ["light", 0.5], ["awake", 2 / 60], ["rem", 1], ["awake", 0.5]));
    expect(s.asleep / H).toBeCloseTo(4.5);
    expect(s.awake / 60).toBeCloseTo(14); // 6 + (3 + 3) + 2 minutes, the edges left out
    expect(s.awakenings).toBe(2);
    expect(stageSums(night(["awake", 1]))).toMatchObject({ total: 0, asleep: 0 });
  });
  it("continuity: one awakening is free, each further one costs a quarter", () => {
    expect([0, 1, 2, 3, 5, 9].map(continuity)).toEqual([1, 1, 0.75, 0.5, 0, 0]);
  });
  it("targets by age and sex, defaults without either", () => {
    expect(sleepTargets(25, "male")).toEqual({ deep: 0.15, rem: 0.2, hrDip: 0.3 });
    expect(sleepTargets(35, "female").deep).toBeCloseTo(0.14);
    expect(sleepTargets(72, "male").hrDip).toBeCloseTo(0.24);
    expect(sleepTargets(null, "male")).toEqual({ deep: 0.125, rem: 0.2, hrDip: 0.255 });
  });
});

describe("Sleep Score", () => {
  const who = { age: 25, sex: "male" } as const;
  it("a night at every target scores 100", () => {
    const sums = stageSums(night(["light", 5.2], ["deep", 1.2], ["rem", 1.6]));
    expect(sleepScore({ sums, staged: true, needS: 8 * H, goalS: 8 * H, hrDip: 0.3, ...who }).score).toBe(100);
  });
  it("golden: 6 h against an 8 h need and a 7.5 h goal, three awakenings, no heart-rate dip (dropped and renormalized)", () => {
    const sums = stageSums(night(["light", 1.9], ["awake", 1 / 6], ["deep", 0.9], ["awake", 1 / 6], ["light", 2], ["awake", 1 / 6], ["rem", 1.2]));
    const r = sleepScore({ sums, staged: true, needS: 8 * H, goalS: 7.5 * H, hrDip: null, ...who });
    // 0.35·0.75³ + 0.2·(0.12/0.15)² + 0.2·(0.16/0.2)² + 0.075·1 (efficiency 6/6.5) + 0.075·0.5, over 0.9
    expect(r.score).toBeCloseTo(57.3507, 3);
    expect(r.components.hrDip).toBeNull();
    expect(r.components.continuity).toEqual({ input: 3, value: 0.5 });
  });
  it("a hard day raises what is asked of time asleep, not of deep and REM", () => {
    const sums = stageSums(night(["light", 4.8], ["deep", 1.1], ["rem", 1.6]));
    const at = (needH: number) => sleepScore({ sums, staged: true, needS: needH * H, goalS: 7.5 * H, hrDip: 0.3, ...who });
    expect(at(9).components.deep).toEqual(at(7.5).components.deep);
    expect(at(9).components.rem).toEqual(at(7.5).components.rem);
    expect(at(9).score!).toBeLessThan(at(7.5).score!);
  });
  it("short wakes cost almost nothing: ten of one minute score as a night without them", () => {
    const parts: [SleepSeg["stage"], number][] = [["deep", 1.2], ["rem", 1.6]];
    for (let i = 0; i < 10; i++) parts.push(["awake", 1 / 60], ["light", 0.5]);
    const sums = stageSums(night(...parts));
    expect(sums.awakenings).toBe(0);
    expect(sleepScore({ sums, staged: true, needS: 7.5 * H, goalS: 7.5 * H, hrDip: 0.3, ...who }).score).toBe(100);
  });
  it("no stages drops deep and REM; no sleep gives no score", () => {
    const sums = stageSums(night(["unspecified", 8]));
    const r = sleepScore({ sums, staged: false, needS: 8 * H, goalS: 8 * H, hrDip: null, ...who });
    expect(r.components.deep).toBeNull();
    expect(r.score).toBe(100);
    expect(sleepScore({ sums: stageSums([]), staged: false, needS: 8 * H, goalS: 8 * H, hrDip: null, ...who }).score).toBeNull();
  });
  it("more sleep never lowers the score", () => {
    const at = (h: number) => sleepScore({ sums: stageSums(night(["light", h])), staged: false, needS: 8 * H, goalS: 8 * H, hrDip: 0.2, age: 40, sex: "female" }).score!;
    for (let h = 4; h < 10; h += 0.5) expect(at(h + 0.5)).toBeGreaterThanOrEqual(at(h));
  });
  it("heart-rate dip", () => {
    expect(hrDip(52, 65)).toBeCloseTo(0.2);
    expect(hrDip(70, 65)).toBe(0);
    expect(hrDip(null, 65)).toBeNull();
  });
});

describe("Sleep Bank", () => {
  it("weights from the newest night, so last night always weighs 1 (fix 14)", () => {
    // Source: weights aligned from the oldest, so with 3 nights the newest weighed e^-1.2 and this gave -46.6.
    expect(sleepBank([7 * H, 8 * H, 6 * H], 7.5)).toBeCloseTo(-84.2398, 3);
    expect(sleepBank([6 * H], 7.5)).toBeCloseTo(-90);
  });
  it("a night without sleep keeps its slot and adds nothing", () => {
    expect(sleepBank([7 * H, 0, 6 * H], 7.5)).toBeCloseTo(-30 * Math.exp(-0.6) - 90);
  });
});

describe("Sleep Needed", () => {
  it("WHOOP's strain sigmoid: the day's absolute strain, up to 1.7 h (fix 19)", () => {
    expect(strainNeedS(null)).toBe(0);
    expect(strainNeedS(0) / 60).toBeCloseTo(0.79, 2);
    expect(strainNeedS(74.8) / 60).toBeCloseTo(41.69, 1);
    expect(strainNeedS(80) / 60).toBeCloseTo(49.54, 1);
    expect(strainNeedS(100) / 60).toBeCloseTo(77.34, 1);
    expect(strainNeedS(80)).toBeGreaterThan(strainNeedS(60));
  });
  it("repays half the bank, at most an hour; a surplus never lowers the need", () => {
    expect(sleepNeeded(7.5, 60, 0).debtS).toBe(0);
    expect(sleepNeeded(7.5, 60, -30).debtS).toBe(15 * 60);
    expect(sleepNeeded(7.5, 60, -90).debtS).toBe(45 * 60);
    expect(sleepNeeded(7.5, 60, -120).debtS).toBe(60 * 60);
    expect(sleepNeeded(7.5, 60, -500).debtS).toBe(60 * 60);
  });
  it("a hard day asks for about 50 more minutes, and the need stays in 6.5–11 h", () => {
    const easy = sleepNeeded(7.5, 20, 0);
    const hard = sleepNeeded(7.5, 80, 0);
    expect((hard.strainS - easy.strainS) / 60).toBeCloseTo(46.97, 1);
    expect(hard.needS).toBeCloseTo(27000 + hard.strainS + hard.debtS);
    expect(sleepNeeded(7.5, 100, -500).needS / 3600).toBeCloseTo(9.79, 2);
    expect(sleepNeeded(10, 100, -500).needS).toBe(11 * 3600);
  });
  it("never overrides a goal set outside 6.5–11 h", () => {
    expect(sleepNeeded(5, null, 0).needS).toBe(5 * 3600);
    expect(sleepNeeded(12, null, 0).needS).toBe(12 * 3600);
  });
});

describe("sleep goal", () => {
  it("defaults by age as onboarding does", () => {
    expect([19, 25, 35, 45, 65, 75].map(defaultSleepGoal)).toEqual([8, 8, 7.75, 7.5, 7.25, 7]);
  });

  it("averages the top 15 % of the last 90 nights by Recovery, plus 30 s, in whole minutes", () => {
    // 100 nights: Recovery 1..100, asleep 6 h; the 13 best of the last 90 (88..100) slept 8 h.
    const nights = Array.from({ length: 100 }, (_, i) => ({ recovery: i + 1, asleepS: i + 1 >= 88 ? 8 * 3600 : 6 * 3600 }));
    expect(autoSleepGoal(nights)).toEqual({ status: "sufficient", hours: 8, nights: 90, high: 34 });
  });

  it("is an early estimate below 90 nights, and none without a night at 67", () => {
    const few = Array.from({ length: 20 }, (_, i) => ({ recovery: 50 + i, asleepS: 7 * 3600 + 15 * 60 }));
    expect(autoSleepGoal(few)).toEqual({ status: "insufficient", hours: 7.25, nights: 20, high: 3 });
    expect(autoSleepGoal(few.map((n) => ({ ...n, recovery: 50 })))).toBeNull();
    expect(autoSleepGoal(few.slice(0, 6))).toBeNull();
  });
});

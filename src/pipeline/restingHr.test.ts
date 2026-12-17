// The one resting heart rate a day has (docs/adr/0002): what stands in for Fitbit's value, what a day's zones borrow, and
// how a day compares itself with earlier ones once Fitbit's value has started.
import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/time";
import { estimateRestingHr, ownRestingHr, resolveRestingHr, restingChain, restingLine, type RestingHrSource } from "./restingHr";

const START = 1_790_000_000 - (1_790_000_000 % 60);
const DAY0 = "2026-01-01";
const dayAt = (i: number) => addDays(DAY0, i);

/** A person's days: Fitbit's value and the sleeping pulse on each, null where the day has none. */
type Reading = { daily?: number | null; night?: number | null };
const no = () => null;

/** What stage 1 makes of the days, oldest first, as a first run does. */
function worked(readings: Reading[]) {
  const days = readings.map((_, i) => dayAt(i));
  const chain = restingChain(days, (d) => readings[days.indexOf(d)].daily, () => ({ night: null, s1: null }));
  const rows = readings.map(({ daily = null, night = null }, i) => {
    const s1 = resolveRestingHr(daily, night, chain.basisOf(dayAt(i)), no, 60);
    chain.set(dayAt(i), night, s1);
    return { day: dayAt(i), daily, night, s1 };
  });
  return { days, chain, rows, shown: rows.map((r) => ownRestingHr(r.daily, r.s1)) };
}

describe("a day's own resting HR", () => {
  it("is Fitbit's value, else a stand-in for it, else the sleeping pulse; nothing borrowed for the zones counts", () => {
    const s1 = (restingHrSource: RestingHrSource) => ({ restingHr: 57, restingHrSource });
    expect(ownRestingHr(61, s1("standIn"))).toEqual({ bpm: 61, source: "daily" }); // just in: the estimate gives way at once
    expect(ownRestingHr(null, s1("standIn"))).toEqual({ bpm: 57, source: "standIn" });
    expect(ownRestingHr(null, s1("session"))).toEqual({ bpm: 57, source: "session" });
    for (const borrowed of ["carried", "still", "default"] as const) expect(ownRestingHr(null, s1(borrowed)), borrowed).toBeNull();
    expect(ownRestingHr(null, s1("daily"))).toBeNull(); // Fitbit's value was taken back
    expect(ownRestingHr(null, null)).toBeNull();
  });

  it("is resolved daily → stand-in → sleeping pulse → carried → still → default", () => {
    const learned = { standIn: { night: 52, daily: 57, share: 0.5 }, carried: 75 };
    const still = () => 80;
    expect(resolveRestingHr(70, 66, null, still, 60)).toEqual({ restingHr: 70, restingHrSource: "daily" });
    expect(resolveRestingHr(null, 56, learned, still, 60)).toEqual({ restingHr: 59, restingHrSource: "standIn" }); // 57 + half of 4
    expect(resolveRestingHr(null, 66, { standIn: null, carried: 75 }, still, 60)).toEqual({ restingHr: 66, restingHrSource: "session" });
    expect(resolveRestingHr(null, null, learned, still, 60)).toEqual({ restingHr: 75, restingHrSource: "carried" });
    expect(resolveRestingHr(null, null, { standIn: null, carried: null }, still, 60)).toEqual({ restingHr: 80, restingHrSource: "still" });
    expect(resolveRestingHr(null, null, { standIn: null, carried: null }, no, 60)).toEqual({ restingHr: 60, restingHrSource: "default" });
  });
});

describe("the stand-in for Fitbit's value", () => {
  it("is the usual night's value plus this person's share of last night's change", () => {
    // Thirty days with nights of 50 and 52 in turn and Fitbit's value always 5 above: the nights spread by 30 bpm² and
    // Fitbit's value follows all of it, so the share is (30 + 0.5 × 30) / (30 + 30) = 0.75.
    const both = Array.from({ length: 30 }, (_, i) => ({ night: i % 2 ? 52 : 50, daily: i % 2 ? 57 : 55 }));
    const { chain, shown } = worked([...both, { night: 59 }]);
    // The last seven nights are 52, 50, 52, 50, 52, 50, 52.
    const usual = 358 / 7;
    expect(chain.basisOf(dayAt(30))).toEqual({ standIn: { night: 51.14, daily: 56.14, share: 0.75 }, carried: 57 });
    expect(shown[30]).toEqual({ bpm: Math.round(usual + 5 + 0.75 * (59 - usual)), source: "standIn" }); // 62
  });

  it("follows last night less for someone whose nights say little about Fitbit's value", () => {
    // The same nights, and Fitbit's value at 56 whatever they do: (0 + 15) / (30 + 30).
    const { chain } = worked([...Array.from({ length: 30 }, (_, i) => ({ night: i % 2 ? 52 : 50, daily: 56 })), { night: 59 }]);
    expect(chain.basisOf(dayAt(30))!.standIn!.share).toBe(0.25);
  });

  it("starts from one day with both readings: the same difference, and half of last night's change", () => {
    const { chain, shown } = worked([{ night: 52, daily: 58 }, { night: 56 }]);
    expect(chain.basisOf(dayAt(1))!.standIn).toEqual({ night: 52, daily: 58, share: 0.5 });
    expect(shown[1]).toEqual({ bpm: 60, source: "standIn" });
  });

  it("keeps up with a person Fitbit stopped giving a value: their nights move its level", () => {
    // Thirty days with both, then 200 nights alone in which the sleeping pulse falls from 54 to 44.
    const both = Array.from({ length: 30 }, (_, i) => ({ night: 54 + (i % 3) - 1, daily: 59 + (i % 3) - 1 }));
    const alone = Array.from({ length: 200 }, (_, i) => ({ night: 54 - Math.round((10 * i) / 199) }));
    const { shown } = worked([...both, ...alone]);
    expect(shown.at(-1)).toEqual({ bpm: 49, source: "standIn" });
    expect(shown.slice(30).every((x) => x!.source === "standIn")).toBe(true);
  });

  it("after a month without nights takes last night as it is, moved by the usual difference", () => {
    const both = Array.from({ length: 10 }, () => ({ night: 50, daily: 55 }));
    const away = Array.from({ length: 30 }, () => ({}));
    expect(worked([...both, ...away, { night: 58 }]).shown.at(-1)).toEqual({ bpm: 63, source: "standIn" });
    // One day sooner the last night before the break still counts as usual.
    expect(worked([...both, ...away.slice(1), { night: 58 }]).shown.at(-1)).toEqual({ bpm: 59, source: "standIn" });
  });

  it("never happens for someone Fitbit gave no value: the sleeping pulse is their whole line", () => {
    const { chain, shown } = worked(Array.from({ length: 60 }, (_, i) => ({ night: 50 + (i % 4) })));
    expect(shown.every((x, i) => x!.source === "session" && x!.bpm === 50 + (i % 4))).toBe(true);
    expect(chain.basisOf(dayAt(40))).toEqual({ standIn: null, carried: 53 });
  });

  it("learns from earlier days only, and a day with Fitbit's value rests on none", () => {
    const readings: Reading[] = Array.from({ length: 40 }, (_, i) => ({ night: 50 + ((i * 7) % 5), daily: i % 6 === 5 ? null : 56 + ((i * 3) % 4) }));
    const whole = worked(readings);
    for (const i of [5, 11, 23]) {
      const upTo = worked(readings.slice(0, i + 1));
      expect(whole.chain.basisOf(dayAt(i)), dayAt(i)).toEqual(upTo.chain.basisOf(dayAt(i)));
    }
    expect(whole.chain.basisOf(dayAt(12))).toBeNull();
  });

  it("learns from what stage 1 just redid, else from what is stored", () => {
    const days = [0, 1, 2].map(dayAt);
    const stored = new Map([[dayAt(0), { night: 50, s1: { restingHr: 55, restingHrSource: "daily" as const } }]]);
    const chain = restingChain(days, (d) => (d === dayAt(0) ? 55 : null), (d) => stored.get(d) ?? { night: null, s1: null });
    expect(chain.basisOf(dayAt(1))).toEqual({ standIn: { night: 50, daily: 55, share: 0.5 }, carried: 55 });
    chain.set(dayAt(0), 47, { restingHr: 55, restingHrSource: "daily" }); // a late sync brought the rest of the night
    expect(chain.basisOf(dayAt(1))).toEqual({ standIn: { night: 47, daily: 55, share: 0.5 }, carried: 55 });
  });
});

describe("a day without a night", () => {
  it("carries the newest resting HR of the 30 days before, a stand-in too, for its zones alone", () => {
    const { chain, shown } = worked([{ night: 50, daily: 70 }, { night: 54 }, ...Array.from({ length: 32 }, () => ({}))]);
    expect(shown[1]).toEqual({ bpm: 72, source: "standIn" });
    expect(chain.basisOf(dayAt(2))!.carried).toBe(72);
    expect(chain.basisOf(dayAt(31))!.carried).toBe(72); // 30 days on
    expect(chain.basisOf(dayAt(32))!.carried).toBeNull(); // 31 days on
    expect(shown.slice(2).every((x) => x === null)).toBe(true);
  });
});

describe("comparing a day with earlier ones", () => {
  it("takes the days as they are while they are all on one level", () => {
    const { rows } = worked([{ night: 50, daily: 55 }, { night: 52 }, {}, { night: 51, daily: 56 }]);
    const line = restingLine(rows);
    const view = line.asOf(dayAt(3));
    expect(line.own(dayAt(1))).toEqual({ bpm: 56, source: "standIn" });
    expect(view.last(3)).toEqual([56, null, 56]);
    expect(view.last(60)).toEqual([55, 56, null, 56]);
    const dayRows = [{ day: dayAt(0), rhr: 55 }, { day: dayAt(1), rhr: 56 }];
    expect(view.rows(dayRows)).toBe(dayRows);
  });

  it("moves the nights before Fitbit's value started up to its level, from the first day it is in", () => {
    const { rows, shown } = worked([{ night: 50 }, { night: 52 }, { night: 54, daily: 60 }, { night: 50, daily: 54 }, { night: 51 }]);
    expect(shown.map((x) => x!.source)).toEqual(["session", "session", "daily", "daily", "standIn"]);
    const line = restingLine(rows);
    expect(line.asOf(dayAt(1)).last(9)).toEqual([50, 52]); // before it: nights against nights
    expect(line.asOf(dayAt(2)).last(9)).toEqual([56, 58, 60]); // its own difference, 6
    expect(line.asOf(dayAt(3)).last(9)).toEqual([55, 57, 60, 54]); // the mean of 6 and 4
    expect(line.asOf(dayAt(4)).last(9)).toEqual([55, 57, 60, 54, shown[4]!.bpm]); // a stand-in is on Fitbit's level already
    // What the days were shown with stays.
    expect(line.own(dayAt(0))).toEqual({ bpm: 50, source: "session" });
    expect(line.asOf(dayAt(3)).rows([{ day: dayAt(0), rhr: 50 }, { day: dayAt(3), rhr: 54 }])).toEqual([{ day: dayAt(0), rhr: 55 }, { day: dayAt(3), rhr: 54 }]);
  });

  it("leaves out the days it can't compare: no day has had both readings yet", () => {
    const line = restingLine(worked([{ night: 50 }, { daily: 60 }, {}, { night: 51 }, { night: 52, daily: 57 }]).rows);
    expect(line.asOf(dayAt(1)).last(9)).toEqual([null, 60]);
    expect(line.asOf(dayAt(2)).last(9)).toEqual([null, 60, null]); // a day with neither sits on the level of the one before
    expect(line.asOf(dayAt(3)).last(9)).toEqual([50, null, null, 51]);
    expect(line.asOf(dayAt(4)).last(9)).toEqual([55, 60, null, 56, 57]); // the first day with both brings them together
  });

  it("learns the move from the last 30 days with both", () => {
    const steps = [{ night: 50 }, ...Array.from({ length: 30 }, () => ({ night: 50, daily: 60 })), ...Array.from({ length: 30 }, () => ({ night: 50, daily: 54 }))];
    const line = restingLine(worked(steps).rows);
    expect(line.asOf(dayAt(30)).on(DAY0)).toBe(60);
    expect(line.asOf(dayAt(45)).on(DAY0)).toBe(57); // 15 of each
    expect(line.asOf(dayAt(60)).on(DAY0)).toBe(54);
  });

  it("never changes afterwards: later days don't move what a day sees", () => {
    // Readings that come and go, from a fixed pseudo-random sequence.
    let s = 7;
    const next = () => (s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const readings: Reading[] = Array.from({ length: 120 }, (_, i) => ({ night: next() < 0.15 ? null : 48 + Math.floor(next() * 8), daily: i < 40 || next() < 0.3 ? null : 54 + Math.floor(next() * 8) }));
    const whole = restingLine(worked(readings).rows);
    for (let i = 0; i < readings.length; i += 7) {
      const then = restingLine(worked(readings.slice(0, i + 1)).rows);
      expect(whole.asOf(dayAt(i)).last(120), dayAt(i)).toEqual(then.asOf(dayAt(i)).last(120));
      expect(whole.own(dayAt(i)), dayAt(i)).toEqual(then.own(dayAt(i)));
    }
  });
});

describe("estimateRestingHr", () => {
  /** A 1,440-minute day: `night` bpm for the first 7 h, `day` bpm after, with steps on every 10th awake minute. */
  const day = (night: number | null, awake: number) => {
    const hr: (number | null)[] = Array.from({ length: 1440 }, (_, m) => (m < 420 ? night : awake));
    const steps: number[] = Array.from({ length: 1440 }, (_, m) => (m >= 420 && m % 10 === 0 ? 40 : 0));
    return { hr, steps };
  };

  it("is the lowest 30-minute mean of still minutes, the night included", () => {
    const { hr, steps } = day(64, 88);
    expect(estimateRestingHr(hr, steps, START, [])).toBe(64);
  });

  it("leaves out minutes near steps and inside workouts", () => {
    // Awake only: every 10th minute has steps, so 5 of each 10 minutes are still (±2 minutes): 15 in a 30-minute window,
    // under the 20 needed. Nothing qualifies.
    const { hr, steps } = day(null, 88);
    expect(estimateRestingHr(hr, steps, START, [])).toBeNull();
    // Without the steps the awake hours qualify.
    expect(estimateRestingHr(hr, new Array(1440).fill(0), START, [])).toBe(88);
    // A quiet hour of 70 bpm inside a workout doesn't count.
    const quiet = hr.map((v, m) => (m >= 600 && m < 660 ? 70 : v));
    const noSteps = new Array(1440).fill(0);
    expect(estimateRestingHr(quiet, noSteps, START, [])).toBe(70);
    expect(estimateRestingHr(quiet, noSteps, START, [{ start: START + 600 * 60, end: START + 660 * 60 }])).toBe(88);
  });

  it("needs 20 resting minutes in a window and a plausible 30–120 bpm result", () => {
    const sparse: (number | null)[] = Array.from({ length: 1440 }, (_, m) => (m % 2 === 0 ? 60 : null)); // 15 per window
    expect(estimateRestingHr(sparse, [], START, [])).toBeNull();
    expect(estimateRestingHr(new Array(1440).fill(25), [], START, [])).toBeNull();
    expect(estimateRestingHr(new Array(1440).fill(125), [], START, [])).toBeNull();
    expect(estimateRestingHr([], [], START, [])).toBeNull();
  });
});

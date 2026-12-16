// A day's Strain through its one interface, on constructed days (docs/adr/0001-day-strain-counts-work-above-the-sitting-pulse.md).
import { describe, expect, it } from "vitest";
import { type Span, type StageSpan, timeline } from "./context";
import { dayLedger } from "./dayLedger";
import { dayStrain, weight, zonesOf } from "./strain";

const START = 1_790_000_040 - (1_790_000_040 % 60);
const at = (min: number) => START + min * 60;
/** A 50-year-old: Zone 1 from 85, Zone 2 from 102. Sitting at 80, the work line is 105. */
const Z = zonesOf(170);
const SITS = 80;

type Reading = { ts: number; bpm: number };
/** Readings at one pulse every `every` seconds over [from, to) minutes. */
const beat = (from: number, to: number, bpm: number, every = 60): Reading[] =>
  Array.from({ length: Math.ceil(((to - from) * 60) / every) }, (_, k) => ({ ts: at(from) + k * every, bpm }));
const walk = (from: number, to: number, perMin = 110) => Array.from({ length: to - from }, (_, k) => ({ ts: at(from + k), v: perMin }));
const span = (from: number, to: number): Span => ({ startTs: at(from), endTs: at(to) });

type Day = {
  hr?: Reading[];
  steps?: { ts: number; v: number }[];
  workouts?: Span[];
  asleep?: Span[];
  segments?: (StageSpan & { sessionId: string })[];
  sitting?: number;
  zones?: typeof Z;
};
const ledger = ({ hr = [], steps = [], workouts = [], asleep = [], segments = [], sitting = SITS, zones = Z }: Day) =>
  dayLedger({
    start: at(0),
    end: at(1440),
    hr: [...hr].sort((a, b) => a.ts - b.ts),
    steps,
    tl: timeline({ sessions: asleep.map((s, i) => ({ id: `s${i}`, ...s })), segments, workouts }),
    workouts,
    zones,
    sitting,
  });
const inZones = (d: ReturnType<typeof ledger>) => d.zoneS.slice(1).reduce((a, s) => a + s, 0);

describe("the work line", () => {
  it("is 25 bpm above the sitting pulse, or Zone 1 when that is higher, for own zones too", () => {
    expect(ledger({}).line).toBe(105);
    expect(ledger({ sitting: 79.6 }).line).toBe(105);
    expect(ledger({ sitting: 55 }).line).toBe(85);
    expect(ledger({ zones: zonesOf(170, [112, 120, 130, 140, 150]) }).line).toBe(112);
  });

  it("reads a desk day low whatever the age: sitting is no zone minute, though its pulse may be in Zone 1", () => {
    for (const [max, sits] of [[190, 65], [170, 80], [170, 90], [150, 78]]) {
      const desk = ledger({ hr: beat(480, 1320, sits), steps: walk(600, 620), sitting: sits, zones: zonesOf(max) });
      expect(desk.value, `sits at ${sits}`).toBeLessThan(6);
      expect(inZones(desk), `sits at ${sits}`).toBe(0);
      expect(desk.zoneS[0]).toBe(839 * 60);
    }
  });
});

describe("a minute earns points one way", () => {
  it("by its pulse from the line up, else by its steps", () => {
    const under = ledger({ hr: beat(600, 631, 104), steps: walk(600, 630) });
    expect(under).toMatchObject({ units: 0, steps: 3300 });
    expect(under.value).toBeCloseTo(dayStrain(3300, 0), 2);
    const over = ledger({ hr: beat(600, 631, 105), steps: walk(600, 630) });
    expect(over).toMatchObject({ steps: 0 });
    expect(over.units).toBeCloseTo(1800 * weight(105, Z), 6);
    expect(over.value).toBe(ledger({ hr: beat(600, 631, 105) }).value);
  });

  it("never scores a harder walk lower", () => {
    const walks = Array.from({ length: 70 }, (_, k) => ledger({ hr: beat(600, 631, 80 + k), steps: walk(600, 630, 80 + k) }).value);
    for (let i = 1; i < walks.length; i++) expect(walks[i], `${80 + i} bpm`).toBeGreaterThanOrEqual(walks[i - 1]);
  });

  it("adds nothing asleep", () => {
    const night = ledger({ hr: beat(0, 420, 120), steps: walk(60, 90), asleep: [span(0, 420)] });
    expect(night).toMatchObject({ value: 0, steps: 0, units: 0, zoneS: [0, 0, 0, 0, 0, 0] });
  });

  it("excludes steps across a 10-minute sparse waking HR hold and counts them again once the hold ends", () => {
    const sparse = ledger({
      hr: [{ ts: at(600), bpm: 120 }, { ts: at(615), bpm: 80 }],
      steps: walk(600, 615, 100),
    });
    expect(sparse.zoneS[3]).toBe(600);
    expect(sparse.units).toBeCloseTo(600 * weight(120, Z), 6);
    expect(sparse.steps).toBe(500); // minutes 610..614 only (minutes 600..609 covered by HR hold)
  });
});

describe("a recorded workout", () => {
  it("counts in full however low its pulse, and takes its steps", () => {
    const easy = { hr: beat(600, 631, 90), steps: walk(600, 630) };
    const recorded = ledger({ ...easy, workouts: [span(600, 631)] });
    expect(recorded.steps).toBe(0);
    expect(recorded.units).toBeCloseTo(1800 * weight(90, Z), 6);
    expect(recorded.zoneS[1]).toBe(1800);
    expect(inZones(ledger(easy))).toBe(0);
  });

  it("scores as the same brisk walk does unrecorded", () => {
    const brisk = { hr: beat(590, 650, 80, 5).map((s) => (s.ts >= at(600) && s.ts < at(630) ? { ...s, bpm: 120 } : s)), steps: walk(600, 630) };
    expect(Math.abs(ledger({ ...brisk, workouts: [span(600, 630)] }).value - ledger(brisk).value)).toBeLessThan(0.5);
  });

  it("counts each second once when two apps saved it, and none twice at its start", () => {
    const run = { hr: beat(580, 660, 140, 5), steps: walk(600, 645) };
    const once = ledger({ ...run, workouts: [span(600, 645)] });
    expect(ledger({ ...run, workouts: [span(600, 645), span(600, 645)] })).toEqual(once);
    expect(ledger({ ...run, workouts: [span(600, 630), span(615, 645)] })).toEqual(once);
    // The last waking reading before a workout stands only to its start.
    const late = ledger({ hr: [{ ts: at(590), bpm: 140 }, ...beat(598, 601, 140)], workouts: [span(595, 601)] });
    expect(late.zoneS.reduce((a, s) => a + s, 0)).toBe((5 + 2) * 60);
  });

  it("does not leak workout HR into pre-workout waking seconds when starting mid-minute", () => {
    const startTs = at(600) + 50;
    const endTs = at(630) + 50;
    const workoutHr = Array.from({ length: 1800 }, (_, k) => ({ ts: startTs + k, bpm: 160 }));
    // Unworn before the workout: zero phantom pre-workout seconds or units.
    const unworn = ledger({ hr: workoutHr, workouts: [{ startTs, endTs }] });
    expect(unworn.zoneS[5]).toBe(1799);
    expect(unworn.zoneS[0]).toBe(0);
    expect(unworn.units).toBeCloseTo(1799 * weight(160, Z), 6);
    // Sitting at 80 bpm at 10:00:10 before the 10:00:50 start: those 50 s stay outside zones (no Zone 4/5 units).
    const sittingBefore = ledger({ hr: [{ ts: at(600) + 10, bpm: 80 }, ...workoutHr], workouts: [{ startTs, endTs }] });
    expect(sittingBefore.zoneS[0]).toBe(50);
    expect(sittingBefore.zoneS[5]).toBe(1799);
    expect(sittingBefore.zoneS[4]).toBe(0);
    expect(sittingBefore.units).toBeCloseTo(1799 * weight(160, Z), 6);
  });
});

describe("a late reading", () => {
  const run = beat(600, 630, 140);
  it("stands at most 10 minutes awake, so a watch taken off after a run adds little", () => {
    const off = ledger({ hr: [...run, { ts: at(690), bpm: 80 }] });
    expect(inZones(off)).toBe((29 + 10) * 60);
    expect(off.zoneS[0]).toBe(0);
  });
  it("stands until the next one inside a workout, as the person said they were working", () => {
    const lost = ledger({ hr: [...run, ...beat(660, 671, 140)], workouts: [span(600, 671)] });
    expect(inZones(lost)).toBe(70 * 60);
  });
  it("stops waking readings at bedtime sleep, a mid-night sleep stage, and midnight", () => {
    // Bedtime sleep at 22:00 stops a 21:59 waking reading whose next sample is at 22:09.
    const bedtime = ledger({
      hr: [{ ts: at(1319), bpm: 120 }, { ts: at(1329), bpm: 60 }],
      asleep: [span(1320, 1800)],
    });
    expect(bedtime.zoneS[3]).toBe(60);
    expect(bedtime.units).toBeCloseTo(60 * weight(120, Z), 6);
    // A brief mid-night "awake" stage [02:00, 02:02) stops at "deep" [02:02, 06:00).
    const midNight = ledger({
      hr: [{ ts: at(121), bpm: 120 }, { ts: at(131), bpm: 55 }],
      asleep: [span(0, 360)],
      segments: [
        { sessionId: "s0", ...span(0, 120), stage: "light" },
        { sessionId: "s0", ...span(120, 122), stage: "awake" },
        { sessionId: "s0", ...span(122, 360), stage: "deep" },
      ],
    });
    expect(midNight.zoneS[3]).toBe(60);
    // A waking reading at 23:58 whose next sample is past midnight stops at midnight (end).
    const midnight = ledger({ hr: [{ ts: at(1438), bpm: 120 }, { ts: at(1444), bpm: 80 }] });
    expect(midnight.zoneS[3]).toBe(120);
  });
});

describe("the curve", () => {
  const day: Day = {
    hr: [...beat(0, 420, 55, 15), ...beat(420, 465, 150, 15), ...beat(465, 720, 82, 15), ...beat(840, 1380, 78, 15)],
    steps: [...walk(100, 130, 50), ...walk(900, 1020, 80)],
    workouts: [span(420, 465)],
    asleep: [span(-60, 420)],
  };
  it("builds up minute by minute, never falls, and ends on the day's Strain", () => {
    const { curve, value } = ledger(day);
    expect(curve).toHaveLength(1380);
    // Nothing to show before the first waking minute.
    expect(curve[419]).toBeNull();
    const ys = curve.slice(420) as number[];
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]);
    // The run climbs, the desk does not, and the walk's steps add their own.
    expect(curve[465]).toBeGreaterThan(40);
    expect(curve[839]).toBe(curve[465]);
    expect(curve[1019]!).toBeGreaterThan(curve[899]!);
    expect(curve.at(-1)).toBe(value);
  });

  it("stops at today's last reading, with everything later in that minute", () => {
    const { curve, value, steps } = ledger({ hr: beat(480, 500, 78), steps: [...walk(485, 490), ...walk(510, 515)] });
    expect(curve).toHaveLength(500);
    expect(steps).toBe(1100);
    expect(curve.at(-1)).toBe(value);
  });

  it("takes in a workout that runs past midnight", () => {
    const { curve, value, zoneS } = ledger({ hr: beat(1420, 1470, 140, 5), workouts: [span(1420, 1470)] });
    expect(curve).toHaveLength(1440);
    expect(zoneS.reduce((a, s) => a + s, 0)).toBe(50 * 60 - 5);
    expect(curve.at(-1)).toBe(value);
  });

  it("clamps a post-midnight workout without daytime HR to the day's last minute, and keeps a pre-midnight workout", () => {
    const postWithSteps = ledger({
      hr: beat(1440, 1470, 140, 5),
      steps: walk(720, 750, 100),
      workouts: [span(1435, 1470)],
    });
    expect(postWithSteps.curve).toHaveLength(1440);
    expect(postWithSteps.curve.at(-1)).toBe(postWithSteps.value);
    expect(postWithSteps.value).toBeCloseTo(dayStrain(3000, (30 * 60 - 5) * weight(140, Z)), 2);

    const postOnly = ledger({ hr: beat(1441, 1470, 140, 5), workouts: [span(1435, 1470)] });
    expect(postOnly.curve).toHaveLength(1440);
    expect(postOnly.curve.at(-1)).toBe(postOnly.value);
    expect(postOnly.value).toBeGreaterThan(35);

    const beforeStart = ledger({ hr: beat(-30, -5, 140, 5), workouts: [span(-30, -5)] });
    expect(beforeStart.curve).toHaveLength(1);
    expect(beforeStart.curve[0]).toBe(beforeStart.value);
    expect(beforeStart.zoneS[4]).toBe(25 * 60 - 5);
    expect(beforeStart.value).toBeGreaterThan(30);
  });

  it("has steps alone on a day without heart rate, and nothing on an empty one", () => {
    const steps = ledger({ steps: walk(600, 660) });
    expect(steps.value).toBeCloseTo(dayStrain(6600, 0), 2);
    expect(steps.curve).toHaveLength(660);
    expect(ledger({})).toMatchObject({ value: 0, steps: 0, units: 0, curve: [] });
  });
});

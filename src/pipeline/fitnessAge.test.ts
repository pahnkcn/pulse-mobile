import { describe, expect, it } from "vitest";
import { physicalActivityIndex } from "@/core/algorithms/fitnessLevel";
import { addDays } from "@/lib/time";
import { newFold, scoreFitnessAge } from "./scores";
import type { PipelineOptions } from "./types";

const opts: PipelineOptions = { timeZone: "UTC", profile: { birthDate: "1991-01-01", sex: "male", maxHr: 185, heightCm: 180 } };
/** A day as stage 2 hands it over; `full` has 20 h of heart rate, else 6 h. */
const dayOf = (i: number, full: boolean, boutZoneSeconds: number[]) =>
  ({
    day: addDays("2026-09-01", i),
    rhr: 70,
    worn: true,
    s1: { hrMinutesAm: full ? 600 : 300, hrMinutesPm: full ? 600 : 60, boutZoneSeconds },
    age: { whole: 35, years: 35 },
  }) as unknown as Parameters<typeof scoreFitnessAge>[1];

describe("scoreFitnessAge", () => {
  it("counts each bout minute once: 25 minutes at 60–80 % of the reserve and 10 above, a day", () => {
    const f = newFold();
    let r: ReturnType<typeof scoreFitnessAge> = null;
    for (let i = 0; i < 10; i++) r = scoreFitnessAge(f, dayOf(i, true, [0, 25 * 60, 10 * 60]), opts);
    // 35 active minutes a day, a vigorous share of 0.29: HUNT 5 × 2 × 0.75.
    expect(r).toMatchObject({ method: "uth", activityIndex: physicalActivityIndex(7, 35, 10 / 35) });
    expect(r!.activityIndex).toBe(7.5);
  });

  it("leaves a day with under 12 h of heart rate out of the week's activity", () => {
    const f = newFold();
    for (let i = 0; i < 7; i++) scoreFitnessAge(f, dayOf(i, i % 2 === 0, [1800, 0, 0]), opts);
    expect(f.fitnessDays.map((x) => x.zone13Min)).toEqual([30, null, 30, null, 30, null, 30]);
    expect(f.fitnessDays.every((x) => x.restingHr === 70)).toBe(true);
  });
});

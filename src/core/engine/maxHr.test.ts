// The one max heart rate, as of the day (docs/adr/0002).
import { describe, expect, it } from "vitest";
import { estimatedMaxHr, maxHrOn } from "./maxHr";

const P = { birthDate: "1966-03-10", maxHr: null };

describe("maxHrOn", () => {
  it("is the person's own when they set one, whatever was learned", () => {
    expect(maxHrOn({ ...P, maxHr: 171, learnedMaxHr: [{ day: "", bpm: 190 }] }, "2026-10-07")).toBe(171);
  });

  it("follows the age on the day, so a birthday moves only the days from it on", () => {
    expect(estimatedMaxHr(P.birthDate, "2026-03-09")).toBe(167); // 59: 208 − 41.3
    expect(estimatedMaxHr(P.birthDate, "2026-03-10")).toBe(166); // 60: 208 − 42
    expect(maxHrOn(P, "2026-03-09")).toBe(167);
    expect(maxHrOn(P, "2026-03-10")).toBe(166);
  });

  it("takes the learned one from the day it was learned; the first also covers the days before it", () => {
    const p = { ...P, learnedMaxHr: [{ day: "", bpm: 172 }, { day: "2026-09-01", bpm: 178 }] };
    expect(maxHrOn(p, "2026-05-01")).toBe(172);
    expect(maxHrOn(p, "2026-08-31")).toBe(172);
    expect(maxHrOn(p, "2026-09-01")).toBe(178);
  });

  it("stays at the age formula while workouts never reach it", () => {
    expect(maxHrOn({ ...P, learnedMaxHr: [{ day: "", bpm: 150 }] }, "2026-10-07")).toBe(166);
  });
});

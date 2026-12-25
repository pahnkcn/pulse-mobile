import { describe, expect, it } from "vitest";
import { bodyComposition } from "./bodyComposition";

describe("bodyComposition", () => {
  it("splits the mean weight by the mean body fat, in kg and per m²", () => {
    const b = bodyComposition([26, 28], [90.8, 88.8], 173)!;
    expect(b).toMatchObject({ bodyFatPct: 27, weightKg: 89.8 });
    expect(b.leanKg).toBeCloseTo(65.55, 2);
    expect(b.fatKg).toBeCloseTo(24.25, 2);
    expect(b.ffmi).toBeCloseTo(21.9, 1);
    expect(b.fmi).toBeCloseTo(8.1, 1);
  });

  it("has no indices without a height, and nothing without both readings", () => {
    expect(bodyComposition([27], [89.8], null)).toMatchObject({ ffmi: null, fmi: null });
    expect(bodyComposition([], [89.8], 173)).toBeNull();
    expect(bodyComposition([27], [], 173)).toBeNull();
  });
});

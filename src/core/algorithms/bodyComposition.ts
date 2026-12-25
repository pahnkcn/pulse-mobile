// Lean and fat mass beside Pulse Age's lean share, from the same days' readings.
import { mean } from "@/core/engine/math";

export type BodyComposition = {
  bodyFatPct: number;
  weightKg: number;
  leanKg: number;
  fatKg: number;
  /** Fat-free and fat mass index, kg/m²; null without a height. */
  ffmi: number | null;
  fmi: number | null;
};

/** Null without both a body-fat reading and a weight in the window. */
export function bodyComposition(bodyFatPct: readonly number[], weightKg: readonly number[], heightCm: number | null): BodyComposition | null {
  const fat = mean(bodyFatPct);
  const kg = mean(weightKg);
  if (fat === null || kg === null) return null;
  const fatKg = (kg * fat) / 100;
  const leanKg = kg - fatKg;
  const m2 = heightCm ? (heightCm / 100) ** 2 : null;
  return { bodyFatPct: fat, weightKg: kg, leanKg, fatKg, ffmi: m2 && leanKg / m2, fmi: m2 && fatKg / m2 };
}

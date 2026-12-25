// Own algorithm (docs/algorithms/drivers.md): for a daily outcome (morning systolic pressure, mean glucose) and yes/no
// factors the caller lines up with each outcome day (a journal behaviour the day before, a short night, a hard day),
// the difference in the outcome between "yes" and "no" days, Δ = mean(yes) − mean(no), judged by the engine's one rule
// (core/engine/compare.ts), as the journal is. An association over the person's own days, never a cause.
import { compareAll } from "@/core/engine/compare";
import { addDays } from "@/lib/time";

export const driversConfig = {
  /** Outcome days looked at, ending on `asOf` (*tunable*). */
  windowDays: 90,
};

/** One outcome day: its value and the factors that applied to it; null (or a missing key) when a factor is unknown. */
export type DriverDay = { day: string; value: number; factors: Record<string, boolean | null> };

/** "higher": the outcome is clearly higher on yes days (the interval is above zero); "lower": below; otherwise no clear effect. */
export type DriverLabel = "higher" | "lower" | "no_clear_effect" | "not_enough_data";

export type DriverEffect = { factor: string; nYes: number; nNo: number; meanYes: number | null; meanNo: number | null; delta: number | null; ciLow: number | null; ciHigh: number | null; label: DriverLabel };

/**
 * Every factor seen in the window (asOf − 89 … asOf), all judged together. Sorted: clear effects by |Δ| descending, then no
 * clear effect, then not enough data; ties by factor.
 */
export function driverEffects(days: DriverDay[], asOf: string): DriverEffect[] {
  const on = new Map(days.filter((d) => Number.isFinite(d.value)).map((d) => [d.day, d]));
  const window = Array.from({ length: driversConfig.windowDays }, (_, i) => on.get(addDays(asOf, i + 1 - driversConfig.windowDays)));
  const factors = [...new Set(window.flatMap((d) => Object.entries(d?.factors ?? {}).flatMap(([f, v]) => (v == null ? [] : [f]))))].sort();
  const answers = factors.map((f) => window.map((d) => d?.factors[f] ?? null));
  const out = compareAll(window.map((d) => d?.value ?? null), answers).map((c, i): DriverEffect => {
    const n = (answer: boolean) => answers[i].filter((v) => v === answer).length;
    if (!c) return { factor: factors[i], nYes: n(true), nNo: n(false), meanYes: null, meanNo: null, delta: null, ciLow: null, ciHigh: null, label: "not_enough_data" };
    const { clear, ...effect } = c;
    return { factor: factors[i], ...effect, label: !clear || c.delta === 0 ? "no_clear_effect" : c.delta > 0 ? "higher" : "lower" };
  });
  const rank = (e: DriverEffect) => (e.label === "not_enough_data" ? -2 : e.label === "no_clear_effect" ? -1 : Math.abs(e.delta ?? 0));
  return out.sort((a, b) => rank(b) - rank(a) || a.factor.localeCompare(b.factor));
}

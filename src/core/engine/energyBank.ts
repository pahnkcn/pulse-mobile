// Energy Bank, 1–100, a charge and drain state machine on the 6-minute stress slots. Reference study,
// recovery-stress-energy.md § Energy Bank. Sleep charges toward the sleep goal; awake slots charge when raw stress is
// low and drain when it is high, with no step between (docs/adr/0007); charging slows near the top and draining near the
// bottom.
// The level carries across midnight. Fix 3: instead of starting every history at 0, the machine warms up over the first
// days (the pipeline shows it from the eighth).
import { clamp } from "./math";
import { SLOT_S, type SlotContext } from "./stress";

/** The level's band, for its colour: high above 75, medium above 50, low above 25, else very low. */
export type EnergyBand = "very_low" | "low" | "medium" | "high";
export const energyBand = (level: number): EnergyBand => (level > 75 ? "high" : level > 50 ? "medium" : level > 25 ? "low" : "very_low");

/** A stretch that drained the bank: a workout (by its name), stress, or other activity; `amount` in points. */
export interface Drain {
  label: string;
  kind: "workout" | "activity" | "stress";
  /** Unix seconds, [start, end). */
  start: number;
  end: number;
  amount: number;
}

/** Days the machine runs before its level is shown. */
export const WARMUP_DAYS = 7;
export const DEFAULT_AWAKE_S = 57_600;
/** Waking hours without a heart rate from which a day's level is an estimate: the drain in them is assumed. */
export const BLIND_S = 3 * 3600;

/** A waking slot charges at a raw stress of REST or less and drains at LOAD or more; between them the rate moves in a straight line. */
export const REST = 10;
export const LOAD = 30;

const chargeK = (S: number) => Math.min(1, 0.93 ** (S - 5) + 0.1);
const drainK = (S: number) => 1.0150359869003296 ** S - 0.89999997615;

/** Points a second a waking slot adds (negative: takes) at raw stress `S`, 0 to 100, on a day awake for `awakeS` seconds. */
export function awakeRate(S: number, awakeS: number): number {
  const up = (15 / awakeS) * chargeK(Math.min(S, REST));
  const down = (60 / awakeS) * drainK(Math.max(S, LOAD));
  if (S <= REST) return up;
  if (S >= LOAD) return -down;
  return up - ((S - REST) / (LOAD - REST)) * (up + down);
}

/**
 * One slot's step from level `e`: a sleep slot charges at 80 per sleep goal, slower with stress; a waking one follows
 * awakeRate; without stress, 70 % of the full rate (charging asleep, draining awake). Charging slows above 60 and
 * draining below 40. The source switched from charging to draining at a stress of 20 (docs/adr/0007).
 */
export function energyStep(e: number, a: { context: SlotContext; rawStress: number | null; sleepGoalS: number; awakeS: number }): number {
  const S = a.rawStress;
  const sleep = a.context === "otherSleep" || a.context === "remAndDeepSleep";
  const rate = sleep ? (80 / a.sleepGoalS) * (S == null ? 0.7 : chargeK(S)) : S == null ? (-60 / a.awakeS) * 0.7 : awakeRate(S, a.awakeS);
  const cap = Math.min(1, 1.05 ** (rate > 0 ? 60 - e : e - 40));
  return clamp(e + rate * SLOT_S * cap, 1, 100);
}

/**
 * Each day's awake seconds for the drain and charge rates: 86400 minus its sleep, averaged over the 7 days up to it,
 * applied the day after (`sleepS` by day, oldest first; null for a day before any data). Default 16 h.
 */
export function awakeSeconds(sleepS: readonly (number | null)[]): number {
  const xs = sleepS.slice(-7).filter((s): s is number => s != null).map((s) => 86_400 - s);
  return xs.length > 1 ? xs.reduce((a, x) => a + x, 0) / xs.length : DEFAULT_AWAKE_S;
}

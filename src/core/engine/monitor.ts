// Health Monitor: last night's vitals against the baselines Recovery uses, the nights before this one. The study's rule is
// ±1 SD of the last 30 nights with tonight among them, which three ordinary nights in four break (docs/adr/0009).
import type { VitalKey, VitalReading } from "../algorithms/healthMonitor";
import { roundHalfAway } from "./math";

/** A vital's range is its baseline ± this many σ: about one ordinary night in twenty falls outside. */
export const MONITOR_SIGMAS = 2;
/** One vital this many σ from its baseline is worth a notification by itself; nearer, Home calls it common. */
export const MONITOR_FAR_SIGMAS = 3;
/** Nights before a vital has a range at all. Until its baseline is trusted (14 nights) the range is provisional. */
export const MONITOR_MIN_NIGHTS = 7;
/** Which of Recovery's baselines each vital is judged by. No SpO2: Fitbit does not write it to Health Connect. */
export const MONITOR_BASELINE = { restingHr: "rhr", hrv: "hrv", resp: "resp", skinTempDev: "skinTemp" } as const;

/** A baseline as the Recovery row stores it. HRV's σ is a share of its centre: Recovery keeps it in ln(ms). */
type Baseline = { mean: number; sd: number; status: string; nValid: number } | null;

/** Nights until a vital has a range. */
export const nightsToRange = (b: Baseline) => Math.max(1, MONITOR_MIN_NIGHTS - (b?.nValid ?? 0));

export function judgeVital(key: Exclude<VitalKey, "spo2">, value: number | null, b: Baseline): VitalReading {
  if (!b || b.nValid < MONITOR_MIN_NIGHTS || b.sd <= 0) return { key, value, range: null, rangeSource: "pulse", status: "no_data" };
  const ratio = key === "hrv";
  const at = (z: number) => roundHalfAway(ratio ? b.mean * Math.exp((z * b.sd) / b.mean) : b.mean + z * b.sd, 2);
  const z = value == null ? null : ratio ? Math.log(value / b.mean) / (b.sd / b.mean) : (value - b.mean) / b.sd;
  // HRV is one-sided: above the range is good recovery, not a flag (issue #112).
  const status = z == null ? "no_data" : z < -MONITOR_SIGMAS ? "low" : z > MONITOR_SIGMAS && !ratio ? "high" : "in_range";
  return {
    key,
    value,
    range: { low: at(-MONITOR_SIGMAS), high: at(MONITOR_SIGMAS) },
    rangeSource: "pulse",
    status,
    z: z == null ? null : roundHalfAway(z, 2),
    ...(b.status !== "trusted" && { provisional: true }),
  };
}

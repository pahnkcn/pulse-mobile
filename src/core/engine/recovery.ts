// Recovery, 1–100: 0.4·HRV + 0.3·resting HR + 0.3·Sleep Performance, less what a raised respiratory rate or skin
// temperature takes off. It leaves the reference study (recovery-stress-energy.md § Recovery) on four points
// (docs/adr/0003): HRV is judged as ln(RMSSD), each vital against the robust baselines in core/scoring/baselines.ts, a
// vital's part follows a smooth curve instead of a line cut off at ±1 SD, and a low respiratory rate adds nothing. SpO2 is
// left out: Fitbit does not write it to Health Connect.
import { sigma } from "@/core/scoring/baselines";
import type { BaselineState } from "@/core/scoring/types";
import { clamp } from "./math";

/**
 * A reading against its baseline, in SDs. The baseline's spread has a floor, so a quiet week can't turn 1 bpm into 1 SD, and
 * counts 1 + 1/n times as wide over n nights: twice after the first, which says little about a person's usual.
 */
export const zOf = (x: number, b: BaselineState): number => (x - b.baseline) / (sigma(b) * (1 + 1 / b.nValid));

/** 0–100 from a z-score: 50 at the baseline, 88 one SD better, 12 one SD worse. It flattens out and never pins. */
export const squash = (z: number): number => 100 / (1 + Math.exp(-2 * z));

/** Points a raised respiratory rate takes off: none up to +1 SD, 5 for each SD past it, at most 10. A low one adds nothing. */
export const respAdjust = (z: number): number => -clamp((z - 1) * 5, 0, 10);

/** Points a raised skin temperature takes off: 30·atan(z / 10), so 3 at one SD, 9 at three, at most 30. A low one adds nothing. */
export const tempAdjust = (z: number): number => -30 * Math.min(1, Math.atan(Math.max(0, z) / 10));

/** The baselines over the nights before: HRV's in ln(ms). A baseline without a single night yet is null or has nValid 0. */
export type RecoveryBaselines = { lnHrv: BaselineState | null; rhr: BaselineState | null; resp: BaselineState | null; temp: BaselineState | null };

export type RecoveryInput = {
  /** ln of the night's HRV, ms. */
  lnHrv: number | null;
  rhr: number | null;
  sleepScore: number | null;
  resp?: number | null;
  /** Skin temperature against the source's own baseline, °C. */
  temp?: number | null;
  base: RecoveryBaselines;
};

export type RecoveryMissing = "hrv" | "hrvBaseline" | "rhr" | "rhrBaseline" | "sleepScore";

export type RecoveryResult =
  | { value: number; parts: { hrv: number; rhr: number; sleep: number; resp: number; temp: number } }
  | { value: null; missing: RecoveryMissing[] };

/** A baseline with at least one night in it. */
export const known = (b: BaselineState | null): b is BaselineState => b != null && b.nValid > 0;

/** The score, or what it lacks (HRV, resting HR, their baselines, the Sleep Score; the adjustments never gate). */
export function recovery(a: RecoveryInput): RecoveryResult {
  const { base } = a;
  const missing: RecoveryMissing[] = [];
  if (a.lnHrv == null) missing.push("hrv");
  if (!known(base.lnHrv)) missing.push("hrvBaseline");
  if (a.rhr == null) missing.push("rhr");
  if (!known(base.rhr)) missing.push("rhrBaseline");
  if (a.sleepScore == null) missing.push("sleepScore");
  if (missing.length) return { value: null, missing };
  const parts = {
    hrv: squash(zOf(a.lnHrv!, base.lnHrv!)),
    rhr: squash(-zOf(a.rhr!, base.rhr!)),
    sleep: a.sleepScore!,
    resp: a.resp != null && known(base.resp) ? respAdjust(zOf(a.resp, base.resp)) : 0,
    temp: a.temp != null && known(base.temp) ? tempAdjust(zOf(a.temp, base.temp)) : 0,
  };
  const sum = parts.hrv * 0.4 + parts.rhr * 0.3 + parts.sleep * 0.3 + parts.resp + parts.temp;
  return { value: clamp(sum, 1, 100), parts };
}

/** Recovery bands: high from 67, medium from 34 (reference study, shared-machinery.md § G09). */
export const recoveryBand = (v: number) => (v >= 67 ? "high" : v >= 34 ? "medium" : "low");

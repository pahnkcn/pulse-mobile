// What the journal says of a behaviour: the shapes of its effect on the next day's scores. The comparison itself is the
// Pulse engine's (src/pipeline/engine.ts engineJournalImpact, src/core/engine/compare.ts). Also the seeded random numbers
// the demo seed and the tests draw.

/** Days of check-ins looked at, ending the day before. */
export const JOURNAL_DAYS = 90;

/** One day's check-in. A tag missing from `tags` was not answered that day. Numbers > 0 count as yes. */
export interface JournalDay {
  day: string;
  tags: Record<string, boolean | number>;
}

/** Scores of the day after a behaviour; null when not available. */
export interface OutcomeDay {
  day: string;
  /** 0–100 */
  recovery: number | null;
  /** HRV z-score against its baseline. */
  hrvZ: number | null;
  /** 0–100 */
  sleepPerf: number | null;
}

export const IMPACT_METRICS = ["recovery", "hrvZ", "sleepPerf"] as const;
export type ImpactMetric = (typeof IMPACT_METRICS)[number];
/** Every metric is higher-is-better, so "positive" is good. */
export type ImpactLabel = "positive" | "negative" | "no_clear_effect" | "not_enough_data";

export interface Effect {
  nYes: number;
  nNo: number;
  delta: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  label: ImpactLabel;
}

export interface TagImpact {
  tag: string;
  status: "ok" | "not_enough_data";
  /** Answered days in the window, by answer. */
  nYes: number;
  nNo: number;
  effects: Record<ImpactMetric, Effect>;
}

/** Seeded PRNG (mulberry32). */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** FNV-1a. */
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

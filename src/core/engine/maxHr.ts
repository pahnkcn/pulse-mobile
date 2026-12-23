// The one max heart rate: the engine's zones and Strain, halo's extras, the derived minutes, a live workout and every
// screen read it from here, as of the day they are about (docs/adr/0002).
import { wholeYears } from "@/lib/time";

/** A max heart rate learned from workouts, from the day it was learned ("" for the first, which counts for every day). */
export type LearnedMaxHr = { day: string; bpm: number };

/** `learnedMaxHr`: oldest first (src/pipeline/maxHr.ts). */
export type MaxHrProfile = { birthDate: string; maxHr: number | null; learnedMaxHr?: readonly LearnedMaxHr[] };

/** The age formula, on the person's age that day (Tanaka 2001: 208 − 0.7 × age, 351 studies; about ±10 bpm for one person). */
export const estimatedMaxHr = (birthDate: string, day: string): number => Math.round(208 - 0.7 * wholeYears(birthDate, day));

/**
 * The max heart rate that counts on `day`: the person's own; else the age formula, raised to the highest heart rate their
 * workouts had shown by that day. A later rise counts from its own day on, so it never rewrites earlier days.
 */
export function maxHrOn(p: MaxHrProfile, day: string): number {
  if (p.maxHr != null) return p.maxHr;
  const learned = p.learnedMaxHr?.findLast((x) => x.day <= day)?.bpm ?? 0;
  return Math.max(estimatedMaxHr(p.birthDate, day), learned);
}

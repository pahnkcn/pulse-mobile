// The max heart rate learned from workouts, as the pipeline finds and stores it. Apart from index.ts so the queries can
// read it: stage 2 imports src/queries/common.ts, which therefore can't import the pipeline's entry.
import type { Store } from "@/data/store";
import type { DailyValue, Profile } from "@/data/types";
import { addDays, daysBetween } from "@/lib/time";
import type { LearnedMaxHr } from "@/core/engine/maxHr";
import { estimateHRmax, exerciseHrForMax } from "@/core/scoring/strain";

/**
 * daily_values keys (on day "latest"): the max HR the first check learned, each one learned later on
 * `learned_max_hr:<day it was learned>`, and the day it was last checked (epoch days).
 */
export const LEARNED_MAX_HR_KEY = "learned_max_hr";
export const LEARNED_MAX_HR_CHECKED_KEY = "learned_max_hr_checked";
/** Workout heart rate from this many days back is read for the learned max HR. */
export const LEARNED_MAX_HR_DAYS = 365;
/** How often, in days, the learned max HR is checked again. */
export const LEARNED_MAX_HR_EVERY_DAYS = 7;
/** It moves only when the new estimate is at least this many bpm higher, so stage 1 (keyed on max HR) doesn't churn. */
export const LEARNED_MAX_HR_STEP = 2;

/**
 * Max HR learned from workout heart rate (WHOOP, "Calculating max heart rate", 2026-04-08: learned from your data,
 * starting from an age formula; Garmin auto-detects it upward, Forerunner 970 manual 2026), for a profile without its
 * own. Weekly, the 99.5th percentile of the last year's workout heart rate (artefacts dropped, at least 600 readings,
 * estimateHRmax), whole bpm; it only ever rises, and only by LEARNED_MAX_HR_STEP or more. Every rise is kept with the day
 * it was learned, oldest first, and counts from that day (maxHrOn); what the very first check learns counts for every day,
 * as a new install reads its history at once. Empty until a workout shows one, and with the profile's own max HR set.
 */
export async function learnMaxHr(store: Store, profile: Profile, today: string): Promise<LearnedMaxHr[]> {
  if (profile.maxHr != null) return [];
  const latest = await store.dailyValues({ from: "latest", to: "latest" });
  const learned = learnedSteps(latest);
  const checked = latest.find((v) => v.key === LEARNED_MAX_HR_CHECKED_KEY)?.value ?? null;
  const todayN = daysBetween("1970-01-01", today);
  if (checked != null && todayN - checked >= 0 && todayN - checked < LEARNED_MAX_HR_EVERY_DAYS) return learned;
  const from = addDays(today, 1 - LEARNED_MAX_HR_DAYS);
  const bpm: number[] = [];
  for (const e of await store.allExercises()) {
    if (e.day < from || e.day > today) continue;
    // A loop, not push(...xs): one long workout holds enough readings to overflow the stack as call arguments (#70).
    for (const b of exerciseHrForMax(await store.readHr(e.startTs, e.endTs + 1))) bpm.push(b);
  }
  const est = estimateHRmax(bpm, null);
  const observed = est.source === "observed" ? Math.round(est.hrmax) : null;
  const top = learned.at(-1);
  const day = checked == null && !top ? "" : today;
  const rise = observed != null && (!top || observed >= top.bpm + LEARNED_MAX_HR_STEP) ? { day, bpm: observed } : null;
  await store.upsertDailyValues([
    ...(rise ? [{ day: "latest", key: rise.day ? `${LEARNED_MAX_HR_KEY}:${rise.day}` : LEARNED_MAX_HR_KEY, value: rise.bpm }] : []),
    { day: "latest", key: LEARNED_MAX_HR_CHECKED_KEY, value: todayN },
  ]);
  return rise ? [...learned, rise] : learned;
}

/** The learned max HRs among the "latest" values, oldest first. */
const learnedSteps = (latest: readonly DailyValue[]): LearnedMaxHr[] =>
  latest
    .flatMap((v) =>
      v.key === LEARNED_MAX_HR_KEY
        ? [{ day: "", bpm: v.value }]
        : v.key.startsWith(`${LEARNED_MAX_HR_KEY}:`)
          ? [{ day: v.key.slice(LEARNED_MAX_HR_KEY.length + 1), bpm: v.value }]
          : [],
    )
    .sort((a, b) => (a.day < b.day ? -1 : 1));

/** The learned max HRs as stored, for the screens. */
export const learnedMaxHrs = async (store: Store) => learnedSteps(await store.dailyValues({ from: "latest", to: "latest" }));

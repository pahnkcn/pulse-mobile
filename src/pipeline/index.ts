// The two-stage recompute (KTD6), as the web app runs it. Stage 1 (stage1.ts) reads the heavy per-sample
// buckets for the days whose inputs changed and caches per-day results; stage 2 (stage2.ts, scorers in scores.ts)
// folds every day, oldest first, over daily rows and those cached results. Every value for day D depends only on
// D and earlier days, except where a feature is defined over the evening that follows (Energy Bank stops at
// tonight's bedtime, Stress leaves out tonight's sleep), so adding a later night never changes an earlier day's
// scores.
//
// Determinism: the same Store gives byte-identical score rows, and writes only touch rows whose JSON differs,
// so an unchanged recompute writes nothing.
import type { Store } from "@/data/store";
import type { Profile } from "@/data/types";
import { localDay } from "@/lib/time";
import { load, type Progress } from "./data";
import { learnMaxHr } from "./maxHr";
import { stage1 } from "./stage1";
import { stage2 } from "./stage2";
import type { PipelineOptions } from "./types";

export * from "./types";

/** What the last run did, for logs and tests. stage2From: the first day stage 2 replayed (checkpoint.ts). */
export const lastRun = { stage1Days: [] as string[], stage2From: "", ms: 0, stage1Ms: 0, stage2Ms: 0 };

/** The scorers' profile: the max HR to read as of each day (maxHrOn), and height from the profile or the source's latest reading. */
export async function pipelineOptions(store: Store, profile: Profile, today: string): Promise<PipelineOptions> {
  const [height, learned] = await Promise.all([profile.heightCm ?? sourceHeight(store), learnMaxHr(store, profile, today)]);
  return {
    timeZone: profile.timeZone,
    profile: {
      birthDate: profile.birthDate,
      sex: profile.sex,
      maxHr: profile.maxHr,
      learnedMaxHr: learned,
      heightCm: height,
      waistCm: profile.waistCm ?? null,
      sleepGoalHours: profile.sleepGoal?.hours ?? null,
      hrZones: profile.hrZones ?? null,
    },
  };
}

/** The latest height the source sent (daily_values `height_cm` on day "latest"), as the web's googleHeight. */
const sourceHeight = async (store: Store) =>
  (await store.dailyValues({ from: "latest", to: "latest" })).find((v) => v.key === "height_cm")?.value ?? null;

/**
 * Runs both stages. Stage 1 redoes the days whose memo key changed, that the Store marked intraday-dirty, or
 * whose row carries another scoring version; stage 2 replays every day. Never run two at once for one Store.
 */
export async function runPipeline(
  store: Store,
  profile: Profile,
  opts: { today?: string; onProgress?: Progress } = {},
): Promise<{ days: number; stage1Reran: number }> {
  const t0 = Date.now();
  const today = opts.today ?? localDay(Math.floor(Date.now() / 1000), profile.timeZone);
  const data = await load(store, profile);
  if (!data) {
    Object.assign(lastRun, { stage1Days: [], stage2From: "", ms: Date.now() - t0, stage1Ms: 0, stage2Ms: 0 });
    return { days: 0, stage1Reran: 0 };
  }
  // Only with data: an empty phone must not use up the first max HR check, the one that counts for every day (maxHr.ts).
  const po = await pipelineOptions(store, profile, today);
  // Claimed, not taken: the marks stay until both stages are done, so a run that dies first leaves them to the next.
  const dirty = await store.claimIntradayDirty();
  const t1 = Date.now();
  lastRun.stage1Days = await stage1(store, data, dirty, po, opts.onProgress);
  const t2 = Date.now();
  lastRun.stage2From = await stage2(store, data, po, opts.onProgress, lastRun.stage1Days);
  await store.clearIntradayDirty();
  const t3 = Date.now();
  Object.assign(lastRun, { stage1Ms: t2 - t1, stage2Ms: t3 - t2, ms: t3 - t0 });
  return { days: data.days.length, stage1Reran: lastRun.stage1Days.length };
}

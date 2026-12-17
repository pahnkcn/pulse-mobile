// A day's resting heart rate: one number, decided here once, that every score, average, graph, report and page reads
// (docs/adr/0002). Health Connect gives a day up to two readings, and they are not the same thing:
//
// - Fitbit's value (`metrics.rhrBpm`): the day's resting heart rate as Fitbit works it out. It can arrive later than the
//   night itself, and some days never get one.
// - The sleeping pulse (sessionRestingHR, stage 1): the lowest steady five minutes of the night. It reads several bpm
//   lower, by an amount that differs from person to person.
//
// The line is on Fitbit's level. A day without Fitbit's value gets a stand-in on the same level: what Fitbit usually
// gives this person after such a night, learned from their own earlier days. Someone Fitbit never gave a value has the
// sleeping pulse as their whole line. When Fitbit's value starts later, the days before it keep the sleeping pulse they
// were shown with, and restingLine moves them up when a day on Fitbit's level is compared with them.
//
// A day with neither reading has no resting heart rate. Its zones, Strain and minute load still need a number (mobile
// addition; the web falls straight back to 60 bpm): the newest of the 30 days before, else an estimate from the day's own
// still heart rate, else 60 bpm. Those are never shown or scored as the day's own. Health Connect often carries heart
// rate without resting HR or sleep, and 60 bpm put an unfit person's zones far too low: at a true resting HR of 78 and
// max 189, Zone 1 started at 124.5 bpm instead of 133.5, so an hour's brisk walk at 128 bpm counted as 60 zone minutes
// and Strain 9.7 instead of nothing.
import { restingHRCfg } from "@/core/scoring/baselines";

/** Days a known resting HR is carried forward, and days a night still says what the usual one is. */
export const RESTING_HR_CARRY_DAYS = 30;
/** Nights whose mean is the usual sleeping pulse, and days with both readings the usual difference is read from. */
export const USUAL_DAYS = 7;
/** Days with both readings behind a stand-in's share, and behind the move onto Fitbit's level (restingLine). */
export const LEARN_DAYS = 30;
/**
 * The share of one night's change that shows in Fitbit's value, before this person's days say otherwise: a half, weighed
 * like 30 bpm² of their own nights' spread, so a week of calm nights can't claim that all or none of it does.
 */
export const SHARE_GUESS = { share: 0.5, weight: 30 };
/** Length of the rolling window the day's own estimate takes its lowest mean over, minutes. */
export const RESTING_WINDOW_MIN = 30;
/** Resting minutes (with HR, still) a window needs before its mean counts. */
export const RESTING_WINDOW_MIN_MINUTES = 20;
/** A minute is still when it and the minutes this far either side have no steps (the Stress Monitor's rule). */
export const STILL_WINDOW_MIN = 2;

/**
 * A day's own resting HR, bpm: Fitbit's value ("daily"), a stand-in for it ("standIn", which the screens say is an
 * estimate), or the sleeping pulse of someone Fitbit has given no value yet ("session").
 */
export type RestingHr = { bpm: number; source: "daily" | "standIn" | "session" };
/** Where the number under a day's zones came from: the day's own resting HR, or one borrowed for the zones alone. */
export type RestingHrSource = RestingHr["source"] | "carried" | "still" | "default";

/** How Fitbit's value follows this person's nights: their usual sleeping pulse, the value that goes with it, and the share. */
export type StandIn = { night: number; daily: number; share: number };
/**
 * What earlier days add to a day's resting HR, the part of its stage-1 key that comes from them. Null on a day with
 * Fitbit's value, which nothing earlier can move.
 */
export type RestingBasis = { standIn: StandIn | null; carried: number | null } | null;

/** Stage 1's stored answer, as much of it as this module reads. */
type Resolved = { restingHr: number; restingHrSource: RestingHrSource };

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;

/** The day's own resting HR: Fitbit's value as soon as it is in, else what stage 1 made of the night; null with neither. */
export function ownRestingHr(daily: number | null | undefined, s1: Resolved | null | undefined): RestingHr | null {
  if (daily != null) return { bpm: daily, source: "daily" };
  const source = s1?.restingHrSource;
  return source === "standIn" || source === "session" ? { bpm: s1!.restingHr, source } : null;
}

/** The resting HR stage 1 stores for a day and where it came from; see the file comment for the order. */
export function resolveRestingHr(
  daily: number | null,
  night: number | null,
  basis: RestingBasis,
  still: () => number | null,
  fallback: number,
): Resolved {
  if (daily != null) return { restingHr: daily, restingHrSource: "daily" };
  if (night != null) {
    const s = basis?.standIn;
    return s ? { restingHr: Math.round(s.daily + s.share * (night - s.night)), restingHrSource: "standIn" } : { restingHr: night, restingHrSource: "session" };
  }
  if (basis?.carried != null) return { restingHr: basis.carried, restingHrSource: "carried" };
  const own = still();
  return own != null ? { restingHr: own, restingHrSource: "still" } : { restingHr: fallback, restingHrSource: "default" };
}

/**
 * Stage 1's working copy of the line, oldest day first. `stored` is what earlier runs left of a day; `set` takes in each
 * day as this run redoes it, so the days after it learn from the new values. `days` are calendar days in a row.
 */
export function restingChain(
  days: readonly string[],
  dailyOf: (day: string) => number | null | undefined,
  stored: (day: string) => { night: number | null; s1: Resolved | null },
) {
  const at = new Map(days.map((d, i) => [d, i]));
  const daily = days.map((d) => dailyOf(d) ?? null);
  const before = days.map(stored);
  const night = before.map((s) => s.night);
  const line = before.map((s, i) => ownRestingHr(daily[i], s.s1)?.bpm ?? null);
  const everDaily = daily.some((v) => v != null);

  /** How Fitbit's value follows the nights before day `i`; null until a day has had both readings. */
  const learn = (i: number): StandIn | null => {
    if (!everDaily) return null;
    const usual: number[] = [];
    const both: { night: number; daily: number }[] = [];
    // Newest first, by index: a value gone for good years ago makes this walk long.
    for (let j = i - 1; j >= 0 && both.length < LEARN_DAYS; j--) {
      const n = night[j];
      if (n == null) continue;
      if (usual.length < USUAL_DAYS && i - j <= RESTING_HR_CARRY_DAYS) usual.push(n);
      const d = daily[j];
      if (d != null) both.push({ night: n, daily: d });
    }
    if (!both.length) return null;
    const near = both.slice(0, USUAL_DAYS);
    const gap = mean(near.map((p) => p.daily - p.night));
    // Back after a month or more without a night: the old ones don't say what the usual one is now, so last night does.
    if (!usual.length) return { night: 0, daily: round(gap, 2), share: 1 };
    const [n0, d0] = [mean(both.map((p) => p.night)), mean(both.map((p) => p.daily))];
    const { share, weight } = SHARE_GUESS;
    const spread = both.reduce((a, p) => a + (p.night - n0) ** 2, 0);
    const together = both.reduce((a, p) => a + (p.night - n0) * (p.daily - d0), 0);
    return {
      night: round(mean(usual), 2),
      daily: round(mean(usual) + gap, 2),
      share: round(Math.min(1, Math.max(0, (together + share * weight) / (spread + weight))), 3),
    };
  };

  /** The newest resting HR in the RESTING_HR_CARRY_DAYS before day `i`. */
  const carry = (i: number): number | null => {
    for (let j = i - 1; j >= Math.max(0, i - RESTING_HR_CARRY_DAYS); j--) if (line[j] != null) return line[j];
    return null;
  };

  return {
    basisOf(day: string): RestingBasis {
      const i = at.get(day)!;
      return daily[i] != null ? null : { standIn: learn(i), carried: carry(i) };
    },
    set(day: string, sleepingPulse: number | null, s1: Resolved) {
      const i = at.get(day)!;
      night[i] = sleepingPulse;
      line[i] = ownRestingHr(daily[i], s1)?.bpm ?? null;
    },
  };
}

/** The line as one day sees it, every value on that day's level. */
export type RestingView = {
  /** An earlier day's resting HR (or the day's own); null without one, or when the two can't be compared. */
  on: (day: string) => number | null;
  /** The `n` days up to and including this one, oldest first. */
  last: (n: number) => (number | null)[];
  /** Day rows with the resting HR `on` gives; the same rows when the whole line is on one level. */
  rows: <T extends { day: string; rhr?: number | null }>(rows: T[]) => T[];
};
export type RestingLine = { own: (day: string) => RestingHr | null; asOf: (day: string) => RestingView };

/**
 * The whole line, for the scores and averages that set a day against the days before it. Days from before Fitbit's value
 * started are on the sleeping pulse, several bpm lower; a later day compares itself with them moved up by the usual
 * difference, over the last LEARN_DAYS days with both readings up to and including itself (on the first one there is no
 * other). Until a day has both, days on different levels can't be compared and are left out. What a day sees depends only
 * on it and earlier days, so it never changes afterwards, and neither do the values the days were shown with.
 * `rows` are calendar days in a row.
 */
export function restingLine(rows: readonly { day: string; daily: number | null; night: number | null; s1: Resolved | null }[]): RestingLine {
  const at = new Map(rows.map((r, i) => [r.day, i]));
  const line = rows.map((r) => ownRestingHr(r.daily, r.s1));
  const own = (day: string) => line[at.get(day) ?? -1] ?? null;
  // Nearly everyone's line: Fitbit's value from the first day, or never.
  const oneLevel = line.every((x) => x?.source !== "session") || line.every((x) => !x || x.source === "session");
  const differences: number[] = [];
  let low = false;
  const level = oneLevel ? [] : rows.map((r, i) => {
    if (r.daily != null && r.night != null) differences.push(r.daily - r.night);
    if (line[i]) low = line[i]!.source === "session";
    const recent = differences.slice(-LEARN_DAYS);
    return { low, up: recent.length && !low ? mean(recent) : null };
  });

  const asOf = (day: string): RestingView => {
    const i = at.get(day);
    const { low, up } = level[i ?? -1] ?? { low: false, up: null };
    const seen = (x: RestingHr | null | undefined) => (!x ? null : oneLevel || (x.source === "session") === low ? x.bpm : up === null ? null : x.bpm + up);
    const on = (d: string) => seen(own(d));
    return {
      on,
      last: (n) => (i === undefined ? [] : line.slice(Math.max(0, i + 1 - n), i + 1).map(seen)),
      rows: (xs) => (oneLevel ? xs : xs.map((r) => ({ ...r, rhr: on(r.day) }))),
    };
  };
  return { own, asOf };
}

/**
 * The day's resting HR from its own heart rate: the lowest mean over any 30-minute window of still minutes (a mean HR,
 * no steps within 2 minutes, outside workouts), counting a window only with 20 such minutes; rounded, and null when no
 * window qualifies or the result is outside resting HR's plausible 30–120 bpm. Sleep minutes count (they are the most
 * restful), so on a day with a night of heart rate but no sleep session it reads close to the sleeping resting HR; from
 * awake minutes alone it reads a few bpm high, which errs towards fewer zone minutes, not more.
 * @param minuteHr mean HR per minute from `start` (minuteMeanHr), null without a sample.
 * @param steps steps per minute on the same grid; missing entries count as 0.
 * @param exercises workouts, unix seconds.
 */
export function estimateRestingHr(
  minuteHr: (number | null)[],
  steps: ArrayLike<number | undefined>,
  start: number,
  exercises: { start: number; end: number }[],
): number | null {
  const n = minuteHr.length;
  const blocked = new Uint8Array(n);
  for (const { start: s, end: e } of exercises) {
    for (let m = Math.max(0, Math.floor((s - start) / 60)); m < Math.min(n, Math.ceil((e - start) / 60)); m++) blocked[m] = 1;
  }
  for (let m = 0; m < n; m++) {
    if (!steps[m]) continue;
    for (let j = Math.max(0, m - STILL_WINDOW_MIN); j <= Math.min(n - 1, m + STILL_WINDOW_MIN); j++) blocked[j] = 1;
  }
  let best: number | null = null;
  let sum = 0;
  let count = 0;
  const add = (m: number, sign: 1 | -1) => {
    const v = minuteHr[m];
    if (v == null || blocked[m]) return;
    sum += sign * v;
    count += sign;
  };
  for (let m = 0; m < n; m++) {
    add(m, 1);
    if (m >= RESTING_WINDOW_MIN) add(m - RESTING_WINDOW_MIN, -1);
    if (m >= RESTING_WINDOW_MIN - 1 && count >= RESTING_WINDOW_MIN_MINUTES) {
      const avg = sum / count;
      if (best == null || avg < best) best = avg;
    }
  }
  if (best == null) return null;
  const bpm = Math.round(best);
  return bpm >= restingHRCfg.minVal && bpm <= restingHRCfg.maxVal ? bpm : null;
}

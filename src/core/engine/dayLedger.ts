// A day's Strain as a ledger: what each stretch of the day adds, every second at most once
// (docs/adr/0001-day-strain-counts-work-above-the-sitting-pulse.md). Nothing else adds the day up: stage 1 stores the
// result with its curve, and the Strain chart draws that curve, so it always ends on the day's value.
import { contextAt, joinSpans, type Span, type Timeline, within } from "./context";
import { dayStrain, segmentsOf, weight, zoneOf, type Zones } from "./strain";

/** The work line's distance above the sitting pulse, bpm: an ordinary walk clears it, light housework does not. */
export const WORK_ABOVE_SITTING_BPM = 25;
/** The longest a waking reading stands for when the next one is late, seconds: off exercise they can come minutes apart. */
export const READING_HOLD_S = 600;

/** What one stretch adds. `zone`: 1–5 for zone minutes, 0 for time outside the zones. */
type Entry = { ts: number; seconds: number; zone: number; units: number; steps: number };

export type DayLedger = {
  /** Day Strain, a percent, 2 dp. */
  value: number;
  /** The steps and the heart-rate units it is made of. */
  steps: number;
  units: number;
  /** Seconds outside the zones ([0]) and in zones 1–5. */
  zoneS: number[];
  /** The work line, bpm: the pulse a waking minute outside a recorded workout counts from. */
  line: number;
  /** Day Strain after each minute of the day, to the minute of its last reading; null before anything is recorded. */
  curve: (number | null)[];
};

/**
 * Per-minute mean heart rate of awake samples only. Minutes with only non-awake samples stay as endpoints (`bpm: NaN`)
 * so a waking reading right before a workout or sleep still ends cleanly in `segmentsOf` without mixing non-awake
 * samples into it.
 */
function awakeMinuteHr(hr: readonly { ts: number; bpm: number }[], tl: Timeline): { ts: number; bpm: number }[] {
  const out: { ts: number; bpm: number }[] = [];
  let cur = NaN;
  let sum = 0;
  let n = 0;
  for (const s of hr) {
    const m = s.ts - (((s.ts % 60) + 60) % 60);
    if (m !== cur) {
      if (!Number.isNaN(cur)) out.push({ ts: cur, bpm: n ? sum / n : NaN });
      cur = m;
      sum = 0;
      n = 0;
    }
    if (contextAt(tl, s.ts) === "awake") {
      sum += s.bpm;
      n++;
    }
  }
  if (!Number.isNaN(cur)) out.push({ ts: cur, bpm: n ? sum / n : NaN });
  return out;
}

/**
 * The day [start, end), unix seconds: its workouts' heart rate in full (a second under two of them once), the waking
 * minute heart rate at or above the work line, and the steps of the waking minutes that heart rate did not count.
 * `hr`: raw samples over the day and its workouts, in time order. `steps`: step minutes. `tl`: the sleeps and workouts
 * that label both. `workouts`: the day's own. `sitting`: the person's sitting pulse, bpm.
 */
export function dayLedger({
  start,
  end,
  hr,
  steps: stepMinutes,
  tl,
  workouts,
  zones,
  sitting,
}: {
  start: number;
  end: number;
  hr: readonly { ts: number; bpm: number }[];
  steps: readonly { ts: number; v: number }[];
  tl: Timeline;
  workouts: readonly Span[];
  zones: Zones;
  sitting: number;
}): DayLedger {
  const line = Math.max(zones.lowest[0], Math.round(sitting) + WORK_ABOVE_SITTING_BPM);
  const entries: Entry[] = [];
  const addHr = (ts: number, bpm: number, seconds: number, counts: boolean) =>
    entries.push({ ts, seconds, zone: counts ? zoneOf(bpm, zones) : 0, units: counts ? weight(bpm, zones) * seconds : 0, steps: 0 });

  // A workout's reading stands until the next one, however late: the person said they were working.
  const spans = joinSpans(workouts);
  for (const w of spans) for (const g of segmentsOf(within(hr, w.startTs, w.endTs))) addHr(g.ts, g.bpm, g.seconds, true);

  // A waking minute stands until the next minute with a reading, any non-awake stretch (workout or sleep), the day's
  // end or READING_HOLD_S, whichever is first.
  const stops = joinSpans([...spans, ...tl.workouts, ...tl.exercise, ...tl.unspecified, ...tl.stages.filter((g) => g.stage !== "awake")]);
  const worked: Span[] = [];
  let k = 0;
  for (const g of segmentsOf(awakeMinuteHr(hr, tl), READING_HOLD_S)) {
    if (g.ts < start || g.ts >= end || !Number.isFinite(g.bpm) || contextAt(tl, g.ts) !== "awake") continue;
    while (k < stops.length && stops[k].startTs <= g.ts) k++;
    const seconds = Math.min(g.seconds, (stops[k]?.startTs ?? end) - g.ts, end - g.ts);
    if (seconds <= 0) continue;
    const counts = g.bpm >= line;
    addHr(g.ts, g.bpm, seconds, counts);
    if (counts) worked.push({ startTs: g.ts, endTs: g.ts + seconds });
  }

  k = 0;
  for (const s of stepMinutes) {
    if (s.ts < start || s.ts >= end || contextAt(tl, s.ts, false) !== "awake") continue;
    while (k < worked.length && worked[k].endTs <= s.ts) k++;
    if (k < worked.length && worked[k].startTs <= s.ts) continue;
    entries.push({ ts: s.ts, seconds: 0, zone: 0, units: 0, steps: s.v });
  }
  entries.sort((a, b) => a.ts - b.ts);

  const zoneS = [0, 0, 0, 0, 0, 0];
  const curve: (number | null)[] = [];
  let steps = 0;
  let units = 0;
  let i = 0;
  // The last minute takes everything left: steps can arrive past the last reading, and a workout can run past midnight.
  const rawLast = hr.findLast((s) => s.ts >= start && s.ts < end)?.ts ?? entries.at(-1)?.ts;
  const minutes = rawLast === undefined ? 0 : Math.floor((Math.min(end - 1, Math.max(start, rawLast)) - start) / 60) + 1;
  for (let m = 1; m <= minutes; m++) {
    for (; i < entries.length && (m === minutes || entries[i].ts < start + m * 60); i++) {
      steps += entries[i].steps;
      units += entries[i].units;
      zoneS[entries[i].zone] += entries[i].seconds;
    }
    curve.push(i ? Math.round(dayStrain(steps, units) * 100) / 100 : null);
  }
  return { value: curve.at(-1) ?? 0, steps, units, zoneS, line, curve };
}

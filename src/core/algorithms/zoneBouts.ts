/**
 * A day's zone time in bouts, what Fitness Age counts as activity: [40–60 %, 60–80 %, ≥ 80 % of heart-rate reserve]
 * seconds, from per-minute mean HR (minute m starts at `start` + 60m). WHOOP counts zone time inside activities, so a
 * minute counts only inside a workout (`sessions`, unix seconds) or within a run of at least `minBoutMin` minutes at or
 * above `bounds.moderate`. A single minute without HR inside a run doesn't end it (and doesn't count); a minute under the
 * floor does.
 */
export function zoneBoutSeconds(
  means: readonly (number | null)[],
  start: number,
  bounds: { moderate: number; brisk: number; vigorous: number },
  sessions: readonly { start: number; end: number }[],
  minBoutMin = 10,
): [number, number, number] {
  const n = means.length;
  const band = means.map((v) => (v == null ? null : v < bounds.moderate ? 0 : v < bounds.brisk ? 1 : v < bounds.vigorous ? 2 : 3));
  const counted = new Array<boolean>(n).fill(false);
  for (const s of sessions) {
    for (let m = Math.max(0, Math.floor((s.start - start) / 60)); m < n && start + m * 60 < s.end; m++) counted[m] = true;
  }
  let runStart = -1;
  let inBand = 0;
  for (let m = 0; m <= n; m++) {
    const b = m < n ? band[m] : 0;
    const gap = b === null && m + 1 < n && (band[m + 1] ?? 0) > 0 && runStart >= 0;
    if (b !== null && b > 0) {
      if (runStart < 0) runStart = m;
      inBand++;
    } else if (!gap && runStart >= 0) {
      if (inBand >= minBoutMin) for (let k = runStart; k < m; k++) counted[k] = true;
      runStart = -1;
      inBand = 0;
    }
  }
  const out: [number, number, number] = [0, 0, 0];
  for (let m = 0; m < n; m++) if (counted[m] && band[m]) out[band[m]! - 1] += 60;
  return out;
}

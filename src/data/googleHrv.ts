// Nights whose HRV Health Connect doesn't have, filled from the Google Health API (src/google/sync.ts). Health Connect
// takes HRV from 1 to 200 ms only (HeartRateVariabilityRmssdRecord refuses the rest), so a higher night shows in the
// Google Health app and never arrives. The value is laid over the imported row on every read and never written into it:
// Health Connect's own value wins whenever there is one, and a re-import leaves the fill alone.
import type { Store } from "./store";
import { emptyMetrics, type Metrics } from "./types";

/** `store.allMetrics()` with Google Health's HRV on the nights that have none, sorted by day like the store's own list. */
export async function metricsWithGoogleHrv(store: Store): Promise<Metrics[]> {
  const [metrics, nights] = await Promise.all([store.allMetrics(), store.healthRecords(undefined, "hrv")]);
  if (!nights.length) return metrics;
  const byDay = new Map(metrics.map((m) => [m.day, m]));
  for (const { day, data } of nights) {
    const m = byDay.get(day) ?? emptyMetrics(day);
    if (m.hrvMs == null && typeof data.ms === "number") byDay.set(day, { ...m, hrvMs: data.ms });
  }
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

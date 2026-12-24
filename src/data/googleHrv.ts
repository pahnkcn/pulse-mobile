// Nights whose HRV Health Connect doesn't have, filled from the Google Health API (src/google/sync.ts). Health Connect
// takes HRV from 1 to 200 ms only (HeartRateVariabilityRmssdRecord refuses the rest), so a higher night shows in the
// Google Health app and never arrives. The value is laid over the imported row on every read and never written into it:
// Health Connect's own value wins whenever there is one, and a re-import leaves the fill alone.
import type { Store } from "./store";
import type { Metrics } from "./types";

/** `store.allMetrics()` with Google Health's HRV on the days that have none; no day is added. */
export async function metricsWithGoogleHrv(store: Store): Promise<Metrics[]> {
  const [metrics, nights] = await Promise.all([store.allMetrics(), store.healthRecords(undefined, "hrv")]);
  if (!nights.length) return metrics;
  const ms = new Map(nights.map((r) => [r.day, r.data.ms]));
  return metrics.map((m) => {
    const fill = m.hrvMs == null ? ms.get(m.day) : undefined;
    return typeof fill === "number" ? { ...m, hrvMs: fill } : m;
  });
}

// Fetches ECG readings, irregular-rhythm notifications and missing nights' HRV from the Google Health API into the
// Store's health records. The first run reads the whole history; later runs from 30 days before the last fetch (the API
// has no change feed, and a reading can arrive late from the watch). Upserts by id, so a repeat changes nothing.
// docs/google-health-api.md.
import type { Store } from "@/data/store";
import { addDays, localDay } from "@/lib/time";
import { authProblem, createClient, GoogleAuthError, GoogleError, type GoogleClient, type GoogleDeps, type GoogleProblem } from "./client";
import { mapDailyHrv, mapEcg, mapIrn } from "./records";

export const OVERLAP_S = 30 * 86_400;
export type GoogleStage = "identity" | "electrocardiogram" | "irregular-rhythm-notification" | "daily-heart-rate-variability";
export type GoogleSyncResult =
  /** `hrv`: the nights Google had HRV for among those missing it; `hrvChanged`: one is new or has another value, so the days need a rescore. */
  | { ok: true; ecg: number; irn: number; hrv: number; hrvChanged: boolean; rejected: number }
  | { ok: false; problem: GoogleProblem; status: number | null; stage: GoogleStage; authCode: string | null };

/** RFC 3339 in UTC, whole seconds. */
const iso = (s: number) => new Date(s * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

/** A list that drops its filter once if the API refuses it as invalid (400 other than an unlinked account). */
async function listOf(client: GoogleClient, dataType: string, filter: string | undefined, pageSize?: number) {
  try {
    return await client.list(dataType, filter, { pageSize });
  } catch (e) {
    if (filter && e instanceof GoogleError && e.status === 400 && e.problem === "failed") return client.list(dataType, undefined, { pageSize });
    throw e;
  }
}

/**
 * The HRV of the nights Health Connect has none for (src/data/googleHrv.ts says why, and lays it over them). Only those
 * nights, from `from` on, are asked for and kept, and the API isn't called when there are none.
 */
async function fetchHrv(store: Store, client: GoogleClient, timeZone: string, from: string | null) {
  const [metrics, sessions, kept] = await Promise.all([store.allMetrics(), store.allSessions(), store.healthRecords(undefined, "hrv")]);
  const have = new Set(metrics.filter((m) => m.hrvMs != null).map((m) => m.day));
  // From the nights, not the daily rows: a day with nothing but its sleep has no row (mapMetrics in src/health/import.ts).
  const slept = new Set(sessions.filter((s) => s.isMain).map((s) => s.day));
  const missing = [...slept].filter((d) => !have.has(d) && (from === null || d >= from)).sort();
  if (!missing.length) return { hrv: 0, hrvChanged: false, rejected: 0 };
  const date = "daily_heart_rate_variability.date";
  const filter = `${date} >= "${missing[0]}" AND ${date} < "${addDays(missing[missing.length - 1]!, 1)}"`;
  const { rows, rejected } = mapDailyHrv(await listOf(client, "daily-heart-rate-variability", filter, 1000), timeZone);
  const nights = rows.filter((r) => missing.includes(r.day));
  const had = new Map(kept.map((r) => [r.id, r.data.ms]));
  const changed = nights.filter((r) => had.get(r.id) !== r.data.ms);
  if (changed.length) await store.upsertHealthRecords(changed);
  return { hrv: nights.length, hrvChanged: changed.length > 0, rejected };
}

export async function syncGoogleHealth(store: Store, deps: GoogleDeps, o: { interactive: boolean; timeZone: string; lastFetchedAt: number | null; checkIdentity: boolean }): Promise<GoogleSyncResult> {
  const client = createClient(deps, o.interactive);
  const since = o.lastFetchedAt === null ? null : o.lastFetchedAt - OVERLAP_S;
  let stage: GoogleStage = "identity";
  try {
    // Before calling an account connected: an unlinked account answers 400 ACCOUNT_NOT_LINKED here.
    if (o.checkIdentity) await client.get("users/me/identity");
    stage = "electrocardiogram";
    const ecg = mapEcg(await listOf(client, stage, since === null ? undefined : `electrocardiogram.interval.start_time >= "${iso(since)}"`), o.timeZone);
    stage = "irregular-rhythm-notification";
    const irn = mapIrn(await listOf(client, stage, since === null ? undefined : `irregular_rhythm_notification.interval.civil_start_time >= "${localDay(since, o.timeZone)}"`), o.timeZone);
    const rows = [...ecg.rows, ...irn.rows];
    if (rows.length) await store.upsertHealthRecords(rows);
    stage = "daily-heart-rate-variability";
    // Connect and Fetch now look at every night Pulse has; the quiet fetch after a sync at the recent ones.
    const hrv = await fetchHrv(store, client, o.timeZone, o.interactive || since === null ? null : localDay(since, o.timeZone));
    return { ok: true, ecg: ecg.rows.length, irn: irn.rows.length, ...hrv, rejected: ecg.rejected + irn.rejected + hrv.rejected };
  } catch (e) {
    if (e instanceof GoogleError) return { ok: false, problem: e.problem, status: e.status, stage, authCode: null };
    if (e instanceof GoogleAuthError) return { ok: false, problem: authProblem(e.code), status: null, stage, authCode: e.code };
    throw e;
  }
}

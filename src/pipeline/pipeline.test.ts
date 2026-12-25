/// <reference types="node" />
// The ported pipeline on the in-memory Store, over the same 180-day demo seed the web app's tests pin
// (src/server/testing.ts: NOW = Friday 2026-10-02 14:00 IST, Asia/Kolkata, max HR 183, height 178 cm).
import crypto from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { maxHrOn } from "@/core/engine/maxHr";
import { zonesOf } from "@/core/engine/strain";
import { addDays, localMidnight } from "@/lib/time";
import { DEMO_PROFILE, SCENARIO, seedDemo } from "@/data/seed";
import type { ScoreRow, SeriesKind } from "@/data/store";
import { emptyMetrics, type Exercise, type HrSample, type Profile } from "@/data/types";
import {
  type HealthMonitorRow,
  type JournalImpactRow,
  lastRun,
  type RecoveryRow,
  runPipeline,
  SCORING_VERSION,
  type SleepRow,
  STAGE2_COLUMNS,
  type Stage1Day,
  type StrainTargetRow,
  type TrainingLoadRow,
} from "@/pipeline";
import snapshot from "./__parity__/sqlite-scores.json";

const TZ = "Asia/Kolkata";
const TODAY = "2026-10-02";
const ANCHOR = "2026-04-06";
const DAY_S = 86_400;
/** Friday 14:00, after wake; the seeded range then starts on Monday 2026-04-06 (day index 0). */
const NOW = Date.parse("2026-10-02T14:00:00+05:30") / 1000;
const PROFILE: Profile = { birthDate: "1990-01-01", sex: "male", maxHr: 183, heightCm: 178, timeZone: TZ };
const dayAt = (i: number) => new Date(Date.parse(ANCHOR) + i * DAY_S * 1000).toISOString().slice(0, 10);
const SERIES: SeriesKind[] = ["hr", "still_hr", "strain", "stress", "energy_bank"];

/** A store that counts the pipeline's writes, so a no-op run can be shown to write nothing. */
class CountingStore extends MemoryStore {
  writes = 0;
  override putScores(row: ScoreRow) {
    this.writes++;
    return super.putScores(row);
  }
  override putSeries(day: string, kind: SeriesKind, data: (number | null)[]) {
    this.writes++;
    return super.putSeries(day, kind, data);
  }
}

async function seeded() {
  const store = new CountingStore();
  await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW });
  return store;
}
const run = (store: CountingStore) => runPipeline(store, PROFILE, { today: TODAY });
const allRows = (store: CountingStore) => store.scoresIn({ from: "0000-00-00", to: "9999-99-99" });
const dump = async (store: CountingStore, before?: string) =>
  JSON.stringify((await allRows(store)).filter((r) => !before || r.day < before));

let store: CountingStore;
let rows: Map<string, ScoreRow>;
let allDays: string[];
let result: { days: number; stage1Reran: number };
const col = <K extends keyof ScoreRow>(day: string, k: K): NonNullable<ScoreRow[K]> => {
  const v = rows.get(day)?.[k];
  if (v == null) throw new Error(`${day}.${k} is null`);
  return v;
};
beforeAll(async () => {
  store = await seeded();
  result = await run(store);
  rows = new Map((await allRows(store)).map((r) => [r.day, r]));
  allDays = [...rows.keys()].sort();
});

describe("runPipeline on the 180-day seed", () => {
  it("scores every day once, under the current scoring version, with stage 1 run for all of them", () => {
    expect(result).toEqual({ days: 180, stage1Reran: 180 });
    expect(allDays).toHaveLength(180);
    expect(allDays[0]).toBe(ANCHOR);
    expect(allDays.at(-1)).toBe(TODAY);
    expect(new Set([...rows.values()].map((r) => r.scoringVersion))).toEqual(new Set([SCORING_VERSION]));
    for (const r of rows.values()) for (const k of STAGE2_COLUMNS) expect(r[k], `${r.day}.${k}`).not.toBeNull();
  });

  it("feeds Pulse Age the days' step counts, the totals the Steps screen shows", async () => {
    const steps = new Map((await store.allMetrics()).map((m) => [m.day, m.steps]));
    const sunday = allDays.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0).at(-1)!;
    const window = allDays.filter((d) => d > dayAt(allDays.indexOf(sunday) - 28) && d <= sunday);
    const counts = window.flatMap((d) => (steps.get(d) == null ? [] : [steps.get(d)!]));
    const age = col(sunday, "healthspan");
    if (age.reason !== null) throw new Error(`no Pulse Age on ${sunday}: ${age.reason}`);
    const factor = age.contributions.find((c) => c.key === "steps")!;
    expect(factor.value).toBeCloseTo(counts.reduce((a, b) => a + b, 0) / counts.length, 1);
  });

  it("keeps the local VO2 estimate available for Fitness Age without counting its inputs twice in Pulse Age", async () => {
    const sunday = allDays.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0).at(-1)!;
    const measured = col(sunday, "healthspan");
    if (measured.reason !== null) throw new Error(`no Pulse Age on ${sunday}: ${measured.reason}`);
    expect(measured.vo2maxSource).toBe("run");

    // The same history with every Fitbit VO2 max removed.
    const bare = await seeded();
    await bare.upsertMetrics((await bare.allMetrics()).map((m) => ({ ...m, vo2maxRun: null, vo2maxDaily: null })));
    await run(bare);
    const bareRows = new Map((await allRows(bare)).map((r) => [r.day, r]));
    const age = bareRows.get(sunday)!.healthspan!;
    if (age.reason !== null) throw new Error(`no Pulse Age on ${sunday}: ${age.reason}`);
    expect(age.fitnessEstimate?.vo2max).toBeGreaterThan(0);
    expect(age.vo2maxSource).toBeNull();
    expect(age.contributions).toEqual(measured.contributions.filter((c) => c.key !== "vo2max"));
    expect(age.termsUsed).toBe(measured.termsUsed! - 1);
  });

  it("carries Fitbit's latest VO2 max from the last 90 days when the 28-day window has none (issue #119)", async () => {
    const sunday = allDays.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0).at(-1)!;
    const keepOnly = async (day: string) => {
      const store = await seeded();
      await store.upsertMetrics((await store.allMetrics()).map((m) => ({ ...m, vo2maxRun: null, vo2maxDaily: m.day === day ? 48 : null })));
      await run(store);
      const age = new Map((await allRows(store)).map((r) => [r.day, r])).get(sunday)!.healthspan!;
      if (age.reason !== null) throw new Error(`no Pulse Age on ${sunday}: ${age.reason}`);
      return age;
    };
    const recent = await keepOnly(addDays(sunday, -40));
    expect(recent.vo2maxSource).toBe("daily");
    expect(recent.vo2maxDay).toBe(addDays(sunday, -40));
    expect(recent.contributions.find((c) => c.key === "vo2max")?.value).toBe(48);
    const stale = await keepOnly(addDays(sunday, -100));
    expect(stale.vo2maxSource).toBeNull();
    expect(stale.contributions.some((c) => c.key === "vo2max")).toBe(false);
  });

  it("shows lean and fat mass over the same days as the lean share they sit beside", () => {
    let shown = 0;
    for (const day of allDays) {
      const age = col(day, "healthspan");
      if (age.reason !== null || !age.bodyComposition) continue;
      const lean = age.contributions.find((c) => c.key === "leanMass");
      expect(age.bodyComposition.bodyFatPct, day).toBeCloseTo(100 - lean!.value, 6);
      shown++;
    }
    expect(shown).toBeGreaterThan(100);
  });

  it("resolves the demo profile's max HR to Tanaka's 183", () => {
    expect(maxHrOn(DEMO_PROFILE, TODAY)).toBe(183);
    expect(col(dayAt(120), "strain").maxHr).toBe(183);
  });
});

describe("parity with the web app", () => {
  // The scores mobile still computes the web's way. Strain left it at version 15: WHOOP's 2024 zones and a Banister load
  // through a log map fitted to WHOOP's published averages, in place of the web's Edwards zones from 50 % of the reserve
  // (src/core/scoring/strain.ts; docs/research/whoop-garmin.md C1–C3). Sleep Performance left it at version 16 (WHOOP's
  // 2025 four parts against the night's full need, src/core/scoring/sleep.ts; C4, C5), and so Recovery, which reads it.
  const MATCHED = [] as const;
  it("covers the same seeded days as the web build (__parity__/sqlite-scores.json)", () => {
    const expected = snapshot as { day: string; recovery: number | null; strain: number | null; sleep: number | null }[];
    expect(allDays).toEqual(expected.map((d) => d.day));
    for (const e of expected) {
      const actual = {
        recovery: col(e.day, "recovery").value,
        sleep: col(e.day, "sleep").performance,
      };
      for (const k of MATCHED as readonly ("recovery" | "sleep")[]) {
        if (e[k] == null) expect(actual[k], `${e.day} ${k}`).toBeNull();
        else expect(Math.abs(actual[k]! - e[k]!), `${e.day} ${k}: ${actual[k]} vs ${e[k]}`).toBeLessThan(1e-6);
      }
    }
  });

  // The web's golden.test.ts fingerprints for SCORING_VERSION 9, computed the same way: numbers to 10 significant
  // digits, object keys sorted, one row per line with its values tab-separated, sha256 truncated to 16 hex characters.
  // `strain` and `journal_impact` carry a memo key (sha1 on the web, FNV-1a here), so those two are compared with the
  // key removed against the web's rows instead of its hash. Mobile is at SCORING_VERSION 12 (src/pipeline/types.ts);
  // the lines that differ from the web say why. Recovery, sleep, Strain's effort (the parity test above), stress, Energy
  // Bank and every series still match the web exactly.
  const GOLDEN_9: Record<string, string> = {
    // Mobile's SCORING_VERSION is 15 (the web's 9 hashed to "06731b2819e3281d", mobile's 10 to "bfc634c893f9c22c", 11 to
    // "16e50b07b414d86c", 12 to "939826e567133b72", 13 to "d458be542084860d", 14 to "d9daea29ed5fa736"): every row carries
    // the new number. 14: Pulse Age's sleep consistency pools pairs of nights (below). 11: the Pulse Age rebuild
    // (WHOOP-parity model, bout zone minutes, Fitness Age). 12: its refinements after checking the sources (step curves by
    // age, brisk minutes twice). 13: Fitness Age's real zone minutes and clock-time wake minutes on DST days (below).
    // 15: WHOOP's 2024 zones and the recalibrated Strain (strain.ts; the lines below say what each change moved).
    // 16: Sleep Performance on WHOOP's 2025 parts and the patent's sleep need (sleep.ts, sleepPlanner.ts). Version 15's
    // value was "fab0c4eee005f38d". 17: Recovery on WHOOP's 2026 inputs (recovery.ts). Version 16's value was
    // "3b88f4ed65deb34e". 18: Garmin's training load, the 24-hour Energy Bank and Halo Age's WHOOP definitions. Version
    // 17's value was "a95ad63c44f235eb". 19: HRV Status and Garmin-style training (two new columns, below). Version 18's
    // value was "c4a73691987f16d1". 20: the Pulse engine's Sleep and Recovery (src/pipeline/engine.ts); every column that
    // reads Recovery, the Sleep Score or the need moved with them (Energy Bank, Health Monitor, Pulse Age, HRV Status,
    // the planner, Strain Target, training, training load, reports). Version 19's value was "769c3cb7fe6c5606". 21: Daily
    // Strain as a percent and Cardio Load (Phase 4): each activity gains its engine units, TRIMP, EPOC and heart-rate
    // recovery, Target Strain moves to the percent scale, and the sleep need reads the new strain. Version 20's value was
    // "f0df0ca35661e535". 22: Stress on 0–100 and the engine's Energy Bank (Phase 5); both columns and both series
    // moved, nothing else. Version 21's value was "416071272e0e6e64". 23: Pulse Age on the engine's nine factors
    // (Phase 6); only healthspan moved. Version 22's value was "1be75842de2b2bd1". 24: Health Monitor's ±1 SD band over
    // 30 nights and the engine's journal t-test (Phase 7); Health Monitor and the reports moved. Version 23's value was
    // "e5852ab4c03c2755". The reports also carry each day's strain as the engine's percent (recordOutcomes). 25: the engine's zones on 220 − age and Pulse Age's weekly sums,
    // as the study. Version 24's value was "eca080343200e2aa".
    // 26: Pulse Age on Sundays and Health Monitor without SpO2. Version 25's value was "cd0c930a0a7e70db".
    // 27: workouts' engine zones and the reports' training balance on Training Load. Version 26's value was "56420b3a0a69eda6".
    // 28: Pulse Age's steps are the day's count. Version 27's value was "bfc30f8718e6d5cb".
    // Version 29: Fitbit's HRV and resting HR are every vital's source of truth. Version 28's value was "32eeb5d9e23357a3".
    // 30: Pulse Age's VO2 max falls back to the estimate (the seed has Fitbit's, so only the version moves). Version 29's value was "22839852f7ee4661".
    // 31: Blood pressure in Health Monitor (causal spot readings persisted in health_monitor). Version 30's value was "25a36d10947fc464".
    // 32: HRV Status from 21 nights (its baseline needs 14 before the week). Version 31's value was "9d8a77fc84882991".
    // 33: Sleep Needed's WHOOP strain sigmoid and half-bank debt (fix 19). Version 32's value was "ae95b29d44b502c1".
    // 34: Pulse Age corrects for overlap, leaves missing factors neutral and stores the what-if plan. Version 33's value was "d67ef409b32b162f".
    // 35: Pulse Age's cardio is one Active Zone Minutes term, weighted once. Version 34's value was "d26a5f9b186528ab".
    // 36: Health Monitor's HRV is one-sided (issue #112). Version 35's value was "a9b1f080eecea71e".
    // 38: Day Strain counts work above the sitting pulse (docs/adr/0001) and Training Effect holds a reading up to a minute;
    // the lines below say what each moved. Version 37's value was "35b5f90fccadfebf".
    // 39: Sleep Consistency is the Sleep Regularity Index; sleep, healthspan and the reports moved. Version 38's value was "db3ece13631b6d6f".
    // 40: one max HR as of the day, resting HR on one scale, and no skin-temperature deviation without a baseline. The
    // profile here sets its max HR and Fitbit's resting HR is there on every worn night, so only the last moved a column
    // (the lines below say what). Version 39's value was "a8f7af4505b2c6c5".
    // 41: Recovery on robust baselines and a smooth curve (docs/adr/0003); the lines below say what each moved. Version 40's value was "0d1e2513d7836db3".
    // 42: Sleep Performance on published marks (docs/adr/0004); the lines below say what each moved. Version 41's value was "e098e7b9ab445581".
    // 43: heart-rate recovery one and two minutes after a workout ends (docs/adr/0005), and TRIMP by sex and capped at max HR; only
    // the activities moved. Version 42's value was "3aeee0025401667e".
    // 44: one Training Load, weighed over the measured days only (docs/adr/0006); the lines below say what it moved. Version 43's
    // value was "132e47cfe60b7871".
    // 45: Stress on sitting-still minutes and Energy Bank without a step at 20 (docs/adr/0007); both columns and both series moved,
    // nothing else. Version 44's value was "426c4053c80e0fb3".
    // 46: Pulse Age without birthday jumps and a Pace of Aging that is a pace (docs/adr/0008); only healthspan moved. Version
    // 45's value was "9696bffbe9606c85".
    // 47: Health Monitor judges by Recovery's baselines (docs/adr/0009); only its own column moved. Version 46's value was "008da66c3d7b77fd".
    // 48: one rule for a clear effect (docs/adr/0010); only the reports moved. Version 47's value was "3d53966185b24cf2".
    // 49: VO2 max percentiles without birthday jumps, body composition over the lean share's 28 days, and what no screen read no
    // longer stored; the lines below say what each moved. Version 48's value was "374dc6e7f655cda0".
    "daily_scores.scoring_version": "cfc883702361999d",
    // Version 15: Activity Strain is the session's Banister TRIMP plus its muscular load through 5.05 · ln(1 + 0.09 · T)
    // (a seeded 45-minute strength session goes from 8.2 to 9.9 on 0–21), each activity stores its `cardioTrimp` and
    // `muscularTrimp`, and its zone seconds count Zone 1 from 40 % of the reserve. Version 14's value was "cb2d75373aaf4d20".
    // Version 19: each activity also stores its peak EPOC, the VO2max it was read on and its time by % of max HR (Training
    // Effect's inputs); every earlier field is unchanged. Version 18's value was "ea888703b987b5a2".
    // Version 38: only the peak EPOC and the time by % of max HR moved, as a reading now stands for up to a minute (was
    // 10 s; the seed's come further apart). Version 37's value was "630ee2607f93bac5".
    // Version 43: only the engine's heart-rate recovery moved, now one and two minutes after the end (46 workouts with one → 39);
    // the seed is a man who never passes his max HR, so TRIMP and the units did not. Version 42's value was "c16583800546f037".
    // Version 49: halo's heart-rate recovery (`hrr`), which no screen read, is no longer stored; the engine's is unchanged.
    // Version 48's value was "bcf2e67c69cc57f3".
    "daily_scores.activities": "593dc5f440e4ad81",
    "daily_scores.session_rhr_bpm": "2f808b51bd7a0bc8",
    // Version 15: only the forecast moved (it reads today's and the last 14 days' Effort); every Recovery score, input,
    // baseline and driver is unchanged. Version 14's value was "f30d80524db0f63f".
    // Version 16: its sleep-performance input is the new Sleep Performance, so scores move a little (at most 4 points,
    // 0.8 on average; today's 79.4 → 78.3). Version 15's value was "dcd477800b359ce2".
    // Version 17: HRV is scored as ln(RMSSD) against a 21-night-half-life ln baseline (`hrvZ` follows), the weights are
    // 0.58 / 0.22 / 0.20, respiratory rate only ever lowers the score (and has a driver row only then), and skin
    // temperature is out of the score, terms and drivers (still in `inputs`, `baselines` and `stale` for Health Monitor).
    // Scores move 2.1 points on average, 7.4 at most (today's 78.3 → 79.0); over the seed the mean is 59.3 with 15 % red
    // and 41 % green (was 58.6, 14 %, 37 %). Version 16's value was "238d071f788df5f8".
    // Version 29: HRV and resting HR are Fitbit's nightly HRV and the day's resting HR (dayRestingHr), baselines pooled from them. Version 28's value was "b3aa02f4aeed76aa".
    // Version 33: Recovery follows the Sleep Score's new need. Version 32's value was "d3b2d626013150ba".
    // Version 38: likewise, as the need reads the new Day Strain (1.3 points at most). Version 37's value was "2e9143cc3ee931db".
    // Version 40: six nights with no temperature baseline lose a deviation of about 34 °C (day 100 goes from 71.5 to 100), and
    // the baselines after them narrow, so a warm night costs more (day 119, ill, 17.6 → 5.3). Version 39's value was "1a831db5e4f3d565".
    // Version 41: ln HRV and robust baselines on a logistic curve (docs/adr/0003). Over the seed the mean goes from 60 to 61 and the
    // SD from 24 to 18, 30 days change band, and Provisional ends on day 14 (was 60). Version 40's value was "5e2194ddf43e7c01".
    // Version 42: follows Sleep Performance (−0.5 to +1.9 points, no day changes band). Version 41's value was "599105e318ca52d2".
    // Version 49: the forecast for tomorrow (`forecast`, `forecastNightsLeft`), which no screen showed, is gone; every score,
    // input, baseline and driver is unchanged. Version 48's value was "847ab63dd3f1c401".
    "daily_scores.recovery": "f53cae4a59a90ed7",
    // Version 16: Sleep Performance is WHOOP's 2025 four parts (hours against the night's full need, WHOOP-style 4-day
    // consistency, efficiency against 95 %, 100 − Sleep Stress) with restorative sleep left out; rows gain `parts`,
    // `needMin`, `stressPct` and the night's `latencyMin`, `consistency` is the 4-day measure (SRI stays in `sri`), and debt
    // looks back 28 nights. Today’s 89.83 → 86.46 (7 h 13 min asleep against an 8 h 53 min need). Version 15's value was
    // "ccb090c5c5766471".
    // Version 33: the night's need follows WHOOP's strain sigmoid and half-bank debt (fix 19); today's Sleep Performance
    // 86.4 → 77.3 (7 h 13 min asleep against a 521 min need). Version 32's value was "f145dca5e4ad925d".
    // Version 38: the need reads the new Day Strain (today's Sleep Performance 77.3 → 78.6). Version 37's value was
    // "9c998fced2d796b8".
    // Version 39: only `consistency` moved, now the 7-night SRI (mean 94.6 → 90.3). Version 38's value was "0660cf732863bab1".
    // Version 42: only `performance` and `components` moved: published marks for efficiency, awakenings and the dip, deep and REM
    // against the goal (docs/adr/0004). Nights move −1.9 to +6.3, the mean 86.5 → 88.0, today's 78.6 → 83.5. Version 41's value
    // was "f03e69c823796f1c".
    "daily_scores.sleep": "9349a58088d3ef87",
    // A worn day too short of heart rate for an Effort is missing, not 0 (src/pipeline/scores.ts scoreTrainingLoad): the
    // band-back day 2026-09-10 (32 samples) no longer pulls the acute load down, so from that day on the ACWR differs
    // (0.82 there, was 0.73) and the run of days restarts one day later. The web's value was "c6a22d117dfa06bc".
    // Version 15: the ACWR, monotony and CTL/ATL/TSB read the recalibrated daily Effort (mean Day Strain 8.1 → 9.7 on
    // 0–21, rest days no longer near 0). Version 14's value was "53d7d0530a447dfa".
    // Version 18: Garmin's model on the linear daily TRIMP: a 10-day decaying acute load normalised to 7 days, a chronic
    // load that is the 28-day mean of it, rows gain `acute` and `chronic`, monotony and CTL/ATL/TSB read the TRIMP too. The
    // ratio is livelier (0.47–1.92 over the seed, was 0.64–1.29; today's 1.02 → 0.99), and on Garmin's 0.8 / 1.5 / 2.0
    // bands 17 days read building fast where none did. Version 17's value was "2f0b3f43cfc8014c".
    // Version 29: follows the Recovery and HRV it reads. Version 28's value was "2ef71bc826258214".
    // Version 40: one day's status follows its Recovery (day 48, productive → fatigued). Version 39's value was "cb6a9f40c045d6ab".
    // Version 41: three days' status follow Recovery. Version 40's value was "10b8928d1cd2147a".
    // Version 44: one load in place of two, a weighted mean of the measured days (docs/adr/0006); a day off the wrist is unknown,
    // not 0, and the ratio is the week's mean. Over the seed the status changes 9 times (was 57), maintaining days go from 39 to
    // 69 and overtraining ones from 33 to 18. Version 43's value was "40500ca42647dd98".
    "daily_scores.training_load": "b7a874a11b659f8d",
    // Follows the ACWR above (the target reads the day before's): 2026-09-11 to 09-14 are no longer "lifted" for a
    // ramping-down load. The web's value was "bfcfd859e9c7dd75". Version 15: the target's base is the 28-day mean of the
    // recalibrated Strain (today's range 6.8–8.8 → 9.2–11.4). Version 14's value was "75e4cf7d163079e5".
    // Version 16: the Recovery band moved on two days with the new Sleep Performance (2026-05-25 67.0 → 67.3, now green;
    // 2026-08-02 33.7 → 36.5, now yellow), so their ranges follow. Version 15's value was "389030ae255dd95f".
    // Version 17: nine days change Recovery band with the new Recovery inputs (2026-05-06 36.6 → 30.4 red, 2026-05-23
    // 66.2 → 70.8 green, …), and their ranges follow. Version 16's value was "98e74b2f34c069cd".
    // Version 18: the cap reads Garmin's ratio, from 1.5 (was 1.3), and the lift under 0.8 fires on the livelier ratio:
    // 42 days' ranges move (today's 9.2–11.4 is unchanged). Version 17's value was "58d9671c01a08352".
    // Version 29: follows Recovery. Version 28's value was "a2f03bec24de4bfb".
    // Version 33: follows the new Sleep Performance and Recovery. Version 32's value was "1c4d8fff1ac51dd9".
    // Version 38: its base folds the new Day Strain (today's 60.5–98.1 → 48.8–86.6). Version 37's value was "5a1c117e28105c08".
    // Version 40: 45 days follow Recovery (today's 48.8–86.6 is unchanged). Version 39's value was "2ba453ff32bbd05d".
    // Version 41: follows Recovery. Version 40's value was "18f1f59fc6beda10".
    // Version 42: follows Recovery (today's 45.2–79.1 → 45.6–79.8). Version 41's value was "5514cdaa5c0de938".
    // Version 44: the base weighs the days it knows, so a day off the wrist no longer pulls it down (2026-09-11, 20–40 →
    // 35.9–63.1) and the first target stands on the first day's Strain; the last three days move 0.7 at most. Version 43's
    // value was "3cf68eed835f5e32".
    "daily_scores.strain_target": "236aaf341a1df254",
    // Version 15: the planner's strain term reads the recalibrated Effort against its 28-day mean (2026-10-01's need 506 →
    // 502 minutes). Version 14's value was "bf57a92ddfecd8e0".
    // Version 16: need = baseline + WHOOP's patented strain sigmoid + half the debt (at most an hour) − naps, in 6.5–11 h,
    // and bedtimes leave the typical minutes to fall asleep (tonight's need 492 → 515 minutes; the seed's average need is
    // now 514, WHOOP's published member average is 8 h 34 min). Version 15's value was "b1b372539fa00d58".
    // Version 33: the planner's parts read the same need now (the seed's heaviest day, 2026-09-24 at 87 %, asks 60.6 min
    // for strain and the debt cap of 60; today's plan 462 → 478 minutes). Version 32's value was "21ded9d9241c7d3c".
    // Version 38: the strain part reads the new Day Strain (2026-09-24 is now at 75 % and asks 42.1 min). Version 37's value
    // was "1318c3c508b3c5a1".
    "daily_scores.sleep_planner": "05e629887f07f4d1",
    // Version 16: each morning starts from 0.6 × Recovery + 0.4 × Sleep Performance, both moved by the new Sleep
    // Performance (today's start 83.6 → 81.6). Version 15's value was "f822e67fed343673".
    // Version 17: its start follows the new Recovery (today's 81.6 → 82.0). Version 16's value was "6e4699097a6c6d00".
    // Version 18: a 24-hour Body Battery-style reserve on 5–100: each day carries on from midnight at the level the day
    // before ended (the first day starts at wake from Recovery and sleep), sleep charges it by stage and night quality,
    // and awake minutes pay sleep pressure, TRIMP and stress. Rows gain `from`, `fromLevel` and `band`. The level at wake
    // averages 90 (was 71) and the day's last level 36 (was 28); today's wake 82.0 → 99.8, now 61.0 → 70.3. Version 17's
    // value was "ab6a00f26829217a".
    // Version 45: the waking rate moves in a straight line between a stress of 10 and 30 (the level at wake 65.9 → 65.2 on average,
    // the day's last 29.4 → 28.5), a walk drains as activity, the two days the band was off for hours are provisional and those hours
    // are no longer listed as a drain. Version 44's value was "e6d497db013e414c".
    // Version 49: `band` is no longer stored (Home reads it from the level); every level and drain is unchanged. Version 48's
    // value was "11c56c86e959d1ac".
    "daily_scores.energy_bank": "f2e09a81ae17bc0f",
    // Version 45: waking, sitting-still slots only, an hour of them for an average (30.1 → 36.5 on average; high stress 117 → 63
    // minutes a day), and rows gain `hours`. Version 44's value was "d367480fb07ee9c7".
    "daily_scores.stress": "2e87f334fcdf8c6b",
    // The illness signal's SD is floored at half the baselines' σ floor (src/core/scoring/illness.ts illnessSdFloor),
    // which tempers a few days' scores (the seeded illness's 2026-08-03 scores 51 where it scored 69). The web's
    // value was "3a2163c7f92d4dab".
    // Version 29: HRV and resting HR are Fitbit's, the values every screen shows. Version 28's value was "47289fc792ec11ef".
    // 31: Health Monitor persists causal daily blood pressure spot reading (`bloodPressure`). Version 30's value was "4d132dadfd15bf77".
    // 36: HRV is one-sided, a night above the band is in range (issue #112). Version 35's value was "c17d856a2509354f".
    // Version 40: skin temperature's normal band no longer folds readings of 34 °C (its widest 34.3 → 0.5 °C). Version 39's value was "ac896bfe8ebe427f".
    // Version 41: only `stale` moved, one day whose skin-temperature baseline had no night for over 14 days. Version 40's value was "05e14a73eb8e6e14".
    // Version 47: each vital within 2 σ of Recovery's baseline for it, from the nights before (was ±1 SD of 30 nights, this one
    // included): over the 178 nights with a result, the ones with a vital out of range go from 118 to 8 and the first week has no
    // range (docs/adr/0009). The illness signal did not move. Version 46's value was "5f44594395bacf37".
    "daily_scores.health_monitor": "0bdd4ad95e7cd495",
    // Mobile rebuilds Pulse Age on WHOOP's Healthspan method (healthspan.ts, gone since version 49): 6.0 years per ln HR
    // (WHOOP's 10 × an overlap factor of 0.6) with no 9/n rescaling (a missing term counts 0), WHOOP's references and
    // curves (sleep from 7 h, Arem and Ahmadi zone curves, strength flat after 40 min, lean mass as body fat %), zone time
    // only inside workouts or in 10-minute bouts (stage 1's `boutZoneSeconds`), steps, zones and strength only on days
    // with 12 h of heart rate, Pace = 1 + (Δ30 − Δ180) / 0.5 shown from 21 of 30 days, and the day's Fitness Age
    // estimate (`fitnessEstimate`). Today's Pulse Age goes from +1.32 to −3.95 (the seed is a fit 36-year-old: VO2 max
    // 44 against WHOOP's 41, 10,200 steps, 236 bouted moderate minutes a week). The web's value was "683be47b969df06b".
    // Version 12, after checking the sources: Paluch's age-specific step curves, a minute at 60–80 % of the reserve
    // counting twice in zones 1–3 (moderate-equivalent minutes, Arem's dose), and the overlap factor refit to 4.77.
    // Version 13: the doubled minutes are Pulse Age's dose only. Fitness Age's activity index (`fitnessEstimate`) had read
    // them as real minutes, so more days counted as active, active days ran longer and the vigorous share shrank; it reads
    // each minute once now. Today's index goes from 5 to 3.75 and Fitness Age from 32.0 to 33.0; Pulse Age itself is
    // unchanged (the seed has a measured VO2max). Version 12's value was "02d38912d1963795".
    // Version 14: the sleep-consistency term pools the window's pairs of nights, each pair once (sriPair), instead of
    // averaging the daily 7-day SRIs, which counted the first nights up to six times. Version 13's value was
    // "a4776422744c7a4f".
    // Version 18 (WHOOP's Healthspan definitions): zone 1–3 minutes count once (today's 365 → 236 a week, −1.02 → −0.64
    // years), yoga, Pilates and boot camp count as strength (the seed has none), and Pace of Aging is published on Mondays
    // once 21 of the last 31 days have a Recovery (`paceDaily` keeps the day's own, `paceAsOf` names the Monday): today
    // shows Monday 2026-09-28's 1.70, its own daily value being 1.42 (version 17 showed a daily 1.61). Today's Halo Age
    // 33.41 → 33.78. Version
    // 17's value was "2fdf2c34ba15be9c". Version 28: Pulse Age's steps are the day's count, not Strain's awake steps.
    // Version 27's value was "a85973629b8558d7".
    // Version 29: its resting HR is the day's (dayRestingHr). Version 28's value was "441bbc0fac119709".
    // Version 34: overlap-adjusted contributions, neutral gaps, revised RHR/VO2 curves and the week's what-if targets.
    // Version 35: one cardio term (zones 2–3 once, zones 4–5 twice) in place of two zone terms. Version 34's value was "26d3b8b3730062d8".
    // Version 39: sleep consistency is each night's SRI against the one before (its mean −1.74 → −1.44 years), and a day off
    // the wrist no longer counts as a day with data through it. Version 38's value was "31b7b4465c200a6e".
    // Version 46: age tables on straight lines, weekly minutes from worn days, no years for a short strength session, and Pace
    // of Aging against the person's own half year (docs/adr/0008). Version 45's value was "11771e3933deea57".
    // Version 49: only `bodyComposition` moved, now over the lean share's 28 days and not 180 (today's fat mass 16.1 → 15.2 kg,
    // beside the same 19.7 % body fat), and it says no longer whether body fat was estimated. Version 48's value was
    // "e491793440f24d3b".
    "daily_scores.healthspan": "b76a6072b55e7dfc",
    // Version 19: the VO2 max categories use Garmin's percentile cut-offs, 40 / 60 / 80 / 95 (were 20 / 40 / 60 / 80), so
    // today's 45.3 at the 61st percentile reads Good, not Excellent; percentiles are unchanged. Version 18's value was
    // "cfad8d1954c878ed".
    // Version 49: the percentile is read between two decades' rows (the seed's man is 36), 2.1 to 2.8 points higher, so 46 of 179
    // days go from fair to good (today's 61 → 63). Version 48's value was "acc03af566eaa295".
    "daily_scores.fitness": "d7f8c8c6a2ab84d8",
    // New at version 19 (hrvStatus.ts): HRV Status from the 7-night average of ln HRV against the 60 nights before; the
    // seed reads building for its first 27 days, then Balanced on 148 days and Unbalanced on 5.
    // Version 29: reads Fitbit's nightly HRV. Version 28's value was "9ac04f611f5dad6d".
    // Version 32: the baseline needs 14 nights before the week, so a status shows from the 21st night (the seed builds for
    // its first 20 days, not 27). Version 31's value was "027b836ad9f6714d".
    "daily_scores.hrv_status": "b0a66e988c927c19",
    // New at version 19 (scores.ts scoreTraining): each workout's Aerobic Training Effect (walks about 1.5, strength 2.3,
    // easy runs 3.3, tempo runs 4.3, intervals 5.0 on the seed), Recovery Time, Training Readiness at wake and now, and
    // Training Status (productive 58 days, maintaining 77, recovery 26, no status 19).
    // Version 29: Training Readiness follows Recovery and HRV. Version 28's value was "bd09a22c06111df2".
    // Version 32: Training Status reads HRV Status a week sooner. Version 31's value was "b366c75557cc378a".
    // Version 33: Training Readiness follows the new Recovery. Version 32's value was "f07bb976141eaa91".
    // Version 38: Training Effect and the Recovery Time after a workout rise where readings come over 10 s apart (3.14 →
    // 3.43 and 22.7 → 30.4 h on average over the seed). Version 37's value was "fb4c2024e66778db".
    // Version 42: Training Readiness and Recovery Time follow Sleep Performance and Recovery. Version 41's value was "accd2578f2d0eebe".
    // Version 44: Training Readiness, Training Status and Recovery Time read the one ratio, high from 1.25 (was 1.5). Training
    // Status changes 15 times over the seed (was 55); the mean readiness stays at 74. Version 43's value was
    // "87d95ce9b5f921f7".
    "daily_scores.training": "3c75840ee11e18c5",
    // Version 16: the curve follows its start level (above). Version 15's value was "237320b091a7a358".
    // Version 17: likewise. Version 16's value was "081d84cb00f2d1a6". Version 18: the curve runs from midnight (the night's
    // recharge included) on the new rates. Version 17's value was "ea5921ebc2c6e657".
    // Version 45: follows the rates (above). Version 44's value was "8ccf48581238829f".
    "intraday_series.energy_bank": "2429174e1d79754d",
    "intraday_series.hr": "5ca83bb68dad9033",
    "intraday_series.still_hr": "c0bf14266ee71abd",
    // New at version 38: Day Strain minute by minute (src/core/engine/dayLedger.ts), what the Strain chart draws.
    "intraday_series.strain": "1f26a188053cc74b",
    // Version 45: empty while moving and for half an hour after a workout. Version 44's value was "34660dca062d2b00".
    "intraday_series.stress": "26964928b9e31bb4",
    // Each report's training balance is the period's last ACWR, so it follows training_load. The web's was "7c7cfdf8c1583777".
    // Version 15: its Strain averages and training balance follow the recalibrated Strain. Version 14's was "1354f14bbf246252".
    // Version 16: Sleep Performance, Recovery and sleep-consistency averages follow the new sleep scoring. Version 15's
    // was "dac817e185f4f75f". Version 17: Recovery averages follow the new Recovery. Version 16's was "1043e130fde0738d".
    // Version 18: the training balance is the period's last Garmin ratio, banded at 0.8 / 1.5 / 2.0. Version 17's was
    // "60efbad5a80cb17c".
    // Version 29: HRV, resting HR and Recovery averages follow Fitbit's vitals. Version 28's value was "1d3f0b8d953960c6".
    // Version 33: sleep and Recovery averages follow the new need. Version 32's value was "f8047bb194a9f3e4".
    // Version 38: strain, sleep and Recovery averages follow the new Day Strain. Version 37's value was "0ed0219dfbb7b139".
    // Version 39: the sleep-consistency averages follow the SRI. Version 38's value was "facfc0bf15200663".
    // Version 40: Recovery averages follow. Version 39's value was "f841c5793896ef41".
    // Version 41: Recovery averages follow. Version 40's value was "6eb8eaa705058ad1".
    // Version 42: Sleep Performance and Recovery averages follow. Version 41's value was "a23f1844537219b1".
    // Version 44: each period's training balance reads the one Training Load (docs/adr/0006). Version 43's value was "53bdf772d5c45ae7".
    // Version 48: fewer top journal effects, as the rule allows for every habit compared (docs/adr/0010). Version 47's value was "c1966176c810c5a5".
    reports: "b45e45bb28e97f4d",
  };
  const canon = (v: unknown): unknown =>
    typeof v === "number"
      ? +v.toPrecision(10)
      : Array.isArray(v)
        ? v.map(canon)
        : v && typeof v === "object"
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
            )
          : v;
  const hash = (rs: unknown[][]) =>
    crypto
      .createHash("sha256")
      .update(rs.map((r) => r.map((v) => JSON.stringify(canon(v))).join("\t")).join("\n"))
      .digest("hex")
      .slice(0, 16);
  const COLUMNS: Record<string, keyof ScoreRow> = {
    scoring_version: "scoringVersion",
    activities: "activities",
    session_rhr_bpm: "sessionRhrBpm",
    recovery: "recovery",
    sleep: "sleep",
    training_load: "training_load",
    strain_target: "strain_target",
    sleep_planner: "sleep_planner",
    energy_bank: "energy_bank",
    stress: "stress",
    health_monitor: "health_monitor",
    healthspan: "healthspan",
    fitness: "fitness",
    hrv_status: "hrv_status",
    training: "training",
  };

  it("matches the web's pinned fingerprints for every score column, series and report", async () => {
    const actual: Record<string, string> = {};
    for (const [name, key] of Object.entries(COLUMNS)) actual[`daily_scores.${name}`] = hash(allDays.map((d) => [d, rows.get(d)![key]]));
    for (const kind of SERIES) {
      const series: unknown[][] = [];
      for (const d of allDays) {
        const s = await store.getSeries(d, kind);
        if (s) series.push([d, s]);
      }
      actual[`intraday_series.${kind}`] = hash(series);
    }
    actual.reports = hash((await store.getReports()).map((r) => [r.period, r.data]));
    expect(actual).toEqual(GOLDEN_9);
  });
});

describe("the last 30 days", () => {
  const last30 = () => Array.from({ length: 30 }, (_, k) => dayAt(150 + k));
  const { bandOff, noHrvNight } = SCENARIO;
  const bandOffNights = [bandOff.day + 1, bandOff.untilDay].map(dayAt); // 156, 157

  it("have a Recovery score, except the band-off nights and the night without HRV", () => {
    for (const d of last30()) {
      const r = col(d, "recovery");
      if (bandOffNights.includes(d)) expect(r, d).toMatchObject({ value: null, reason: "band_not_worn" });
      else if (d === dayAt(noHrvNight)) expect(r, d).toMatchObject({ value: null, reason: "no_hrv_last_night" });
      else {
        expect(r.value, d).toBeTypeOf("number");
        expect(r.value!, d).toBeGreaterThanOrEqual(0);
        expect(r.value!, d).toBeLessThanOrEqual(100);
        expect(r.provisional, d).toBe(false);
      }
    }
  });

  it("have sleep performance on every night the band was worn, with a plausible need", () => {
    for (const d of last30()) {
      const s = col(d, "sleep");
      if (bandOffNights.includes(d)) {
        expect(s.performance, d).toBeNull();
        expect(s.reason, d).toBe("band_not_worn");
        continue;
      }
      expect(s.performance, d).toBeTypeOf("number");
      expect(s.performance!, d).toBeGreaterThan(30);
      expect(s.performance!, d).toBeLessThanOrEqual(100);
      expect(s.needHours, d).toBeGreaterThan(6);
      expect(s.needHours, d).toBeLessThan(10);
    }
    // The short-sleep week builds debt.
    expect(col(dayAt(SCENARIO.shortSleep.end), "sleep").debtMin).toBeGreaterThan(col(dayAt(SCENARIO.shortSleep.start - 1), "sleep").debtMin);
  });

  it("raises the need with the day's absolute strain and repays half its debt, capped at an hour (fix 19)", () => {
    const hard = col(dayAt(SCENARIO.shortSleep.end - 1), "sleep_planner");
    const easy = col(dayAt(SCENARIO.shortSleep.start - 2), "sleep_planner");
    if (hard.reason !== null || easy.reason !== null) throw new Error(`planner reason: ${hard.reason ?? easy.reason}`);
    expect(hard.parts.strainMin).toBeGreaterThan(40);
    expect(easy.parts.strainMin).toBeLessThan(5);
    expect(hard.parts.debtMin).toBe(60);
    // The night it plans is scored against the same need.
    expect(col(dayAt(SCENARIO.shortSleep.end), "sleep").needMin).toBeCloseTo(hard.needMin, 0);
  });

  it("count Day Strain from 25 bpm above the middle sitting pulse of the 14 days before", () => {
    for (const d of last30()) {
      const strain = col(d, "strain").engine?.strain;
      if (!strain) continue;
      const before = Array.from({ length: 14 }, (_, k) => rows.get(addDays(d, -k - 1))?.strain?.sittingHr).filter((v) => v != null).sort((a, b) => a - b);
      const sitting = (before[(before.length - 1) >> 1] + before[before.length >> 1]) / 2;
      expect(strain.line, d).toBe(Math.max(zonesOf(strain.maxHr!).lowest[0], Math.round(sitting) + 25));
    }
    // The first day has no day before it: its own.
    const first = col(ANCHOR, "strain");
    expect(first.engine!.strain!.line).toBe(Math.round(first.sittingHr!) + 25);
  });

  it("have Strain's effort on 0–100 whenever the band was on", () => {
    const efforts: number[] = [];
    for (const d of last30()) {
      const s1 = col(d, "strain");
      if (d === dayAt(bandOff.day + 1)) {
        expect(s1.hrCount, d).toBe(0);
        expect(s1.effort, d).toBeNull();
        continue;
      }
      if (d === dayAt(bandOff.untilDay)) continue; // eight minutes of HR before midnight: too little to score
      expect(s1.effort, d).toBeTypeOf("number");
      efforts.push(s1.effort!);
    }
    expect(Math.max(...efforts)).toBeLessThanOrEqual(100);
    expect(Math.max(...efforts)).toBeGreaterThan(21); // a training day's Effort is above the 0–21 axis
    expect(Math.min(...efforts)).toBeGreaterThanOrEqual(0); // a rest day can sit at 0
  });

  it("have Health Monitor's four vitals on every night with data (no SpO2: Health Connect has none)", () => {
    for (const d of last30()) {
      const hm = col(d, "health_monitor");
      if (bandOffNights.includes(d)) {
        expect(hm.reason, d).toBe("band_not_worn");
        continue;
      }
      if (hm.reason !== null) throw new Error(`${d}: ${hm.reason}`);
      expect(hm.vitals.map((v) => v.key).sort()).toEqual(["hrv", "resp", "restingHr", "skinTempDev"]);
    }
  });

  it("have a Strain Target on the percent scale every day: low 20–120, high 40–120, low under high", () => {
    for (const d of last30()) {
      const t: StrainTargetRow = col(d, "strain_target");
      if (t.reason !== null) throw new Error(`${d}: no target`);
      expect(t.low, d).toBeGreaterThanOrEqual(20);
      expect(t.high, d).toBeLessThanOrEqual(120);
      expect(t.high, d).toBeGreaterThan(t.low);
    }
  });
});

describe("numbers checked by hand", () => {
  it("Recovery's sleepPerf is sleep performance / 100 on [0, 1]", () => {
    let checked = 0;
    for (const d of allDays) {
      const rec: RecoveryRow = col(d, "recovery");
      const sleep: SleepRow = col(d, "sleep");
      if (rec.inputs.sleepPerf == null) continue;
      expect(rec.inputs.sleepPerf).toBeGreaterThanOrEqual(0);
      expect(rec.inputs.sleepPerf).toBeLessThanOrEqual(1);
      if (sleep.performance != null) {
        expect(rec.inputs.sleepPerf).toBeCloseTo(sleep.performance / 100, 12);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it("zones are five on heart-rate reserve from the day's resting HR; Recovery and Strain read the daily resting HR", async () => {
    const metrics = new Map((await store.allMetrics()).map((m) => [m.day, m]));
    for (const d of [dayAt(120), dayAt(157)]) {
      const s1: Stage1Day = col(d, "strain");
      const reserve = s1.maxHr - s1.restingHr;
      expect(s1.zoneLower).toEqual([0.4, 0.6, 0.7, 0.8, 0.9].map((e) => Math.round((s1.restingHr + e * reserve) * 10) / 10));
      expect(s1.zoneSeconds).toHaveLength(5);
    }
    const d = dayAt(120);
    const m = metrics.get(d)!;
    // Version 29: Recovery's resting HR is the day's (dayRestingHr), Fitbit's daily value, the one every screen shows.
    expect(col(d, "recovery").inputs.rhr).toBe(m.rhrBpm);
    expect(col(d, "strain")).toMatchObject({ restingHr: m.rhrBpm, restingHrSource: "daily" });
    // Skin temperature: nightly − Health Connect's baseline (fix 10). Health Monitor (version 47): each vital's range
    // is 2 σ either side of Recovery's baseline, from the nights before, and the status follows it.
    expect(col(d, "recovery").inputs.skinTempDev).toBeCloseTo(Math.round((m.nightlyTempC! - m.tempBaselineC!) * 100) / 100, 9);
    const hm: HealthMonitorRow = col(d, "health_monitor");
    if (hm.reason !== null) throw new Error("no health monitor");
    for (const v of hm.vitals) {
      expect(v.rangeSource, v.key).toBe("pulse");
      if (v.value == null || !v.range) continue;
      const inside = v.value >= v.range.low - 0.01 && v.value <= v.range.high + 0.01;
      if (v.status === "in_range") expect(inside, v.key).toBe(true);
      else expect(v.status === "low" ? v.value < v.range.low + 0.01 : v.value > v.range.high - 0.01, v.key).toBe(true);
    }
  });

  it("Recovery and Health Monitor judge Fitbit's HRV and resting HR on every day, the values the screens show", async () => {
    const metrics = new Map((await store.allMetrics()).map((m) => [m.day, m]));
    for (const d of allDays) {
      const m = metrics.get(d);
      const rec = rows.get(d)?.recovery;
      // Without Fitbit's value, the one Recovery scored is the one the screens load (dayRestingHr's moved estimate).
      const rhr = m?.rhrBpm ?? rec?.inputs.rhr ?? null;
      if (rec) expect(rec.inputs, d).toMatchObject({ hrv: m?.hrvMs ?? null, rhr });
      const hm = rows.get(d)?.health_monitor;
      if (!hm || hm.reason !== null) continue;
      expect(hm.vitals.find((v) => v.key === "hrv")?.value ?? null, d).toBe(m?.hrvMs ?? null);
      expect(hm.vitals.find((v) => v.key === "restingHr")?.value ?? null, d).toBe(rhr);
    }
  });

  it("Health Monitor's HRV is one-sided: a night above the band is in range (version 36, issue #112)", () => {
    let above = 0;
    for (const d of allDays) {
      const hm = rows.get(d)?.health_monitor;
      if (!hm || hm.reason !== null) continue;
      const hrv = hm.vitals.find((v) => v.key === "hrv")!;
      expect(hrv.status, d).not.toBe("high");
      if (hrv.value != null && hrv.range && hrv.value > hrv.range.high) above++, expect(hrv.status, d).toBe("in_range");
    }
    expect(above).toBeGreaterThan(0);
  });

  it("the first night has no baseline; Recovery shows from the second, provisional until its baselines hold 14 nights (docs/adr/0003)", () => {
    expect(col(dayAt(0), "recovery")).toMatchObject({ value: null, reason: "calibrating", nightsLeft: 1 });
    const first = col(dayAt(1), "recovery");
    expect(first.value).toBeTypeOf("number");
    expect(first.provisional).toBe(true);
    expect(col(dayAt(13), "recovery").provisional).toBe(true);
    expect(col(dayAt(14), "recovery").provisional).toBe(false);
  });

  it("skin temperature only ever lowers Recovery; nights without it have no temperature term", () => {
    for (const d of allDays) {
      const r = col(d, "recovery");
      const t = r.drivers.find((x) => x.label === "SKIN_TEMPERATURE");
      if (t) expect(t.deltaPoints, d).toBeLessThanOrEqual(0);
      if (r.inputs.skinTempDev == null) expect(r.terms, d).not.toContain("skinTemp");
    }
    // Day 101 has a reading but no baseline to set it against: no deviation, where it read as 34 °C above usual.
    expect(col(dayAt(101), "recovery").inputs.skinTempDev).toBeNull();
    expect(col(dayAt(110), "recovery").inputs.skinTempDev).toBeTypeOf("number");
  });

  it("band-off days without Fitbit's resting HR carry the last one forward instead of 60 bpm (mobile)", async () => {
    const metrics = new Map((await store.allMetrics()).map((m) => [m.day, m]));
    const before = metrics.get(dayAt(SCENARIO.bandOff.day))!.rhrBpm!;
    for (const d of [dayAt(SCENARIO.bandOff.day + 1), dayAt(SCENARIO.bandOff.untilDay)]) {
      expect(metrics.get(d)?.rhrBpm ?? null, d).toBeNull();
      expect(col(d, "strain"), d).toMatchObject({ restingHr: before, restingHrSource: "carried" });
    }
    const sources = new Set(allDays.map((d) => col(d, "strain").restingHrSource));
    expect(sources).toEqual(new Set(["daily", "carried"]));
  });

  it("Training Load leaves the band-off days out: their load is unknown, not rest", () => {
    const off = allDays.filter((d) => col(d, "strain").hrCount === 0);
    expect(off.length).toBeGreaterThan(0);
    for (const d of off) {
      const { cardio } = col(d, "training_load") as TrainingLoadRow;
      expect(cardio.load, d).toBeNull();
      const before = (col(addDays(d, -1), "training_load") as TrainingLoadRow).cardio;
      expect(cardio.ctl!, d).toBeCloseTo(before.ctl!, 3);
      expect(cardio.confidence, d).toBeLessThan(before.confidence);
    }
  });

  it("the second day's Strain Target stands on the first day's Strain, though the first day's load isn't known yet", () => {
    expect((col(dayAt(0), "training_load") as TrainingLoadRow).cardio.load).toBeNull();
    const first = (col(dayAt(0), "strain") as Stage1Day).engine!.strain!.value;
    expect(first).toBeGreaterThan(0);
    expect((col(dayAt(1), "strain_target") as Extract<StrainTargetRow, { reason: null }>).base).toBeCloseTo(first, 1);
  });

  it("Energy Bank carries on overnight: each day starts at midnight where the day before ended, within 1–100", async () => {
    let carried = 0;
    for (let i = 1; i < allDays.length - 1; i++) {
      const prev = rows.get(allDays[i - 1])!.energy_bank!;
      const eb = rows.get(allDays[i])!.energy_bank!;
      if (eb.value == null || prev.value == null) continue;
      expect(eb.fromLevel, allDays[i]).toBe(prev.value);
      expect(eb.from, allDays[i]).toBe(Date.parse(`${allDays[i]}T00:00:00+05:30`) / 1000);
      // The night's sleep charges it: the level at wake is above the level at midnight.
      expect(eb.startLevel, allDays[i]).toBeGreaterThan(eb.fromLevel!);
      expect(eb.value).toBeGreaterThanOrEqual(1);
      expect(eb.value).toBeLessThanOrEqual(100);
      carried++;
    }
    expect(carried).toBeGreaterThan(150);
    // The machine never resets (fix 3 warms it up once): after the band-off nights it carries on from midnight.
    const back = col(dayAt(158), "energy_bank");
    if (back.value == null) throw new Error("no Energy Bank on day 158");
    expect(back.from).toBe(Date.parse(`${dayAt(158)}T00:00:00+05:30`) / 1000);
  });

  it("Energy Bank warms up for 7 days before it shows (fix 3)", () => {
    for (let i = 0; i < 7; i++) expect(col(dayAt(i), "energy_bank"), dayAt(i)).toMatchObject({ value: null, reason: "calibrating" });
    expect(col(dayAt(7), "energy_bank").value).toBeTypeOf("number");
  });

  it("Energy Bank has a curve on scored days and none on a band-off day", async () => {
    expect(await store.getSeries(dayAt(120), "energy_bank")).not.toBeNull();
    expect(col(dayAt(120), "energy_bank").value).toBeTypeOf("number");
    expect(await store.getSeries(dayAt(156), "energy_bank")).toBeNull();
    expect(col(dayAt(156), "energy_bank")).toMatchObject({ value: null, reason: "band_not_worn" });
  });

  it("a workout saved by two apps counts once: Day Strain, Training Load, Pulse Age and Recovery Time stay as they are", async () => {
    const twice = await seeded();
    await twice.upsertExercises((await twice.allExercises()).map((e) => ({ ...e, id: `${e.id}-copy` })));
    await run(twice);
    for (const r of await allRows(twice)) {
      const once = rows.get(r.day)!;
      expect(r.activities, r.day).toHaveLength(2 * once.activities!.length);
      for (const k of ["strain", "load"] as const) expect(r.strain!.engine![k], `${r.day} ${k}`).toEqual(once.strain!.engine![k]);
      for (const k of ["strain_target", "healthspan", "sleep_planner"] as const) expect(r[k], `${r.day} ${k}`).toEqual(once[k]);
      for (const k of ["activityClass", "recoveryTime"] as const) expect(r.training![k], `${r.day} ${k}`).toEqual(once.training![k]);
    }
  });

  it("reports cover each ISO week and month, the current ones partial", async () => {
    const reports = new Map((await store.getReports()).map((r) => [r.period, r.data]));
    expect(reports.get("2026-W40")).toMatchObject({ kind: "week", partial: true, start: "2026-09-28" });
    expect(reports.get("2026-10")).toMatchObject({ kind: "month", partial: true, days: 2 });
    expect(reports.get("2026-09")).toMatchObject({ kind: "month", partial: false, days: 30 });
    expect(reports.get("2026-W39")?.averages.recovery).toBeTypeOf("number");
  });
});

describe("incremental runs", () => {
  it("is deterministic: a second run reruns no day, writes nothing and leaves every row identical", async () => {
    const before = await dump(store);
    store.writes = 0;
    expect(await run(store)).toEqual({ days: 180, stage1Reran: 0 });
    expect(store.writes).toBe(0);
    expect(await dump(store)).toBe(before);
  });

  it("a scoring-version change reruns stage 1 for that day, and every day when all rows carry it", async () => {
    const other = await seeded();
    await run(other);
    const reference = await dump(other);
    await other.putScores({ ...(await other.getScores(dayAt(100)))!, scoringVersion: SCORING_VERSION - 1 });
    expect((await run(other)).stage1Reran).toBe(1);
    expect(lastRun.stage1Days).toEqual([dayAt(100)]);
    expect(await dump(other)).toBe(reference);
    for (const r of await allRows(other)) await other.putScores({ ...r, scoringVersion: SCORING_VERSION - 1 });
    expect((await run(other)).stage1Reran).toBe(180);
    expect(await dump(other)).toBe(reference);
  });

  it("compacting old heart rate to minutes reruns no day and changes no row, and only a stage-1 rerun reads the minutes", async () => {
    const other = await seeded();
    await run(other);
    const reference = await dump(other);
    const raw = (await other.readHr(0, Infinity)).length;
    const cut = Date.parse(`${dayAt(150)}T00:00:00Z`) / 1000;
    expect(await other.compactHr(cut)).toBeGreaterThan(0);
    expect((await other.readHr(0, Infinity)).length).toBeLessThan(raw);
    expect(await run(other)).toEqual({ days: 180, stage1Reran: 0 });
    expect(await dump(other)).toBe(reference);
  });

  it("a dirty day reruns stage 1 for it and the next day, whose night starts before midnight", async () => {
    const other = await seeded();
    await run(other);
    const reference = await dump(other);
    await other.markIntradayDirty([dayAt(100)]);
    await run(other);
    expect(lastRun.stage1Days).toEqual([dayAt(100), dayAt(101)]);
    expect(await other.claimIntradayDirty()).toEqual([]);
    expect(await dump(other)).toBe(reference);
  });

  it("a run that dies after claiming the dirty days leaves them to the next run; a day marked again keeps its mark", async () => {
    const other = await seeded();
    await run(other);
    const day = dayAt(177);
    const strain = async () => JSON.stringify((await other.getScores(day))?.strain);
    const before = await strain();
    // A late sync brings a hard evening hour the day did not have, and marks the day.
    const lo = Date.parse(`${day}T18:00:00+05:30`) / 1000;
    expect(await other.putHr(Array.from({ length: 720 }, (_, i) => ({ ts: lo + i * 5, bpm: 175 })))).toBe(true);
    await other.markIntradayDirty([day]);
    // The run that died: it claimed the marks, then the process went before stage 1 saved the day.
    expect(await other.claimIntradayDirty()).toEqual([day]);
    await run(other);
    expect(lastRun.stage1Days).toContain(day);
    expect(await strain()).not.toBe(before);
    expect(await other.claimIntradayDirty()).toEqual([]);
    // A mark that lands while a run works on its day survives that run's clear.
    await other.markIntradayDirty([day]);
    await other.claimIntradayDirty();
    await other.markIntradayDirty([day]);
    await other.clearIntradayDirty();
    expect(await other.claimIntradayDirty()).toEqual([day]);
  });

  it("a check-in's dirty mark refreshes journal impact, causally and deterministically", async () => {
    const logged = await seeded();
    await run(logged);
    const reference = await dump(logged, dayAt(171));
    await logged.setJournal({ day: dayAt(170), tag: "cold_plunge", value: 1 });
    await logged.markIntradayDirty([dayAt(170)]);
    await run(logged);
    expect(lastRun.stage1Days).toEqual([dayAt(170)]);
    const tags = async (day: string) => ((await logged.getScores(day))!.journal_impact as JournalImpactRow).impacts.map((i) => i.tag);
    expect(await tags(dayAt(179))).toContain("cold_plunge");
    expect(await tags(dayAt(170))).not.toContain("cold_plunge"); // a day's impact reads only earlier check-ins
    expect(await dump(logged, dayAt(171))).toBe(reference);
    const after = await dump(logged);
    await run(logged);
    expect(await dump(logged)).toBe(after);
  });

  it("is causal: seeding a day later leaves every earlier day unchanged, and today's Recovery too", async () => {
    const later = await seeded();
    await run(later);
    const before = await dump(later, dayAt(179));
    // Today's Recovery is the morning's: the rest of the day changes nothing in its row.
    const todayRecovery = JSON.stringify((await later.getScores(dayAt(179)))!.recovery);
    await seedDemo(later, { today: dayAt(180), timeZone: TZ, now: NOW + DAY_S, days: 181 });
    expect(await run(later)).toMatchObject({ days: 181 });
    expect(await dump(later, dayAt(179))).toBe(before);
    expect(JSON.stringify((await later.getScores(dayAt(179)))!.recovery)).toBe(todayRecovery);
  });

  it("causally scores blood pressure into health_monitor using the latest reading of the day", async () => {
    const store = await seeded();
    const targetDay = dayAt(150);
    const midTs = Date.parse(`${targetDay}T00:00:00Z`) / 1000;
    await store.upsertBloodPressure([
      {
        id: "bp-early",
        ts: midTs + 8 * 3600,
        day: targetDay,
        systolicMmhg: 118,
        diastolicMmhg: 78,
        quality: "manual",
        importedAt: 1,
      },
      {
        id: "bp-late",
        ts: midTs + 18 * 3600,
        day: targetDay,
        systolicMmhg: 135,
        diastolicMmhg: 88,
        quality: "manual",
        importedAt: 1,
      },
    ]);
    await run(store);
    const scored = (await store.getScores(targetDay))!.health_monitor as HealthMonitorRow;
    expect(scored.bloodPressure).toEqual({
      systolic: 135,
      diastolic: 88,
      category: "stage1",
      readingId: "bp-late",
      ts: midTs + 18 * 3600,
    });
    // Day without BP has null bloodPressure
    const prevDayScored = (await store.getScores(dayAt(149)))!.health_monitor as HealthMonitorRow;
    expect(prevDayScored.bloodPressure).toBeNull();
  });

  it("shows HRV Status once there are 21 nights of HRV, as the card's copy says (#72)", async () => {
    const short = new MemoryStore();
    await seedDemo(short, { today: TODAY, timeZone: TZ, now: NOW, days: 24 });
    await runPipeline(short, PROFILE, { today: TODAY });
    const withHrv = (await short.allMetrics())
      .filter((m) => m.hrvMs != null)
      .map((m) => m.day)
      .sort();
    const day21 = withHrv[20];
    expect(day21).toBeDefined();
    expect((await short.getScores(day21))!.hrv_status).toMatchObject({ status: expect.any(String) });
    // The night before it still builds.
    expect((await short.getScores(withHrv[19]))!.hrv_status).toMatchObject({ status: null, reason: "building" });
  });

  it("an empty store runs to nothing", async () => {
    expect(await runPipeline(new MemoryStore(), PROFILE, { today: TODAY })).toEqual({ days: 0, stage1Reran: 0 });
  });
});

describe("Day Strain ledger, sitting pulse and deduplication edge cases", () => {
  const UTC_PROFILE: Profile = { ...PROFILE, timeZone: "UTC" };

  it("writes series before scores so a crash before putScores recovers on the next run", async () => {
    const s = new MemoryStore();
    const [d1, d2] = ["2026-10-01", "2026-10-02"];
    const [m1, m2] = [localMidnight(d1, "UTC"), localMidnight(d2, "UTC")];
    const hr: HrSample[] = [
      ...Array.from({ length: 60 }, (_, m) => ({ ts: m1 + (8 * 60 + m) * 60, bpm: 65 })),
      ...Array.from({ length: 60 }, (_, m) => ({ ts: m2 + (8 * 60 + m) * 60, bpm: 105 })),
    ];
    await s.putHr(hr);
    await s.upsertMetrics([emptyMetrics(d1), emptyMetrics(d2)]);
    await runPipeline(s, UTC_PROFILE, { today: d2 });

    const ownZones = { ...UTC_PROFILE, hrZones: [85, 100, 120, 140, 160] };
    const order: string[] = [];
    const origPutSeries = s.putSeries.bind(s);
    const origPutScores = s.putScores.bind(s);
    let crashed = false;
    s.putSeries = async (day, kind, data) => {
      if (day === d2) order.push(`series:${kind}`);
      if (day === d2 && kind === "strain" && !crashed) {
        crashed = true;
        throw new Error("simulated crash before strain series write");
      }
      return origPutSeries(day, kind, data);
    };
    s.putScores = async (row) => {
      if (row.day === d2) order.push("scores");
      return origPutScores(row);
    };

    await expect(runPipeline(s, ownZones, { today: d2 })).rejects.toThrow("simulated crash");
    // The crash happened before putScores, so the old key stayed and the next run finishes the day.
    order.length = 0;
    const recovered = await runPipeline(s, ownZones, { today: d2 });
    expect(recovered.stage1Reran).toBeGreaterThanOrEqual(1);
    expect(order.indexOf("series:strain")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("series:strain")).toBeLessThan(order.indexOf("scores"));
    const row = await s.getScores(d2);
    const curve = await s.getSeries(d2, "strain");
    expect(row!.strain!.engine!.strain!.value).toBeGreaterThan(0);
    expect(curve!.at(-1)).toBe(row!.strain!.engine!.strain!.value);
  });

  it("leaves engine.strain null and omits the strain series when only pre-midnight sleep HR exists", async () => {
    const s = new MemoryStore();
    const [d1, d2] = ["2026-10-01", "2026-10-02"];
    const [m1, m2] = [localMidnight(d1, "UTC"), localMidnight(d2, "UTC")];
    await s.putHr(Array.from({ length: 55 }, (_, i) => ({ ts: m1 + 23 * 3600 + i * 60, bpm: 60 })));
    await s.upsertSessions([
      { id: "slp", day: d2, startTs: m1 + 23 * 3600, endTs: m2 + 3600, isMain: true, processed: true, stagesStatus: null, asleepMin: 120, awakeMin: 0, deepMin: null, lightMin: null, remMin: null },
    ], []);
    await s.upsertMetrics([emptyMetrics(d1), emptyMetrics(d2)]);
    await runPipeline(s, UTC_PROFILE, { today: d2 });
    const r2 = (await s.getScores(d2))!;
    expect(r2.strain!.hrCount).toBe(0);
    expect(r2.strain!.engine!.strain).toBeNull();
    expect(await s.getSeries(d2, "strain")).toBeNull();
  });

  it("Recovery Time ignores overlapping no-HR logs, keeps slightly overlapping workouts separate, and collapses true duplicates", async () => {
    const day = "2026-10-01";
    const mid = localMidnight(day, "UTC");
    const runWith = async (extra: Exercise[], hrExtra: HrSample[] = []) => {
      const s = new MemoryStore();
      const hr: HrSample[] = [
        ...Array.from({ length: 2700 }, (_, i) => ({ ts: mid + 8 * 3600 + i, bpm: 165 })),
        ...hrExtra,
        ...Array.from({ length: 540 }, (_, m) => ({ ts: mid + (11 * 60 + m) * 60, bpm: 65 })),
      ];
      await s.putHr(hr);
      await s.upsertMetrics([{ ...emptyMetrics(day), rhrBpm: 55 }]);
      const runEx: Exercise = { id: "run1", day, startTs: mid + 8 * 3600, endTs: mid + 8 * 3600 + 2700, type: "RUNNING", name: null, calories: null, distanceM: null };
      await s.upsertExercises([runEx, ...extra]);
      await runPipeline(s, UTC_PROFILE, { today: day });
      return (await s.getScores(day))!.training!.recoveryTime;
    };

    const alone = await runWith([]);
    // A 2-hour no-HR manual walk overlapping the last 10 s of the run must not delay recovery countdown.
    const withNoHrWalk = await runWith([
      { id: "walk1", day, startTs: mid + 8 * 3600 + 2690, endTs: mid + 10 * 3600 + 2700, type: "WALKING", name: null, calories: null, distanceM: null },
    ]);
    expect(withNoHrWalk).toEqual(alone);

    // A staggered duplicate of the same run (40/45 min = 89 % overlap) collapses to one rest, not double-added.
    const dupHr = Array.from({ length: 300 }, (_, i) => ({ ts: mid + 8 * 3600 + 2700 + i, bpm: 150 }));
    const withDup = await runWith(
      [{ id: "run1-copy", day, startTs: mid + 8 * 3600 + 300, endTs: mid + 8 * 3600 + 3000, type: "RUNNING", name: null, calories: null, distanceM: null }],
      dupHr,
    );
    expect(withDup.now).toBeLessThanOrEqual(alone.now + 0.2);

    // Two distinct workouts overlapping by 1 minute (run 08:00–08:45, gym 08:44–09:44, 2 % overlap) both add recovery.
    const gymHr = Array.from({ length: 3600 }, (_, i) => ({ ts: mid + 8 * 3600 + 2700 + i, bpm: 160 }));
    const backToBack = await runWith(
      [{ id: "gym1", day, startTs: mid + 8 * 3600 + 2640, endTs: mid + 8 * 3600 + 6240, type: "STRENGTH_TRAINING", name: null, calories: null, distanceM: null }],
      gymHr,
    );
    const touching = await runWith(
      [{ id: "gym1", day, startTs: mid + 8 * 3600 + 2700, endTs: mid + 8 * 3600 + 6300, type: "STRENGTH_TRAINING", name: null, calories: null, distanceM: null }],
      gymHr,
    );
    expect(backToBack.now).toBeGreaterThan(alone.now + 10);
    expect(Math.abs(backToBack.now - touching.now)).toBeLessThan(0.5);
  });

  it("a single day's duplicate strength workout does not double muscular TRIMP or inflate Recovery Time", async () => {
    const build = async (duplicate: boolean) => {
      const s = new MemoryStore();
      const firstDay = "2026-08-01";
      const days = 42;
      const metrics = [];
      const exs: Exercise[] = [];
      for (let i = 0; i < days; i++) {
        const d = addDays(firstDay, i);
        const mid = localMidnight(d, "UTC");
        const hr: HrSample[] = Array.from({ length: 840 }, (_, m) => ({ ts: mid + (8 * 60 + m) * 60, bpm: 70 }));
        if (i < 41) {
          const bpm = i < 35 ? 145 : 150;
          for (let t = 0; t < 1800; t += 10) hr.push({ ts: mid + 18 * 3600 + t, bpm });
          exs.push({ id: `run-${i}`, day: d, startTs: mid + 18 * 3600, endTs: mid + 18 * 3600 + 1800, type: "RUNNING", name: null, calories: null, distanceM: null });
        } else {
          for (let t = 0; t < 3600; t += 10) hr.push({ ts: mid + 10 * 3600 + t, bpm: 150 });
          exs.push({ id: `str-${i}`, day: d, startTs: mid + 10 * 3600, endTs: mid + 10 * 3600 + 3600, type: "STRENGTH_TRAINING", name: null, calories: null, distanceM: null });
          if (duplicate) exs.push({ id: `str-${i}-copy`, day: d, startTs: mid + 10 * 3600, endTs: mid + 10 * 3600 + 3600, type: "WEIGHTLIFTING", name: null, calories: null, distanceM: null });
        }
        await s.putHr(hr);
        metrics.push({ ...emptyMetrics(d), rhrBpm: 55, hrvMs: 60 });
      }
      await s.upsertMetrics(metrics);
      await s.upsertExercises(exs);
      const last = addDays(firstDay, days - 1);
      await runPipeline(s, UTC_PROFILE, { today: last });
      return (await s.getScores(last))!;
    };
    const once = await build(false);
    const twice = await build(true);
    expect(twice.strain!.trimp).toBe(once.strain!.trimp);
    expect(twice.training_load).toEqual(once.training_load);
    expect(twice.training!.recoveryTime).toEqual(once.training!.recoveryTime);
  });

  it("cascades a dirty sitting-pulse change across the next 14 days, falls back under 30 still minutes, and clears stale strain series", async () => {
    const s = new MemoryStore();
    const first = "2026-10-01";
    const day = (k: number) => addDays(first, k);
    const metrics = [];
    // Day 0: only 20 still waking minutes (< 30 -> sittingHr null, uses wakingFloorDefault fallback).
    // Day 1: 60 still waking minutes at 72 bpm (the sole sittingHr in the window for Days 2..15).
    // Days 2..16: 20 still waking minutes (< 30 -> excluded from sittingHrs) + 30 moving minutes at 110 bpm.
    // Day 17: no HR or steps, pre-seeded with a stale "strain" series that rescoring must delete.
    for (let k = 0; k <= 17; k++) {
      const d = day(k);
      const mid = localMidnight(d, "UTC");
      metrics.push({ ...emptyMetrics(d), rhrBpm: 55 });
      if (k === 0) {
        await s.putHr(Array.from({ length: 20 }, (_, m) => ({ ts: mid + (8 * 60 + m) * 60, bpm: 72 })));
      } else if (k === 1) {
        await s.putHr(Array.from({ length: 60 }, (_, m) => ({ ts: mid + (8 * 60 + m) * 60, bpm: 72 })));
      } else if (k <= 16) {
        await s.putHr([
          ...Array.from({ length: 20 }, (_, m) => ({ ts: mid + (8 * 60 + m) * 60, bpm: 72 })),
          ...Array.from({ length: 30 }, (_, m) => ({ ts: mid + (12 * 60 + m) * 60, bpm: 110 })),
        ]);
        await s.putSteps(Array.from({ length: 30 }, (_, m) => ({ ts: mid + (12 * 60 + m) * 60, v: 100 })));
      }
    }
    await s.upsertMetrics(metrics);
    await s.putSeries(day(17), "strain", [1, 2]);
    await runPipeline(s, UTC_PROFILE, { today: day(17) });

    // Day 0 had < 30 still minutes: sittingHr is null and line uses wakingFloorDefault (55 + 0.15 * 128 = 74.2 -> 99).
    const r0 = (await s.getScores(day(0)))!.strain!;
    expect(r0.sittingHr).toBeNull();
    expect(r0.engine!.strain!.line).toBe(99);
    // Days 2..15 read Day 1's 72 bpm -> line 97; Day 16 is 15 days after Day 1 -> fallback 99.
    for (let k = 2; k <= 15; k++) expect((await s.getScores(day(k)))!.strain!.engine!.strain!.line, day(k)).toBe(97);
    expect((await s.getScores(day(16)))!.strain!.engine!.strain!.line).toBe(99);
    // Day 17 has no HR or steps: its stale "strain" series was deleted.
    expect((await s.getScores(day(17)))!.strain!.engine!.strain).toBeNull();
    expect(await s.getSeries(day(17), "strain")).toBeNull();

    // Dirtying Day 1 with a new 90 bpm sitting pulse cascades via Stage 1's multi-pass loop to Days 2..15 only.
    const m1 = localMidnight(day(1), "UTC");
    await s.putHr(Array.from({ length: 60 }, (_, m) => ({ ts: m1 + (8 * 60 + m) * 60, bpm: 90 })));
    await s.markIntradayDirty([day(1)]);
    await runPipeline(s, UTC_PROFILE, { today: day(17) });
    expect(lastRun.stage1Days).toContain(day(1));
    expect(lastRun.stage1Days).not.toContain(day(0));
    expect(lastRun.stage1Days).not.toContain(day(16));
    for (let k = 2; k <= 15; k++) {
      expect(lastRun.stage1Days).toContain(day(k));
      expect((await s.getScores(day(k)))!.strain!.engine!.strain!.line, day(k)).toBe(115);
    }
    expect((await s.getScores(day(0)))!.strain!.engine!.strain!.line).toBe(99);
    expect((await s.getScores(day(16)))!.strain!.engine!.strain!.line).toBe(99);
  });
});

// engineJournalImpact: which answers meet which mornings, and what each score needs. The rule that judges them has its own
// tests in src/core/engine/compare.test.ts.
import { describe, expect, it } from "vitest";
import { type JournalDay, mulberry32, type OutcomeDay } from "@/core/algorithms/journalImpact";
import { addDays } from "@/lib/time";
import { engineJournalImpact } from "./engine";

const AS_OF = "2026-10-01";
/** The day `n` days before AS_OF. */
const ago = (n: number) => addDays(AS_OF, -n);
/** 1 … 90: the days of check-ins that count. */
const WINDOW = Array.from({ length: 90 }, (_, i) => i + 1);
const morning = (n: number, recovery: number | null, rest: Partial<OutcomeDay> = {}): OutcomeDay => ({ day: ago(n), recovery, hrvZ: null, sleepPerf: null, ...rest });

describe("engineJournalImpact", () => {
  it("meets each answer with the next morning's scores, over the 90 days before", () => {
    // Yes every other day, 20 points lower the morning after. Day 0 and day 91 are answered too, with a 999 the morning after.
    const yes = (n: number) => n % 2 === 0;
    const entries: JournalDay[] = [0, ...WINDOW, 91].map((n) => ({ day: ago(n), tags: { alcohol: yes(n) } }));
    const outcomes = [morning(-1, 999), ...WINDOW.map((n) => morning(n - 1, yes(n) ? 50 : 70)), morning(90, 999)];
    const [alcohol, ...rest] = engineJournalImpact(entries, outcomes, AS_OF);
    expect(rest).toEqual([]);
    expect(alcohol).toMatchObject({ tag: "alcohol", status: "ok", nYes: 45, nNo: 45 });
    expect(alcohol.effects.recovery).toEqual({ nYes: 45, nNo: 45, delta: -20, ciLow: -20, ciHigh: -20, label: "negative" });
  });

  it("judges each score on its own mornings: one with four is short of data, the others still count", () => {
    const yes = (n: number) => n <= 20;
    const entries: JournalDay[] = WINDOW.slice(0, 40).map((n) => ({ day: ago(n), tags: { sauna: yes(n) ? 1 : 0 } }));
    // Sleep Performance the morning after only four of the twenty yes days.
    const outcomes = WINDOW.slice(0, 40).map((n) => morning(n - 1, (yes(n) ? 80 : 60) + (n % 3), { sleepPerf: n > 4 && yes(n) ? null : 75 }));
    const [sauna] = engineJournalImpact(entries, outcomes, AS_OF);
    expect(sauna).toMatchObject({ status: "ok", nYes: 20, nNo: 20 });
    expect(sauna.effects.sleepPerf).toEqual({ nYes: 4, nNo: 20, delta: null, ciLow: null, ciHigh: null, label: "not_enough_data" });
    expect(sauna.effects.hrvZ).toMatchObject({ nYes: 0, nNo: 0, label: "not_enough_data" });
    expect(sauna.effects.recovery).toMatchObject({ nYes: 20, nNo: 20, delta: 20, label: "positive" });
  });

  it("asks more of a habit compared beside twelve others: the same difference, a wider interval", () => {
    const rand = mulberry32(11);
    const others = Array.from({ length: 12 }, (_, k) => [`other_${k}`, WINDOW.map(() => rand() < 0.4)] as const);
    const alcohol = WINDOW.map(() => rand() < 0.4);
    const outcomes = WINDOW.map((n, i) => morning(n - 1, 40 + 40 * rand() - (alcohol[i] ? 10 : 0)));
    const recovery = (habits: (readonly [string, boolean[]])[]) => {
      const entries = WINDOW.map((n, i) => ({ day: ago(n), tags: Object.fromEntries(habits.map(([tag, days]) => [tag, days[i]])) }));
      return engineJournalImpact(entries, outcomes, AS_OF).find((t) => t.tag === "alcohol")!.effects.recovery;
    };
    const [alone, beside] = [recovery([["alcohol", alcohol]]), recovery([["alcohol", alcohol], ...others])];
    expect(beside.delta).toBe(alone.delta);
    expect(beside.ciLow!).toBeLessThan(alone.ciLow!);
    expect(beside.ciHigh!).toBeGreaterThan(alone.ciHigh!);
  });
});

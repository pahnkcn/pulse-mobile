import { describe, expect, it } from "vitest";
import { addDays } from "./url";
import { setLocale } from "./locale";
import { bandCounts, changeNoise, monthSegments, parseOffset, periodLabel, periodWindow, relativeChange, verdict, weeklyTotals, weekWorth, wholeMonths, windowDays } from "./trend";

const days = (from: string, values: (number | null)[]) => values.map((value, i) => ({ day: addDays(from, i), value }));
const fmt = (v: number) => String(Math.round(v));

describe("periodWindow", () => {
  it("ends on the day and steps back whole periods", () => {
    expect(periodWindow("2026-04-15", "w")).toEqual({ from: "2026-04-09", to: "2026-04-15" });
    expect(periodWindow("2026-04-15", "m")).toEqual({ from: "2026-03-17", to: "2026-04-15" });
    expect(periodWindow("2026-04-15", "w", 1)).toEqual({ from: "2026-04-02", to: "2026-04-08" });
    expect(periodWindow("2026-04-15", "m", 0, "weekly")).toEqual({ from: "2026-03-19", to: "2026-04-15" });
    expect(windowDays("6m")).toBe(182);
  });
});

describe("periodLabel", () => {
  it("prints the reference app's range", () => {
    expect(periodLabel("2026-03-17", "2026-04-15")).toBe("Mar 17 - Apr 15, 26");
    expect(periodLabel("2025-10-16", "2026-04-15")).toBe("Oct 16, 25 - Apr 15, 26");
  });
  it("prints Buddhist years in Thai", () => {
    setLocale("th-TH");
    expect(periodLabel("2025-10-16", "2026-04-15")).toBe("16 ต.ค. 68 - 15 เม.ย. 69");
    setLocale("en-US");
  });
});

describe("parseOffset", () => {
  it("accepts small whole numbers only", () => {
    expect(parseOffset("3")).toBe(3);
    for (const raw of [undefined, "", "-1", "1.5", "x", "5000"]) expect(parseOffset(raw)).toBe(0);
  });
});

describe("relativeChange", () => {
  it("rounds to whole percent against the prior", () => {
    expect(relativeChange(85, 80)).toBe(6);
    expect(relativeChange(4, 1)).toBe(300);
    expect(relativeChange(46, 47)).toBe(-2);
    expect(relativeChange(0, 0)).toBe(0);
    expect(relativeChange(3, 0)).toBeNull();
    expect(relativeChange(null, 3)).toBeNull();
  });
});

describe("weeklyTotals", () => {
  it("sums 7-day weeks ending on the last day", () => {
    const w = weeklyTotals(days("2026-04-01", [1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, null, 5]));
    expect(w.map((x) => x.value)).toEqual([1, 8, 15]);
    expect(w.at(-1)).toMatchObject({ from: "2026-04-09", to: "2026-04-15" });
  });
});

describe("monthSegments", () => {
  it("averages each month and compares it with the month before", () => {
    const pts = [...days("2026-02-27", [10, 10]), ...days("2026-03-01", [12, null, 12])];
    expect(monthSegments(pts)).toEqual([
      { month: "2026-02", from: "2026-02-27", to: "2026-02-28", value: 10, change: null, real: false },
      { month: "2026-03", from: "2026-03-01", to: "2026-03-03", value: 12, change: 20, real: false },
    ]);
  });
  it("turns weekly metrics into a weekly total per month", () => {
    expect(monthSegments(days("2026-03-01", [10, 0, 0, 0, 0, 0, 0]), "weekly")[0].value).toBe(10);
  });
  it("leaves out the days the band was off, as weekWorth does", () => {
    expect(monthSegments(days("2026-03-01", [40, null, 40, 40, null, 40, 40]), "weekly")[0].value).toBe(280);
    expect(weekWorth([40, null, 40, 40, null, 40, 40])).toBe(280);
    expect(weekWorth([null, null])).toBeNull();
  });
  it("calls a change real only past the days' own ups and downs", () => {
    const month = (from: string, base: number) => days(from, Array.from({ length: 28 }, (_, i) => base + (i % 2 ? 2 : -2)));
    const real = (march: number) => monthSegments([...month("2026-02-01", 50), ...month("2026-03-01", march)]).map((s) => s.real);
    expect(real(50.5)).toEqual([false, false]);
    expect(real(56)).toEqual([false, true]);
  });
  it("gives the first whole month no change, real or not", () => {
    const pts = [...days("2026-01-20", Array(12).fill(40)), ...days("2026-02-01", Array(28).fill(60)), ...days("2026-03-01", Array(31).fill(60))];
    expect(monthSegments(pts).map((s) => s.real)).toEqual([false, true, false]);
    expect(wholeMonths(monthSegments(pts)).map(({ change, real }) => ({ change, real }))).toEqual([{ change: null, real: false }, { change: 0, real: false }]);
  });
});

describe("changeNoise", () => {
  // Mulberry32 through Box–Muller: the same days every run. `alike` is how much a day takes after the one before.
  const noisy = (seed: number, n: number, alike = 0) => {
    let s = seed;
    const u = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out: number[] = [];
    let x = 0;
    for (let i = 0; i < n; i++) {
      x = alike * x + Math.sqrt(1 - alike ** 2) * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
      out.push(50 + 5 * x);
    }
    return out;
  };
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  /** The share of steady people whose last `n` days read as a change from the `n` before. */
  const falseAlarms = (n: number, alike: number, shift = 0) => {
    let hits = 0;
    for (let p = 0; p < 1000; p++) {
      const xs = noisy(p, 90, alike).map((v, i) => (i >= 90 - n ? v + shift : v));
      if (Math.abs(avg(xs.slice(-n)) - avg(xs.slice(-2 * n, -n))) > changeNoise(xs, n)!) hits++;
    }
    return hits / 1000;
  };
  it("lets about one steady week in ten through, also when days take after each other", () => {
    for (const alike of [0, 0.3, 0.6]) {
      expect(falseAlarms(7, alike), `week ${alike}`).toBeLessThan(0.13);
      expect(falseAlarms(30, alike), `month ${alike}`).toBeLessThan(0.13);
    }
  });
  it("sees a real change of one SD over a month", () => {
    expect(falseAlarms(30, 0.3, 5)).toBeGreaterThan(0.75);
  });
  it("sees no change in a value that never moved, whatever its averages round to", () => {
    // VO2 max can stand still for weeks, and the means of 7 and of 28 such days still differ in the last binary digit.
    for (let v = 30; v < 60; v += 0.1) expect(Math.abs(avg(Array(7).fill(v)) - avg(Array(28).fill(v))), `${v}`).toBeLessThanOrEqual(changeNoise(Array(67).fill(v), 7, 28)!);
  });
  it("says nothing with under two weeks of days, and skips gaps", () => {
    expect(changeNoise(noisy(1, 13), 7)).toBeNull();
    expect(changeNoise([...noisy(1, 20), null, null, ...noisy(2, 20)], 7)).toBeGreaterThan(0);
    expect(changeNoise(noisy(1, 30), 7, 0)).toBeNull();
  });
});

describe("bandCounts", () => {
  it("counts each day in its highest band and skips gaps", () => {
    const bands = [
      { key: "optimal", label: "Optimal", min: 80 },
      { key: "sufficient", label: "Sufficient", min: 70 },
      { key: "poor", label: "Poor", min: -Infinity },
    ];
    expect(bandCounts([85, 80, 79, 10, null], bands).map((b) => b.count)).toEqual([2, 1, 1]);
  });
});

describe("verdict", () => {
  const base = { label: "Sleep consistency", range: "w" as const, agg: "daily" as const, fmt };
  it("compares with the prior period", () => {
    expect(verdict({ ...base, now: 85, prior: 80 })).toBe("Your average Sleep consistency this week (85) was above your previous 7-day average of 80.");
    expect(verdict({ ...base, range: "m", now: 46, prior: 47 })).toBe("Your average Sleep consistency this month (46) was below your previous 30-day average of 47.");
    expect(verdict({ ...base, now: 95.2, prior: 95 })).toContain("consistent with");
    expect(verdict({ ...base, now: 95, prior: null })).toBe("Your average Sleep consistency this week was 95.");
    expect(verdict({ ...base, now: null, prior: 3 })).toBe("No Sleep consistency data this week.");
  });
  it("uses the typical range on the week when one is given", () => {
    expect(verdict({ ...base, label: "RHR", now: 60, prior: 59, typical: [58, 62] })).toBe(
      "Your average RHR during this 7-day period was within what your weeks usually average (58 - 62).",
    );
  });
  it("words weekly totals", () => {
    expect(verdict({ ...base, label: "time in HR zones 1-3", agg: "weekly", range: "w", now: 129, prior: 327 })).toBe(
      "During this 7-day period, your total time in HR zones 1-3 (129) was below your previous 7-day total of 327.",
    );
    expect(verdict({ ...base, label: "time in HR zones 1-3", agg: "weekly", range: "m", now: 142, prior: 150 })).toBe(
      "Your average weekly time in HR zones 1-3 over these four weeks (142) was below your previous four-week average of 150.",
    );
  });
});

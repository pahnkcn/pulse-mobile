// The Activities page's summary: what counts among workouts, sleep and naps.
import { describe, expect, it } from "vitest";
import { workoutSummary } from "./activities";
import type { TimelineItem } from "./types";

const at = (time: string) => Date.parse(`2026-10-01T${time}:00Z`);
const workout = (id: string, from: string, to: string, strain: number | null): TimelineItem => ({
  kind: "activity", id, day: "2026-10-01", name: "Running", activityKind: "run", start: at(from), end: at(to), distanceKm: null, paceS: null,
  strain: strain === null ? { value: null, reason: "band_not_worn", provisional: false } : { value: strain, reason: null, provisional: false },
});
const night: TimelineItem = { kind: "sleep", id: "night", day: "2026-10-01", minutes: 420, start: at("00:00"), end: at("07:00") };

describe("workoutSummary", () => {
  it("counts workouts and their time, and averages the Strain they have", () => {
    expect(workoutSummary([night, workout("a", "08:00", "08:40", 30), workout("b", "18:00", "18:20", null)])).toEqual({ count: 2, minutes: 60, strain: 30 });
  });
  it("counts the time under two recordings of one workout once", () => {
    expect(workoutSummary([workout("a", "08:00", "08:40", 30), workout("b", "08:10", "08:40", 20)]).minutes).toBe(40);
  });
  it("is empty on a list of nights", () => {
    expect(workoutSummary([night])).toEqual({ count: 0, minutes: 0, strain: null });
  });
});

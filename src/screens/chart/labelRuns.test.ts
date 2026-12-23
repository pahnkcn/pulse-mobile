import { describe, expect, it } from "vitest";
import { labelRuns } from "./labelRuns";

describe("labelRuns", () => {
  it("puts the Thai parts of a label at the odd entries", () => {
    expect(labelRuns("จ. 28 ก.ย.")).toEqual(["", "จ.", " 28 ", "ก.ย.", ""]);
    expect(labelRuns("+4 bpm เทียบกับ ค่าเฉลี่ย")).toEqual(["+4 bpm ", "เทียบกับ ค่าเฉลี่ย", ""]);
    expect(labelRuns("Recovery ของวัน")).toEqual(["Recovery ", "ของวัน", ""]);
  });
  it("leaves a label without Thai whole", () => {
    expect(labelRuns("Mon, Sep 28")).toEqual(["Mon, Sep 28"]);
    expect(labelRuns("")).toEqual([""]);
  });
});

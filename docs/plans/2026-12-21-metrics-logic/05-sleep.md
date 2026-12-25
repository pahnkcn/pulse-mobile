# Phase 05: Sleep Performance, Sleep Need และเป้าหมายการนอน

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-24 ใน [pahnkcn/pulse-mobile#13](https://github.com/pahnkcn/pulse-mobile/pull/13) (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง Sleep Performance เป็น 30% ของ Recovery และเป็นตัวเลขหลักของหน้า Sleep |
| ต้องทำ phase ไหนก่อน | ไม่มีในเชิงสูตร แต่ hash ในไฟล์นี้คิดต่อจาก 04 |
| SCORING_VERSION | เพิ่มหนึ่ง (41 → 42 ถ้าลงต่อจาก 04) |
| ADR | ต้องเพิ่ม `docs/adr/0004-sleep-performance-on-published-marks.md` |
| ไฟล์หลัก | `src/core/engine/sleep.ts`, `src/pipeline/engine.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

โครงของ Sleep Performance ดีอยู่แล้ว: หกส่วน (เวลานอน 35%, หลับลึก 20%, REM 20%, การลดลงของชีพจร 10%, ประสิทธิภาพ 7.5%, ความต่อเนื่อง 7.5%) และตัดส่วนที่ไม่มีข้อมูลออก แผนนี้คงน้ำหนักไว้ แต่แก้ห้าเรื่อง:

1. หลับลึกและ REM เทียบกับ **เป้าหมาย** ของผู้ใช้ ไม่ใช่ Sleep Need ของคืนนั้น
2. ประสิทธิภาพใช้เส้นตรงระหว่างเกณฑ์ที่ตีพิมพ์ แทนการยกกำลัง 15
3. นับเฉพาะการตื่นที่นานเกิน 5 นาที แทนทุกช่วงที่นาฬิกาบอกว่าตื่น
4. การลดลงของชีพจรใช้เส้นตรงจากเกณฑ์ "ไม่ลด" 10% แทนการยกกำลังสาม
5. ช่วง 6.5–11 ชั่วโมงของ Sleep Need ไม่ทับเป้าหมายที่ผู้ใช้ตั้งเอง

ข้อความในแอปต้องแก้ด้วย เพราะหลายที่บอกว่าเป้าหมายคือ 7.5 ชั่วโมงเสมอ ทั้งที่ใช้เป้าหมายของผู้ใช้จริง

## 2. ปัญหาและหลักฐาน

**2.1 คืนเดียวกันได้คะแนนต่างกันเพราะเมื่อวานออกกำลังกายหนัก** หลับลึกและ REM หารด้วย Need ของคืนนั้น (`sleep.ts:82–91`) เมื่อ Need สูงขึ้นจาก Strain หรือหนี้การนอน สามส่วน (75% ของน้ำหนัก) ถูกหักพร้อมกันจากเหตุเดียว คืนที่นอน 7.5 ชั่วโมงเหมือนกันทุกอย่าง:

| Need คืนนั้น | 7.5 ชม. | 8 | 8.5 | 9 | 9.5 |
|---|---|---|---|---|---|
| วันนี้ | 94.9 | 88.7 | 82.7 | 76.9 | 71.0 |
| แผนนี้ | 96.7 | 90.5 | 85.7 | 81.9 | 78.9 |

ปริมาณหลับลึกและ REM ที่ร่างกายต้องการไม่ได้เพิ่มตาม Need ของคืนนั้น ข้อความในแอปก็เขียนเป้าไว้ที่ "about 15% of your need" ซึ่งเป็นสัดส่วนของการนอนปกติ

**2.2 ประสิทธิภาพยกกำลัง 15** คะแนนส่วนนี้คือ `(ประสิทธิภาพ / 0.97)^15`

| ประสิทธิภาพ | 97% | 95% | 93% | 90% | 85% |
|---|---|---|---|---|---|
| วันนี้ | 1.00 | 0.73 | 0.53 | 0.33 | 0.14 |
| แผนนี้ | 1.00 | 1.00 | 1.00 | 1.00 | 0.75 |

ประสิทธิภาพ 85% ขึ้นไปคือเกณฑ์ที่ผู้เชี่ยวชาญเรียกว่านอนดี แต่วันนี้ได้คะแนนส่วนนี้แค่ 14% และการ์ดในหน้า Sleep เองก็ขึ้นสถานะ Optimal ที่ 85%

**2.3 นับทุกการตื่น แม้แต่ 30 วินาที** `stageSums` นับทุกช่วงที่เป็น awake แล้วใช้ตารางลงโทษกำลังสิบ: 6 ครั้งเหลือ 0.82, 8 ครั้ง 0.39, 10 ครั้ง 0.11, 12 ครั้ง 0.013 นาฬิกา Fitbit รายงานช่วงตื่นสั้นได้ถึง 30 วินาที ([Google](https://support.google.com/googlehealth/answer/14236712)) คืนปกติของข้อมูลจริงจึงมีช่วงตื่นสั้นได้หลายช่วง ตัวอย่างนอน 7.5 ชั่วโมง:

| คืน | วันนี้ | แผนนี้ |
|---|---|---|
| ตื่น 10 ครั้ง ครั้งละ 1 นาที | 88.2 | 96.7 |
| ตื่น 12 ครั้ง ครั้งละ 2 นาที | 85.4 | 96.7 |
| ตื่นครั้งเดียว 10 นาที | 94.9 | 96.7 |
| ตื่น 2 ครั้ง ครั้งละ 20 นาที | 90.7 | 94.8 |
| ตื่น 30, 30 และ 15 นาที | 88.5 | 91.3 |

ตื่น 10 ครั้งครั้งละนาทีเสียคะแนนมากกว่าตื่นจริง 40 นาที

**2.4 การลดลงของชีพจรยกกำลังสาม** คนที่ลด 20% ซึ่งเป็นสองเท่าของเส้น "non-dipping" ที่งานติดตามผลใช้ (10%) ได้ส่วนนี้แค่ 0.36

| ลดลง | 10% | 12% | 15% | 20% | 24% | 28% ขึ้นไป |
|---|---|---|---|---|---|---|
| วันนี้ (ชายอายุ 30–39 เป้า 28%) | 0.05 | 0.08 | 0.15 | 0.36 | 0.63 | 1.00 |
| แผนนี้ | 0 | 0.11 | 0.28 | 0.56 | 0.78 | 1.00 |

**2.5 Need ทับเป้าหมายที่ผู้ใช้ตั้งเอง** `sleepNeeded` บีบผลรวมให้อยู่ใน 6.5–11 ชั่วโมงเสมอ แต่หน้า Settings › Goals รับ 4–12 ชั่วโมง คนที่ตั้ง 5 ชั่วโมงจึงถูกวัดกับ 6.5 ทุกคืน และคนที่ตั้ง 12 ชั่วโมงถูกวัดกับ 11

**2.6 ข้อความผิด** หกที่ในแอปบอกว่าเป้าหมายคือ 7.5 ชั่วโมง (`howItWorks.sleep.s0P0`, `sleepPlanner.s0R0Detail`, `sleepPlanner.s1P0`, `sleepPlanner.s1P1`, `ui.infoCards.sleepIntro` และ `sleepDebt`) ทั้งที่เป้าหมายมาจากโปรไฟล์: ตั้งตามอายุตอนเริ่มใช้ (7–8 ชั่วโมง) หรือตั้งเองหรืออัตโนมัติ

**2.7 โค้ดที่ไม่มีคนใช้** `tonightNeeded` คำนวณเวลาที่เสียจากประสิทธิภาพและเวลาก่อนหลับ (`effS`, `latS`, `inBedS`) แต่ไม่มีใครอ่าน ตัววางแผนเข้านอนของ halo คิดสองอย่างนี้เองอยู่แล้ว ใน Fold มี `effs` กับ `lats` ที่เก็บไว้เพื่อมันอย่างเดียว

**2.8 ที่ดูแล้วไม่ต้องแก้**

- Sleep Debt เป็นผลรวมถ่วงน้ำหนัก 7 คืน น้ำหนักคืนล่าสุดเต็ม 1 และวันก่อนหน้าลดลงวันละประมาณหนึ่งในสี่ นอนขาดคืนละ 1 ชั่วโมงเจ็ดคืนจึงแสดง 3 ชั่วโมง 23 นาที ไม่ใช่ 7 ชั่วโมง เอกสารอธิบายไว้แล้ว ผลที่ใช้คำนวณ (ครึ่งหนึ่งของหนี้ ไม่เกิน 1 ชั่วโมง) สมเหตุสมผล
- Strain ที่เพิ่ม Need: 1, 3, 8, 23, 50, 77 นาทีที่ Strain 0, 20, 40, 60, 80, 100% ตามเจตนาใน `docs/engine.md` fix 19

## 3. ความรู้ที่ต้องใช้

**ตัวชี้วัดคุณภาพการนอนที่ผู้เชี่ยวชาญเห็นตรงกัน** คณะผู้เชี่ยวชาญของ National Sleep Foundation ([Ohayon และคณะ 2017](https://pubmed.ncbi.nlm.nih.gov/28346153/)) เห็นตรงกันเรื่องเวลาก่อนหลับ จำนวนการตื่นที่ **นานเกิน 5 นาที** เวลาตื่นระหว่างคืน และประสิทธิภาพ ส่วนสัดส่วนระยะการนอนมีความเห็นตรงกันน้อยหรือไม่มีเลย บทสรุปของสื่อ ([EurekAlert](https://www.eurekalert.org/news-releases/532436)) เขียนว่านอนดีคือ หลับอย่างน้อย 85% ของเวลาบนเตียง ตื่นไม่เกิน 1 ครั้ง และตื่นรวมไม่เกิน 20 นาทีหลังหลับ

ผลต่อแผน: ประสิทธิภาพเต็มที่ 90% และ 0 ที่ 70% โดยเส้น 85% ได้ 0.75 การตื่นหนึ่งครั้งไม่ถูกหัก ครั้งต่อไปหักครั้งละหนึ่งในสี่

**ชีพจรลดลงตอนนอน** Ben-Dov และคณะ ([2007](https://pubmed.ncbi.nlm.nih.gov/17954807/)) นิยาม non-dipping เป็น (ตื่น − หลับ) / ตื่น < 0.1 และพบอัตราเสี่ยงเสียชีวิต 2.67 เท่า (1.31–5.47) เมื่อเทียบกลุ่มที่ลดน้อยที่สุดหนึ่งในสิบกับกลุ่มที่ลดมากที่สุด เส้น 10% เป็นเกณฑ์ตามธรรมเนียม ไม่ใช่จุดตัดที่พิสูจน์แล้ว

**ค่าปกติของระยะการนอน** ผู้ใหญ่อายุน้อย N3 13–23% และ REM 20–25% ของเวลาหลับ ([Merck Manual](https://merckmanuals.com/professional/multimedia/table/typical-sleep-pattern-in-young-adults)) ประสิทธิภาพลดลงราว 2.1 จุดต่อสิบปี และเวลาตื่นระหว่างคืนเพิ่มราว 9.7 นาทีต่อสิบปี ([Boulos และคณะ 2019](https://www.pubmed.gov/31006560/)) เป้าหลับลึกตามอายุใน `sleepTargets` สอดคล้องกับข้อมูลนี้ จึงไม่แก้

**เป้าหมายกับ Need** เป้าหมาย (`goalS`) คือชั่วโมงที่ผู้ใช้ต้องการทุกคืน Need คือเป้าหมายบวกผลของ Strain และหนี้ของคืนนั้น (`needS`)

## 4. โค้ดที่จะแก้

### 4.1 นับการตื่น: `src/core/engine/sleep.ts`

ก่อน: `s.interruptions++` ทุกช่วง awake ระหว่างคืน แล้ว `continuityFactor(n)` กับตาราง

หลัง:

```ts
export type StageSums = { total: number; asleep: number; awake: number; deep: number; rem: number; awakenings: number };

/** A stretch awake long enough to be noticed (National Sleep Foundation's indicator: awakenings of more than 5 minutes, Ohayon 2017). */
export const AWAKENING_S = 5 * 60;

/** Seconds per stage over the trimmed segments; awake segments that touch are one stretch, and only a long one is an awakening. */
export function stageSums(segs: readonly SleepSeg[]): StageSums {
  const s: StageSums = { total: 0, asleep: 0, awake: 0, deep: 0, rem: 0, awakenings: 0 };
  let stretch = 0;
  for (const g of trimAwakeEdges(segs)) {
    const d = g.endTs - g.startTs;
    s.total += d;
    if (g.stage === "awake") {
      s.awake += d;
      stretch += d;
      continue;
    }
    if (stretch > AWAKENING_S) s.awakenings++;
    stretch = 0;
    s.asleep += d;
    if (g.stage === "deep") s.deep += d;
    else if (g.stage === "rem") s.rem += d;
  }
  return s;
}
```

### 4.2 สูตรคะแนน

ก่อน (`sleep.ts:60–108`):

```ts
const EXP = [3, 2, 2, 3, 15, 10];
const inputs = [ratio(s.asleep), a.staged ? ratio(s.deep) : null, …, a.hrDip, 1 - s.awake / s.total, continuityFactor(s.interruptions)];
const targets = [1, t.deep, 0.2, t.hrDip, 0.97, 1];
const ofTarget = Math.pow(x / targets[i], EXP[i]);
const value = Math.min(1, ofTarget);
```

หลัง:

```ts
const WEIGHT: Record<SleepComponent, number> = { asleep: 0.35, deep: 0.2, rem: 0.2, hrDip: 0.1, efficiency: 0.075, continuity: 0.075 };

/** Efficiency's marks: none at 70 %, full from 90 % (85 % and up is the usual line for good sleep, Ohayon 2017). */
export const EFFICIENCY = { zero: 0.7, full: 0.9 } as const;
/** A dip under 10 % is the usual "non-dipping" line (Ben-Dov 2007): no marks; full marks at the age's target. */
export const NON_DIP = 0.1;
/** One awakening is ordinary; each further one costs a quarter, so four or more read poor. */
export const continuity = (awakenings: number): number => clamp(1 - 0.25 * (awakenings - 1), 0, 1);

const linear = (x: number, zero: number, full: number) => clamp((x - zero) / (full - zero), 0, 1);
const power = (x: number, target: number, exp: number) => Math.min(1, (x / target) ** exp);

/** A component's raw input and the 0–1 value the score uses. */
export type ComponentResult = { input: number; value: number };

/**
 * The Sleep Score, 0–100: six components, 0 to 1 each, weighted (reference study, sleep.md § Kernel); missing ones (no
 * stages: deep and REM; no heart-rate dip) are dropped and the weights renormalized. Time asleep is judged against the
 * night's need; deep and REM against the person's goal, so a hard day or a debt, which raise the need, don't mark the same
 * night down three times. Heart-rate dip, efficiency and awakenings follow straight lines between published marks
 * (docs/adr/0004). Null with no sleep.
 */
export function sleepScore(a: {
  sums: StageSums;
  staged: boolean;
  needS: number;
  /** The person's sleep goal, seconds (SleepNeed.goalS). */
  goalS: number;
  /** 1 − sleeping HR / inactive-HR baseline, at least 0; null without either. */
  hrDip: number | null;
  age: number | null;
  sex: Sex | null;
}): { score: number | null; components: Record<SleepComponent, ComponentResult | null> } {
  const { sums: s, needS, goalS } = a;
  const t = sleepTargets(a.age, a.sex);
  const efficiency = s.total === 0 ? 1 : 1 - s.awake / s.total;
  const components: Record<SleepComponent, ComponentResult | null> = {
    asleep: { input: s.asleep / needS, value: power(s.asleep / needS, 1, 3) },
    deep: a.staged ? { input: s.deep / goalS, value: power(s.deep / goalS, t.deep, 2) } : null,
    rem: a.staged ? { input: s.rem / goalS, value: power(s.rem / goalS, t.rem, 2) } : null,
    hrDip: a.hrDip == null ? null : { input: a.hrDip, value: linear(a.hrDip, NON_DIP, t.hrDip) },
    efficiency: { input: efficiency, value: linear(efficiency, EFFICIENCY.zero, EFFICIENCY.full) },
    continuity: { input: s.awakenings, value: continuity(s.awakenings) },
  };
  let num = 0;
  let den = 0;
  for (const k of SLEEP_COMPONENTS) {
    const c = components[k];
    if (!c) continue;
    num += WEIGHT[k] * c.value;
    den += WEIGHT[k];
  }
  return { score: s.asleep === 0 ? null : (100 * num) / den, components };
}
```

`ComponentResult.ofTarget` ถูกตัดออก เพราะไม่มีใครอ่าน

### 4.3 Need

```ts
/** The night's need. `dayStrain`: the day before the night, a percent; `bankMin`: the bank before it. */
export function sleepNeeded(goalHours: number, dayStrain: number | null, bankMin: number): SleepNeed {
  const goalS = goalHours * 3600;
  const strainS = strainNeedS(dayStrain);
  const debtS = debtNeedS(bankMin);
  // The range bounds what strain and debt add; it never overrides a goal the person set outside it (Settings takes 4–12 h).
  const lo = Math.min(SLEEP_NEED.rangeH[0], goalHours) * 3600;
  const hi = Math.max(SLEEP_NEED.rangeH[1], goalHours) * 3600;
  const needS = clamp(goalS + strainS + debtS, lo, hi);
  return { goalS, strainS, debtS, needS };
}
```

แล้วลบ `tonightNeeded`

### 4.4 `src/pipeline/engine.ts`

```ts
// scoreEngineSleep
? sleepScore({ sums, staged, needS: need.needS, goalS: need.goalS, hrDip: …, age: d.age.whole, sex: opts.profile.sex })

// before: engineTonight(f, s, strainToday) → tonightNeeded(need, e.effs, e.lats)
/** Tonight's need: the goal, today's strain and half the bank. The planner adds the usual time awake when it sets bedtimes. */
export const engineTonight = (s: EngineSleep, strainToday: number | null): SleepNeed => sleepNeeded(s.need.goalS / 3600, strainToday, s.bankMin);
```

ลบ `effs` กับ `lats` จาก `newEngineFold` และจาก `foldEngineDay` และแก้คอมเมนต์ของ `SleepRow.components` ใน `types.ts:301–305` ว่า deep และ REM เป็นสัดส่วนของเป้าหมาย และ `continuity` เป็นจำนวนครั้งที่ตื่นนานเกิน 5 นาที (ไม่มีหน้าจอไหนอ่านค่านี้)

## 5. ขั้นตอนทำ

1. แก้ `sleep.test.ts` ตามหัวข้อ 6 ให้ไม่ผ่านก่อน
2. แก้ `sleep.ts` และ `engine.ts` ตามหัวข้อ 4
3. ทำตามภาคผนวก B คอลัมน์ที่ควรขยับ: `sleep`, `recovery`, `strain_target`, `training`, `scoring_version`, `reports` (`training_load` ไม่ควรขยับจากค่าของ phase 04 บนข้อมูลตัวอย่าง)
4. เขียน ADR และแก้ข้อความตามหัวข้อ 7

## 6. เทสต์

แทนส่วนนี้ของ `src/core/engine/sleep.test.ts`:

```ts
describe("stage sums", () => {
  it("drops awake edges; an awakening is a stretch of more than 5 minutes, touching segments counted as one", () => {
    const s = stageSums(night(["awake", 0.25], ["light", 2], ["awake", 0.1], ["deep", 1], ["awake", 3 / 60], ["awake", 3 / 60], ["light", 0.5], ["awake", 2 / 60], ["rem", 1], ["awake", 0.5]));
    expect(s.asleep / H).toBeCloseTo(4.5);
    expect(s.awake / 60).toBeCloseTo(14); // 6 + (3 + 3) + 2 minutes, the edges left out
    expect(s.awakenings).toBe(2);
    expect(stageSums(night(["awake", 1]))).toMatchObject({ total: 0, asleep: 0 });
  });
  it("continuity: one awakening is free, each further one costs a quarter", () => {
    expect([0, 1, 2, 3, 5, 9].map(continuity)).toEqual([1, 1, 0.75, 0.5, 0, 0]);
  });
  // "targets by age and sex" stays as it is
});

describe("Sleep Score", () => {
  const who = { age: 25, sex: "male" } as const;
  it("a night at every target scores 100", () => {
    const sums = stageSums(night(["light", 5.2], ["deep", 1.2], ["rem", 1.6]));
    expect(sleepScore({ sums, staged: true, needS: 8 * H, goalS: 8 * H, hrDip: 0.3, ...who }).score).toBe(100);
  });
  it("golden: 6 h against an 8 h need and a 7.5 h goal, three awakenings, no heart-rate dip (dropped and renormalized)", () => {
    const sums = stageSums(night(["light", 1.9], ["awake", 1 / 6], ["deep", 0.9], ["awake", 1 / 6], ["light", 2], ["awake", 1 / 6], ["rem", 1.2]));
    const r = sleepScore({ sums, staged: true, needS: 8 * H, goalS: 7.5 * H, hrDip: null, ...who });
    // 0.35·0.75³ + 0.2·(0.12/0.15)² + 0.2·(0.16/0.2)² + 0.075·1 (efficiency 6/6.5) + 0.075·0.5, over 0.9
    expect(r.score).toBeCloseTo(57.3507, 3);
    expect(r.components.hrDip).toBeNull();
    expect(r.components.continuity).toEqual({ input: 3, value: 0.5 });
  });
  it("a hard day raises what is asked of time asleep, not of deep and REM", () => {
    const sums = stageSums(night(["light", 4.8], ["deep", 1.1], ["rem", 1.6]));
    const at = (needH: number) => sleepScore({ sums, staged: true, needS: needH * H, goalS: 7.5 * H, hrDip: 0.3, ...who });
    expect(at(9).components.deep).toEqual(at(7.5).components.deep);
    expect(at(9).components.rem).toEqual(at(7.5).components.rem);
    expect(at(9).score!).toBeLessThan(at(7.5).score!);
  });
  it("short wakes cost almost nothing: ten of one minute score as a night without them", () => {
    const parts: [SleepSeg["stage"], number][] = [["deep", 1.2], ["rem", 1.6]];
    for (let i = 0; i < 10; i++) parts.push(["awake", 1 / 60], ["light", 0.5]);
    const sums = stageSums(night(...parts));
    expect(sums.awakenings).toBe(0);
    expect(sleepScore({ sums, staged: true, needS: 7.5 * H, goalS: 7.5 * H, hrDip: 0.3, ...who }).score).toBe(100);
  });
  it("no stages drops deep and REM; no sleep gives no score", () => {
    const sums = stageSums(night(["unspecified", 8]));
    const r = sleepScore({ sums, staged: false, needS: 8 * H, goalS: 8 * H, hrDip: null, ...who });
    expect(r.components.deep).toBeNull();
    expect(r.score).toBe(100);
    expect(sleepScore({ sums: stageSums([]), staged: false, needS: 8 * H, goalS: 8 * H, hrDip: null, ...who }).score).toBeNull();
  });
  it("more sleep never lowers the score", () => {
    const at = (h: number) => sleepScore({ sums: stageSums(night(["light", h])), staged: false, needS: 8 * H, goalS: 8 * H, hrDip: 0.2, age: 40, sex: "female" }).score!;
    for (let h = 4; h < 10; h += 0.5) expect(at(h + 0.5)).toBeGreaterThanOrEqual(at(h));
  });
  // "heart-rate dip" stays as it is
});

// describe("Sleep Needed"): the last assertion changes, and tonightNeeded's test goes
  it("a hard day asks for about 50 more minutes, and the need stays in 6.5–11 h", () => {
    const easy = sleepNeeded(7.5, 20, 0);
    const hard = sleepNeeded(7.5, 80, 0);
    expect((hard.strainS - easy.strainS) / 60).toBeCloseTo(46.97, 1);
    expect(hard.needS).toBeCloseTo(27000 + hard.strainS + hard.debtS);
    expect(sleepNeeded(7.5, 100, -500).needS / 3600).toBeCloseTo(9.79, 2);
    expect(sleepNeeded(10, 100, -500).needS).toBe(11 * 3600);
  });
  it("never overrides a goal set outside 6.5–11 h", () => {
    expect(sleepNeeded(5, null, 0).needS).toBe(5 * 3600);
    expect(sleepNeeded(12, null, 0).needS).toBe(12 * 3600);
  });
});
```

ผลตอนลองในสำเนา repo: typecheck ผ่าน เทสต์ฝั่ง pipeline, core, queries, coach, screens, live และ health เหลือไม่ผ่านแค่ golden fingerprint

hash ใหม่เมื่อทำต่อจาก phase 04: `sleep` `9349a58088d3ef87`, `recovery` `00a81d29f50c814f`, `strain_target` `166aa527f7ad6677`, `training` `87d95ce9b5f921f7`, `scoring_version` `3aeee0025401667e`, `reports` `a5cef867f88a204c`

ผลบนข้อมูลตัวอย่าง 178 คืน (ข้อมูลตัวอย่างมีการตื่นสั้นน้อยกว่าของจริง):

| ค่า | ก่อน | หลัง |
|---|---|---|
| เฉลี่ย ± SD | 86.6 ± 11.3 | 88.1 ± 10.3 |
| ≥ 85 / 70–85 / < 70 | 65 / 26 / 9% | 69 / 25 / 6% |
| ต่างจากเดิมต่อคืน | | −2.1 ถึง +6.6 เฉลี่ย +1.5 |

12 คืนเปลี่ยนแถบสี จำลองคืนแบบข้อมูลนาฬิกาจริง (ช่วงตื่นสั้น 6–13 ครั้ง เฉลี่ย 3 นาที นอน 7.3 ± 0.9 ชม.): เฉลี่ย 72.6 → 81.7 และคืนที่ได้ ≥ 85 เพิ่มจาก 16% เป็น 47%

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

ADR ใหม่ `docs/adr/0004-sleep-performance-on-published-marks.md`:

```markdown
# Sleep Performance uses published marks for awakenings, efficiency and the heart-rate dip

The reference study scores efficiency by the fifteenth power of its share of 97 %, counts every stretch the watch calls
awake, however short, and judges deep and REM sleep against the night's need. A 90 % efficient night then keeps a third
of its efficiency marks, ten one-minute stirrings cost more than forty minutes awake, and a hard day marks the same night
down three times over. We leave the study here: an awakening is a stretch of more than 5 minutes and the first one is
free; efficiency runs from none at 70 % to full at 90 %; the dip from none at 10 % to full at the age's target; deep and
REM are judged against the person's goal. The six parts, their weights and the age targets stay the study's.

## Considered options

- **Keep the study's curves and only skip short awakenings.** Efficiency still falls to a third at 90 %.
- **Judge deep and REM as a share of the night's own sleep.** Sleeping less then raises them; a short night should cost.

## Consequences

- Nights with many short stirrings score clearly higher, so Recovery rises with them (Sleep Performance is 30 % of it).
- The marks at 70, 90 and 10 % come from published consensus and cohort studies; the line between them is our choice.
```

| key | ข้อความอังกฤษที่เสนอ |
|---|---|
| `howItWorks.sleep.s0P0` | Your sleep need is your sleep goal (Settings › Goals), plus up to 1.7 hours for the day’s Strain, plus half your sleep debt (at most an hour). |
| `howItWorks.sleep.s0R1Detail` | Deep sleep as a share of your sleep goal. |
| `howItWorks.sleep.s0R2Detail` | REM sleep as a share of your sleep goal. |
| `howItWorks.sleep.s0R5Detail` | How few times you were awake for more than 5 minutes. |
| `howItWorks.sleep.s1P0` | Each part is scored from 0 to full marks. Time asleep, deep and REM drop off steeply below their target; efficiency, the heart-rate dip and awakenings run in a straight line between their marks. Deep and heart-dip targets depend on your age and sex. |
| `howItWorks.sleep.s1R1Detail` | Full marks at about 15% of your goal, less with age. |
| `howItWorks.sleep.s1R2Detail` | Full marks at 20% of your goal. |
| `howItWorks.sleep.s1R3Detail` | Full marks at a dip of about 30%, less with age; none at 10% or less. |
| `howItWorks.sleep.s1R4Detail` | Full marks from 90%, none at 70%. |
| `howItWorks.sleep.s1R5Detail` | Full marks with one awakening at most; a quarter less for each one after. |
| `howItWorks.sleepPlanner.s0R0Detail` | The hours you aim for each night, set in Settings › Goals. |
| `howItWorks.sleepPlanner.s1P0` | แทน "7.5 hours" ด้วย "your sleep goal" |
| `howItWorks.sleepPlanner.s1P1` | แทน "less 7.5 hours each" ด้วย "less your goal each" |
| `ui.infoCards.sleepIntro` | แทน "Your need is a 7.5-hour goal" ด้วย "Your need is your sleep goal" |
| `ui.infoCards.sleepDebt` | แทน "against 7.5 hours each" ด้วย "against your sleep goal each night" |

`docs/engine.md` ข้อ fix 19: เติมว่าช่วง 6.5–11 ชั่วโมงไม่ทับเป้าหมายที่ตั้งเอง

## 8. เสร็จเมื่อ

- เทสต์ในหัวข้อ 6 ผ่าน และคอลัมน์ที่ขยับตรงกับรายการในขั้นตอนที่ 3
- `grep -rn "continuityFactor\|tonightNeeded\|interruptions" src` ไม่เจออะไร
- `grep -n "7.5" src/i18n/locales/en/howItWorks.json src/i18n/locales/en/ui.json` ไม่เจอเป้าหมายการนอนที่เขียนตายตัว (ค่า 7.5% ของน้ำหนักยังอยู่)

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **เกณฑ์ 70 และ 90%** ถ้าอยากให้การ์ด efficiency กับคะแนนตรงกัน ใช้ 75 ถึง 85% ตามแถบที่หน้า Sleep แสดงอยู่ แต่คะแนนจะเต็มเร็วขึ้น
- **หลับลึกและ REM ยังมีน้ำหนักรวม 40%** ทั้งที่ผู้เชี่ยวชาญเห็นไม่ตรงกันเรื่องสัดส่วนระยะการนอน และนาฬิกาวัดระยะผิดได้มาก ลดน้ำหนักลงเป็นอีกทางเลือก แต่ผู้ใช้จะเห็นคะแนนเปลี่ยนมากกว่าแผนนี้ จึงไม่รวมไว้
- **เป้าหมายอัตโนมัติแกว่ง** `autoSleepGoal` ใช้ค่าเฉลี่ยเวลานอนของ 13 คืนที่ Recovery ดีที่สุดใน 90 คืน จำลองคนที่เวลานอนไม่มีผลต่อ Recovery เลย เป้าหมายที่ได้มี SD 16 นาที (คนส่วนใหญ่ตกอยู่ระหว่าง 6.9–7.5 ชั่วโมง) ข้อเสนอ: แสดงเฉพาะเมื่อ `sufficient` และปัดเป็นช่วง 15 นาที หรือไม่เปลี่ยนถ้าต่างจากเป้าหมายเดิมไม่ถึง 15 นาที
- **เป้าหมายสองชุด** Settings › Goals มีทั้งเป้าหมายการนอนของ engine (`profile.sleepGoal`) และช่อง "Sleep need / คงที่" ของการ์ดเป้าหมายรายวัน (`goals.targets.sleep`) ค่าหลังใช้แค่ติ๊กผ่านรายวัน ควรรวมให้เหลือชุดเดียว โดยให้รายวันใช้ Need เสมอ และค่าสำรอง 8 ชั่วโมงใน `src/queries/goals.ts:119` ควรใช้เป้าหมายของโปรไฟล์แทน

## ภาคผนวก A: บริบทโปรเจกต์ (เหมือนกันทุกไฟล์ในชุดนี้)

### A1. แอปนี้คืออะไร

Pulse Mobile เป็นแอป Android (Expo SDK 57, React Native 0.86, TypeScript 6) ที่เก็บข้อมูลทุกอย่างไว้ในเครื่อง ไม่มี server และไม่มีบัญชีผู้ใช้ หนึ่งเครื่องคือหนึ่งคน แอปอ่านข้อมูล Fitbit ผ่าน Health Connect เก็บลง SQLite แล้วคำนวณเป็นคะแนนรายวัน เช่น Recovery, Strain, Sleep Performance, Pulse Age, Stress Monitor และ Energy Bank

เลขบรรทัดในแผนชุดนี้อ้างจาก commit `9675776` ถ้าโค้ดขยับไปแล้วให้ค้นจากชื่อฟังก์ชันแทน

### A2. เส้นทางของข้อมูล

```mermaid
flowchart LR
  HC[Health Connect] --> IMP["นำเข้าและคำนวณค่ารายวัน<br>src/health: import.ts, derive.ts, sync.ts"]
  IMP --> DB[("SQLite ผ่าน Store<br>src/data")]
  DB --> S1["stage 1: คิดทีละวันจากข้อมูลดิบ<br>src/pipeline/stage1.ts"]
  S1 --> S2["stage 2: ไล่จากวันเก่าสุดไปใหม่สุด<br>src/pipeline: stage2.ts, engine.ts, scores.ts"]
  CORE["สูตรล้วน ไม่มี I/O<br>src/core: engine, scoring, algorithms"] --> S1
  CORE --> S2
  S2 --> ROWS[("daily_scores<br>intraday_series, reports")]
  ROWS --> Q["view model<br>src/queries, src/lib"]
  Q --> UI["src/screens, src/ui, widgets"]
  Q --> COACH["โค้ช AI<br>src/coach"]
```

- **stage 1** คิดแต่ละวันแยกกัน ผลลัพธ์อยู่ใน `daily_scores.strain` (ชนิด `Stage1Day`) และถูกจำไว้ด้วย key จาก `stage1Key` ถ้าเพิ่ม input ใหม่ให้ stage 1 ต้องใส่ input นั้นใน key ด้วย ไม่อย่างนั้นวันเก่าจะไม่ถูกคิดใหม่
- **stage 2** พก state ชื่อ `Fold` (`newFold()` ใน `scores.ts` และ `newEngineFold()` ใน `engine.ts`) ไปทีละวัน คะแนนของวัน D จึงใช้ได้เฉพาะวัน D กับวันก่อนหน้า `checkpoint.ts` เก็บ Fold ลงดิสก์เป็น JSON ดังนั้นทุก field ต้องเป็น object, array หรือตัวเลขธรรมดา
- **queries** อ่านแถวคะแนนผ่าน `loadDays` (`src/queries/common.ts`) แล้วประกอบเป็น view model ให้หน้าจอ แก้เฉพาะชั้นนี้ไม่ต้อง bump version

### A3. มีเครื่องคำนวณสองชุดอยู่คู่กัน

| ชุด | ที่อยู่ | ใช้กับอะไรวันนี้ |
|---|---|---|
| Pulse engine | `src/core/engine` เรียกจาก `src/pipeline/engine.ts` | Sleep, Recovery, Day Strain, Training Load, Strain Target, Stress, Energy Bank, Pulse Age, ช่วงปกติของ Health Monitor, ผลของพฤติกรรมใน Journal |
| โค้ดเดิมของ halo | `src/core/scoring`, `src/core/algorithms` เรียกจาก `src/pipeline/scores.ts` | HRV Status, Training Effect, Recovery Time, Training Readiness, Training Status, Fitness Age, forecast, Activity Cost, illness signal, กิจกรรมที่ตรวจพบเอง และ Effort กับ stress สเกล 0–3 ที่ใช้ภายใน |

Pulse engine สร้างตาม "the reference study" ซึ่งไม่ได้อยู่ใน repo นี้ มติที่ต่างจาก study อยู่ใน `docs/engine.md` (หัวข้อ Fixes) และ `docs/adr/`

### A4. กฎที่ห้ามพลาด

- **ชื่อเรียก**: โค้ด คอมเมนต์ ข้อความบนจอ commit และเอกสารเรียกว่า "the Pulse engine" ห้ามเอ่ยชื่อแอปที่ study อธิบาย อ้างอิงแบบ ``reference study, `<doc>.md` § `<section>` ``
- **Causality**: คะแนนของวันหนึ่งขึ้นกับวันนั้นและวันก่อนหน้าเท่านั้น baseline สะสมจากคืนก่อน ๆ เท่านั้น คืนหลังห้ามเปลี่ยนประวัติ
- **Honest states**: ค่าที่ไม่มีต้องเป็น `{ value: null, reason, provisional }` โดย reason มาจาก `src/lib/reasons.ts` ห้ามเดาตัวเลขมาแสดง
- **ไม่มี I/O ใน `src/core`** และมีแค่ `src/data` ที่แตะ SQLite ส่วนอื่นใช้ผ่าน interface `Store`
- **ลูปยาวต้องหยุดพัก** ด้วย `await slice()` (`src/lib/yield.ts`)
- **ข้อความบนจอ** ผ่าน i18n key ใน `src/i18n/locales/<lng>/*.json` ครบ 9 ภาษา (de, en, es, fr, it, pl, pt-BR, ru, th) หน้าอธิบายสูตรอยู่ใน `howItWorks.json` แก้สูตรแล้วต้องแก้คำอธิบายด้วย กติกาอยู่ใน `docs/i18n.md` เทสต์ `src/i18n/i18n.test.ts` จะแดงถ้าภาษาอื่นยังเป็นข้อความอังกฤษหรือ placeholder ไม่ตรงกับอังกฤษ จึงต้องแปลให้ครบใน commit เดียวกัน
- **ชื่อบนจอ**: Sleep Performance, Sleep Debt, Sleep Need, Strain Target, Training Load, Stress Monitor, Pulse Age, Energy Bank
- **สเกล**: Strain เป็นเปอร์เซ็นต์ 0–100 และเกินได้ถึงราว 129, Recovery 1–100, Stress กับ Sleep Performance 0–100, Energy Bank 1–100
- **ค่าจาก Fitbit เป็นค่าหลัก** ของ HRV, ชีพจรขณะพัก และอัตราหายใจ
- **halo** คือ fork อีกตัวที่โค้ดนอก `src/core/engine` หลายไฟล์คัดลอกมา คอมเมนต์ที่อ้างถึงเป็นแค่ที่มา โค้ดแก้ได้ตามปกติ และตัดสินจากเทสต์กับ ADR
- `android/` ระบบสร้างให้ ถ้าต้องแก้ส่วน native ให้แก้ `app.json`, `plugins/` หรือ `modules/`
- ห้าม log ค่าสุขภาพหรือ key ใด ๆ telemetry ส่งได้เฉพาะรหัส (`docs/telemetry.md`)
- ถ้าจะใช้ API ของ Expo ให้อ่านเอกสารรุ่นที่ตรงกับ `package.json` ก่อนเสมอ

### A5. คำสั่ง

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `pnpm install` | ติดตั้ง dependency |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` | Vitest ทั้งชุด (2,542 เทสต์ ณ commit ข้างต้น) |
| `npx vitest run src/pipeline src/core/engine` | เฉพาะโฟลเดอร์ที่แก้ |

รัน `pnpm typecheck && pnpm lint && pnpm test` ให้ผ่านก่อน commit ทุกครั้ง ถ้าทำงานใน worktree ที่ไม่มี `node_modules` หรือบน Windows ให้อ่าน `docs/testing.md` ก่อน (มีสามเทสต์ที่ไม่ผ่านบน Windows เสมอ)

### A6. เขียนเทสต์อย่างไร

- เทสต์อยู่ข้างไฟล์ที่ทดสอบ สูตรใน `src/core` ใช้ golden value ที่คิดด้วยมือหรือ property test
- pipeline และ queries ใช้ `MemoryStore` (`src/data/memory.ts`) สองแบบ: `seedDemo(store, { today, timeZone })` ให้ข้อมูลตัวอย่าง 180 วันและคืน profile ส่วน `src/pipeline/sparse.test.ts` เป็นต้นแบบของการปั้นวันเองด้วย `setProfile`, `putHr`, `putSteps`, `upsertMetrics`, `upsertSessions(sessions, segments)`, `upsertExercises` แล้ว `runPipeline(store, PROFILE, { today })` และอ่านผลด้วย `getScores(day)`
- ลองสูตรใหม่กับ pipeline จริงโดยยังไม่แก้ไฟล์เดิมได้ด้วย `vi.mock`:

```ts
vi.mock("@/core/engine/energyBank", async (orig) => ({
  ...(await orig<typeof import("@/core/engine/energyBank")>()),
  energyStep: newEnergyStep, // the kernel under trial
}));
```

### A7. วัดผลก่อนและหลังบนข้อมูลตัวอย่าง

สร้างไฟล์ชั่วคราว `src/zz.seed.test.ts` (ห้าม commit) แล้วรันก่อนแก้กับหลังแก้เพื่อเทียบการกระจายของคะแนน ใช้เวลาไม่กี่วินาที

```ts
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { seedDemo } from "@/data/seed";
import { runPipeline } from "@/pipeline";

it("dumps every scored day of the demo seed", async () => {
  const store = new MemoryStore();
  const profile = await seedDemo(store, { today: "2026-09-26", timeZone: "Asia/Kolkata" });
  await runPipeline(store, profile, { today: "2026-09-26" });
  writeFileSync(process.env.OUT!, JSON.stringify(await store.scoresIn({ from: "0000-00-00", to: "9999-99-99" })));
});
```

```bash
OUT=/tmp/before.json npx vitest run src/zz.seed.test.ts
```

### A8. git

- ใช้ `git` เท่านั้น ข้อความ commit แบบ Conventional Commits และลงชื่อด้วย `git commit -s` ห้าม force-push
- commit ด้วยชื่อและอีเมลของตัวเอง ไม่ใช่ของ maintainer
- เปิด pull request เมื่อเจ้าของขอเท่านั้น และกรอก `.github/PULL_REQUEST_TEMPLATE.md` ให้ครบ

## ภาคผนวก B: ขั้นตอนเมื่อค่าที่เก็บเปลี่ยน (SCORING_VERSION)

ทำทุกครั้งที่ผลใน `daily_scores`, `intraday_series` หรือ `reports` เปลี่ยน แม้เปลี่ยนนิดเดียว

1. เพิ่ม `SCORING_VERSION` ใน `src/pipeline/types.ts` ขึ้นหนึ่งจากค่าปัจจุบัน (38 ณ commit `9675776`) และเติมหนึ่งย่อหน้าในคอมเมนต์ประวัติเหนือมัน ตามรูปแบบ `39: what changed and why.` แอปจะคิดคะแนนย้อนหลังใหม่ทั้งหมดในการ sync ครั้งถัดไป
2. ดูว่าคอลัมน์ไหนขยับ:

```bash
NO_COLOR=1 npx vitest run src/pipeline/pipeline.test.ts -t "pinned fingerprints" 2>&1 | grep -E '^ *[-+] +"'
```

   บรรทัด `-` คือ hash เดิม บรรทัด `+` คือ hash ใหม่ เทียบกับรายการ "คอลัมน์ที่ควรขยับ" ในแผน ถ้ามีคอลัมน์อื่นขยับด้วยให้หาสาเหตุก่อน อย่าเพิ่งแก้ hash
3. แก้ hash ใน `GOLDEN_9` (`src/pipeline/pipeline.test.ts`) พร้อมคอมเมนต์หนึ่งบรรทัดใต้คอลัมน์นั้น รูปแบบเดียวกับที่มีอยู่: `// Version 39: <what moved>. Version 38's value was "<old hash>".`
4. ถ้าเพิ่มหรือลบ field ใน Fold ไม่ต้องทำอะไรกับ checkpoint เก่า เพราะ version อยู่ใน key ของ checkpoint แล้ว แต่ field ต้องแปลงเป็น JSON ได้
5. ถ้าเปลี่ยนการแปลงข้อมูลตอนนำเข้า (`src/health/import.ts`, `derive.ts`) ให้เพิ่ม `IMPORT_VERSION` (`src/health/sync.ts` ตอนนี้ 13) แอปจะนำเข้าย้อนหลัง 180 วันใหม่

ค่า hash ที่แผนเขียนไว้วัดจากการลองแก้บน commit `9675776` ตามลำดับ phase ถ้า phase อื่นลงไปก่อนด้วยลำดับต่างกัน hash จะไม่ตรง ให้เชื่อรายชื่อคอลัมน์ ไม่ใช่ตัว hash

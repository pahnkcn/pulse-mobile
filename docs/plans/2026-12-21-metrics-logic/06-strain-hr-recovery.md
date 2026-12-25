# Phase 06: Day Strain, การฟื้นตัวของชีพจรหลังออกกำลังกาย และ Strain Coach

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-24 ใน [pahnkcn/pulse-mobile#15](https://github.com/pahnkcn/pulse-mobile/pull/15) (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูงสำหรับ heart rate recovery (ค่าที่แสดงผิดความหมาย) ปานกลางสำหรับเรื่องอื่น |
| ต้องทำ phase ไหนก่อน | 03 (max HR ค่าเดียว) |
| phase ที่รอไฟล์นี้ | 07 |
| SCORING_VERSION | เพิ่มหนึ่ง (42 → 43 ถ้าลงต่อจาก 05) |
| ADR | ต้องเพิ่ม `docs/adr/0005-heart-rate-recovery-at-one-and-two-minutes.md` |
| ไฟล์หลัก | `src/core/engine/strain.ts`, `src/pipeline/stage1.ts`, `src/queries/activity.ts`, `src/queries/strain.ts`, `src/queries/weeklyPlan.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

สูตร Day Strain (16·atan(ก้าว/7000) + 66·atan(U/20000)) และการนับนาทีเหนือชีพจรตอนนั่ง (ADR 0001) ดีอยู่แล้วและแผนนี้ไม่เปลี่ยน สิ่งที่แก้:

1. **Heart rate recovery** วัดที่ 1 และ 2 นาทีหลังจบการออกกำลังกายจริง ๆ วันนี้วัดช่วงที่ลดมากที่สุดจากช่วงไหนก็ได้ของการออกกำลังกาย แล้วเทียบกับเกณฑ์ของ 1 นาที
2. **TRIMP** ใช้ค่าคงที่ของผู้หญิงให้ครบ และชีพจรเกิน max HR ไม่นับเกินเพดาน
3. **น้ำหนักของ Day Strain** ไม่พุ่งเกินตารางเมื่อชีพจรสูงกว่า max HR
4. **Strain Coach** บอกจำนวนนาทีที่คำนวณจากสูตร Strain จริง แทนการคูณ 1.7 นาทีต่อ 1%
5. **นาทีระดับปานกลางของ Weekly Plan** นับโซน 2–3 ให้ตรงกับ Pulse Age และเกณฑ์ของ WHO วันนี้นับโซน 1 ซึ่งเป็นระดับเบาด้วย

## 2. ปัญหาและหลักฐาน

### 2.1 Heart rate recovery ไม่ได้วัดการฟื้นตัว

`hrRecovery` (`src/core/engine/strain.ts:146–167`) หาการลดลงมากที่สุดระหว่างค่าสองค่าใด ๆ ที่ห่างกันไม่เกิน 2 นาที โดยค่าแรกอยู่ตรงไหนของการออกกำลังกายก็ได้ การพักกลางทางจึงกลายเป็น "การฟื้นตัว" ส่วน `src/queries/activity.ts:74–79` เอาค่านั้นไปเทียบกับ 20 และ 12 bpm ซึ่งเป็นเกณฑ์ที่ 1 นาที และข้อความบนการ์ด (`strain.activity.hrrNote`) บอกว่าเป็น "Drop in the first 60 seconds after you stopped"

ผลจากการรันโมดูลจริง (ค่าทุก 5 วินาที, max HR 184):

| กรณี | วันนี้ | ค่าที่ 1 / 2 นาทีหลังจบ |
|---|---|---|
| วิ่งสม่ำเสมอแล้วหยุด | 65 | 50 / 66 |
| อินเทอร์วัลมีพัก ท้ายด้วยช่วงช้า | 64 (วัดได้จากกลางการออกกำลังกาย) | 6 / 10 |
| พักกลางทางแล้วออกต่อจนจบ | 56 (วัดได้จากช่วงพัก) | 8 / 13 |
| คูลดาวน์ 5 นาทีก่อนกดจบ | 52 | ไม่มีค่า (จบต่ำกว่าโซน 4) |

ข้อมูลตัวอย่างมี 117 การออกกำลังกาย วันนี้มีค่า 46 ครั้ง เฉลี่ย 48.2 bpm และทั้งหมดได้คำว่า Good

แอปยังคำนวณอีกสูตรของ halo (`src/core/scoring/hrRecovery.ts` ที่ 1, 2, 5 นาที) ซึ่งต้องการค่าทุกไม่เกิน 10 วินาที บนข้อมูลตัวอย่างจึงไม่ได้ค่าเลย และไม่มีหน้าจอไหนอ่าน

### 2.2 TRIMP ของผู้หญิงต่ำไป 26% และไม่มีเพดาน

`BANISTER_B` (`strain.ts:96`) เปลี่ยนเลขชี้กำลังตามเพศ แต่ใช้ตัวคูณ 0.64 กับทุกคน ตารางของ halo ใน repo เดียวกัน (`src/core/scoring/strain.ts:32–35`) ใช้ 0.64 กับ 0.86 หนึ่งชั่วโมงที่ 150 bpm (พัก 58, max 185) ของผู้หญิงจึงได้ 93.3 แทน 125.3

ค่านี้กระทบ Training Load, สัดส่วน cardio/กล้ามเนื้อ และ Activity Cost ภายในคนคนเดียวอัตราส่วนยังเท่าเดิม แต่ตัวเลขที่แสดงและการเทียบระหว่างคนผิด

ชีพจรเกิน max HR ทำให้ x เกิน 1 เช่น 205 bpm ของคนที่ max 190 ได้ 6.96 ต่อนาที เทียบกับ 4.37 ที่ max

### 2.3 น้ำหนักของ Day Strain ลากต่อเกินตาราง

`weight()` (`strain.ts:51–57`) ลากเส้นของโซน 5 ต่อไปเรื่อย ๆ ที่ 195 bpm ของคนที่ max 180 ได้ 26.7 หน่วยต่อวินาที ทั้งที่ตารางสูงสุดคือ 20 ค่าชีพจรที่สูงผิดปกติจากการวัดพลาดจึงได้น้ำหนักมากที่สุด

### 2.4 Strain Coach บอกนาทีผิด

`coach()` (`src/queries/strain.ts:142`) ใช้ 1.7 นาทีต่อ Strain 1% คงที่ แต่สูตร Strain โค้ง ช่วงท้ายได้ยากกว่าช่วงต้นมาก

| จาก → ถึง (max HR 184, เดินมาแล้ว 4,000 ก้าว) | วันนี้ | โซน 2 | โซน 3 | โซน 4 |
|---|---|---|---|---|
| 20 → 30% | 15 นาที | 15 | 10 | 6 |
| 30 → 60% | 50 | 62 | 40 | 23 |
| 60 → 70% | 15 | 34 | 22 | 13 |
| 80 → 90% | 15 | 94 | 60 | 35 |
| 90 → 115% | 45 | ไปไม่ถึง | ไปไม่ถึง | ไปไม่ถึง |

ข้อความนี้ยังส่งให้ LLM coach ผ่าน `coachLine` (`src/coach/tools.ts:139`) ทั้งที่คำสั่งของ coach ห้ามเดาระยะเวลาเอง (`src/coach/texts.ts:24`)

### 2.5 นาทีระดับปานกลางมีหลายนิยาม

| ที่ | นับอะไร |
|---|---|
| Weekly Plan (`src/queries/weeklyPlan.ts:95`) | โซน 1–3 เทียบกับเป้า WHO 150 นาที |
| Pulse Age (`src/pipeline/engine.ts:633–634`) | โซน 2–3 บวก 2 เท่าของโซน 4–5 |
| Active Zone Minutes (`src/health/derive.ts:117`) | สัดส่วนของช่วงชีพจรสำรอง (HRR) |
| ข้อความของแผน (`goals.json` `planHint.zone13`) | "Zones 1-3, from 50% of your max heart rate … a brisk walk" |

โซน 1 คือ 50–60% ของ max HR ซึ่ง ACSM จัดเป็นระดับเบา (57–63%) คอมเมนต์ใน `src/core/algorithms/weeklyPlan.ts:94–97` ยังอธิบายนิยามเก่าที่ไม่มีแล้ว

## 3. ความรู้ที่ต้องใช้

**เกณฑ์ของ heart rate recovery**

| งานวิจัย | วิธีวัด | เกณฑ์ |
|---|---|---|
| [Cole และคณะ 1999, NEJM](https://pubmed.ncbi.nlm.nih.gov/10536127/) | ชีพจรสูงสุดตอนออกกำลังกาย ลบค่าที่ 1 นาที ระหว่างเดินคูลดาวน์ | ลดไม่เกิน 12 bpm ถือว่าผิดปกติ |
| [Shetler และคณะ 2001, JACC](https://data.zhenzhi.com/details/1/859923072) | ค่าที่ 2 นาที นอนหงายทันที | น้อยกว่า 22 bpm สัมพันธ์กับความเสี่ยงสูงขึ้น 2.6 เท่า |
| [บทความทบทวน](https://www.mdedge.com/content/exercise-treadmill-test-estimating-cardiovascular-prognosis/page/0/1) | 1 นาทีนอนหงาย / 2 นาทีนั่ง | 18 / 22 |

เกณฑ์ที่ 2 นาทีวัดขณะนอน คนที่ยืนหรือเดินต่อจะลดช้ากว่า จึงใช้ตัดสินได้แค่ว่าไม่ต่ำ ส่วน "20 ขึ้นไป = ดี" เป็นเกณฑ์ของ Pulse เอง ให้เขียนตรง ๆ ในโค้ด

ทั้งสามงานวัดจากชีพจรสูงสุดของการทดสอบที่หยุดทันที แผนนี้ใช้ค่าสูงสุดของนาทีสุดท้าย และไม่ให้ค่าถ้านาทีสุดท้ายต่ำกว่าโซน 4 เพราะคูลดาวน์ใช้การลดลงไปแล้ว

**TRIMP ของ Banister** `k·e^(b·x)·x·นาที` โดย x คือสัดส่วนของชีพจรสำรอง ค่า b เป็น 1.92 (ชาย) และ 1.67 (หญิง) ยืนยันจากงานตีพิมพ์ ([aaem.pl](https://aaem.pl/pdf-163631-89391), [สิทธิบัตร US 11699523](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11699523)) ค่า k เป็น 0.64 และ 0.86 พบเฉพาะในแหล่งรอง ([KS Endurance Training](https://ksendurancetrainingenglish.substack.com/p/training-load-an-individualized-approach)) ที่อ้าง Morton และคณะ 1990 และตรงกับตารางของ halo ใน repo

**ระดับความหนัก** ACSM ([ผ่าน Fahey 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC8581515/)): เบา 57–63% ของ max HR, ปานกลาง 64–76%, หนัก 77–95% โซน 2–3 ของ Pulse (60–80%) จึงใกล้ระดับปานกลางที่สุด

**กลับสูตร Strain** ให้เป้า t% และก้าวที่ยังไม่ถูกนับ s: `U = 20000 · tan((t − 16·atan(s/7000)) / 66)` ถ้าค่าในวงเล็บเกิน π/2 แปลว่าไปไม่ถึงด้วยการออกกำลังกายใด ๆ เพราะพจน์ชีพจรมีเพดาน

## 4. โค้ดที่จะแก้

### 4.1 `src/core/engine/strain.ts`

```ts
/** Units per second at hr: the zone's weights interpolated over its bpm range. A reading above max HR weighs what max HR does. */
export function weight(reading: number, z: Zones): number {
  const hr = Math.min(reading, z.maxHr);
  const k = zoneOf(hr, z);
  const lo = k === 0 ? 0 : z.lowest[k - 1];
  const hi = k === 5 ? z.maxHr : z.lowest[k];
  const [wl, wu] = WEIGHTS[k];
  return lo === hi ? (wl + wu) / 2 : wl + ((hr - lo) / (hi - lo)) * (wu - wl);
}

/** Morton et al. 1990's factor and exponent for the lactate curve; both differ by sex (core/scoring/strain.ts keeps the same table). */
const BANISTER = { male: { k: 0.64, b: 1.92 }, female: { k: 0.86, b: 1.67 } } as const;

/**
 * Banister TRIMP of a workout: Σ k·e^(b·x)·x·minutes over its segments, x = (round(bpm) − rest) / (max − rest), held to
 * 0–1 (a reading above max HR weighs what max HR does). Summed in time order in doubles (fix 16; the source summed per-bpm
 * bins in hash order in Float32). `rest` is the 60-day resting-HR baseline; null without one.
 */
export function trimp(segs: readonly Seg[], rest: number | null, maxHr: number, sex: "male" | "female"): number | null {
  if (rest == null || !segs.length || !(maxHr > rest)) return null;
  const { k, b } = BANISTER[sex];
  let total = 0;
  for (const s of segs) {
    const x = clamp((roundHalfAway(s.bpm) - rest) / (maxHr - rest), 0, 1);
    if (Number.isFinite(x)) total += k * Math.exp(b * x) * x * (s.seconds / 60);
  }
  return Number.isFinite(total) ? total : 0;
}

/** The heart-rate units a day needs to read `target` percent with `steps` uncounted steps; null when no amount of work gets there. */
export function unitsFor(target: number, steps: number): number | null {
  const share = (target - 16 * Math.atan(steps / 7000)) / 66;
  return share <= 0 ? 0 : share >= Math.PI / 2 ? null : 20000 * Math.tan(share);
}

/** Minutes of a workout in the middle of `zone` that lift a day to `target` percent; null when no amount gets there. */
export function minutesTo(target: number, day: { units: number; steps: number }, zone: 1 | 2 | 3 | 4 | 5, z: Zones): number | null {
  const need = unitsFor(target, day.steps);
  if (need == null) return null;
  const mid = (z.lowest[zone - 1] + (zone === 5 ? z.maxHr : z.lowest[zone])) / 2;
  return Math.max(0, need - day.units) / (60 * weight(mid, z));
}

/** Heart rate as a workout ends and how far it fell one and two minutes later, bpm (null where no reading is near). */
export type HrRecovery = { peak: number; after1: number | null; after2: number | null };

/** The peak is the highest reading of the workout's last minute. */
const PEAK_WINDOW_S = 60;
/** Two readings further apart than this say nothing about the moment between them. */
export const HRR_MAX_GAP_S = 60;

/**
 * Heart-rate recovery as the exercise-test studies measure it (Cole 1999, Shetler 2001): the peak at the end less the heart
 * rate one and two minutes later, read off the line between the two readings around that moment. `xs`: raw readings in time
 * order, from a minute before `end` to HRR_MAX_GAP_S past two minutes after it. Null when the workout ended below zone 4 (a
 * cool-down inside it has already spent the drop) or no reading is near either moment.
 */
export function hrRecovery(xs: readonly { ts: number; bpm: number }[], end: number, z: Zones): HrRecovery | null {
  let peak = -Infinity;
  for (const x of xs) if (x.ts >= end - PEAK_WINDOW_S && x.ts <= end) peak = Math.max(peak, x.bpm);
  if (peak === -Infinity || zoneOf(peak, z) < 4) return null;
  const fall = (minutes: number): number | null => {
    const t = end + minutes * 60;
    const j = xs.findIndex((x) => x.ts >= t);
    if (j < 0) return null;
    const b = xs[j];
    if (b.ts === t) return roundHalfAway(peak - b.bpm);
    const a = xs[j - 1];
    if (!a || b.ts - a.ts > HRR_MAX_GAP_S) return null;
    return roundHalfAway(peak - (a.bpm + ((b.bpm - a.bpm) * (t - a.ts)) / (b.ts - a.ts)));
  };
  const r = { peak, after1: fall(1), after2: fall(2) };
  return r.after1 == null && r.after2 == null ? null : r;
}
```

ลบ `BANISTER_B` และ `hrRecovery` เดิม และเพิ่ม `clamp` ใน import จาก `./math`

### 4.2 `src/pipeline/stage1.ts` และ `types.ts`

```ts
// before
const rec = engineHrr(hr.filter((s) => s.ts >= e.startTs && s.ts < e.endTs + 120), e.endTs, zones);
hrr: rec && { drop: …, startHr: …, endHr: …, startTs: …, endTs: … },
// after
hrr: engineHrr(within(hr, e.endTs - 60, e.endTs + 120 + HRR_MAX_GAP_S + 1), e.endTs, zones),
```

`EngineWorkout.hrr` เป็น `HrRecovery | null` ช่วงที่อ่านชีพจร (`b.hi`) ไปถึง `endTs + 330` อยู่แล้ว

### 4.3 หน้าการออกกำลังกาย: `src/queries/activity.ts`, `types.ts`, `ActivityScreen.tsx`

```ts
// ActivityVM.hrr: Metric<{ after1: number | null; after2: number | null; tone: ChipTone; label: string }>
const fall = a?.engine?.hrr;
const hrr: ActivityVM["hrr"] = fall ? ok({ after1: fall.after1, after2: fall.after2, ...hrrWord(fall) }) : none("insufficient_hr_data");

/**
 * The word for a fall in heart rate. After one minute: 12 bpm or less was abnormal in Cole 1999 (NEJM 341:1351); 20 for good
 * is Pulse's own mark. Without a reading there, two minutes decide: under 22 marked risk in Shetler 2001 (JACC 38:1980),
 * measured lying down, so standing or walking reads lower and "good" is never claimed from it.
 */
export function hrrWord({ after1, after2 }: { after1: number | null; after2: number | null }): { tone: ChipTone; label: string } {
  const word = after1 != null ? (after1 >= 20 ? "good" : after1 > 12 ? "typical" : "low") : (after2 ?? 0) >= 22 ? "typical" : "low";
  return { tone: ({ good: "optimal", typical: "neutral", low: "warning" } as const)[word], label: i18n.t(`strain:hrrWord.${word}`) };
}
```

การ์ดแสดงสองค่าคู่กัน "After 1 minute" กับ "After 2 minutes" และชิปหนึ่งอัน LLM coach ได้ค่าเดียวกันผ่าน `get_activity` (`tools.ts:413`)

### 4.4 Strain Coach: `src/queries/strain.ts`

```ts
/** The longest workout the coach names; past it the line gives no minutes. */
const COACH_MAX_MIN = 90;

/**
 * The easiest workout that reaches `low` percent on the day's own zones: minutes in zone 2, or in zone 3 when zone 2 takes
 * more than an hour, rounded up to 5. Null when zone 3 takes more than COACH_MAX_MIN or no amount gets there.
 */
export function wayTo(low: number, row: DayRow | undefined): { minutes: number; zone: 2 | 3 } | null {
  const s1 = row?.s1;
  const day = s1?.engine?.strain;
  if (!s1 || !day) return null;
  const z = zonesOf(day.maxHr ?? s1.maxHr, day.zones);
  for (const [zone, most] of [[2, 60], [3, COACH_MAX_MIN]] as const) {
    const min = minutesTo(low, day, zone, z);
    if (min != null && min <= most) return { minutes: Math.max(5, Math.ceil(min / 5) * 5), zone };
  }
  return null;
}

// coach(), below the target
const way = wayTo(low, row);
return way ? i18n.t("strain:coach.below", { range, strain: pct(strain.value), count: way.minutes, zone: way.zone }) : i18n.t("strain:coach.farBelow", { range, strain: pct(strain.value) });
```

### 4.5 Weekly Plan: `src/queries/weeklyPlan.ts`, `src/core/algorithms/weeklyPlan.ts`

```ts
// planDay, before: zone13Min: z ? (z[0] + z[1] + z[2]) / 60 : null, zone45Min: …
moderateMin: z ? (z[1] + z[2]) / 60 : null, // zones 2–3; zone 1 is light activity
vigorousMin: z ? (z[3] + z[4]) / 60 : null,
```

เปลี่ยนชื่อฟิลด์ของ `PlanDay` เป็น `moderateMin` / `vigorousMin` (รายงานใช้ `PlanDay` เดียวกันที่ `reports.ts:244`) แต่ **ไม่เปลี่ยน** key `zone13` / `zone45` ของแผน เพราะเก็บไว้ในโทรศัพท์แล้ว

## 5. ขั้นตอนทำ

1. แก้ `strain.test.ts` ตามหัวข้อ 6 ให้ไม่ผ่านก่อน
2. แก้ `strain.ts`, `stage1.ts`, `types.ts` (4.1–4.2) แล้วทำตามภาคผนวก B คอลัมน์ที่ควรขยับบนข้อมูลตัวอย่าง: `activities` และ `scoring_version` เท่านั้น (ข้อมูลตัวอย่างเป็นผู้ชาย และไม่มีชีพจรเกิน max HR)
3. แก้หน้าการออกกำลังกาย (4.3)
4. แก้ Strain Coach (4.4)
5. แก้ Weekly Plan (4.5) เมื่อเจ้าของตัดสินใจแล้ว (หัวข้อ 9)
6. เขียน ADR และแก้ข้อความตามหัวข้อ 7

## 6. เทสต์

`src/core/engine/strain.test.ts`: แทนบล็อก heart-rate recovery เดิม และเพิ่มบล็อก minutes to a target

```ts
describe("heart-rate recovery", () => {
  // Max HR 190: zone 4 from 152. The workout ends at 600 s, readings every 15 s.
  const at = (ts: number, bpm: number) => ({ ts, bpm });
  const steady = [at(540, 168), at(570, 172), at(600, 170), at(615, 160), at(630, 150), at(645, 142), at(660, 136), at(690, 126), at(720, 120), at(735, 118)];
  it("the peak of the last minute less the heart rate one and two minutes after the end", () => {
    expect(hrRecovery(steady, 600, z)).toEqual({ peak: 172, after1: 36, after2: 52 });
  });
  it("reads between two readings up to a minute apart, and not across a longer gap", () => {
    expect(hrRecovery([at(600, 170), at(640, 150), at(680, 130), at(760, 110)], 600, z)).toEqual({ peak: 170, after1: 30, after2: null });
    expect(hrRecovery([at(600, 170), at(700, 120)], 600, z)).toBeNull();
  });
  it("a rest in the middle of the workout doesn't count, nor does a cool-down inside it", () => {
    const intervals = [at(100, 175), at(160, 120), at(560, 158), at(600, 156), at(660, 150), at(720, 146)];
    expect(hrRecovery(intervals, 600, z)).toEqual({ peak: 158, after1: 8, after2: 12 });
    expect(hrRecovery([at(100, 175), at(560, 120), at(600, 118), at(660, 110), at(720, 105)], 600, z)).toBeNull();
  });
});

describe("minutes to a target", () => {
  it("the units a target needs, and the minutes of a zone that bring them", () => {
    expect(unitsFor(0, 4000)).toBe(0);
    expect(dayStrain(4000, unitsFor(60, 4000)!)).toBeCloseTo(60, 10);
    expect(unitsFor(125, 0)).toBeNull(); // 66·π/2 is the most heart rate can bring
    const day = { units: 2000, steps: 4000 };
    const min = minutesTo(60, day, 3, z)!;
    expect(dayStrain(4000, 2000 + min * 60 * weight(142.5, z))).toBeCloseTo(60, 10);
    expect(minutesTo(60, day, 2, z)!).toBeGreaterThan(min);
    expect(minutesTo(10, { units: 20000, steps: 4000 }, 2, z)).toBe(0);
  });
});
```

ในบล็อก "TRIMP" เพิ่มสองบรรทัดกลาง และในเทสต์ของ `weight` เพิ่ม `expect(weight(205, z)).toBe(20)`:

```ts
  it("golden: an hour at 100 of a 140 bpm reserve, male", () => {
    const x = 100 / 140;
    expect(trimp([{ bpm: 150, seconds: 3600 }], 50, 190, "male")).toBeCloseTo(0.64 * Math.exp(1.92 * x) * x * 60, 10);
    expect(trimp([{ bpm: 150, seconds: 3600 }], 50, 190, "female")).toBeCloseTo(0.86 * Math.exp(1.67 * x) * x * 60, 10);
    expect(trimp([{ bpm: 205, seconds: 60 }], 50, 190, "male")).toBe(trimp([{ bpm: 190, seconds: 60 }], 50, 190, "male"));
    expect(trimp([{ bpm: 40, seconds: 3600 }], 50, 190, "female")).toBe(0);
    expect(trimp([{ bpm: 150, seconds: 60 }], null, 190, "male")).toBeNull();
  });
```

เทสต์เดิมที่ต้องแก้: `src/core/algorithms/weeklyPlan.test.ts`, `assessment.test.ts` และ `src/queries/weeklyPlan.test.ts` (ชื่อฟิลด์ และ `d.moderateMin` = โซน 2 + 3)

ผลตอนลองในสำเนา repo: typecheck ผ่าน และเทสต์ฝั่ง engine, pipeline, queries, coach, screens ผ่าน ยกเว้นสองอย่างที่คาดไว้: golden fingerprint และ `src/i18n/i18n.test.ts` ซึ่งไม่ยอมให้ภาษาอื่นมีข้อความอังกฤษเหลืออยู่ (ต้องแปลจริงใน phase นี้)

hash ใหม่เมื่อทำต่อจาก phase 05: `activities` `bcf2e67c69cc57f3`, `scoring_version` `132e47cfe60b7871`

ผลบนข้อมูลตัวอย่าง: การออกกำลังกายที่มีค่า heart rate recovery 46 → 39 (7 ครั้งที่หายไปจบด้วยคูลดาวน์ต่ำกว่าโซน 4) ค่าเฉลี่ยที่ 1 นาที 36.8 และที่ 2 นาที 54.0 bpm

นาทีระดับปานกลางต่อสัปดาห์เฉลี่ย 280 → 207 และสัปดาห์ที่ถึง 150 นาที 24 → 23 จาก 25

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

ADR ใหม่ `docs/adr/0005-heart-rate-recovery-at-one-and-two-minutes.md`:

```markdown
# Heart rate recovery is the fall one and two minutes after the workout ends

The reference study takes the largest fall between any two readings up to two minutes apart that start inside the
workout, so a rest between intervals reads as recovery, and the app judged that number by the one-minute marks of the
exercise-test studies. We measure what those studies measured: the peak of the workout's last minute less the heart rate
one and two minutes later. A workout that ends below zone 4 gets no value.

## Considered options

- **Keep the largest fall, but only from the workout's end.** It still mixes one- and two-minute falls under one mark.
- **halo's version (readings at most 10 seconds apart).** Health Connect rarely carries readings that dense.

## Consequences

- Fewer workouts show the card, and its values are lower than before.
- The two-minute marks were measured lying down, so the card never calls a value good from them.
```

| key | ข้อความอังกฤษที่เสนอ |
|---|---|
| `strain.activity.hrrNote` | How far your heart rate fell 1 and 2 minutes after the activity ended, from its peak in the last minute. After 1 minute, 12 bpm or less is low. Shown when the activity ended in zone 4 or 5. |
| `strain.activity.hrrAfter1`, `hrrAfter2` (ใหม่) | After 1 minute / After 2 minutes |
| `strain.coach.below_*` | `Your target today is {{range}}. You are at {{strain}}, so a workout of about {{count}} minutes in zone {{zone}} would put you in range.` |
| `strain.coach.farBelow` (ใหม่) | `Your target today is {{range}}. You are at {{strain}}, and getting there would take a long or hard workout. Build up over the week instead.` |
| `howItWorks.hrRecovery.summary` | How far your heart rate falls 1 and 2 minutes after a workout. |
| `howItWorks.hrRecovery.s0R0Detail` | Readings from the workout’s last minute to 2 minutes after it ends. |
| `howItWorks.hrRecovery.s1P0` | Heart rate recovery = the highest reading of the last minute, less your heart rate 1 and 2 minutes after the end. It is measured only when the workout ended in zone 4 or 5. |
| `howItWorks.hrRecovery.s2R0–s2R2` | เติม "after 1 minute" ในคำอธิบายช่วง 20, 13–19 และ 12 bpm |
| `howItWorks.hrRecovery.s3P0–s3P2` | ตัวอย่างใหม่: อายุ 36 ปี max 208 − 0.7 × 36 = 183 bpm โซน 4 เริ่ม 147 จบที่ 174 หนึ่งนาทีต่อมา 149 สองนาที 132 ได้ 25 และ 42 (Good) |
| `howItWorks.strain.s2P0` | ไม่เปลี่ยน |
| `goals.planDetail.zone13`, `goals.planHint.zone13` | Zones 2-3 … from 60% of your max heart rate … |

`src/coach/texts.ts:24`: เปลี่ยน "Do not invent a precise workout duration from a strain target" เป็น "Use Pulse's own minutes and zone when it gives them; do not invent others" หลัง coachLine ใช้ค่าจริงแล้ว

## 8. เสร็จเมื่อ

- เทสต์ในหัวข้อ 6 ผ่าน และคอลัมน์ที่ขยับมีแค่ `activities` กับ `scoring_version`
- เปิดการออกกำลังกายแบบอินเทอร์วัลบนโทรศัพท์แล้วการ์ดแสดงค่าหลังจบ ไม่ใช่ช่วงพักกลางทาง
- `grep -rn "\* 1.7" src/queries` ไม่เจอสูตรนาทีเดิม (เหลือแค่ส่วนสูง 1.78 ใน `food.test.ts`)

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **นาทีระดับปานกลาง (4.5)** ทางที่เสนอคือโซน 2–3 ให้ตรงกับ ACSM และ Pulse Age อีกทางคือคงโซน 1–3 แล้วแก้ข้อความไม่ให้อ้าง WHO เพราะ ADR 0001 ถือว่าเดินเร็ว (มักอยู่โซน 1 ของคนที่แข็งแรง) คือการเคลื่อนไหวที่นับ
- **สูตรของ halo** (`src/core/scoring/hrRecovery.ts` และ `Stage1Activity.hrr`) ไม่มีหน้าจอไหนอ่าน เสนอให้ลบใน phase 12
- **ความถี่ของข้อมูล** ถ้าโทรศัพท์จริงส่งชีพจรหลังจบการออกกำลังกายห่างเกิน 60 วินาที การ์ดจะไม่ขึ้นบ่อย ตรวจด้วยข้อมูลจริงก่อนปล่อย ถ้าพบบ่อยให้เพิ่ม `HRR_MAX_GAP_S` เป็น 90 แต่อย่าเกิน 2 นาที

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

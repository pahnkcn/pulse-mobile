# Phase 08: Stress Monitor และ Energy Bank

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-24 (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูงสำหรับ Stress (เกินครึ่งของ "high stress" คือการเดิน) ปานกลางสำหรับ Energy Bank |
| ต้องทำ phase ไหนก่อน | ไม่มีข้อบังคับ แต่ hash ในไฟล์นี้วัดต่อจาก 07 |
| phase ที่รอไฟล์นี้ | 12 (ลบ field ที่ไม่มีใครอ่าน) |
| SCORING_VERSION | เพิ่มหนึ่ง (44 → 45 ถ้าลงต่อจาก 07) |
| ADR | ต้องเพิ่ม `docs/adr/0007-stress-reads-sitting-still-minutes.md` |
| ไฟล์หลัก | `src/core/engine/stress.ts`, `src/core/engine/energyBank.ts`, `src/pipeline/engine.ts`, `src/pipeline/stage1.ts`, `src/queries/health.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

1. **Stress อ่านเฉพาะนาทีที่นั่งนิ่ง** เทียบกับนาทีที่นั่งนิ่งของ 30 วันล่าสุด การเดินและครึ่งชั่วโมงหลังออกกำลังกายไม่มีค่า
2. **ตัวเลขของวันมาจากตอนตื่นเท่านั้น** ค่าตอนหลับแยกเก็บเป็น `sleepAverage`
3. **ช่วงที่แค่แตะขอบไม่นับ** วันนี้ช่วง 6 นาทีก่อนและหลังการออกกำลังกายถูกตีเป็นออกกำลังกายด้วย
4. **Energy Bank ไม่กระโดดที่ Stress 20** อัตราเปลี่ยนเป็นเส้นตรงระหว่าง 10 กับ 30
5. **Energy Bank บอกว่าเป็นค่าประมาณ** เมื่อไม่มีชีพจรตอนตื่นตั้งแต่ 3 ชั่วโมงขึ้นไป
6. **เทียบวันนี้กับวันเดียวกันของสัปดาห์ก่อน ณ เวลาเดียวกัน** วันนี้เทียบเวลาที่ยังไม่ครบวันกับทั้งวัน

โครงเดิมที่ยังใช้: ช่องละ 6 นาที, อันดับเทียบกับตัวเองผ่านเส้นโค้ง, HRV 40% ตอนกลางคืน, เกณฑ์ 30/60 และอัตราชาร์จตอนหลับ

## 2. ปัญหาและหลักฐาน

### 2.1 การเดินถูกนับเป็นความเครียด

`slotsOfDay` (`src/pipeline/engine.ts:389–429`) ใช้ชีพจรทุกนาทีที่ตื่นและไม่ได้บันทึกว่าออกกำลังกาย แล้วเทียบกับการกระจายของนาทีแบบเดียวกัน (`inactiveHR`) การเดินไปกินข้าว ขึ้นบันได หรือทำงานบ้านจึงได้อันดับสูงและขึ้นเป็น high stress

ข้อมูลตัวอย่าง 180 วัน: ช่วงตื่นที่ได้ high stress 2,959 ช่วง มี **1,616 ช่วง (55%) ที่กำลังเคลื่อนไหว** (มีก้าวในช่วงนั้นหรือสองนาทีข้างเคียงมากกว่าครึ่งช่วง) เมื่ออ่านเฉพาะนาทีนิ่ง เวลา high stress ลดจาก 117 เหลือ 63 นาทีต่อวัน

แอปมีหน้ากาก "นาทีนิ่ง" อยู่แล้ว (`src/core/algorithms/stress.ts:89–106` และ series `still_hr` ที่ stage 1 เก็บ) แต่ใช้เฉพาะ stress ภายในสเกล 0–3 ของ halo ที่ป้อนให้ Training Readiness

ข้อความในแอปเองก็ยอมรับจุดนี้: "caffeine, heat, illness or walking about raise it too"

### 2.2 ค่าเฉลี่ยของวันรวมตอนหลับ

`scoreEngineStress` (`engine.ts:449`) เฉลี่ยทุกช่วงที่แสดง ตอนหลับชีพจรต่ำสุดของวัน ค่าจึงใกล้ศูนย์ วันที่เครียดเท่ากัน (ตื่นเฉลี่ย 35) จะได้ 30.2 ถ้านอน 5 ชั่วโมง และ 26.4 ถ้านอน 9 ชั่วโมง คนนอนน้อยดูเครียดกว่าโดยไม่เกี่ยวกับตอนตื่นเลย

ข้อมูลตัวอย่าง: ค่าเฉลี่ยต่อวัน 30.1 (SD 8.1) แยกแล้วเป็นตอนตื่น 36.2 (SD 13.3) กับตอนหลับ 16.7 ช่วง p10–p90 กว้างขึ้นจาก 21–42 เป็น 20–56 วันที่ต่างกันจึงเห็นต่างกันจริง

แถบ "Low / Medium / High" ของวันก็รวมตอนหลับ: low เฉลี่ย 13 ชั่วโมง 19 นาที ซึ่งส่วนใหญ่คือการนอน

### 2.3 ขอบของช่วงนับสองด้าน

`overlaps` (`src/core/engine/stress.ts:23`) ใช้ `endTs >= s && startTs <= e` การออกกำลังกาย 3600–7200 วินาทีจึงกินช่องที่เริ่ม 3240 และ 7200 ด้วย ทั้งสองช่องไม่ได้อยู่ในการออกกำลังกายเลย

### 2.4 Energy Bank กระโดดที่ Stress 20

`energyStep` (`src/core/engine/energyBank.ts:31–47`) ชาร์จเมื่อ Stress ต่ำกว่า 20 และระบายเมื่อถึง 20 โดยไม่มีช่วงกลาง คะแนนต่อชั่วโมงที่ระดับ 50:

| Stress | 10 | 15 | 19 | 19.9 | 20 | 21 | 25 | 30 | 60 |
|---|---|---|---|---|---|---|---|---|---|
| วันนี้ | +0.75 | +0.55 | +0.43 | +0.41 | −1.68 | −1.76 | −2.07 | −2.49 | −5.81 |
| ใหม่ | +0.75 | −0.06 | −0.71 | −0.86 | −0.87 | −1.04 | −1.68 | −2.49 | −5.81 |

ตื่น 16 ชั่วโมงจากระดับ 60 ที่ Stress 19 เทียบกับ 20 วันนี้จบที่ 66 กับ 34 สูตรใหม่จบที่ 49 กับ 46

### 2.5 ไม่มีชีพจรก็ยังแสดงตัวเลขเต็มความมั่นใจ

เมื่อตื่นแต่ไม่มีชีพจร ระบบระบาย 2.63 คะแนนต่อชั่วโมง ซึ่งใกล้กับชั่วโมงตื่นทั่วไปและยังสมเหตุผล แต่ `provisional` เป็น `false` ตายตัว (`engine.ts:523–552`) วันที่ถอดนาฬิกาทั้งบ่ายจึงดูแม่นเท่าวันปกติ

### 2.6 เทียบครึ่งวันกับทั้งวัน

- `getHealthHub` (`src/queries/health.ts:77`) เทียบนาที high stress ของวันนี้ถึงตอนนี้ กับทั้งวันของวันเดียวกันในสี่สัปดาห์ก่อน ตอนเช้าจึงขึ้นลูกศรลงสีเขียวเสมอ
- `getStress` (`health.ts:596–616`) ทำแบบเดียวกันกับแถบของวัน

Energy Bank แก้เรื่องเดียวกันนี้ไว้แล้วใน `versusUsual` (`src/queries/energyExtras.ts:65–67`) ด้วยการเทียบ ณ นาทีเดียวกัน

### 2.7 ข้อจำกัดที่แผนนี้ไม่แก้ แต่ต้องบอกผู้ใช้

Stress คืออันดับเทียบกับ 30 วันของตัวเอง ค่าเฉลี่ยระยะยาวจึงคงที่โดยโครงสร้าง (ส่วนชีพจรเฉลี่ยราว 31 ไม่ว่าใคร) เดือนที่เครียดทั้งเดือนจะกลายเป็นค่าปกติใหม่ ต้องเขียนในหน้าอธิบาย ถ้าอยากให้เห็นความเครียดเรื้อรังต้องมีจุดอ้างอิงที่ไม่เลื่อน ดูข้อ 9

## 3. ความรู้ที่ต้องใช้

### 3.1 ช่องและบริบท

วันหนึ่งแบ่งเป็นช่องละ 6 นาทีจากเที่ยงคืนตามเวลาท้องถิ่น (240 ช่อง วันที่เปลี่ยนเวลามี 230 หรือ 250) `slotContext` ให้บริบทตามลำดับ: workout, exercise, หลับ REM/deep, หลับอื่น, awake

ช่องที่ไม่มีค่าชีพจรเลยเติมจากเพื่อนบ้านไม่เกินสองช่อง (`gapFill`) ช่องที่มีชีพจรแต่กำลังเดินห้ามเติม ไม่อย่างนั้นการเดินจะได้ค่าจากก่อนและหลังเดินกลับมา

### 3.2 นาทีนิ่ง

นาทีที่มีชีพจร ไม่มีก้าวในนาทีนั้นและสองนาทีข้างเคียง ไม่อยู่ในการออกกำลังกาย และไม่อยู่ใน session การนอน เก็บเป็น series `still_hr` (null ทุกนาทีที่ไม่ใช่) อ่านใน stage 2 ผ่าน `inputs.stillHr`

**กติกาของช่อง**: ใช้ช่องได้เมื่ออย่างน้อยครึ่งหนึ่งของนาทีที่มีชีพจรเป็นนาทีนิ่ง ห้ามใช้กติกา "อย่างน้อย 3 จาก 6 นาที" เพราะข้อมูลจริงบางช่วงมีค่าทุก 5–10 นาที (ADR 0001) ช่องหนึ่งจึงมีได้แค่ค่าเดียว ช่องแบบนั้นถ้าไม่มีก้าวก็ถือว่านิ่ง

### 3.3 จากชีพจรเป็น Stress

1. รวม histogram ของ 30 วัน (รวมวันนี้) เป็นการกระจายสะสม
2. หาอันดับของชีพจรในช่อง (0–1) แล้วผ่านเส้นโค้ง: อันดับ 0.5 → 30, 0.75 → 45, 0.9 → 60, 0.97 → 85, 1 → 100
3. ถ้ามี HRV ใน 36 นาทีก่อนหน้า (กลางคืน Fitbit เขียนทุก 5 นาที) ให้น้ำหนัก 40% กับ HRV เทียบ baseline 30 วัน

ต้องเปลี่ยนการกระจายที่ใช้เทียบด้วย ไม่ใช่แค่ตัวค่า ถ้าเอานาทีนิ่งไปเทียบกับการกระจายที่รวมการเดิน ค่าจะต่ำเกินจริงทั้งวัน

### 3.4 ระบบอื่นทำอย่างไร

- Garmin วัดความเครียดเฉพาะช่วงไม่เคลื่อนไหวและไม่วัดระหว่างกิจกรรมที่จับเวลา ([คู่มือ vívoactive](https://www8.garmin.com/manuals/webhelp/vivoactive4_4S/EN-GB/GUID-9282196F-D969-404D-B678-F48A13D8D0CB.html), [เมื่อไม่มีค่า](https://www8.garmin.com/manuals/webhelp/vivosport/EN-US/GUID-418B6394-73C4-4EA1-A1FF-B3A4147C9578.html))
- Firstbeat แยกความเครียด การฟื้นตัว และกิจกรรมทางกาย เป็นคนละสถานะ ([white paper](https://www.firstbeat.com/wp-content/uploads/2015/10/Stress-and-recovery_white-paper_20145.pdf))
- หลังปั่นจักรยานระดับปานกลางสองรอบ รอบละ 16 นาที ช่วงห่างระหว่างการเต้นของหัวใจยังสั้นกว่าตอนพัก 12% ที่นาทีที่ 30 และ 9% ที่นาทีที่ 45 ([Wang 2011](https://pmc.ncbi.nlm.nih.gov/articles/PMC3191103) ศึกษาคนสุขภาพดี 20 คน อายุเฉลี่ย 51 และผู้ป่วยโรคหลอดเลือดหัวใจ 89 คน อายุเฉลี่ย 58) ชีพจรที่ชดเชยหลังออกกำลังจึงอยู่นานกว่า 30 นาทีได้ 30 นาทีเป็นค่าที่แผนเลือกเพื่อไม่ทิ้งเวลาตื่นมากเกินไป ไม่ใช่ค่าที่งานวิจัยกำหนด

### 3.5 Energy Bank ใช้ Stress คนละตัว

Energy Bank ต้องจ่ายพลังงานให้การเดินด้วย จึงใช้ `raw` ซึ่งเป็นชีพจรเฉลี่ยทุกนาทีเทียบกับการกระจายของตอนตื่นทั้งหมด (`inactiveHR`) ตามเดิม ห้ามเปลี่ยนเป็นนาทีนิ่ง ไม่อย่างนั้นการเดินทุกครั้งจะได้อันดับ 1 และระบายเต็มอัตรา

- หลับ: ชาร์จ 80 คะแนนต่อเป้าหมายการนอน ช้าลงตาม Stress
- ตื่น: ชาร์จสูงสุด 15 คะแนนต่อวันตื่น ระบายจาก 60 คะแนนต่อวันตื่น × `1.015^S − 0.9`
- ใกล้ปลาย: ชาร์จช้าลงเหนือ 60 ระบายช้าลงใต้ 40 ด้วย `1.05^…`

`inactiveHR` ยังใช้กับ HR dip ของ Sleep Performance (phase 05) ด้วย อย่าเปลี่ยนความหมายของมัน ให้เพิ่ม `stillHR` แยก

## 4. โค้ดที่จะแก้

### 4.1 `src/core/engine/stress.ts`

ก่อน (`:22–23`):

```ts
/** Any span overlapping [s, e] (inclusive, as the source). Timelines here hold one day's spans, so a scan is enough. */
const overlaps = (xs: readonly Span[], s: number, e: number) => xs.some((x) => x.endTs >= s && x.startTs <= e);
```

หลัง:

```ts
/** Any span overlapping [s, e), half-open on both sides: a workout that ends at 10:00 leaves the slot from 10:00 alone. */
const overlaps = (xs: readonly Span[], s: number, e: number) => xs.some((x) => x.endTs > s && x.startTs < e);

/** The heart takes a while to settle: still minutes this long after a workout are its cool-down, not stress. */
export const COOL_DOWN_S = 30 * 60;
/** Whether a slot starts inside the cool-down of a workout that ended before it. */
export const coolingDown = (tl: Timeline, s: number): boolean => tl.workouts.some((w) => w.endTs <= s && s - w.endTs < COOL_DOWN_S);

/**
 * The slot's still minutes when it is mostly still: at least half the minutes that hold a reading (sparse heart rate may
 * hold one). Else null: the person was moving.
 */
export const stillMinutes = (still: readonly number[], minutes: readonly number[]): readonly number[] | null =>
  still.length > 0 && still.length * 2 >= minutes.length ? still : null;
```

ใน `slotContext` เปลี่ยนเงื่อนไขของ stage เป็นแบบเดียวกัน: `g.endTs > s && g.startTs < e`

### 4.2 `src/core/engine/energyBank.ts`

ก่อน (ตัวฟังก์ชัน `energyStep` `:32–46`):

```ts
  const S = a.rawStress;
  const sleep = a.context === "otherSleep" || a.context === "remAndDeepSleep";
  const charging = sleep || (S != null && S < 20);
  const base = sleep ? 80 / a.sleepGoalS : (charging ? 15 : 60) / a.awakeS;
  let delta: number;
  if (S == null) delta = base * 0.7 * 360;
  else if (charging) {
    const k = Math.pow(0.93, S - 5) + 0.1;
    delta = k <= 1 ? base * k * 360 : base * 360;
  } else {
    const k = S > 100 ? Math.pow(1.0115059614181519, S) + 0.40839999914 : Math.pow(1.0150359869003296, S) - 0.89999997615;
    delta = base * k * 360;
  }
  const cap = Math.min(1, Math.pow(1.05, charging ? -(e - 60) : e - 40));
  return clamp(e + (charging ? 1 : -1) * delta * cap, 1, 100);
```

หลัง:

```ts
/** A waking slot charges at a raw stress of REST or less and drains at LOAD or more; between them the rate moves in a straight line. */
export const REST = 10;
export const LOAD = 30;

const chargeK = (S: number) => Math.min(1, 0.93 ** (S - 5) + 0.1);
const drainK = (S: number) => 1.0150359869003296 ** S - 0.89999997615;

/** Points a second a waking slot adds (negative: takes) at raw stress `S`, 0 to 100, on a day awake for `awakeS` seconds. */
export function awakeRate(S: number, awakeS: number): number {
  const up = (15 / awakeS) * chargeK(Math.min(S, REST));
  const down = (60 / awakeS) * drainK(Math.max(S, LOAD));
  if (S <= REST) return up;
  if (S >= LOAD) return -down;
  return up - ((S - REST) / (LOAD - REST)) * (up + down);
}

/**
 * One slot's step from level `e`: a sleep slot charges at 80 per sleep goal, slower with stress; a waking one follows
 * awakeRate; without stress, 70 % of the full rate (charging asleep, draining awake). Charging slows above 60 and
 * draining below 40. The source switched from charging to draining at a stress of 20 (docs/adr/0007).
 */
export function energyStep(e: number, a: { context: SlotContext; rawStress: number | null; sleepGoalS: number; awakeS: number }): number {
  const S = a.rawStress;
  const sleep = a.context === "otherSleep" || a.context === "remAndDeepSleep";
  const rate = sleep ? (80 / a.sleepGoalS) * (S == null ? 0.7 : chargeK(S)) : S == null ? (-60 / a.awakeS) * 0.7 : awakeRate(S, a.awakeS);
  const cap = Math.min(1, 1.05 ** (rate > 0 ? 60 - e : e - 40));
  return clamp(e + rate * SLOT_S * cap, 1, 100);
}
```

เพิ่มค่าคงที่:

```ts
/** Waking hours without a heart rate from which a day's level is an estimate: the drain in them is assumed. */
export const BLIND_S = 3 * 3600;
```

เงื่อนไข `S > 100` เดิมไม่มีทางเกิด เพราะ `slotStress` ไม่เกิน 100 จึงตัดออก

### 4.3 stage 1 เก็บการกระจายของนาทีนิ่ง

`src/pipeline/types.ts` ใน `EngineDayAggs`:

```ts
  /** Version 45: the day's sitting-still minutes with their histogram (awake, no steps within two minutes, no workout or its cool-down), for Stress. */
  stillHR?: Agg | null;
```

`src/pipeline/stage1.ts` ให้ `engineDay` รับ `still: (number | null)[]` (คือ `r.still` จาก `stage1Day`) แล้วเพิ่มใน object `day` ต่อจาก `inactiveHR`:

```ts
    stillHR: r4(combinedAgg(still.filter((v, m): v is number => v != null && !coolingDown(tl, b.start + m * 60)), true)),
```

`src/pipeline/engine.ts`: `DayAggRow` และ `push(e.aggs, …)` ใน `foldEngineDay` เพิ่ม `stillHR`

### 4.4 `src/pipeline/engine.ts` ให้คะแนนช่อง

แทน `Slot` และ `slotsOfDay` ทั้งก้อน:

```ts
/** One 6-minute slot: its start, context, display stress and raw stress for Energy Bank. */
type Slot = { ts: number; context: SlotContext; display: number | null; raw: number | null };

/**
 * Day D's slots on its local-midnight grid (stress.ts), against the 30 days' HRV and heart rate up to and including D.
 * - `display`, the Stress people see: a sleeping slot's heart rate, or a waking slot's sitting-still minutes, on the
 *   still minutes' distribution. A slot of movement or of a workout's cool-down has none; a slot without a reading takes
 *   its neighbours'.
 * - `raw`, for Energy Bank: every slot's mean heart rate on the whole waking day's distribution, movement included, for
 *   walking about does cost energy.
 * The HRV is the latest within 36 minutes (a workout's mean HRV in a workout slot).
 */
function slotsOfDay(f: Fold, d: Day, data: Data, inputs: Inputs): { slots: Slot[]; referenceHr: number | null } {
  const e = f.engine;
  const a = d.s1.engine;
  const sessions = touching(data.sessions, d.start - HRV_LOOKBACK_S, d.end);
  const tl = timeline({
    sessions,
    segments: sessions.flatMap((s) => (inputs.segments.get(s.id) ?? []).map((g) => ({ ...g }))),
    workouts: touching(data.exercises, d.start - COOL_DOWN_S, d.end),
  });
  const recent: DayAggRow[] = [...e.aggs.slice(-29), { averageHRV: a?.averageHRV ?? null, inactiveHR: a?.inactiveHR ?? null, stillHR: a?.stillHR ?? null }];
  const hrvBase = chanMerge(recent.flatMap((x) => (x.averageHRV ? [x.averageHRV] : [])));
  const pooled = (key: "inactiveHR" | "stillHR") => {
    const aggs = recent.flatMap((x) => x[key] ?? []);
    const hist = mergeHist(aggs.flatMap((x) => (x.hist ? [x.hist] : [])));
    return { cdf: hist.length ? cdfOf(hist) : null, mean: chanMerge(aggs)?.avg ?? null };
  };
  const awake = pooled("inactiveHR");
  const still = pooled("stillHR");
  const hrv: [number, number][] = [...e.hrvPrev, ...(a?.hrv ?? []).map(([o, ms]): [number, number] => [d.start + o, ms])];
  const starts = slotsOf(d.start, d.end);
  const contexts = starts.map((s) => slotContext(tl, s, s + SLOT_S));
  const perSlot = (minutes: (number | null)[]) =>
    starts.map((s) => {
      const lo = Math.round((s - d.start) / 60);
      return minutes.slice(lo, lo + SLOT_S / 60).filter((v): v is number => v != null);
    });
  const all = perSlot(inputs.hrSeries?.get(d.day) ?? []);
  const sitting = perSlot(inputs.stillHr.get(d.day) ?? []);
  const meanHr = gapFill(all.map((xs) => mean(xs)));
  // Movement and cool-down stay empty; only a slot nothing was read in is filled.
  const readable = starts.map((s, i) => (contexts[i] !== "awake" ? slotHr(all[i]) : coolingDown(tl, s) ? null : slotHr(stillMinutes(sitting[i], all[i]) ?? [])));
  const shownHr = gapFill(readable).map((v, i) => (readable[i] == null && (all[i].length || coolingDown(tl, starts[i])) ? null : v));
  const slots = starts.map((s, i): Slot => {
    const end = s + SLOT_S;
    const context = contexts[i];
    const latest = hrv.findLast(([t]) => t > s - HRV_LOOKBACK_S && t < end)?.[1] ?? null;
    const ebReading = context === "workout" ? mean(hrv.filter(([t]) => t >= s - HRV_LOOKBACK_S && t < end).map(([, ms]) => ms)) : latest;
    return {
      ts: s,
      context,
      display: displayStress(slotStress({ hr: shownHr[i], cdf: still.cdf, hrv: latest, hrvBase }), context),
      raw: slotStress({ hr: meanHr[i], cdf: awake.cdf, hrv: ebReading, hrvBase }),
    };
  });
  return { slots, referenceHr: still.mean };
}
```

แทน `scoreEngineStress`:

```ts
/** The engine's Stress row and series for day D (0–100), and the slots Energy Bank runs on. */
export function scoreEngineStress(f: Fold, d: Day, data: Data, inputs: Inputs) {
  const e = f.engine;
  const { slots, referenceHr } = slotsOfDay(f, d, data, inputs);
  const shown = slots.filter((s) => s.display != null);
  // The day's numbers are its waking ones: asleep the score is near 0, so a long night would hide a hard day.
  const waking = shown.filter((s) => !isSleepSlot(s.context));
  const today = daysBetween("1970-01-01", d.day);
  const average = waking.length ? mean(waking.map((s) => s.display!)) : null;
  const sleepAverage = mean(shown.filter((s) => isSleepSlot(s.context)).map((s) => s.display!));
  if (average != null) {
    if (e.stressFirst == null) e.stressFirst = today;
    e.stressDays++;
  }
  const LEVELS = ["low", "medium", "high"] as const;
  const hours = Array.from({ length: Math.ceil((d.end - d.start) / 3600) }, (): [number, number, number] => [0, 0, 0]);
  for (const s of waking) hours[Math.floor((s.ts - d.start) / 3600)][LEVELS.indexOf(stressLevel(s.display!))] += SLOT_S / 60;
  const mins = (i: 0 | 1 | 2) => hours.reduce((a, h) => a + h[i], 0);
  let longestHigh: StressRow["longestHigh"] = null;
  let run: number | null = null;
  slots.forEach((s, i) => {
    const high = !isSleepSlot(s.context) && s.display != null && s.display >= 60;
    if (high && run == null) run = i;
    if ((!high || i === slots.length - 1) && run != null) {
      const endI = high ? i + 1 : i;
      const minutes = (endI - run) * (SLOT_S / 60);
      if (!longestHigh || minutes > longestHigh.minutes) longestHigh = { start: slots[run].ts, minutes };
      run = null;
    }
  });
  const last = shown.at(-1);
  const r1 = (x: number | null) => (x == null ? null : roundHalfAway(x, 1));
  const row: StressRow = {
    provisional: average != null && !calibrated(e.stressFirst ?? today, today, e.stressDays, STRESS_CALIBRATION_DAYS),
    average: r1(average),
    lowMin: mins(0),
    mediumMin: mins(1),
    highMin: mins(2),
    sleepAverage: r1(sleepAverage),
    hours,
    latest: last ? { ts: last.ts, value: roundHalfAway(last.display!, 1) } : null,
    longestHigh,
    referenceHr: r1(referenceHr),
  };
  e.hrvPrev = (d.s1.engine?.hrv ?? []).map(([o, ms]): [number, number] => [d.start + o, ms]);
  return { row, series: perMinute(d, slots, (s) => s.display), slots };
}
```

ใน `scoreEngineEnergyBank`:

```ts
    if (s.raw == null && !isSleepSlot(s.context)) blindS += SLOT_S;   // before energyStep
    // …
    // A walk drains as activity; only a still, tense stretch is stress.
    const kind: Drain["kind"] = w ? "workout" : s.display != null && s.display >= 60 ? "stress" : "activity";
    // …
    provisional: blindS >= BLIND_S,
```

`StressRow` ใน `src/pipeline/types.ts`:

```ts
/** Stress, 0–100 (the training scorer's own row keeps halo's 0–3). Since version 45 every field but `sleepAverage` and `latest` counts waking, sitting-still slots only. */
export type StressRow = {
  provisional: boolean;
  average: number | null;
  lowMin: number;
  mediumMin: number;
  highMin: number;
  /** The mean over the day's sleeping slots. */
  sleepAverage?: number | null;
  /** Low, medium and high minutes in each hour since local midnight, so today compares with other days by the same time. */
  hours?: [number, number, number][];
  latest: { ts: number; value: number } | null;
  longestHigh: { start: number; minutes: number } | null;
  referenceHr: number | null;
};
```

### 4.5 หน้าจอเทียบ ณ เวลาเดียวกัน

`src/queries/common.ts`:

```ts
/** A day's waking minutes at each level in its first `hours` hours: what another day had by the time today has reached. */
export function stressBy(st: StressRow, hours: number) {
  const sum = (i: 0 | 1 | 2) => (st.hours ?? []).reduce((a, h, k) => a + h[i] * Math.min(1, Math.max(0, hours - k)), 0);
  return { lowMin: sum(0), mediumMin: sum(1), highMin: sum(2) };
}

/** How far into its day a row's heart rate reaches, in hours: all of a past day, today up to the last reading. */
export const hoursSoFar = (row: DayRow | undefined, start: number, isToday: boolean) =>
  isToday && row?.s1?.lastHrTs != null ? (row.s1.lastHrTs + 60 - start) / 3600 : 25;
```

และใน `stressNow` ให้ดูค่าล่าสุดของวันนี้ก่อนค่าเฉลี่ย เพราะก่อนตื่นยังไม่มีค่าเฉลี่ย:

```ts
  if (isToday && st?.latest) return ok({ value: st.latest.value, level: stressLevel(st.latest.value), at: ms(st.latest.ts), dayAverage: false }, st.provisional);
  if (!st || st.average == null) return none("no_data");
```

`src/queries/health.ts` ใน `getHealthHub`:

```ts
  // The same weekday's high stress by this time of day, not over its whole day.
  const soFar = hoursSoFar(row, dayStartOf(ctx, today), true);
  const sameDays = [7, 14, 21, 28].flatMap((k) => {
    const s = rows.get(addDays(today, -k))?.stress;
    return s && s.average != null ? [stressBy(s, soFar).highMin] : [];
  });
```

ใน `getStress`:

```ts
  const soFar = hoursSoFar(row, start, isToday);
  const sameStress = [7, 14, 21, 28].flatMap((k) => {
    const s = rows.get(addDays(day, -k))?.stress;
    return s && s.average != null ? [stressBy(s, soFar)] : [];
  });
  const typicalOf = (pick: (x: ReturnType<typeof stressBy>) => number) => meanSd(sameStress.map(pick)).mean ?? 0;
```

`hours` เก็บนาทีของแต่ละระดับแยกรายชั่วโมงในแถวคะแนน จึงเทียบได้โดยไม่ต้องโหลด series ของสี่วัน

## 5. ขั้นตอนทำ

1. แก้ `stress.ts` และ `energyBank.ts` กับเทสต์ในข้อ 6.1 แล้วรันสองไฟล์นั้น
2. เพิ่ม `stillHR` ใน stage 1 และ Fold
3. แทน `slotsOfDay` และ `scoreEngineStress` แล้วเพิ่ม `blindS` ใน Energy Bank
4. แก้ queries แล้วเปิดหน้า Stress, Health hub และการ์ดใน Home
5. เพิ่ม `SCORING_VERSION` และแก้ hash ตามภาคผนวก B
6. แก้ข้อความ 8 ภาษา เขียน ADR
7. รันข้อมูลตัวอย่างก่อนและหลัง (ภาคผนวก A7) เทียบกับตารางในข้อ 6.3

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/core/engine/stress.test.ts` ใน `describe("slots")`:

```ts
  it("a slot that only touches a workout, a night or a stage is outside it", () => {
    const tl = timeline({ sessions: [{ id: "n", startTs: 0, endTs: 3600 }], segments: [{ sessionId: "n", startTs: 0, endTs: 3600, stage: "deep" }], workouts: [{ startTs: 7200, endTs: 10_800 }] });
    expect(slotContext(tl, 3600, 3960)).toBe("awake");
    expect(slotContext(tl, 6840, 7200)).toBe("awake");
    expect(slotContext(tl, 7200, 7560)).toBe("workout");
    expect(slotContext(tl, 10_800, 11_160)).toBe("awake");
  });
  it("a workout's cool-down lasts half an hour from its end", () => {
    const tl = timeline({ sessions: [], segments: [], workouts: [{ startTs: 0, endTs: 3600 }] });
    expect([3240, 3600, 5040, 5400].map((s) => coolingDown(tl, s))).toEqual([false, true, true, false]);
  });
  it("a slot is still when at least half its read minutes are, however few were read", () => {
    expect(stillMinutes([70, 71, 72], [70, 71, 72, 90, 91, 92])).toEqual([70, 71, 72]);
    expect(stillMinutes([70, 71], [70, 71, 90, 91, 92, 93])).toBeNull();
    expect(stillMinutes([70], [70])).toEqual([70]); // a reading every 10 minutes
    expect(stillMinutes([], [90])).toBeNull();
  });
```

ใน `describe("Energy Bank")`:

```ts
  it("awake: no jump anywhere on the scale; calm turns into drain near 15", () => {
    const step = (S: number) => at(50, "awake", S) - 50;
    for (let S = 0; S < 100; S++) expect(Math.abs(step(S + 1) - step(S))).toBeLessThan(0.03);
    expect(step(14)).toBeGreaterThan(0);
    expect(step(15)).toBeLessThan(0);
    // The source's rates still hold where it was sure: at rest, and from 30 up.
    expect(step(5)).toBeCloseTo((15 / 57_600) * 360, 6);
    expect(step(60)).toBeCloseTo(-(60 / 57_600) * (1.0150359869003296 ** 60 - 0.89999997615) * 360, 6);
  });
```

`src/pipeline/stressStill.test.ts` (ไฟล์ใหม่ วันจำลองทั้งวันผ่าน pipeline จริง):

```ts
// Stress reads sitting-still minutes only (docs/adr/0007), on synthetic days: a night, desk hours at 70–74 bpm, a walk
// nobody recorded, one tense hour at the desk, and a workout with its cool-down.
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type HrSample, type Profile, type StepsMinute } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline } from "@/pipeline";

const TZ = "UTC";
const TODAY = "2026-10-07";
const DAYS = 14;
const dayAt = (i: number) => addDays(TODAY, i - DAYS + 1);
const PROFILE: Profile = { birthDate: "1990-06-01", sex: "male", maxHr: 184, heightCm: 178, timeZone: TZ };
const WALK = [720, 760];
const TENSE = [900, 960];
const RUN = [1080, 1125];
/** The band is off from 09:00 to 13:00 on this day. */
const OFF_DAY = 12;
const inside = (m: number, [a, b]: number[]) => m >= a && m < b;
const bpmAt = (m: number) =>
  m < 420 || m >= 1380 ? 54 : inside(m, WALK) ? 100 : inside(m, TENSE) ? 90 : inside(m, RUN) ? 150 : inside(m, [1125, 1155]) ? 100 - (m - 1125) / 2 : 70 + (m % 5);

let store: MemoryStore;
beforeAll(async () => {
  store = new MemoryStore();
  await store.setProfile(PROFILE);
  for (let i = 0; i < DAYS; i++) {
    const day = dayAt(i);
    const t0 = localMidnight(day, TZ);
    const hr: HrSample[] = [];
    const steps: StepsMinute[] = [];
    for (let m = 0; m < 1440; m++) {
      if (i === OFF_DAY && inside(m, [540, 780])) continue;
      hr.push({ ts: t0 + m * 60, bpm: bpmAt(m) });
      if (inside(m, WALK)) steps.push({ ts: t0 + m * 60, v: 105 });
    }
    await store.putHr(hr);
    await store.putSteps(steps);
    await store.upsertMetrics([{ ...emptyMetrics(day), rhrBpm: 54 }]);
    const s = { id: `n${i}`, day, startTs: t0 - 3600, endTs: t0 + 7 * 3600, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 480, awakeMin: 0, deepMin: 90, lightMin: 290, remMin: 100 };
    await store.upsertSessions([s as never], [{ sessionId: s.id, startTs: s.startTs, endTs: s.endTs, stage: "light" } as never]);
    await store.upsertExercises([{ id: `x${i}`, day, startTs: t0 + RUN[0] * 60, endTs: t0 + RUN[1] * 60, type: "RUNNING", name: null, calories: null, distanceM: null }]);
  }
  await runPipeline(store, PROFILE, { today: TODAY });
}, 60_000);

const row = async (i: number) => (await store.getScores(dayAt(i)))!;
const D = 11;

describe("Stress on still minutes", () => {
  it("shows none on a walk, in a workout or in its cool-down, and scores the tense hour high", async () => {
    const xs = (await store.getSeries(dayAt(D), "stress"))!;
    const part = (a: number, b: number) => xs.slice(a, b);
    for (const v of [...part(WALK[0], WALK[1] - 4), ...part(RUN[0], RUN[1] + 30)]) expect(v).toBeNull();
    for (const v of part(TENSE[0], TENSE[1])) expect(v).toBeGreaterThanOrEqual(60);
    for (const v of part(480, 700)) expect(v).toBeLessThan(60);
  });

  it("the day's numbers are its waking ones", async () => {
    const st = (await row(D)).stress!;
    const xs = (await store.getSeries(dayAt(D), "stress"))!;
    const waking = xs.slice(420, 1380).filter((v): v is number => v != null);
    expect(st.average).toBeCloseTo(waking.reduce((a, b) => a + b, 0) / waking.length, 0);
    expect(st.lowMin + st.mediumMin + st.highMin).toBe(waking.length);
    expect(st.highMin).toBe(60);
    expect(st.longestHigh).toMatchObject({ minutes: 60 });
    expect(st.sleepAverage).toBeLessThan(5);
    expect(st.hours!.map((h) => h[2]).findIndex((h) => h > 0)).toBe(15);
  });

  it("Energy Bank still pays for the walk, as activity", async () => {
    const eb = (await row(D)).energy_bank!;
    if (eb.reason !== null) throw new Error(eb.reason);
    const t0 = localMidnight(dayAt(D), TZ);
    const xs = (await store.getSeries(dayAt(D), "energy_bank"))!;
    expect(xs[WALK[0]]! - xs[WALK[1]]!).toBeGreaterThan(1);
    expect(eb.topDrains.find((x) => x.start < t0 + WALK[1] * 60 && x.end > t0 + WALK[0] * 60)?.kind).toBe("activity");
    expect(eb.provisional).toBe(false);
  });

  it("four waking hours without the band make the day's Energy Bank an estimate", async () => {
    expect((await row(OFF_DAY)).energy_bank).toMatchObject({ reason: null, provisional: true });
  });
});
```

### 6.2 เทสต์เดิมที่ต้องแก้

`src/core/engine/stress.test.ts` "context by overlap": ช่อง 1440–1800 แค่แตะช่วง deep ที่เริ่ม 1800 จึงเป็น `otherSleep` แล้ว ให้ตรวจ `remAndDeepSleep` ที่ 1800–2160 แทน

### 6.3 ผลที่ได้ตอนลอง

เทสต์ผ่าน ยกเว้นสองอย่างที่คาดไว้: `src/i18n/i18n.test.ts` (ข้อความ Strain ของ phase 06 ยังไม่ได้แปลในสำเนาที่ลอง) และ golden fingerprint ซึ่งต้องแก้ hash คอลัมน์ที่ขยับ (เมื่อทำต่อจาก phase 07):

| คอลัมน์ | hash ใหม่ |
|---|---|
| `daily_scores.stress` | `324b916fc75ab86c` |
| `daily_scores.energy_bank` | `10bb8b940773dc64` |
| `intraday_series.stress` | `26964928b9e31bb4` |
| `intraday_series.energy_bank` | `2429174e1d79754d` |
| `daily_scores.scoring_version` | `9696bffbe9606c85` |

Recovery, Sleep, Training และ Pulse Age ต้องไม่ขยับ

ข้อมูลตัวอย่าง 180 วัน (ค่าเฉลี่ยต่อวัน):

| ค่า | ก่อน | หลัง |
|---|---|---|
| Stress เฉลี่ยของวัน | 30.1 (รวมตอนหลับ) | 36.2 ตอนตื่น, 16.7 ตอนหลับ |
| นาที low / medium / high | 799 / 460 / 117 | 171 / 208 / 63 |
| Energy Bank ตอนตื่น / สิ้นวัน | 65.9 / 29.4 | 65.2 / 28.5 |
| Energy ชาร์จ / ระบาย | 43.3 / 43.1 | 42.7 / 42.5 |
| ตัวระบายสามอันดับแรกที่เป็น stress / activity / workout | 148 / 274 / 92 | 68 / 362 / 85 |
| วันที่ Energy Bank เป็นค่าประมาณ | 0 | 2 (วันที่นาฬิกาหลุด) |

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

`docs/adr/0007-stress-reads-sitting-still-minutes.md`:

```md
# Stress reads sitting-still minutes, and Energy Bank has no step at 20

The Pulse engine follows a reference study, and its Stress ranks every waking minute outside a recorded workout by heart rate. Walking to lunch ranks high, so on the sample data 55 % of the high-stress stretches are movement, and the day's average falls with a longer night because sleep is averaged in. We leave the study here: the Stress people see reads only minutes spent still, ranks them among the still minutes of the last 30 days, leaves out the half hour after a workout, and averages waking time only, with sleep kept apart. Energy Bank keeps the study's Stress, because walking does cost energy, but its rate now moves in a straight line between a stress of 10 and one of 30. The study switches from charging to draining at 20, where a day at 19 ends 32 points above a day at 20.

## Considered options

- **Hide movement but keep ranking against the whole waking day.** Still minutes then rank low all day, and hardly anything reads high.
- **Take the walking out with a model of heart rate by steps.** It needs a fitted curve per person and fails on stairs, bags and sparse data.
- **Keep sleep in the day's average.** The number is then partly a measure of how long the night was.
- **Use still minutes for Energy Bank too.** Every walk would rank at the very top and drain at the highest rate.

## Consequences

- The Stress chart has gaps while a person moves and for half an hour after a workout. They mean "not measured".
- The day's average rises for most people, because low sleeping values no longer pull it down.
- Stress still compares a person with their own last 30 days, so a tense month becomes the new normal. The explainer says so.
- The whole history is rescored once.
```

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 7 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `howItWorks:stress.s0R0Detail` | Each 6-minute stretch of the day you spend sitting still, or asleep. |
| `howItWorks:stress.s0R2Term` | Moving about |
| `howItWorks:stress.s0R2Detail` | Left out: no stress is shown while you walk, during a workout, or in the half hour after one while your heart settles. |
| `howItWorks:stress.s0R3Detail` | Your heart rate while sitting still over the last 30 days, and your 30-day HRV. |
| `howItWorks:stress.s1P0` | Each 6-minute stretch’s heart rate is placed among your sitting-still heart rates of the last 30 days: the higher it ranks, the higher the stress. Where an HRV reading counts, 40% of the score comes from it instead, against your 30-day HRV: lower than usual reads as more stress. Today Pulse shows the latest reading; past days show the average of your waking time. |
| `howItWorks:stress.s2R2Detail` | High: well above your usual heart rate while you sit still. |
| `howItWorks:stress.s3P0` | Stress needs 5 days of data and is Provisional until your data spans 30 days. It reads heart rate and HRV, so caffeine, heat or illness raise it too. It compares you with your own last 30 days, so a month of high stress becomes your new normal. It is not a measure of how you feel. |
| `howItWorks:energyBank.s0R1Detail` | How high your heart rate is for you in each 6 minutes, walking included: calm time charges a little, higher stress drains. |
| `howItWorks:energyBank.s1R1Detail` | Stress under about 15 charges, by up to 15 points over a full waking day. |
| `howItWorks:energyBank.s1R2Detail` | Above that it drains, faster the higher the stress: about 40 points over a full waking day at 30. |
| `howItWorks:energyBank.s3P0` | เติมท้าย: "After three waking hours without your band the level is an estimate." |
| `health:info.stressIntro` | Stress Monitor shows how hard your body is working while you sit still, from 0 to 100, every few minutes. It compares your heart rate with your usual one at rest in the daytime, and at night your HRV with its usual level. |
| `health:info.stressNote` | Walking, workouts and the half hour after a workout are left out, so moving never counts as stress. Stress is provisional until your data spans 30 days. |
| `health:stress.chartInfoBody` | Body activation every 6 minutes, from 0 to 100, while you sit still or sleep. Gaps are times you were moving or had just worked out. |
| `health:stress.levelsInfoBody` | Waking time spent still at low, medium and high stress. The faded bar is your usual split on this weekday, up to the same time today. |
| `health:stress.trendInfoBody` | Average activation across each day's waking, still time over the last 30 days. Days without enough data remain gaps. |
| `health:hub.vsTypical` | `vs. {{weekday}} by now` |

placeholder `{{weekday}}` ต้องคงไว้ในทุกภาษา

### 7.3 เอกสาร

- `docs/engine.md`: เพิ่มใน Fixes ว่า Stress และอัตราของ Energy Bank ต่างจาก study ตาม ADR 0007
- `CONTEXT.md`: เพิ่มหัวข้อ Stress: **Still minute** (นาทีที่ตื่น ไม่มีก้าว ไม่อยู่ในการออกกำลังกายหรือครึ่งชั่วโมงหลังจากนั้น) และ "_Avoid_: resting minute, inactive minute"
- `docs/design/spec.md` ส่วนของกราฟ Stress: ช่องว่างหมายถึงเคลื่อนไหวหรือเพิ่งออกกำลังกาย

## 8. เสร็จเมื่อ

- [ ] เดิน 40 นาทีโดยไม่บันทึกแล้วกราฟ Stress ว่างในช่วงนั้น แต่ Energy Bank ลดลงและแสดงเป็น Activity
- [ ] ค่าเฉลี่ยของวันไม่เปลี่ยนเมื่อเพิ่มชั่วโมงนอนโดยตอนตื่นเหมือนเดิม
- [ ] ไม่มีจุดไหนบนสเกล 0–100 ที่อัตราของ Energy Bank กระโดด
- [ ] ตอนเช้าของวันนี้ Health hub ไม่ขึ้นลูกศรลงเพียงเพราะวันยังไม่จบ
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน รวมถึง hash ใหม่และการแปลครบ 8 ภาษา
- [ ] ดูวันจริงบนเครื่องอย่างน้อยสามวัน: วันทำงาน วันออกกำลังกาย และวันที่ถอดนาฬิกา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **วันที่เคลื่อนไหวทั้งวัน** (ทำงานยืน เลี้ยงเด็ก) จะมีค่า Stress น้อยลงมาก ข้อมูลตัวอย่างมีเวลาที่ให้คะแนนได้เฉลี่ยราว 7 ชั่วโมง 20 นาทีต่อวันตื่น ถ้าอยากให้กราฟเต็มกว่านี้ ปรับหน้ากากจาก "สองนาทีข้างเคียง" เป็นหนึ่งนาทีได้ที่ `stressConfig.stillWindowMin` แต่ค่านี้ใช้ร่วมกับชีพจรตอนนั่งของ Day Strain จึงต้องแยกตัวแปรก่อน
- **30 นาทีหลังออกกำลังกาย** เป็นค่าที่แผนเลือก ถ้าเดินเล่น 10 นาทีที่บันทึกไว้ทำให้หายไปครึ่งชั่วโมงมากเกินไป ให้คิดคูลดาวน์เป็นสัดส่วนของความยาว เช่น เท่ากับเวลาที่ออกกำลังกายแต่ไม่เกิน 30 นาที
- **จุดอ้างอิงถาวร**: ถ้าอยากเห็นความเครียดสะสมข้ามเดือน ทางเลือกคือเพิ่มกราฟชีพจรตอนนั่งนิ่ง (`stillHR.avg`) รายเดือนเป็นหน่วย bpm แทนการเปลี่ยนสเกล Stress ข้อมูลมีแล้วใน stage 1
- **Training Readiness** ยังใช้ stress สเกล 0–3 ของ halo ซึ่งอ่านนาทีนิ่งเหมือนกัน แต่ใช้ baseline คนละแบบ รวมเป็นตัวเดียวได้ภายหลัง ไม่อยู่ในแผนนี้
- **`energyBand` (75/50/25)** ที่เก็บใน `energy_bank.band` ไม่มีหน้าจอไหนอ่าน และไม่ตรงกับ 67/34 ที่หน้าอธิบายใช้ ลบใน phase 12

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

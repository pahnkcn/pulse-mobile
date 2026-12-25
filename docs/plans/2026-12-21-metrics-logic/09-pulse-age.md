# Phase 09: Pulse Age และ Pace of Aging

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-24 (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูงสำหรับ Pace of Aging (ตัวเลขไม่ใช่สิ่งที่หน้าจอบอก) ปานกลางสำหรับ Pulse Age |
| ต้องทำ phase ไหนก่อน | 02 (Sleep Consistency เป็นหนึ่งในปัจจัย) และ 07 (`wornDay`) |
| phase ที่รอไฟล์นี้ | ไม่มี |
| SCORING_VERSION | เพิ่มหนึ่ง (45 → 46 ถ้าลงต่อจาก 08) |
| ADR | ต้องเพิ่ม `docs/adr/0008-pulse-age-without-birthday-jumps.md` |
| ไฟล์หลัก | `src/core/engine/pulseAge.ts`, `src/pipeline/engine.ts`, `src/queries/health.ts`, `src/screens/health/HealthspanScreen.tsx`, `HealthScreen.tsx`, `FirstAge.tsx` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

1. **Pace of Aging เปลี่ยนสูตรใหม่ทั้งหมด** วันนี้คือ Pulse Age หารด้วยอายุ ซึ่งไม่ใช่ความเร็ว ใหม่เทียบสัปดาห์นี้กับค่าเฉลี่ยครึ่งปีของตัวเอง ตรงกับข้อความที่หน้าจอเขียนอยู่แล้ว
2. **ค่าอ้างอิงตามอายุเปลี่ยนทีละนิด** วันนี้กระโดดในวันเกิดครบ 30, 40, 50, 60 ปี ได้ถึง 2.4 ปีในวันเดียว
3. **นาที cardio และ strength ต่อสัปดาห์คิดจากวันที่ใส่จริง** วันนี้วันที่ไม่ได้ใส่นับเป็นศูนย์
4. **ฝึกแรงต้านสั้นๆ ไม่ทำให้แก่ขึ้น** วันนี้ออกครั้งแรก 20 นาทีได้ Pulse Age เพิ่ม 0.66 ปี
5. **หน้ารอ Pulse Age ครั้งแรกบอกเงื่อนไขจริง** วันนี้เขียนว่า 20 วัน ทั้งที่ระบบต้องการปัจจัย 5 จาก 8 ตัว

โครงเดิมที่ยังใช้: ปัจจัย 8 ตัว, หน้าต่าง 28 วัน, ปี = `10·ln(hazard)` คูณน้ำหนักลดการนับซ้ำ, อัปเดตทุกวันอาทิตย์

## 2. ปัญหาและหลักฐาน

### 2.1 Pace of Aging ไม่ใช่ pace

`paceOf` (`src/core/engine/pulseAge.ts:195`) คืน `Pulse Age ÷ อายุ` จำกัด 0.6–1.6

- คนอายุ 30 ที่ Pulse Age 26 ได้ 0.87x ตลอดไป แม้ร่างกายกำลังแย่ลง
- คนอายุ 60 ที่ Pulse Age 56 ได้ 0.93x ความต่าง 4 ปีเท่ากันให้ตัวเลขต่างกันเพราะอายุ
- ไม่มีข้อมูลใหม่เลย เพราะคำนวณจากสองตัวเลขที่อยู่บนหน้าจอเดียวกัน

หน้าจอสัญญาอีกอย่าง: "Compares your last 30 days with your 6-month Pulse Age" (`health:healthspan.paceNormal`) และ "from your last 30 days against your last 6 months" (`insight.paceIs`) ส่วนหน้าอธิบายกลับบอกว่าเป็นการหาร (`howItWorks:pulseAge.s1P1`)

ไม้บรรทัดบนจอยาว −1.0x ถึง 3.0x แต่ค่าจริงอยู่แค่ 0.6–1.6 และป้าย "Slower / Faster vs. last week" ต้องเปลี่ยนเกิน 0.05 จึงแทบขึ้นแต่ "No change" ข้อมูลตัวอย่าง 25 สัปดาห์: ค่าทั้งหมดอยู่ระหว่าง 0.84–0.94 ทั้งที่มีช่วงฝึกหนักและช่วงพัก

### 2.2 วันเกิดเปลี่ยนคะแนน

`RHR_REF`, `VO2_REF`, `BF_REF` และเป้าก้าวเป็นตารางแบบขั้นบันไดตามช่วงอายุ ปีที่ปัจจัยให้ ณ วันก่อนและวันเกิด (ค่าของร่างกายเท่าเดิม):

| ปัจจัย | 29.99 → 30 | 39.99 → 40 | 49.99 → 50 | 59.99 → 60 |
|---|---|---|---|---|
| VO2 max 42 (ชาย) วันนี้ | +2.28 → +0.15 | +0.15 → −1.60 | −1.60 → −3.57 | −3.57 → −5.24 |
| แบบใหม่ | +1.22 → +1.22 | −0.72 → −0.72 | −2.58 → −2.58 | −4.41 → −4.41 |
| VO2 max 30 (หญิง) วันนี้ | +2.50 → +0.08 | +0.08 → −1.25 | −1.25 → −2.51 | −2.51 → −3.80 |
| แบบใหม่ | +1.48 → +1.48 | −0.59 → −0.59 | −1.88 → −1.88 | −3.15 → −3.15 |
| ก้าว 7,000 วันนี้ | | | | +0.17 → −0.19 |
| แบบใหม่ | | | | 0.00 → 0.00 |

### 2.3 วันที่ไม่ได้ใส่นับเป็นไม่ออกกำลังกาย

`weekly()` (`pulseAge.ts:164–169`) เอาผลรวมของวันที่มีข้อมูลหารด้วยสี่สัปดาห์เสมอ นิสัยเดียวกัน 180 นาที cardio ต่อสัปดาห์ (30 นาที หกวัน):

| วันที่ไม่ได้ใส่ใน 28 วัน | วันนี้ (นาที/สัปดาห์) | ปี | แบบใหม่ | ปี |
|---|---|---|---|---|
| 0 | 180 | −0.20 | 180 | −0.20 |
| 7 | 135 | +0.11 | 180 | −0.20 |
| 14 | 90 | +0.46 | 180 | −0.20 |

ผู้ใช้ใหม่ที่มีข้อมูล 14 วันก็ได้ 90 แทน 180 ตัวเลขช่วงแรกจึงแก่เกินจริงทุกคน

โค้ดเดิมของ halo ทำถูกอยู่แล้ว: `summarize` (`src/core/algorithms/healthspan.ts:271–292`) ใช้ค่าเฉลี่ยของวันที่มีข้อมูล × 7

### 2.4 ออกกำลังกายแล้วแก่ขึ้น

`strength` ไม่มี session เลย = ไม่คิดคะแนน (0 ปี) แต่พอมี session เดียว 20 นาทีใน 28 วัน = 5 นาทีต่อสัปดาห์ ได้ +0.65 ปี Pulse Age จึงเพิ่มจาก 38.08 เป็น 38.74 เพราะ hazard ที่ต่ำกว่า 10 นาทีสูงกว่า 1

งานวิจัยเทียบคนที่ฝึกกับคนที่ไม่ฝึกเลย และพบแต่ความเสี่ยงที่ต่ำลง ([Momma 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9209691/)) จุดอ้างอิงคือการไม่ฝึก

### 2.5 ข้อความไม่ตรงกับระบบ

- หน้าอธิบายบอกปัจจัย 9 ตัวและต้องมี "5 of the 9" (`s0P0`, `s3P0`) โค้ดมี 8 ตัว เพราะ cardio รวมสองโซนเป็นตัวเดียวแล้ว
- `FirstAge.tsx:19` บอกให้รอ 20 วัน เงื่อนไขจริงคือ 5 ปัจจัย และแถว "n of m measures ready" เป็น 0 เสมอ เพราะก่อนมี Pulse Age ไม่มี contributor ไหนมีค่า
- `insight.paceNone` บอกว่าต้องมี 21 วันจาก 30 ซึ่งเป็นเงื่อนไขของ halo ไม่ใช่ของสูตรที่ใช้อยู่
- การ์ดปัจจัยเขียน "6 Month avg." แต่ค่าเป็นเฉลี่ย 28 วัน (แก้ใน phase 01)
- `howItWorks:fitness.s4P0` บอกว่าค่าอ้างอิง VO2 max คือเปอร์เซ็นไทล์ที่ 75 ค่าในโค้ด (42.4 สำหรับชาย 30–39) คือเปอร์เซ็นไทล์ที่ 50 ตามตัวอย่างในหน้าเดียวกัน

## 3. ความรู้ที่ต้องใช้

### 3.1 จากค่าของร่างกายเป็นปี

แต่ละปัจจัยมีเส้นโค้ง hazard ratio ที่เท่ากับ 1 ณ ค่าอ้างอิง ปีที่เพิ่มหรือลด = `10 · น้ำหนัก · ln(hazard)` น้ำหนักลดการนับซ้ำระหว่างการนอน ก้าว cardio และชีพจรตอนพัก รวมทุกปัจจัยแล้วบวกกับอายุจริง

ปัจจัยที่ไม่มีข้อมูลให้ 0 ปี (คนละเรื่องกับ "ได้ค่าอ้างอิงพอดี" แต่ผลเท่ากัน) ต้องมีอย่างน้อย 5 ปัจจัย

### 3.2 ตารางตามอายุแบบเส้นตรง

ค่าของช่วงอายุแทนคนกลางช่วง เช่น VO2 max 42.4 ของช่วง 30–39 คือค่าของคนอายุ 35 ระหว่าง 35 กับ 45 ลากเส้นตรง นอกปลายตารางใช้ค่าคงที่ วิธีนี้ไม่เปลี่ยนข้อมูล เปลี่ยนเฉพาะการอ่าน

### 3.3 นิยามใหม่ของ Pace of Aging

`change` = ผลรวมของ (ปีของปัจจัยสัปดาห์นี้ − ค่าเฉลี่ยของปัจจัยนั้นใน 26 สัปดาห์ล่าสุด)

`pace = clamp(1 + change, −1, 3)`

- 1.0x: ปัจจัยให้และหักเท่าที่เคย Pulse Age เดินไปพร้อมปฏิทิน
- 0.5x: ปัจจัยดีขึ้นครึ่งปีเทียบกับค่าเฉลี่ยครึ่งปีที่ผ่านมา
- ต้องมีอย่างน้อย 8 สัปดาห์ ก่อน 26 สัปดาห์เป็น provisional
- เทียบทีละปัจจัย ปัจจัยที่เพิ่งมี (เช่นเพิ่งซื้อเครื่องชั่ง) ไม่ทำให้ค่ากระโดด

halo ใช้สเกล 0.5 ปีต่อ 1.0x (`paceScaleYears`) แต่กับหน้าต่างรายสัปดาห์ของ engine นี้คนที่นิสัยคงที่จะแกว่ง SD 0.48 สเกล 1 ปีเหลือ 0.24

### 3.4 ความแปรปรวนของคนที่นิสัยคงที่

จำลอง 400 คนที่นิสัยไม่เปลี่ยน ความต่างรายวันตามปกติ: pace เฉลี่ย 0.99 SD 0.24, อยู่ใน ±0.3 ของ 1.0x 79% ของสัปดาห์, เปลี่ยนจากสัปดาห์ก่อนค่ากลาง 0.11 และเปอร์เซ็นไทล์ 90 อยู่ที่ 0.28 จึงใช้ `PACE_NOISE = 0.3` เป็นเส้นแบ่งเดียวกันทั้งป้ายรายสัปดาห์ คำบรรยาย และหัวข้อ insight

ระดับความแปรปรวนรายวันในแบบจำลองเป็นค่าที่แผนตั้ง ไม่ได้วัดจากผู้ใช้จริง ดูข้อ 9

### 3.5 หลักฐานเรื่อง VO2 max

- ทุก 1 MET ที่สูงขึ้น อัตราตายต่ำลง 13% ([ข่าวสรุป Kodama 2009](https://medicalxpress.com/news/2009-05-cardiorespiratory-death-cardiovascular-disease.pdf)) เท่ากับ 0.040 ต่อ 1 ml/kg/min ใกล้กับ 0.038 ที่ใช้อยู่
- กลุ่มฟิตที่สุดยังเสี่ยงน้อยกว่ากลุ่มฟิตสูง ไม่พบเพดาน ([Mandsager 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6324439)) โปรเจกต์ตัดสินใจไม่ใส่เพดานแล้ว (issue #84) แผนนี้จึงไม่ใส่

## 4. โค้ดที่จะแก้

### 4.1 `src/core/engine/pulseAge.ts`: ค่าอ้างอิงตามอายุ

แทน `Row`, `RHR_REF`, `VO2_REF`, `BF_REF` และ `ref()`:

```ts
type Knots = readonly (readonly [age: number, male: number, female: number])[];
/**
 * The study's age bands, each value standing at the middle of its band. Ages in between are on a straight line, so no
 * birthday moves Pulse Age (docs/adr/0008).
 */
const RHR_REF: Knots = [[21, 61, 65], [31, 61, 64], [41, 62, 64], [51, 63, 65], [61, 61, 64], [71, 62, 64]];
const VO2_REF: Knots = [[25, 48, 37.6], [35, 42.4, 30.2], [45, 37.8, 26.7], [55, 32.6, 23.4], [65, 28.2, 20], [75, 24.4, 18.3]];
/** Body fat %: the mean and the SD. */
const BF_MEAN: Knots = [[15, 17, 30], [30, 21.2, 32.5], [50, 25.2, 36.4], [70, 27.3, 38.9]];
const BF_SD: Knots = [[15, 7.78, 6.82], [30, 6.82, 7.71], [50, 5.19, 6.45], [70, 5.26, 5.41]];
/** Daily steps: 8,000 at 55, 6,000 from 65. */
const STEPS_REF: Knots = [[55, 8000, 8000], [65, 6000, 6000]];

/** A table's value at an age: straight lines between the knots, flat outside them. */
export function atAge(rows: Knots, age: number, sex: Sex): number {
  const v = (r: Knots[number]) => (sex === "male" ? r[1] : r[2]);
  if (age <= rows[0][0]) return v(rows[0]);
  for (let i = 1; i < rows.length; i++) {
    if (age > rows[i][0]) continue;
    const [a, b] = [rows[i - 1], rows[i]];
    return v(a) + ((age - a[0]) / (b[0] - a[0])) * (v(b) - v(a));
  }
  return v(rows.at(-1)!);
}
```

```ts
export function references(age: number, sex: Sex): Record<PulseAgeFactor, number> {
  return {
    sleepHours: 7.5,
    sri: 70,
    steps: atAge(STEPS_REF, age, sex),
    cardio: 246 * Math.log(0.46 / 0.25),
    strength: 15.14 * Math.log(0.3348 / 0.173),
    restingHr: atAge(RHR_REF, age, sex),
    vo2max: atAge(VO2_REF, age, sex),
    leanMass: 100 - atAge(BF_MEAN, age, sex),
  };
}
```

ใน `hazard()`:

```ts
    case "steps": {
      const target = atAge(STEPS_REF, age, sex);
      return clamp((clamp(x, 1, target + 2000) / target) ** -0.26, 0.90484, 1.24608);
    }
    // Under the reference it is 1, the same as no session at all: a short session never adds years.
    case "strength":
      return clamp(0.827 + 0.3348 * Math.exp(-x / 15.14), 0.84366, 1);
    case "restingHr":
      return Math.min(1.2214, Math.exp(0.012 * Math.max(-10, x - atAge(RHR_REF, age, sex))));
    case "vo2max":
      return Math.min(1.28403, Math.exp(0.038 * (atAge(VO2_REF, age, sex) - x)));
    case "leanMass": {
      const z = (atAge(BF_MEAN, age, sex) - (100 - x)) / atAge(BF_SD, age, sex);
      return clamp(z < 0 ? 1 + 0.12 * z * z : 1 - Math.max(0, 0.005 * (age - 35)) * z, 0.95123, 1.49182);
    }
```

### 4.2 นาทีต่อสัปดาห์

ก่อน:

```ts
  const weekly = (values: number[], strength = false) => {
    const total = values.reduce((sum, v) => sum + v, 0);
    // Without a recorded strength session the watch cannot distinguish missing logs from inactivity.
    if (!values.length || (strength && total === 0)) return { value: null, confidence: 0 };
    return { value: total * (7 / WINDOW_DAYS), confidence: Math.min(1, values.length / 20) };
  };
```

หลัง (`PulseAgeDay` เพิ่ม `worn: boolean` และ `MIN_WORN_DAYS = 14`):

```ts
  // Minutes a week. A day the band was off counts as an average worn day, or as what it did record when that is more.
  // A strength session is logged with or without the band, so it counts before there are enough worn days.
  const weekly = (of: (d: PulseAgeDay) => number | null, logged = false) => {
    const worn = finite(a.days.map((d) => (d.worn ? of(d) : null)));
    const other = finite(a.days.map((d) => (d.worn ? null : of(d))));
    const known = worn.length >= MIN_WORN_DAYS;
    const usual = known ? mean(worn)! : 0;
    const total = worn.reduce((sum, v) => sum + v, 0) + other.reduce((sum, v) => sum + Math.max(v, usual), 0);
    // Without a recorded strength session the watch cannot distinguish missing logs from inactivity.
    if (logged ? total === 0 : !known) return { value: null, confidence: 0 };
    return { value: (total / Math.max(MIN_WORN_DAYS, worn.length + other.length)) * 7, confidence: Math.min(1, worn.length / 20) };
  };
```

เรียกใช้: `cardio: weekly(cardioMin)`, `strength: weekly((d) => d.strengthMin, true)`

session แรงต้านที่บันทึกเองนับได้แม้วันนั้นไม่ได้ใส่นาฬิกา (มีเทสต์เดิมคุมใน `sparse.test.ts`)

แยกส่วนคำนวณปัจจัยเป็น `pulseAgeFactors(input): FactorResult[]` แล้วให้ `pulseAge(input, factors = pulseAgeFactors(input))` ใช้ต่อ เพื่อให้ pipeline รู้ว่าปัจจัยไหนพร้อมแล้วแม้ยังไม่ครบห้า

### 4.3 Pace of Aging

ลบ `paceOf` แล้วเพิ่ม:

```ts
/** One week's years per factor (FactorResult.years), without the factors that had no value. */
export type PulseAgeWeek = Partial<Record<PulseAgeFactor, number>>;
/** Pace of Aging looks back half a year, and needs eight weeks. */
export const PACE_WEEKS = 26;
export const PACE_MIN_WEEKS = 8;
/** Uneven weeks alone move a steady person's pace by about this much: closer than this is no change (docs/adr/0008). */
export const PACE_NOISE = 0.3;

/**
 * Pace of Aging: this week's years against their mean over the last half year, factor by factor. 1.0x means the factors
 * add and take what they usually do; each year more or less than that moves it by 1.0x. `weeks` is oldest first, this week
 * last. Null before eight weeks, provisional before 26. A factor that has just appeared waits for eight weeks of its own.
 */
export function paceOfAging(weeks: readonly PulseAgeWeek[]): { pace: number; provisional: boolean } | null {
  const recent = weeks.slice(-PACE_WEEKS);
  if (recent.length < PACE_MIN_WEEKS) return null;
  const now = recent.at(-1)!;
  let change = 0;
  for (const key of PULSE_AGE_FACTORS) {
    const past = recent.map((w) => w[key]).filter((v): v is number => v != null);
    if (now[key] == null || past.length < PACE_MIN_WEEKS) continue;
    change += now[key]! - mean(past)!;
  }
  return { pace: clamp(1 + change, -1, 3), provisional: recent.length < PACE_WEEKS };
}
```

### 4.4 `src/pipeline/engine.ts`

- `newEngineFold` เพิ่ม `ageWeeks: [] as PulseAgeWeek[]` (ปีของแต่ละปัจจัยใน 26 วันอาทิตย์ล่าสุด)
- `foldPulseAgeDay` เพิ่ม `worn: wornDay(d.s1)` ในวันของหน้าต่าง
- ใน `scoreEnginePulseAge`:

```ts
    const input = {
      age,
      sex: opts.profile.sex,
      days: e.ageDays.map((x) => x.day),
      vo2,
      leanPct: e.ageDays.flatMap((x) => (x.lean == null ? [] : [x.lean])),
    };
    const factors = pulseAgeFactors(input);
    const r = pulseAge(input, factors);
    if (r && isSunday(d.day)) push(e.ageWeeks, Object.fromEntries(r.factors.flatMap((x) => (x.years == null ? [] : [[x.key, x.years]]))) as PulseAgeWeek, PACE_WEEKS);
    const pace = r && isSunday(d.day) ? paceOfAging(e.ageWeeks) : null;
```

ในแถวที่เก็บ:

```ts
          paceOfAging: pace && r2(pace.pace),
          paceAsOf: d.day,
          paceDays: dataDays,
          // …
          paceProvisional: pace?.provisional ?? true,
```

แถวที่ยังไม่มี Pulse Age บอกว่ารออะไร:

```ts
      : { reason: "calibrating", dataDays, wornDays: e.ageDays.filter((x) => x.day.worn).length, known: factors.flatMap((x) => (x.years == null ? [] : [x.key])), fitnessEstimate };
```

`HealthspanRow` ใน `types.ts` เพิ่ม `wornDays?: number; known?: string[]` ในกิ่งที่มี `reason` และเลิกเขียน `paceDaily` (ไม่มีใครอ่าน)

### 4.5 view model และหน้าจอ

`src/lib/bands.ts`:

```ts
/** Pace of Aging in words' keys (health:pace.*): within PACE_NOISE of 1.0x is the normal rate. */
export const paceBand = (pace: number): "younger" | "normal" | "older" => (Math.abs(pace - 1) < PACE_NOISE ? "normal" : pace < 1 ? "younger" : "older");
```

- `src/queries/health.ts` `getHealthspan`: `none("calibrating", Math.max(1, MIN_WORN_DAYS - (hs.wornDays ?? hs.dataDays)))` และส่ง `known` ออกไปใน `HealthspanVM`
- `healthspanInsight`: หัวข้อเลือกจาก `paceBand(pace)` แทนเกณฑ์ 0.9/1.1 และ `paceNone` ส่ง `{ weeks: PACE_MIN_WEEKS }`
- `HealthScreen.tsx` `paceChip`: `if (Math.abs(delta) < PACE_NOISE) return …` แทน 0.05
- `HealthScreen.tsx` และ `HealthspanScreen.tsx`: `` describe={t(`pace.${paceBand(pace)}`)} ``
- `FirstAge.tsx`: แถวแรกเป็นจำนวนปัจจัยที่พร้อม

```tsx
  const known = new Set(vm.known);
  // …
  <Row done={known.size >= MIN_FACTORS} title={t("firstAge.recordedDays")} detail={t("firstAge.measuresReady", { ready: Math.min(known.size, MIN_FACTORS), total: MIN_FACTORS })} />
  // each group:
  const ready = all.filter((c) => known.has(c.key)).length;
```

## 5. ขั้นตอนทำ

1. แก้ `pulseAge.ts` พร้อมเทสต์ในข้อ 6.1
2. แก้ Fold และแถวใน pipeline แล้วเพิ่ม `SCORING_VERSION`
3. แก้ queries, `bands.ts` และสามหน้าจอ
4. แก้ข้อความ 8 ภาษา และเอาแถว `s0R4` ออกจากหน้าอธิบาย (ใน `howItWorksContent.ts` เปลี่ยน `[1,9]` เป็น `[1,8]` แล้วเลื่อนเลข key ถัดไป)
5. เขียน ADR แก้ hash ตามภาคผนวก B
6. รันข้อมูลตัวอย่างก่อนและหลัง (ภาคผนวก A7)

`ageWeeks` เริ่มว่าง การเพิ่ม `SCORING_VERSION` จะคำนวณทั้งประวัติใหม่ จึงมี pace ย้อนหลังทันทีสำหรับคนที่มีข้อมูลเกิน 8 สัปดาห์

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/core/engine/pulseAge.test.ts` ใน `describe("pulseAge")` (`atRef` และ `refs` มีอยู่แล้วในไฟล์):

```ts
  it("weekly minutes: a day the band was off counts as an average worn day, and a week needs fourteen worn days", () => {
    const week = (days: PulseAgeDay[], key: "cardio" | "strength" = "cardio") => pulseAge({ age: 35, sex: "male", days, vo2: [refs.vo2max], leanPct: [] })!.factors.find((f) => f.key === key)!.value;
    // Thirty minutes on six days of every seven.
    const habit = Array.from({ length: 28 }, (_, i) => ({ ...atRef, zone13Min: i % 7 === 6 ? 0 : 30 }));
    const off = { ...atRef, worn: false, zone13Min: null, strengthMin: null };
    expect(week(habit)).toBeCloseTo(180);
    // One whole week off the wrist: the same habit, the same number.
    expect(week(habit.map((d, i) => (i >= 7 && i < 14 ? off : d)))).toBeCloseTo(180);
    // A long ride recorded on a day the band was otherwise off still counts in full.
    expect(week(habit.map((d, i) => (i === 7 ? { ...off, zone13Min: 200 } : i > 7 && i < 14 ? off : d)))).toBeGreaterThan(210);
    expect(week(habit.map((d, i) => (i < 15 ? off : d)))).toBeNull();
    // A new user's first fortnight is not divided by four weeks.
    expect(week(habit.slice(14))).toBeCloseTo(180);
  });
  it("a strength session never adds years", () => {
    const years = (minutes: number) => pulseAge({ age: 35, sex: "male", days: Array.from({ length: 28 }, (_, i) => ({ ...atRef, strengthMin: i === 0 ? minutes : 0 })), vo2: [], leanPct: [] })!.factors.find((f) => f.key === "strength")!.years;
    expect(years(0)).toBeNull();
    expect(years(20)).toBe(0); // 5 minutes a week
    expect(years(120)).toBeLessThan(-1);
  });
```

ต่อท้ายไฟล์:

```ts
describe("age tables", () => {
  it("no birthday moves a factor", () => {
    const x = { sleepHours: 7, sri: 80, steps: 7000, cardio: 100, strength: 20, restingHr: 70, vo2max: 35, leanMass: 70 };
    for (const sex of ["male", "female"] as const)
      for (let age = 18; age < 80; age++)
        for (const f of PULSE_AGE_FACTORS) {
          const step = 10 * Math.log(hazard(f, x[f], age, sex) / hazard(f, x[f], age - 1 / 365, sex));
          expect(Math.abs(step), `${f} at ${age}, ${sex}`).toBeLessThan(0.01);
        }
  });
});

describe("Pace of Aging", () => {
  const weeks = (n: number, of: (i: number) => PulseAgeWeek) => Array.from({ length: n }, (_, i) => of(i));
  it("is 1.0x when nothing changes, whatever the Pulse Age", () => {
    expect(paceOfAging(weeks(26, () => ({ sri: -2, vo2max: -4 })))).toEqual({ pace: 1, provisional: false });
    expect(paceOfAging(weeks(26, () => ({ sri: 1, vo2max: 3 })))).toEqual({ pace: 1, provisional: false });
  });
  it("moves by 1.0x for each year the factors gain or lose", () => {
    // Twenty-five weeks at 0, this week at −1.04: a year under the 26-week mean.
    const at = (years: number) => paceOfAging(weeks(26, (i) => ({ vo2max: i === 25 ? years : 0 })))!.pace;
    expect(at(-1.04)).toBeCloseTo(0, 5);
    expect(at(1.04)).toBeCloseTo(2, 5);
    expect(at(9)).toBe(3);
  });
  it("needs eight weeks, and is provisional until twenty-six", () => {
    expect(paceOfAging(weeks(7, () => ({ sri: 0 })))).toBeNull();
    expect(paceOfAging(weeks(8, () => ({ sri: 0 })))).toEqual({ pace: 1, provisional: true });
  });
  it("a factor that has just appeared does not move it", () => {
    expect(paceOfAging(weeks(26, (i) => (i >= 24 ? { sri: 0, strength: -1.7 } : { sri: 0 })))!.pace).toBe(1);
  });
});
```

### 6.2 เทสต์เดิมที่ต้องแก้

- `pulseAge.test.ts` helper `day()` เพิ่ม `worn: true`
- `pulseAge.test.ts` "omits changes with a missing source…": ใส่ `vo2: [refs.vo2max]` เพราะ 6–7 วันไม่พอให้รู้ cardio แล้ว ปัจจัยจึงเหลือสี่
- `pulseAge.test.ts` ลบเทสต์ "pace is Pulse Age over age within 0.6–1.6"
- `src/queries/reports.test.ts` เป้า lean mass ของคนในข้อมูลตัวอย่าง (อายุ 36.8) เปลี่ยนจาก 78.8 เป็น 77.45: `expect(lean.target).toBeCloseTo(77.45, 1)`

### 6.3 ผลที่ได้ตอนลอง

เทสต์ผ่าน ยกเว้นสองอย่างที่คาดไว้: `src/i18n/i18n.test.ts` (ข้อความ Strain ของ phase 06 ยังไม่ได้แปลในสำเนาที่ลอง) และ golden fingerprint ซึ่งขยับสองรายการ (เมื่อทำต่อจาก phase 08):

| คอลัมน์ | hash ใหม่ |
|---|---|
| `daily_scores.healthspan` | `e491793440f24d3b` |
| `daily_scores.scoring_version` | `008da66c3d7b77fd` |

ข้อมูลตัวอย่าง (โปรไฟล์อายุ 37):

| สัปดาห์ที่จบ | Pulse Age − อายุ ก่อน → หลัง | Pace ก่อน → หลัง | นาที cardio ช่วงนั้น |
|---|---|---|---|
| 5 เม.ย. (สัปดาห์แรก) | −2.01 → −2.89 | 0.94 → ยังไม่มี | ยังไม่ครบ 14 วัน |
| 24 พ.ค. | −4.64 → −4.86 | 0.87 → 0.82 | 325 |
| 14 มิ.ย. (ฝึกหนัก) | −5.97 → −6.20 | 0.84 → −0.10 | 670 |
| 9 ส.ค. (พัก) | −4.34 → −4.60 | 0.88 → 1.62 | 205 |
| 20 ก.ย. | −4.98 → −5.43 | 0.86 → 0.83 | 280 |

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

`docs/adr/0008-pulse-age-without-birthday-jumps.md`:

```md
# Pulse Age moves smoothly with age, and Pace of Aging compares a person with their own half year

The Pulse engine follows a reference study, whose reference tables step at every decade and whose pace is Pulse Age divided by age. We leave it on both. A 30th birthday took 2.1 years off a man with a VO2 max of 42, although nothing about him had changed, and the ratio never moved for a steady person whether they were getting fitter or not. Table values now stand at the middle of their age band with straight lines between them. Pace of Aging is 1.0x plus this week's years against their mean over the last 26 weeks, factor by factor, which is what the screen has said all along. Weekly cardio and strength minutes come from the days the band was worn, and a short strength session can no longer add years, because the study behind that curve compares training with none.

## Considered options

- **Keep the ratio and correct the copy.** It repeats the two ages shown beside it and says nothing about change.
- **The slope of Pulse Age over the calendar.** Honest units, but with 28-day windows a steady person swings by about a full point either way.
- **halo's scale of half a year for 1.0x.** Uneven training weeks alone then move the pace by about 0.5x.
- **Cap what a high VO2 max can take off.** The largest cohort found no upper limit, and the project already chose to leave it open (issue #84).

## Consequences

- There is no pace in the first eight weeks, and it is provisional until week 26.
- A steady person reads about 1.0x at any Pulse Age. Being younger than your age and aging slowly are separate statements.
- Fewer than 14 worn days in 28 leaves cardio out of Pulse Age.
- The whole history is rescored once.
```

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 7 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `health:healthspan.paceNormal` | Compares this week’s Pulse Age factors with your own average over the last 6 months. 1.0x means nothing has changed. |
| `health:healthspan.paceProvisional` | It firms up once 6 months are behind it. |
| `health:insight.paceIs` | `Your Pace of Aging is {{pace}}x, from this week against your last 6 months.` |
| `health:insight.paceNone` | `Pace of Aging shows after {{weeks}} weeks of Pulse Age.` (placeholder เปลี่ยนจาก `days` เป็น `weeks` ทุกภาษา) |
| `health:firstAge.recordedDays` | Measures needed |
| `health:firstAge.daysOf` | ลบ |
| `health:hsText.cardio` | ประโยคสุดท้ายเป็น "A week’s total on average over 28 days; days your band was off count as your average day." |
| `health:hsText.strength` | Muscle-strengthening work (strength training, weights, calisthenics or HIIT) is linked to lower mortality. Credit starts at 10 minutes a week and levels off past about 40. Less than that never adds years. |
| `health:hsText.steps` | ประโยคที่สองเป็น "The reference is 8,000 a day up to age 55, easing to 6,000 at 65, and credit stops 2,000 above it." |
| `health:hsText.vo2max` | ประโยคที่สองเป็น "The reference comes from a table for your age and sex, read smoothly between age groups; …" |
| `howItWorks:pulseAge.s0P0` | Eight habits and vitals over the 28 days ending each Sunday, each against a reference for a healthy person of your age and sex. References change gradually with age. |
| `howItWorks:pulseAge.s0R2Detail` | Reference 8,000 a day, easing to 6,000 between 55 and 65. |
| `howItWorks:pulseAge.s0R3Term` / `Detail` | Cardio / Reference 150 minutes a week. Zones 2 and 3 count once, Zones 4 and 5 twice. |
| `howItWorks:pulseAge.s0R4…` | ลบแถว (รวมกับ s0R3) |
| `howItWorks:pulseAge.s0R5Detail` | Credit starts at 10 minutes a week. |
| `howItWorks:pulseAge.s1P1` | Pace of Aging is 1.0x when your factors match your own average over the last 26 weeks. Each year they add or take beyond that average moves it by 1.0x, from −1.0x to 3.0x. |
| `howItWorks:pulseAge.s2R2Term` / `Detail` | Pace below 0.7x / Your factors are better than your last half year. |
| `howItWorks:pulseAge.s2R3Term` / `Detail` | Pace above 1.3x / They are worse. In between is no real change. |
| `howItWorks:pulseAge.s3P0` | Time in zones is counted by Pulse from your heart rate, on the same five zones and by the same rule as Strain. Weekly minutes need 14 worn days in 28. Pulse Age needs 5 of the 8 factors and updates each Sunday; its pace needs 8 weeks. It rests on population studies, not a clinical test of your body. |
| `howItWorks:fitness.s4P0` | ประโยคสุดท้ายเป็น "The same table’s 50th percentile is the VO2 max reference in Pulse Age." |

### 7.3 เอกสาร

- `docs/engine.md`: เพิ่มใน Fixes ว่า pace และตารางอายุต่างจาก study ตาม ADR 0008
- `CONTEXT.md`: เพิ่มหัวข้อ Age: **Pace of Aging** (สัปดาห์นี้เทียบกับครึ่งปีของตัวเอง) และ "_Avoid_: aging rate, Pulse Age ratio"
- `docs/onboarding.md`: เงื่อนไขของ Pulse Age ครั้งแรกเป็น 5 ปัจจัย ไม่ใช่ 20 วัน

## 8. เสร็จเมื่อ

- [ ] เปลี่ยนวันเกิดในโปรไฟล์ให้ข้ามอายุ 40 หนึ่งวัน แล้ว Pulse Age ขยับไม่เกิน 0.1 ปี
- [ ] คนที่นิสัยคงที่มี pace อยู่ใน 0.7–1.3 เป็นส่วนใหญ่ ไม่ว่า Pulse Age จะต่ำหรือสูงกว่าอายุ
- [ ] บันทึกแรงต้าน 20 นาทีครั้งแรกแล้ว Pulse Age ไม่เพิ่ม
- [ ] ถอดนาฬิกาหนึ่งสัปดาห์แล้วนาที cardio ต่อสัปดาห์ไม่ลดลง
- [ ] ผู้ใช้ใหม่เห็นจำนวนปัจจัยที่พร้อมขยับขึ้นจริง
- [ ] `rg "paceOf\(|paceDaily" src/core/engine src/pipeline/engine.ts src/queries` ไม่เจออะไร
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน รวมถึง hash ใหม่และการแปลครบ 8 ภาษา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **ตัวเลข pace เปลี่ยนความหมายทันที** ผู้ใช้ที่เคยเห็น 0.86x อาจเห็น 1.1x โดยสุขภาพไม่ได้แย่ลง ควรเขียนใน release note
- **สเกลและเส้น 0.3**: ความแปรปรวนที่ใช้ตั้งค่ามาจากแบบจำลอง หลังมีข้อมูลจริงครึ่งปีให้วัด SD ของ pace ในช่วงที่นิสัยคงที่ ถ้าเกิน 0.35 ให้เพิ่มเส้นเป็น 0.4
- **VO2 max จาก Fitbit** ขยับได้ 1–2 ml/kg/min ต่อครั้งวิ่ง (0.4–0.8 ปี) การเฉลี่ยใน 28 วันช่วยเฉพาะคนที่วิ่งบ่อย คนที่มีค่าเดียวใน 90 วันจะเห็น pace ขยับเมื่อมีค่าใหม่
- **ปัจจัยใหม่ทำให้ Pulse Age กระโดดได้** (ไม่ใช่ pace) เช่นเริ่มบันทึกแรงต้านแล้วลดทันที 1.7 ปี เป็นพฤติกรรมเดิมที่ตั้งใจ
- **เป้าในแผน what-if** (cardio 150, strength 40 นาทีต่อสัปดาห์) ยังเหมือนเดิม
- **คนทำงานกะกลางคืน** ที่ใส่นาฬิกาไม่ถึง 12 ชั่วโมงต่อวันจะไม่มีปัจจัย cardio ถ้าเจอผู้ใช้แบบนี้มาก ให้ลดเกณฑ์ `wornDay` เป็น 10 ชั่วโมงพร้อมกับ phase 07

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

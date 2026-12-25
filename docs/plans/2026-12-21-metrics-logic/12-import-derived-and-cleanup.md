# Phase 12: ค่าที่คำนวณตอนนำเข้า จุดเล็กที่เหลือ และโค้ดที่ไม่มีใครใช้

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-25 (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | ส่วนนำเข้า: สูง (Average heart rate และ Sedentary time ผิดไปหลายสิบเปอร์เซ็นต์) ที่เหลือ: กลางถึงต่ำ |
| ต้องทำ phase ไหนก่อน | 04–11 สำหรับหัวข้อ 4.8 (ลบโค้ดที่ phase เหล่านั้นเลิกใช้) หัวข้อ 4.1–4.7 ทำก่อนได้ (ถ้า 03 ยังไม่ลง ข้อ 4.2 ใช้ `resolveMaxHr(profile, day)` แทน `maxHrOn`) |
| phase ที่รอไฟล์นี้ | ไม่มี |
| SCORING_VERSION | เพิ่มหนึ่ง (48 → 49 ถ้าลงต่อจาก 11) |
| IMPORT_VERSION | เพิ่มหนึ่ง (13 → 14) แอปจะนำเข้าประวัติใหม่ทั้งช่วงหนึ่งครั้ง |
| ADR | ไม่ต้อง ไม่มีข้อไหนกลับการตัดสินใจเดิม |
| ไฟล์หลัก | `src/health/derive.ts`, `src/health/import.ts`, `src/health/sync.ts`, `src/core/algorithms/cycle.ts`, `src/core/algorithms/fitnessLevel.ts`, `src/core/algorithms/muscularLoad.ts`, `src/pipeline/scores.ts`, `src/pipeline/engine.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

1. **Average heart rate เฉลี่ยตามเวลา** วันนี้เฉลี่ยตามจำนวนค่าที่อ่าน การออกกำลังชั่วโมงเดียวที่อ่านทุกวินาทีจึงกลบทั้งวัน
2. **Sedentary time นับนาทีที่ไม่มีค่าใหม่ด้วย** ถ้าค่าล่าสุดไม่เกินสิบนาที วันนี้นับเฉพาะนาทีที่มีค่าอ่านพอดี
3. **Active Zone Minutes ย้อนหลังใช้ max HR ของวันนั้น** ไม่ใช่ของวันที่นำเข้า
4. **อุณหภูมิผิวที่มีแต่ baseline ไม่ใช่ค่าที่วัดได้** วันนี้กลายเป็น "เปลี่ยน 0.0 °C"
5. **ช่วงคาดการณ์รอบเดือนกว้างตามจริง** วันนี้บอก "Usually between" แต่ครอบวันเริ่มจริงไม่ถึงครึ่ง
6. **Percentile ของ VO2 max ไม่กระโดดในวันเกิด** และหน้าอธิบายใช้เกณฑ์เดียวกับโค้ด
7. **จุดเล็กสี่จุด**: 1RM จากเซ็ตที่เกิน 10 ครั้ง, น้ำหนักตัวที่บันทึกใน Pulse, ค่าน้ำตาลจากเครื่องเจาะปนกราฟเซนเซอร์, น้ำหนักกล้ามเนื้อกับไขมันในหน้า Pulse Age ใช้คนละช่วงเวลากับเปอร์เซ็นต์ข้างๆ
8. **ลบสูตรที่คำนวณแล้วไม่มีใครเห็น**: พยากรณ์ Recovery, Pulse Age ชุดเก่าของ halo, Pace รายสัปดาห์ชุดเก่า, HR recovery ชุดเก่า และอีกหลายไฟล์ รวมราว 2,500 บรรทัดพร้อมเทสต์

## 2. ปัญหาและหลักฐาน

### 2.1 Average heart rate คือค่าเฉลี่ยของการออกกำลัง

`deriveDayExtras` (`src/health/derive.ts:132–141`) บวกทุกค่าแล้วหารด้วยจำนวนค่า สายรัดอ่านถี่ตอนออกกำลังและห่างตอนพัก ค่าเฉลี่ยจึงเอนไปทางการออกกำลัง

วันจำลอง: หลับ 8 ชั่วโมงที่ 55 bpm ตื่น 15 ชั่วโมงที่ 72 bpm ออกกำลัง 1 ชั่วโมงที่ 150 bpm อ่านทุกวินาที ค่าจริงคือ 70.3

| อ่านทุกกี่วินาทีตอนพัก | วันนี้ | แบบใหม่ |
|---|---|---|
| 5 | 81.7 | 70.3 |
| 60 | 127.0 | 70.3 |
| 120 | 136.6 | 70.3 |
| 300 | 144.1 | 70.3 |
| 600 | 146.9 | 70.2–70.4 |

ค่านี้ขึ้นที่ Trends, Chart Explorer, หน้ารายละเอียดเมตริก และแถวในหน้าแรกที่ผู้ใช้เลือกเอง ส่วนหน้า Health Monitor (`src/screens/health/HeartRateHero.tsx:123–129`) คำนวณเองจากค่าเฉลี่ยรายนาที จึงมี "average heart rate" ของวันเดียวกันสองค่า

ในข้อมูลตัวอย่างมองไม่เห็น เพราะตัวสร้างข้อมูลอ่านเท่ากันทั้งวัน

### 2.2 Sedentary time หายไปตามความถี่ของเซนเซอร์

นาทีจะนับเป็น sedentary ได้ต้องมีค่า HR อยู่ในนาทีนั้น (`derive.ts:123–124`) นั่งนิ่ง 16 ชั่วโมง (960 นาที):

| อ่านทุกกี่วินาที | 60 | 120 | 300 | 600 |
|---|---|---|---|---|
| วันนี้ (นาที) | 960 | 480 | 192 | 96 |
| แบบใหม่ | 960 | 960 | 960 | 960 |

### 2.3 Active Zone Minutes ย้อนหลังใช้ max HR ของวันนี้

`sync.ts:357` คำนวณ `resolveMaxHr(profile, today)` (หลัง phase 03 คือ `maxHrOn(profile, today)`) ครั้งเดียวแล้วใช้กับทุกวันในช่วงนำเข้า เมื่อแอปนำเข้าประวัติใหม่ (เปลี่ยน `IMPORT_VERSION` หรือผู้ใช้กดนำเข้าใหม่) นาทีโซนของปีก่อนจะเปลี่ยนตามอายุและ max HR ที่เรียนรู้ภายหลัง ขัดกับกฎ causality ใน AGENTS.md

### 2.4 อุณหภูมิผิว

- `import.ts:1005` รับคืนที่มีแต่ `baseline` ไม่มี `deltas` แล้วเก็บเป็น `baseline + 0` หน้า Health Monitor จึงบอกว่าอุณหภูมิ "เปลี่ยน 0.0 °C" ทั้งที่ไม่มีการวัด
- `queries/cycle.ts:81` ส่ง `nightlyTempC` ดิบให้ตัวหา temperature shift คืนที่แหล่งข้อมูลไม่ให้ baseline เก็บเป็นค่าความเปลี่ยน (เช่น 0.1) ส่วนคืนที่มี baseline เก็บเป็นค่าจริง (เช่น 33.8) เมื่อปนกัน ตัวหาการขึ้น 0.2 °C จะเห็นการขึ้น 33 °C

### 2.5 "Usually between" ของรอบเดือนครอบไม่ถึงครึ่ง

`predictNext` ใช้ควอร์ไทล์ล่างถึงบนของรอบที่ผ่านมา ช่วงควอร์ไทล์ครอบครึ่งเดียวโดยนิยาม และเมื่อมีไม่กี่รอบยิ่งแคบกว่านั้น จำลอง 8,000 คน (ความผันแปรในคนเดียวกันตาม [Bull 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6710244)):

| จำนวนรอบที่มี | วันนี้: ครอบวันเริ่มจริง (กว้างเฉลี่ย) | แบบใหม่ |
|---|---|---|
| 3 | 41% (3.3 วัน) | 82% (8.9 วัน) |
| 4 | 42% (3.5 วัน) | 83% (8.7 วัน) |
| 6 | 49% (4.1 วัน) | 83% (8.5 วัน) |
| 12 | 52% (4.1 วัน) | 83% (8.3 วัน) |

คนที่มีรอบ 28 วันเท่ากันสามครั้งได้ช่วงกว้างศูนย์วัน หน้าจอจึงซ่อนบรรทัดช่วง (`CycleScreen.tsx:51`) และวันถัดไปบอกว่า "1 day past the usual window"

### 2.6 VO2 max percentile

`decadeRow` (`fitnessLevel.ts:61`) ใช้แถวของช่วงอายุสิบปี วันเกิดครบ 30, 40, 50, 60, 70 ทำให้ percentile กระโดดได้ถึง 18–30 จุดในคืนเดียว (แล้วแต่วัยและเพศ) ตัวอย่าง: ชาย VO2 max 48 อายุ 29 ได้ percentile ที่ 50 (Fair) พออายุ 30 ได้ 71 (Good)

หน้าอธิบาย (`howItWorks:fitness`) ยังบอกเกณฑ์เก่า 20/40/60/80 แต่โค้ดใช้ 40/60/80/95 ตั้งแต่ SCORING_VERSION 19 ตัวอย่างในหน้านั้นจึงผิดทั้งสองข้อ: หญิง 52 ที่ percentile 83 เขียนว่า Superior แต่แอปแสดง Excellent ชาย 35 ที่ 59.6 เขียนว่า Good แต่แอปแสดง Fair

### 2.7 จุดเล็ก

| จุด | ปัญหา | หลักฐาน |
|---|---|---|
| `muscularLoad.ts` `epley()` | ใช้กับเซ็ตกี่ครั้งก็ได้ 60 kg × 20 ครั้งได้ 1RM 100 kg และนับเป็นสถิติใหม่ | [Reynolds 2006](https://www.unm.edu/~rrobergs/478RMStrengthPrediction.pdf): สมการเส้นตรงไม่ควรใช้เกิน 10 ครั้ง |
| `queries/strength.ts`, `live/workoutStart.ts` | อ่าน `store.allMetrics()` จึงไม่เห็นน้ำหนักที่บันทึกใน Pulse ทั้งที่หน้า Profile เห็น | ท่าที่ใช้น้ำหนักตัวไม่มี load และแคลอรีของการออกกำลังใช้น้ำหนักเก่า |
| `queries/glucose.ts` `mealResponsesOn` | ใช้ทุกค่าน้ำตาล รวมค่าจากเครื่องเจาะ เป็นจุดบนกราฟเซนเซอร์ | หน้า Glucose แยกสองแบบแล้ว แต่ป้ายในหน้าอาหารไม่แยก |
| หน้า Pulse Age แถว Lean body mass | เปอร์เซ็นต์เฉลี่ย 28 วัน แต่กิโลกรัมข้างๆ เฉลี่ย 6 เดือน | ข้อมูลตัวอย่าง 29 ส.ค.: 80.3% คู่กับน้ำหนักที่คิดจาก 79.3% |

### 2.8 สูตรที่คำนวณแล้วไม่มีใครเห็น

พยากรณ์ Recovery (`src/core/scoring/forecast.ts`) คำนวณและเก็บทุกวัน แต่ไม่มีหน้าจอหรือเครื่องมือของ coach อ่าน และทายได้ดีกว่าค่าเฉลี่ย 14 วันก็ต่อเมื่อวันหนักลด Recovery ของคนนั้นราวสิบจุด นอกนั้นเท่ากันหรือแย่กว่า:

| ความคลาดเคลื่อนเฉลี่ย (จุด) | พยากรณ์วันนี้ | ค่าเฉลี่ย 14 วัน | ค่าเฉลี่ย 28 วัน | "เท่าวันนี้" |
|---|---|---|---|---|
| ข้อมูลตัวอย่าง (144–160 คืน) | 16.4–16.7 | 15.9 | 15.2 | 20.9 |
| จำลอง: วันหนักไม่มีผล | 16.3–16.6 | 14.7 | – | – |
| จำลอง: วันหนักลด 5 จุด | 15.1–15.3 | 15.2 | – | – |
| จำลอง: วันหนักลด 10 จุด | 14.9–15.1 | 16.6 | – | – |

ค่าของวันพรุ่งนี้อยู่ในช่วง ± ที่บอกเพียง 59%

ส่วน `healthspan()` ของ halo (สูตร Pulse Age ชุดก่อน) ยังรันทุกวันบนประวัติทั้งหมด เพื่อเอาค่าเดียวคือ `bodyComposition` เวลาเพิ่มเป็นกำลังสองของจำนวนวัน: บนเครื่องที่ใช้ลอง 3 ปีใช้ 1.4 วินาที 5 ปีใช้ 3.3 วินาทีต่อการคำนวณใหม่หนึ่งครั้ง โทรศัพท์ช้ากว่านี้

| สิ่งที่ลบ | ทำไมไม่มีใครใช้แล้ว |
|---|---|
| `core/scoring/forecast.ts`, `forecastOf`, `RecoveryRow.forecast*`, `RecoveryVM.forecast` | ไม่มีหน้าจอแสดง (`docs/design/spec.md` R34 เอาการ์ดออกจากหน้า Recovery แล้ว) |
| `core/algorithms/healthspan.ts` เกือบทั้งไฟล์, `scoreHealthspan`, `weeklyPace` | Pulse Age เป็นของ Pulse engine ตั้งแต่เวอร์ชัน 23 |
| `core/scoring/hrRecovery.ts`, `Stage1Activity.hrr` | หน้ากิจกรรมอ่าน `engine.hrr` (ดู phase 06) |
| `core/scoring/readiness.ts`, `core/scoring/trainingLoad.ts` | ไม่มีใคร import นอกจากเทสต์ของตัวเอง |
| `core/algorithms/journalImpact.ts` ส่วน bootstrap | แทนด้วย `core/engine/compare.ts` ใน phase 11 |
| `EnergyBankRow.band` ที่เก็บ | หน้าแรกคำนวณจากระดับเอง (`energyBand`) |
| `trendProps` ใน `screens/_lib/view.tsx`, `PlanRow.ageYears`, `Fold.efforts` | ไม่มีผู้อ่าน |

## 3. ความรู้ที่ต้องใช้

- **ค่าที่ Health Connect ไม่มี** Health Connect ไม่มี active minutes, Active Zone Minutes, sedentary และ average heart rate รายวัน `sync.ts` จึงคำนวณตอนอ่านข้อมูลดิบทีละวันด้วย `deriveDayExtras` แล้วเก็บเป็น `daily_values` ค่าเหล่านี้ไม่ผ่าน pipeline การแก้สูตรจึงต้องเพิ่ม `IMPORT_VERSION` ไม่ใช่ `SCORING_VERSION`
- **กฎ "ค่าหนึ่งแทนได้สิบนาที"** มีอยู่แล้วใน Day Strain (`READING_HOLD_S` ใน `src/core/engine/dayLedger.ts:10`): เกินสิบนาทีถือว่าถอดสายรัด แผนนี้ export ค่าเดิมมาใช้ ไม่ประกาศซ้ำ
- **ค่าที่ยืมมาไม่นับเป็นความพยายาม** Active Zone Minutes และ active minutes ยังใช้เฉพาะนาทีที่มีค่าอ่านจริง เพราะตอนออกกำลังสายรัดอ่านถี่อยู่แล้ว ค่าที่ยืมใช้แค่แยก light กับ sedentary
- **max HR** หลัง phase 03 ใช้ `maxHrOn(profile, day)` ตัวเดียวทั้งแอป (Tanaka หรือค่าที่ผู้ใช้ตั้งหรือค่าที่เรียนรู้ถึงวันนั้น)
- **SkinTemperature ใน Health Connect** มี `baseline` (ไม่บังคับ) กับ `deltas` หลายค่า Pulse เก็บ `nightlyTempC = baseline + mean(deltas)` และ `tempBaselineC = baseline ?? 0` ทุกที่ที่ใช้ต้องลบกันก่อน (phase 03 และ 10 ทำแล้วในคะแนนกับ Health Monitor)
- **รอบเดือน** ความยาวรอบในคนเดียวกันต่างกันเฉลี่ย 2.6 วัน (SD 2.5) ข้อมูล 124,648 คนใน Bull 2019 ตารางที่ 2 เมื่อมีสามรอบ ความผันแปรที่วัดได้เองแทบไม่บอกอะไร จึงผสมกับค่า 2.6 เหมือนมีข้อมูลเพิ่มสามรอบ (shrinkage) ช่วงของรอบถัดไปต้องรวมความไม่แน่นอนของค่ากลางด้วย: `√(1 + 1/n)`
- **ตาราง FRIEND** (Kaminsky 2015) ให้ค่าเป็นช่วงสิบปี ค่ากลางของแถวคืออายุกลางช่วง การลากเส้นตรงระหว่างกลางช่วงทำให้ค่าในตารางยังเป็นจริงที่อายุ 25, 35 … 75
- **Fitness Age ยังต้องใช้** นาทีโซนแบบ bout (`zoneBoutSeconds`) และ VO2 max รายวันของ Fitbit จึงย้ายสองอย่างนี้ออกมาก่อนลบ `healthspan.ts`

## 4. โค้ดที่จะแก้

### 4.1 `src/health/derive.ts`: เฉลี่ยตามเวลา และถือค่าไว้สิบนาที

ก่อน:

```ts
  if (hasHr) {
    let sum = 0;
    let count = 0;
    for (const s of input.hr) {
      if (s.ts < start || s.ts >= end) continue;
      sum += s.bpm;
      count++;
    }
    out.push({ key: "azm", value: azm }, { key: "sedentary_minutes", value: sedentary }, { key: "avg_hr", value: round1(sum / count) });
  }
```

หลัง: `export` ค่า `READING_HOLD_S` ใน `dayLedger.ts` แล้ว import มาใช้ เพิ่มสองฟังก์ชันเหนือ `restingHrOn` และเพิ่ม `const worn = heldMinutes(means);` ใต้ `means`

```ts
/** The average heart rate from `start` to `end`: each reading counts for the time until the next one, at most ten minutes. */
export function averageHr(hr: readonly HrSample[], start: number, end: number): number | null {
  let sum = 0;
  let seconds = 0;
  for (let i = 0; i < hr.length; i++) {
    const { ts, bpm } = hr[i];
    if (ts < start || ts >= end) continue;
    const held = Math.min(READING_HOLD_S, (hr[i + 1]?.ts ?? ts + 60) - ts, end - ts);
    sum += bpm * held;
    seconds += held;
  }
  return seconds > 0 ? sum / seconds : null;
}

/** Each minute's mean, or the last one within ten minutes: null means the band was off. */
function heldMinutes(means: readonly (number | null)[]): (number | null)[] {
  let last: number | null = null;
  let age = 0;
  return means.map((v) => {
    age = v == null ? age + 1 : 0;
    if (v != null) last = v;
    return age < READING_HOLD_S / 60 ? last : null;
  });
}
```

```ts
  const avg = averageHr(input.hr, start, end);
  if (avg !== null) out.push({ key: "azm", value: azm }, { key: "sedentary_minutes", value: sedentary }, { key: "avg_hr", value: round1(avg) });
```

ลูปรายนาที ก่อน:

```ts
  for (let m = 0; m < n; m++) {
    const bpm = means[m];
    /** Share of heart-rate reserve: Fitbit's zones and the light / sedentary split. */
    const hrr = bpm == null ? null : (bpm - restingHr) / reserve;
    const s = steps[m];
    if (hrr != null) azm += hrr >= CARDIO_FROM ? 2 : hrr >= FAT_BURN_FROM ? 1 : 0;
    if (s >= ACTIVE_STEPS || (hrr != null && hrr >= FAT_BURN_FROM)) {
      bout++;
      continue;
    }
    closeBout();
    if (s > 0 || (hrr != null && hrr >= LIGHT_FROM)) light++;
    else if (hrr != null && !blocked[m]) sedentary++; // no steps and HR under 30 % of reserve, awake and not working out
  }
```

หลัง:

```ts
  const share = (bpm: number | null) => (bpm == null ? null : (bpm - restingHr) / reserve);
  for (let m = 0; m < n; m++) {
    /** Share of heart-rate reserve: Fitbit's zones, on the minute's own readings. A held one never earns effort. */
    const hrr = share(means[m]);
    /** The same with a reading held: the light / sedentary split. */
    const near = share(worn[m]);
    const s = steps[m];
    if (hrr != null) azm += hrr >= CARDIO_FROM ? 2 : hrr >= FAT_BURN_FROM ? 1 : 0;
    if (s >= ACTIVE_STEPS || (hrr != null && hrr >= FAT_BURN_FROM)) {
      bout++;
      continue;
    }
    closeBout();
    if (s > 0 || (near != null && near >= LIGHT_FROM)) light++;
    else if (near != null && !blocked[m]) sedentary++; // no steps and HR under 30 % of reserve, awake and not working out
  }
```

คอมเมนต์หัวไฟล์เรื่อง Sedentary และ Average heart rate ต้องแก้ตาม

### 4.2 `src/health/sync.ts` และ `src/health/import.ts`

```ts
// sync.ts: เอา `const maxHr = profile ? … (profile, today) : null` ออก
if (profile && touched) {
  await slice();
  const extras = deriveDayExtras({
    // …
    maxHr: maxHrOn(profile, day),
```

```ts
// sync.ts: คอมเมนต์ของ IMPORT_VERSION เพิ่ม
 * … 14: the day's average heart rate is a mean over time, not over samples; a minute without a reading takes the last
 * one, up to ten minutes old, for sedentary and light minutes; Active Zone Minutes use the day's own max HR; a
 * skin-temperature record with no change measured is no reading.
export const IMPORT_VERSION = 14;
```

```ts
// import.ts ก่อน
if (meanDelta !== null || baseline !== null) {
  tempBaselineC = baseline ?? 0;
  nightlyTempC = tempBaselineC + (meanDelta ?? 0);
}
// หลัง
// A baseline alone is no reading: a night without a change measured has none, not a change of 0.0 °C.
if (meanDelta !== null) {
  tempBaselineC = baseline ?? 0;
  nightlyTempC = tempBaselineC + meanDelta;
}
```

### 4.3 หน้า Health Monitor ใช้ค่าเดียวกัน

`HeartRateVM` เพิ่ม `average: number | null` `getHeartRate` ส่ง `row?.extra.avg_hr ?? null` และ `HeartRateHero.tsx` แสดง `Math.round(vm.average)` แทนการเฉลี่ยจุดบนกราฟเอง

### 4.4 `src/core/algorithms/cycle.ts` และ `src/queries/cycle.ts`

เพิ่มใน `cycleConfig`:

```ts
  /**
   * The next start's window: about four in five starts fall inside. Few cycles say little about their own spread, so it is
   * pulled toward a usual one, as if `priorCycles` more had shown it: one person's cycles vary by 2.6 days (Bull 2019).
   */
  windowZ: 1.28,
  usualSpreadDays: 2.6,
  priorCycles: 3,
```

ก่อน:

```ts
// cycleStats
  return { n: done.length, median: quantile(lengths, 0.5), p25: quantile(lengths, 0.25), p75: quantile(lengths, 0.75), periodMedian: medianOf(done.map((c) => c.periodDays)) };
// predictNext
  return { day: addDays(latestStart, Math.round(stats.median)), early: addDays(latestStart, Math.round(stats.p25)), late: addDays(latestStart, Math.round(stats.p75)) };
```

หลัง (`CycleStats` เพิ่ม `window: number`):

```ts
export function cycleStats(cycles: Cycle[]): CycleStats | null {
  const done = cycles.filter((c) => c.counted && c.length != null).slice(-cycleConfig.recentCycles);
  if (!done.length) return null;
  const lengths = done.map((c) => c.length!).sort((a, b) => a - b);
  const { windowZ, usualSpreadDays, priorCycles } = cycleConfig;
  const n = lengths.length;
  const avg = lengths.reduce((a, b) => a + b, 0) / n;
  const spread = Math.sqrt((lengths.reduce((a, x) => a + (x - avg) ** 2, 0) + priorCycles * usualSpreadDays ** 2) / (n - 1 + priorCycles));
  return { n, window: Math.max(1, Math.round(windowZ * spread * Math.sqrt(1 + 1 / n))), median: quantile(lengths, 0.5), p25: quantile(lengths, 0.25), p75: quantile(lengths, 0.75), periodMedian: medianOf(done.map((c) => c.periodDays)) };
}

/** The next start from the latest start: the median cycle on, within `stats.window` days; null under 3 completed cycles. */
export function predictNext(latestStart: string, stats: CycleStats | null): Prediction | null {
  if (!stats || stats.n < cycleConfig.predictMin) return null;
  const at = Math.round(stats.median);
  return { day: addDays(latestStart, at), early: addDays(latestStart, at - stats.window), late: addDays(latestStart, at + stats.window) };
}
```

```ts
// queries/cycle.ts ก่อน
for (const [d, r] of rows) if (finite(r.metrics?.nightlyTempC)) temps.set(d, r.metrics.nightlyTempC);
// หลัง: ทุกคืนอ่านเป็นความเปลี่ยนจาก baseline ของตัวเอง
for (const [d, r] of rows) if (finite(r.metrics?.nightlyTempC) && finite(r.metrics?.tempBaselineC)) temps.set(d, r.metrics.nightlyTempC - r.metrics.tempBaselineC);
```

แถว "28 days, usually 26 to 30" ในสถิติยังใช้ควอร์ไทล์ได้ เพราะบอกว่ารอบที่ผ่านมาเป็นอย่างไร ไม่ได้ทำนาย

### 4.5 `src/core/algorithms/fitnessLevel.ts`

ก่อน:

```ts
/** Under 20 uses the 20–29 row; 80 and over uses 70–79. */
const decadeRow = (age: number, sex: Sex) =>
  FRIEND_TREADMILL[sex][Math.min(5, Math.max(0, Math.floor(age / 10) - 2))];
```

หลัง:

```ts
/** The percentiles at an age: each decade's row stands at its middle (25 … 75) and runs straight to the next, so no birthday moves it. */
function percentilesAt(age: number, sex: Sex): number[] {
  const rows = FRIEND_TREADMILL[sex];
  const at = Math.min(rows.length - 1, Math.max(0, (age - 25) / 10));
  const i = Math.min(rows.length - 2, Math.floor(at));
  return rows[i].map((v, k) => v + (at - i) * (rows[i + 1][k] - v));
}
```

### 4.6 จุดเล็ก

```ts
// muscularLoad.ts (muscularConfig เพิ่ม maxEpleyReps: 10)
/**
 * Epley 1985: one-repetition maximum = weight × (1 + reps / 30); a single is the weight itself. Null without both, and for
 * a set of more than 10: past that a straight line in repetitions overstates it (Reynolds 2006, J Strength Cond Res 20:584).
 */
export function epley(weightKg: number | null, reps: number): number | null {
  if (weightKg == null || !(weightKg > 0) || !(reps >= 1) || reps > muscularConfig.maxEpleyReps) return null;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}
```

```ts
// queries/strength.ts และ live/workoutStart.ts: แทน ctx.store.allMetrics()
import { metricsWithLoggedBody } from "@/data/body";
const rows = (await metricsWithLoggedBody(ctx.store)).filter(/* เหมือนเดิม */);
```

```ts
// queries/glucose.ts mealResponsesOn ก่อน
const sensor = rows.map((r) => pointOf(r, tz));
// หลัง
// A meal's rise is read off a sensor's curve: a finger prick beside it, or two hours apart, is not one.
const sensor = rows.filter(sensorOf(rows)).map((r) => pointOf(r, tz));
```

```ts
// autoWorkout.ts: Math.max(...bpm) ล้น stack เมื่อช่วงยาวมาก (เคยเกิดใน stage 1 แล้ว #70)
maxHr: bpm.reduce((a, b) => Math.max(a, b)),
```

### 4.7 น้ำหนักกล้ามเนื้อและไขมันจากช่วงเดียวกับเปอร์เซ็นต์

`src/core/algorithms/bodyComposition.ts` (ใหม่):

```ts
// Lean and fat mass beside Pulse Age's lean share, from the same days' readings.
import { mean } from "@/core/engine/math";

export type BodyComposition = {
  bodyFatPct: number;
  weightKg: number;
  leanKg: number;
  fatKg: number;
  /** Fat-free and fat mass index, kg/m²; null without a height. */
  ffmi: number | null;
  fmi: number | null;
};

/** Null without both a body-fat reading and a weight in the window. */
export function bodyComposition(bodyFatPct: readonly number[], weightKg: readonly number[], heightCm: number | null): BodyComposition | null {
  const fat = mean(bodyFatPct);
  const kg = mean(weightKg);
  if (fat === null || kg === null) return null;
  const fatKg = (kg * fat) / 100;
  const leanKg = kg - fatKg;
  const m2 = heightCm ? (heightCm / 100) ** 2 : null;
  return { bodyFatPct: fat, weightKg: kg, leanKg, fatKg, ffmi: m2 && leanKg / m2, fmi: m2 && fatKg / m2 };
}
```

`foldPulseAgeDay` เก็บ `kg: d.dm?.weightKg ?? null` ในแต่ละวันของหน้าต่าง 28 วัน แล้วแถวผลลัพธ์ใช้:

```ts
bodyComposition: bodyComposition(input.leanPct.map((x) => 100 - x), e.ageDays.flatMap((x) => (x.kg == null ? [] : [x.kg])), opts.profile.heightCm ?? null),
```

### 4.8 ลบโค้ด

1. ย้ายก่อนลบ: `zoneBoutSeconds` ไป `src/core/algorithms/zoneBouts.ts` พร้อมเทสต์; `mean` ของ `forecast.ts` (คืน 0 เมื่อว่าง ใช้ใน `watchSignals.ts` และ `reports.ts`) ไป `src/core/scoring/mean.ts`; ผู้ที่ import `STRENGTH_TYPES` จาก `healthspan.ts` เปลี่ยนไปใช้ตัวเดียวกันใน `src/core/engine/strain.ts`
2. ลบไฟล์พร้อมเทสต์: `core/scoring/forecast.ts`, `readiness.ts`, `trainingLoad.ts`, `hrRecovery.ts`, `core/algorithms/healthspan.ts`
3. `core/algorithms/journalImpact.ts` เหลือเฉพาะ type, `IMPACT_METRICS`, `hash` และ `mulberry32` (ตัวสร้างข้อมูลตัวอย่างใช้)
4. `scoreHealthspan` กลายเป็น `scoreFitnessAge` และ `Fold.hsRows` (ทั้งประวัติ) เหลือ `vo2Days` (เฉพาะวันที่มีค่า):

```ts
/** Minutes with heart rate a day needs before its zone minutes and steps count as the whole day's (12 h). */
export const HEALTHSPAN_MIN_HR_MINUTES = 720;

/**
 * Fitness Age and Pulse's own VO2max estimate from the last 7 days (fitnessLevel.ts, after noop's FitnessAgeEngine). Its
 * activity index takes real minutes: those of stage 1's bouts from 40 % of the reserve, and the share at 80 % and above.
 */
export function scoreFitnessAge(f: Fold, d: Day, opts: PipelineOptions): FitnessEstimate | null {
  const { day, dm, s1 } = d;
  if (dm?.vo2maxRun != null || dm?.vo2maxDaily != null) f.vo2Days.push({ day, run: dm.vo2maxRun ?? null, daily: dm.vo2maxDaily ?? null });
  const covered = d.worn && s1.hrMinutesAm + s1.hrMinutesPm >= HEALTHSPAN_MIN_HR_MINUTES;
  const bouts = covered ? s1.boutZoneSeconds : undefined;
  const three = bouts?.length === 3;
  f.fitnessDays.push({
    restingHr: d.rhr,
    zone13Min: bouts ? (three ? bouts[0] + bouts[1] : bouts[0]) / 60 : null,
    zone45Min: bouts ? (three ? bouts[2]! : bouts[1]) / 60 : null,
  });
  if (f.fitnessDays.length > 7) f.fitnessDays.shift();
  return fitnessEstimateOf(f.fitnessDays, {
    age: d.age.years,
    sex: opts.profile.sex,
    maxHr: maxHrOn(opts.profile, day),
    waistCm: opts.profile.waistCm ?? null,
  });
}
```

`stage2.ts`: `const healthspan = scoreEnginePulseAge(f, d, engineSleep, scoreFitnessAge(f, d, opts), opts, data);`

5. `src/pipeline/types.ts` เขียน type ของแถวตามที่ engine ให้จริง แทนการยืมของ halo:

```ts
/** One of Pulse Age's factors: its 28-day value in the factor's units, the target, and the years it adds. */
export type HealthspanContribution = { key: PulseAgeFactor; value: number; reference: number; years: number };

export type PulseAgeRow = {
  reason: null;
  /** Age on the day after the week, and Pulse Age beside it. */
  age: number;
  pulseAge: number;
  deltaYears: number;
  /** The week against the 26 weeks behind it (core/engine/pulseAge.ts); `paceAsOf` is its Sunday. */
  paceOfAging: number | null;
  paceAsOf: string;
  paceDays: number;
  paceProvisional: boolean;
  contributions: HealthspanContribution[];
  /** Absent on rows stored before version 34. */
  plan?: PulseAgePlanItem[];
  vo2maxSource: "run" | "daily" | null;
  /** The VO2 max reading's day, when it is older than the 28 days. */
  vo2maxDay?: string;
  /** Lean and fat mass of the same 28 days as the lean share. */
  bodyComposition: BodyComposition | null;
  dataDays: number;
  termsUsed: number;
  provisional: boolean;
};

/** `fitnessEstimate` (mobile): Fitness Age and Pulse's own VO2max estimate for the day, shown on Fitness. */
export type HealthspanRow = (PulseAgeRow | { reason: ReasonCode; dataDays: number; wornDays?: number; known?: string[] }) & {
  fitnessEstimate?: FitnessEstimate | null;
};
```

6. ลบ field: `RecoveryRow.forecast`, `forecastNightsLeft`, `Stage1Activity.hrr`, `EnergyBankRow.band`, `RecoveryVM.forecast`, `PlanRow.ageYears`, `PlanMeta.ageInput`, `Fold.efforts`, `Fold.weeklyPace` และ `trendProps`

แถวที่เก็บไว้ก่อนอัปเดตยังมี field เก่า ไม่มีใครอ่าน และจะถูกเขียนทับเมื่อคำนวณใหม่

## 5. ขั้นตอนทำ

1. 4.1–4.2 กับ `IMPORT_VERSION` เป็น commit เดียว รัน `src/health`
2. 4.3–4.6 แยก commit ละเรื่อง ไม่มีข้อไหนต้องเพิ่ม `SCORING_VERSION` ยกเว้น 4.5 (percentile อยู่ในคอลัมน์ `fitness`)
3. 4.7–4.8 หนึ่ง commit พร้อมเพิ่ม `SCORING_VERSION` และแก้ hash ตามภาคผนวก B
4. แก้ข้อความ 8 ภาษา และเอกสารในหัวข้อ 7
5. ลองในเครื่องจริง: หลังอัปเดตแอปจะนำเข้าประวัติใหม่หนึ่งครั้ง ให้ดูว่า Average heart rate ของวันที่ออกกำลังใกล้กับแอปของ Fitbit และ Sedentary time ไม่เป็นศูนย์

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/health/derive.test.ts`:

```ts
  it("averages over time: a workout read every second doesn't outweigh a day read every five minutes", () => {
    const H = 3600;
    const rest = Array.from({ length: 36 }, (_, i) => ({ ts: START + i * 300, bpm: 60 }));
    const workout = Array.from({ length: H }, (_, i) => ({ ts: START + 3 * H + i, bpm: 150 }));
    // Three hours at 60 and one at 150: 82.5, where the mean of the samples is 149.
    expect(run({ hr: [...rest, ...workout], end: START + 4 * H }).avg_hr).toBe(82.5);
  });

  it("lets one reading stand for ten minutes at most", () => {
    // 60 bpm, then nothing for an hour, then 100 bpm for ten minutes: the gap counts as ten minutes of 60.
    const hr = [{ ts: START, bpm: 60 }, ...Array.from({ length: 10 }, (_, i) => ({ ts: START + (70 + i) * 60, bpm: 100 }))];
    expect(run({ hr, end: START + 80 * 60 }).avg_hr).toBe(80);
  });
```

```ts
  it("finds the same still hour whether the band read every minute or every five", () => {
    expect(run({ hr: hrAt(Array.from({ length: N }, (_, m) => (m % 5 ? null : 60))) }).sedentary_minutes).toBe(60);
  });
```

`src/core/algorithms/fitnessLevel.test.ts`:

```ts
  it("doesn't jump on a birthday", () => {
    // By decade alone, 48 ml/kg/min went from the 50th percentile to the 71st on a man's 30th birthday.
    for (const [v, age] of [[48, 30], [42, 40], [36, 50]]) expect(Math.abs(vo2maxPercentile(v, age + 0.01, "male") - vo2maxPercentile(v, age - 0.01, "male"))).toBeLessThan(0.1);
  });
```

`src/core/algorithms/bodyComposition.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { bodyComposition } from "./bodyComposition";

describe("bodyComposition", () => {
  it("splits the mean weight by the mean body fat, in kg and per m²", () => {
    const b = bodyComposition([26, 28], [90.8, 88.8], 173)!;
    expect(b).toMatchObject({ bodyFatPct: 27, weightKg: 89.8 });
    expect(b.leanKg).toBeCloseTo(65.55, 2);
    expect(b.fatKg).toBeCloseTo(24.25, 2);
    expect(b.ffmi).toBeCloseTo(21.9, 1);
    expect(b.fmi).toBeCloseTo(8.1, 1);
  });

  it("has no indices without a height, and nothing without both readings", () => {
    expect(bodyComposition([27], [89.8], null)).toMatchObject({ ffmi: null, fmi: null });
    expect(bodyComposition([], [89.8], 173)).toBeNull();
    expect(bodyComposition([27], [], 173)).toBeNull();
  });
});
```

`src/pipeline/fitnessAge.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { physicalActivityIndex } from "@/core/algorithms/fitnessLevel";
import { addDays } from "@/lib/time";
import { newFold, scoreFitnessAge } from "./scores";
import type { PipelineOptions } from "./types";

const opts: PipelineOptions = { timeZone: "UTC", profile: { birthDate: "1991-01-01", sex: "male", maxHr: 185, heightCm: 180 } };
/** A day as stage 2 hands it over; `full` has 20 h of heart rate, else 6 h. */
const dayOf = (i: number, full: boolean, boutZoneSeconds: number[]) =>
  ({
    day: addDays("2026-09-01", i),
    dm: { vo2maxRun: null, vo2maxDaily: null },
    rhr: 70,
    worn: true,
    s1: { hrMinutesAm: full ? 600 : 300, hrMinutesPm: full ? 600 : 60, boutZoneSeconds },
    age: { whole: 35, years: 35 },
  }) as unknown as Parameters<typeof scoreFitnessAge>[1];

describe("scoreFitnessAge", () => {
  it("counts each bout minute once: 25 minutes at 60–80 % of the reserve and 10 above, a day", () => {
    const f = newFold();
    let r: ReturnType<typeof scoreFitnessAge> = null;
    for (let i = 0; i < 10; i++) r = scoreFitnessAge(f, dayOf(i, true, [0, 25 * 60, 10 * 60]), opts);
    // 35 active minutes a day, a vigorous share of 0.29: HUNT 5 × 2 × 0.75.
    expect(r).toMatchObject({ method: "uth", activityIndex: physicalActivityIndex(7, 35, 10 / 35) });
    expect(r!.activityIndex).toBe(7.5);
  });

  it("leaves a day with under 12 h of heart rate out of the week's activity", () => {
    const f = newFold();
    for (let i = 0; i < 7; i++) scoreFitnessAge(f, dayOf(i, i % 2 === 0, [1800, 0, 0]), opts);
    expect(f.fitnessDays.map((x) => x.zone13Min)).toEqual([30, null, 30, null, 30, null, 30]);
    expect(f.fitnessDays.every((x) => x.restingHr === 70)).toBe(true);
  });
});
```

เทสต์สั้นๆ เพิ่มในไฟล์เดิม:

- `import.test.ts`: `SkinTemperature` ที่มี baseline แต่ `deltas: []` ต้องไม่เกิดแถว metrics
- `strength.test.ts`: บันทึก `weight` 84 kg แล้ว `getWorkoutStrength(...).bodyKg` เป็น 84
- `glucose.test.ts`: เพิ่มค่าจากเครื่องเจาะ 20 นาทีหลังมื้อ แล้ว `mealResponsesOn` ต้องได้ผลเท่าเดิม
- `muscularLoad.test.ts`: `epley(60, 11)` เป็น `null`

### 6.2 เทสต์เดิมที่ต้องแก้

- `derive.test.ts`: เทสต์ที่ให้ค่ามาไม่กี่นาทีในวัน 60 นาทีต้องจำกัดความยาววัน (`end`) เพราะค่าสุดท้ายแทนได้อีกเก้านาที ครึ่งชั่วโมงที่มีค่าแล้วถอดสายรัดได้ 39 นาที ไม่ใช่ 30
- `cycle.test.ts` (ทั้ง core และ queries) และ `coach/tools.test.ts:340`: ช่วงของรอบ 28 วันเท่ากันสามครั้งเป็น ±3 วัน และวันที่ "เลยกำหนด" ลดจาก 8 เป็น 5
- `fitnessLevel.test.ts`: ค่าที่ตรวจกับตารางต้องใช้อายุกลางช่วง (25, 35 …)
- `reports.test.ts:191` (`delete legacy.plan`) ต้องให้ `plan` เป็น optional ใน type ใหม่
- `weeklyPlan.test.ts:85` ลบบรรทัด `ageYears`

### 6.3 ผลที่ได้ตอนลอง

ตอนลองไม่ได้แก้ข้อความบนจอ typecheck และ lint ผ่าน เทสต์ผ่านทั้งหมด ยกเว้นสองอย่างที่คาดไว้: golden fingerprint ซึ่งต้องแก้ hash และ `src/i18n/i18n.test.ts` ซึ่งยังรอคำแปลของข้อความที่ phase 06 แก้ golden ขยับ (เมื่อทำต่อจาก phase 11):

| คอลัมน์ | hash ใหม่ | เพราะ |
|---|---|---|
| `daily_scores.recovery` | `01d1713ac821e81a` | ไม่มี field พยากรณ์ (คะแนนเท่าเดิม) |
| `daily_scores.activities` | `593dc5f440e4ad81` | ไม่มี `hrr` ของ halo |
| `daily_scores.energy_bank` | `624f03941dfb2e5e` | ไม่มี `band` |
| `daily_scores.healthspan` | `b76a6072b55e7dfc` | `bodyComposition` จาก 28 วัน |
| `daily_scores.fitness` | `d7f8c8c6a2ab84d8` | percentile ไม่กระโดดตามช่วงอายุ |
| `daily_scores.scoring_version` | `cfc883702361999d` | 49 |

เทียบข้อมูลตัวอย่าง 180 วันทีละ field: ไม่มีคะแนนไหนเปลี่ยน นอกจาก percentile ของ VO2 max (หมวดเปลี่ยน 33 วัน จาก Fair เป็น Good) และน้ำหนักไขมันกับกล้ามเนื้อ

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

ไม่ต้อง

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 7 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `cycle:today.range` | `About 4 in 5 periods like yours start between {{early}} and {{late}}` |
| `cycle:today.late_one` / `late_other` | `1 day past the expected window.` / `{{count}} days past the expected window.` |
| `trends:metricAbout.avg_hr` | Your average heart rate over the whole day, counted by time, from your band. |
| `metrics:info.sedentaryTime` | Minutes awake with no steps and a heart rate near rest, while your band was on. |
| `howItWorks:fitness.s1P0` (ประโยคท้าย) | Each decade’s row stands for its middle, and Pulse reads between two rows for the ages in between. Under 25 uses the 20-29 row; 75 and over uses 70-79. A man of 35 at 45.0 ml/kg/min sits just under the 60th percentile: Fair. |
| `howItWorks:fitness.s2R0Term` … `s2R4Term` | 95th percentile and up / 80th-94th / 60th-79th / 40th-59th / Below the 40th |
| `howItWorks:fitness.s3P0` | Take a woman of 52 whose Fitbit reports a VO2 max of 30 ml/kg/min from a recent run. At 52 she is between the middle of the forties (45) and of the fifties (55), so Pulse reads 70% of the way from one row to the other: 29.0 at the 75th percentile and 33.9 at the 90th. |
| `howItWorks:fitness.s3P1` | Her 30 sits between those two. It is 0.96 above the first, out of a gap of 4.88, and the gap spans 15 percentile points: 75 plus 15 times 0.96 divided by 4.88 is 78. Pulse shows it as the 78th percentile. |
| `howItWorks:fitness.s3P2` | The bands are cut at the 40th, 60th, 80th and 95th percentiles, so 78 lands in Good. |
| `howItWorks:fitness.s3P3` (สองประโยคแรก) | For comparison, a man of 35 with a VO2 max of 45 sits between the 50th and 75th columns of his row (42.4 and 49.2). That gives 59.6, just under the 60 cut-off, so he is Fair rather than Good. |
| `howItWorks:fitness.s4P0` (ประโยคท้าย) | ลบ "The same table’s 75th percentile is the VO2 max reference in Pulse Age." เพราะ Pulse Age ใช้ค่าอ้างอิงของตัวเอง (`references()` ใน `core/engine/pulseAge.ts`) |
| `health:hs.leanCaptionEstimated`, `health:hs.vo2Estimate`, `metrics:info.tomorrowsForecast` | ลบ (และบรรทัด "Tomorrow’s forecast" ใน `ui/shells/cardInfo.ts`) |

`src/coach/texts.ts` คำอธิบาย `get_cycle`: เปลี่ยน "the next period's expected day and usual window" เป็น "the next period's expected day and the window that holds about four in five next starts"

### 7.3 เอกสาร

- `docs/algorithms/cycle.md`: แผนภาพ ("quartile window") หัวข้อ Statistics และ Prediction
- `docs/algorithms/muscular-load.md:75`: Epley ใช้กับเซ็ตไม่เกิน 10 ครั้ง
- `docs/engine-plan.md:218`: ลบแถว Recovery forecast ในตารางของที่ยังใช้จาก halo และเพิ่มใน Phase 8 ว่าลบอะไรไปแล้ว
- `docs/design/spec.md:3024` (R34): ระบุว่าค่าพยากรณ์ไม่ถูกคำนวณแล้ว

## 8. เสร็จเมื่อ

- [ ] วันที่ออกกำลังหนึ่งชั่วโมง Average heart rate ในหน้า Trends กับหน้า Health Monitor เป็นเลขเดียวกัน และอยู่ในช่วงของวันปกติ ไม่ใช่ของการออกกำลัง
- [ ] Sedentary time ของวันทำงานนั่งโต๊ะเป็นหลายชั่วโมง ไม่ว่าสายรัดจะอ่านถี่แค่ไหน
- [ ] หน้ารอบเดือนที่มีสามรอบแสดงช่วงกว้างอย่างน้อย 7 วัน
- [ ] เปลี่ยนวันเกิดในโปรไฟล์ให้ข้ามอายุ 40 แล้ว percentile ของ VO2 max ขยับไม่ถึงหนึ่งจุด
- [ ] `rg "forecastOf|weeklyPace|hsRows|trendProps|ageYears|HEALTHSPAN_STRENGTH_TYPES" src` ไม่เจออะไร
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน รวมถึง hash ใหม่และการแปลครบ 8 ภาษา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **นำเข้าใหม่ทั้งช่วง** `IMPORT_VERSION` ใหม่ทำให้แอปอ่าน Health Connect ย้อนหลังทั้งหมดหนึ่งครั้งหลังอัปเดต ถ้ามี phase อื่นที่ต้องแตะการนำเข้า ให้รวมในรุ่นเดียวกัน
- **Average heart rate จะลดลงมากในวันที่ออกกำลัง** ควรบอกใน changelog ค่าเก่าในกราฟจะถูกแทนทั้งหมดเมื่อการนำเข้าใหม่จบ
- **Sedentary time จะเพิ่มขึ้น** เพราะนับนาทีที่หายไป ไม่ใช่เพราะผู้ใช้นั่งมากขึ้น
- **ช่วงรอบเดือนกว้างขึ้นสองเท่า** ถ้าเจ้าของอยากได้ช่วงแคบ ใช้ `windowZ` 0.67 (ครอบครึ่งหนึ่ง) แล้วต้องเขียนข้อความว่า "about half"
- **1RM ที่เกิน 10 ครั้งหายไป** สถิติเก่าที่มาจากเซ็ตยาวจะหายจากหน้า Strength Trainer ค่า load ของเซ็ตไม่เปลี่ยน
- **อยากแสดงพยากรณ์ Recovery ไหม** แนะนำให้ลบ ถ้าอยากมี ให้ใช้ตัวนี้แทน: ค่าเฉลี่ย 14 วัน ปรับด้วยผลของ Recovery และ Strain วันนี้ที่เรียนรู้จาก 90 วันของคนนั้นเอง ในการจำลองเดียวกับ 2.8 คลาดเคลื่อน 13.9–14.9 จุดทุกกรณี และค่าจริงอยู่ในช่วง ± 67% (ข้อมูลตัวอย่าง: 16.2 ไม่ดีกว่าค่าเฉลี่ยธรรมดา เพราะข้อมูลนั้นสุ่มแต่ละวันแทบเป็นอิสระ)

```ts
// Tomorrow's Recovery from the person's own days: the 14-day mean, moved by how much today's Recovery and today's Strain
// have gone with the next morning's over the last 90 days, shrunk toward no effect while there are few of them.
import { clamp, mean } from "@/core/engine/math";

export type Past = { recovery: number | null; strain: number | null };
export const OUTLOOK = { meanDays: 14, minMean: 5, learnDays: 90, minPairs: 20, ridge: 20, minBand: 8 } as const;

const known = (xs: readonly (number | null)[]) => xs.filter((x): x is number => x != null);

/** `days` oldest first, today last. Null under 5 Recoveries in 14 days. `band` is ±1 SD of the last 90 days' misses. */
export function outlook(days: readonly Past[]): { value: number; band: number } | null {
  const o = OUTLOOK;
  /** Day i's 14-day mean, and how far its Recovery and Strain sit from their means. */
  const at = (i: number) => {
    const w = days.slice(Math.max(0, i - o.meanDays + 1), i + 1);
    const recs = known(w.map((d) => d.recovery));
    const base = recs.length < o.minMean ? null : mean(recs)!;
    const usual = mean(known(w.map((d) => d.strain)));
    const { recovery, strain } = days[i];
    return base === null ? null : { base, dr: recovery == null ? 0 : recovery - base, ds: strain == null || usual == null ? 0 : strain - usual };
  };
  const now = at(days.length - 1);
  if (!now) return null;
  const pairs: { dr: number; ds: number; y: number }[] = [];
  for (let i = Math.max(0, days.length - 1 - o.learnDays); i < days.length - 1; i++) {
    const a = at(i);
    const next = days[i + 1].recovery;
    if (a && next != null) pairs.push({ dr: a.dr, ds: a.ds, y: next - a.base });
  }
  // Ridge regression on the two, as if `ridge` more days had shown no effect.
  let byRecovery = 0;
  let byStrain = 0;
  if (pairs.length >= o.minPairs) {
    const sum = (f: (p: (typeof pairs)[number]) => number) => pairs.reduce((a, p) => a + f(p), 0);
    const more = 1 + o.ridge / pairs.length;
    const rr = sum((p) => p.dr ** 2) * more;
    const ss = sum((p) => p.ds ** 2) * more;
    const rs = sum((p) => p.dr * p.ds);
    const ry = sum((p) => p.dr * p.y);
    const sy = sum((p) => p.ds * p.y);
    const det = rr * ss - rs * rs;
    if (det > 0) {
      byRecovery = (ry * ss - sy * rs) / det;
      byStrain = (sy * rr - ry * rs) / det;
    }
  }
  const misses =
    pairs.length >= o.minPairs
      ? pairs.map((p) => p.y - byRecovery * p.dr - byStrain * p.ds)
      : known(days.slice(-o.meanDays).map((d) => d.recovery)).map((r) => r - now.base);
  return {
    value: clamp(now.base + byRecovery * now.dr + byStrain * now.ds, 1, 100),
    band: Math.max(o.minBand, Math.sqrt(mean(misses.map((e) => e * e))!)),
  };
}
```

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

Pulse engine สร้างตาม "the reference study" ซึ่งไม่ได้อยู่ใน repo นี้ มติที่ต่างจาก study อยู่ใน `docs/engine-plan.md` (หัวข้อ Fixes to the source) และ `docs/adr/`

### A4. กฎที่ห้ามพลาด

- **ชื่อเรียก**: โค้ด คอมเมนต์ ข้อความบนจอ commit และเอกสารเรียกว่า "the Pulse engine" ห้ามเอ่ยชื่อแอปที่ study อธิบาย อ้างอิงแบบ ``reference study, `<doc>.md` § `<section>` ``
- **Causality**: คะแนนของวันหนึ่งขึ้นกับวันนั้นและวันก่อนหน้าเท่านั้น baseline สะสมจากคืนก่อน ๆ เท่านั้น คืนหลังห้ามเปลี่ยนประวัติ
- **Honest states**: ค่าที่ไม่มีต้องเป็น `{ value: null, reason, provisional }` โดย reason มาจาก `src/lib/reasons.ts` ห้ามเดาตัวเลขมาแสดง
- **ไม่มี I/O ใน `src/core`** และมีแค่ `src/data` ที่แตะ SQLite ส่วนอื่นใช้ผ่าน interface `Store`
- **ลูปยาวต้องหยุดพัก** ด้วย `await slice()` (`src/lib/yield.ts`)
- **ข้อความบนจอ** ผ่าน i18n key ใน `src/i18n/locales/<lng>/*.json` ครบ 8 ภาษา (de, en, es, fr, it, pl, pt-BR, ru) หน้าอธิบายสูตรอยู่ใน `howItWorks.json` แก้สูตรแล้วต้องแก้คำอธิบายด้วย กติกาอยู่ใน `docs/i18n.md` เทสต์ `src/i18n/i18n.test.ts` จะแดงถ้าภาษาอื่นยังเป็นข้อความอังกฤษหรือ placeholder ไม่ตรงกับอังกฤษ จึงต้องแปลให้ครบใน commit เดียวกัน
- **ชื่อบนจอ**: Sleep Performance, Sleep Debt, Sleep Need, Strain Target, Training Load, Stress Monitor, Pulse Age, Energy Bank
- **สเกล**: Strain เป็นเปอร์เซ็นต์ 0–100 และเกินได้ถึงราว 129, Recovery 1–100, Stress กับ Sleep Performance 0–100, Energy Bank 1–100
- **ค่าจาก Fitbit เป็นค่าหลัก** ของ HRV, ชีพจรขณะพัก และอัตราหายใจ
- **halo** (`~/personal/halo` บนเครื่องของเจ้าของ) เป็นต้นแบบของโค้ดนอก `src/core/engine` ส่วนที่มีเฉพาะ Pulse ให้แยกไฟล์ เช่น `*Extras.ts` เพื่อให้ไฟล์ที่คัดลอกมาเทียบกันได้
- `Store` interface, UI token และ export ของ kit เปลี่ยนได้เฉพาะใน session หลัก ห้ามแตะ `android/` ที่ระบบสร้างให้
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

รัน `pnpm typecheck && pnpm lint && pnpm test` ให้ผ่านก่อน commit ทุกครั้ง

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

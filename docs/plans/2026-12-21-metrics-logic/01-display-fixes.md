# Phase 01: การแสดงผลที่เทียบผิดคู่ ผิดหน่วย หรือสีไม่ตรงกับตัวเลข

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-22 ใน [pahnkcn/pulse-mobile#7](https://github.com/pahnkcn/pulse-mobile/pull/7) (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง ผู้ใช้เห็นทุกวัน และแก้ได้โดยไม่แตะคะแนนที่เก็บไว้ |
| ต้องทำ phase ไหนก่อน | ไม่มี |
| phase ที่รอไฟล์นี้ | ไม่มี phase ไหนรอ แต่ 10 แก้ไฟล์ชุดเดียวกัน ถ้าลง 01 ก่อน ให้อ่านข้อ 5.2 |
| SCORING_VERSION | ไม่เปลี่ยน ทุกข้ออยู่ใน `src/queries`, `src/lib`, `src/screens`, `src/ui` |
| ADR | ไม่ต้อง |
| ไฟล์หลัก | `src/lib/bands.ts`, `src/lib/trend.ts`, `src/queries/common.ts`, `homeExtras.ts`, `trendView.ts`, `metric.ts`, `sleep.ts`, `chart.ts`, `bloodPressure.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A ท้ายไฟล์ก่อน

## 1. สรุป

สูตรคะแนนใน phase นี้ไม่เปลี่ยน ที่ผิดคือวิธีนำค่ามาเทียบกันและลงสี

1. **สรุปหน้า Activities นับเฉพาะการออกกำลัง** วันนี้รวมการนอนทุกคืนเข้าไปด้วย
2. **ค่าที่ยังสะสมอยู่ไม่มีลูกศรในวันนี้** เช่น ก้าวเดินตอนสิบโมงเช้าเทียบกับทั้งวัน
3. **นาทีต่อสัปดาห์เทียบกับสัปดาห์เต็มที่ไม่ซ้อนกัน** และวันที่ไม่ได้ใส่สายไม่นับเป็นศูนย์
4. **สีอ่านจากตัวเลขที่ปัดแล้วตัวเดียวกับบนจอ** วันนี้ 66.8 แสดง 67% แต่เป็นสีเหลือง
5. **เกณฑ์ของ Sleep มีชุดเดียว** วันนี้ Sleep efficiency ใช้ 85/75 ในหน้า Sleep แต่ 90/80 ใน Trend View
6. **ระยะการนอนเทียบกับช่วงปกติบนฐานเดียวกัน** ช่วงปกติเป็นส่วนของเวลาหลับ แต่แอปหารด้วยทั้งคืน
7. **เมตริกเดียวกันมีทิศที่ดีทิศเดียวทุกหน้า**
8. **Chart Explorer**: สีของ Stress ใช้สเกลเก่า 0–3 ทุกแท่งจึงเป็นสีเดียว, Energy Bank แสดงระดับตอนหมดวัน, VO2 max ไม่ตรงกับหน้าแรก
9. **หน้ารายละเอียดเมตริก**: ไม่รู้จักเป้าของผู้ใช้, แถวนาทีโซนว่างตลอด, เป้าโปรตีนไม่ตรงกับหน้า Nutrition, ช่วงปกติที่พิมพ์แคบกว่าที่ใช้จริง, น้ำหนักเทียบจากการชั่งครั้งเดียว
10. **ความดันจากเครื่องวัดไม่ปนกับค่าที่นาฬิกาประมาณ**
11. **ข้อความผิดหรืออยู่นอก i18n**: "6 Month avg." ที่จริงคือ 28 วัน และข้อความห้าข้อในกราฟเป็นอังกฤษทุกภาษา

## 2. ปัญหาและหลักฐาน

ตัวเลขทั้งหมดมาจากข้อมูลตัวอย่าง 180 วัน เวลา 10:00 ของวันสุดท้าย

### 2.1 หน้า Activities นับการนอนเป็นกิจกรรม

`Summary` (`src/screens/activity/ActivitiesScreen.tsx:114–137`) ใช้ `items.length` และเวลารวมของทุกรายการ แต่รายการมีการนอนและงีบอยู่ด้วย มีแค่ Strain เฉลี่ยที่กรองเฉพาะการออกกำลัง

| 30 วันล่าสุด | วันนี้ | แบบใหม่ |
|---|---|---|
| จำนวน | 53 | 18 |
| เวลารวม | 224:30 ชั่วโมง | 14:41 ชั่วโมง |

### 2.2 ลูกศรของวันนี้เทียบครึ่งวันกับทั้งวัน

หน้าแรก (`src/queries/home.ts:324–331`, `src/queries/homeExtras.ts:138–142`) และหน้า Strain (`src/queries/strain.ts:67–78`) เทียบค่าของวันนี้กับค่าเฉลี่ย 30 วันก่อนหน้าเสมอ ก้าวเดิน แคลอรี Strain และ Stress ยังสะสมอยู่ จึงขึ้น "ต่ำกว่าปกติ" เกือบทั้งวัน เช่น ก้าวเดิน 3,148 ตอน 10:00 ได้ลูกศรลงสีส้มเมื่อเทียบกับ 9,724

หน้ารายละเอียดเมตริกแก้เรื่องนี้ไว้แล้ว (`src/screens/metric/MetricScreen.tsx:158`) พร้อมคอมเมนต์ "A running total against whole days would always read "below"" หน้าอื่นยังไม่ได้ทำตาม

### 2.3 นาทีต่อสัปดาห์: วันที่ไม่ใส่สายกลายเป็นศูนย์

แถว Zones 1–3, Zones 4–5, Heart rate zones และ Strength ในหน้าแรกคือผลรวม 7 วันล่าสุด (`homeExtras.ts:47–51`) มีปัญหาสองชั้น

- ผลรวมข้ามวันที่ไม่มีข้อมูล คนที่ใส่สาย 5 ใน 7 วันจึงเห็น 71% ของความจริง แล้วถูกเทียบกับสัปดาห์ที่ใส่ครบ
- ค่าเฉลี่ยมาจากผลรวม 7 วันที่จบเมื่อวาน เมื่อวานซืน และย้อนไป 30 วัน หกหน้าต่างแรกมีวันซ้ำกับสัปดาห์ที่กำลังแสดง จึงเทียบสัปดาห์นี้กับตัวมันเองบางส่วน

Trend View เป็นแบบเดียวกัน: ช่วง M ใช้ค่าเฉลี่ยของผลรวมรายสัปดาห์ (`src/queries/trendView.ts:391`) และช่วง 6M หารด้วยจำนวนวันทั้งหมดของเดือน (`src/lib/trend.ts:96`) ทั้งสองที่นับวันที่ไม่มีข้อมูลเป็นศูนย์ ช่วง M ยังรวมวันนี้ที่ยังไม่จบด้วย

ในข้อมูลตัวอย่างซึ่งขาดเพียงไม่กี่วัน แถวเหล่านี้เปลี่ยนลูกศรหรือสีไป 62 ครั้งจาก 240 แถวใน 60 วัน

### 2.4 สีกับตัวเลขบนจอไม่ตรงกัน

`recoveryBand` และ `stressLevel` ตัดเกณฑ์ที่ทศนิยม แต่หน้าจอแสดงจำนวนเต็ม Recovery 66.5–66.9 จึงแสดง 67% (ขอบล่างของสีเขียว) เป็นสีเหลือง และ 33.5–33.9 แสดง 34% เป็นสีแดง ในข้อมูลตัวอย่างเกิดหนึ่งวัน (66.8) สองฟังก์ชันนี้มีสองสำเนา (`src/lib/bands.ts:75,109` และ `src/queries/_lib.ts:114,121`) จึงแก้ที่เดียวไม่พอ

Trend View นับวันในแต่ละแถบจากค่าที่ยังไม่ปัดเช่นกัน (`SLEEP_BANDS` และแถบของ Recovery ไม่มี `round`)

### 2.5 Sleep efficiency ดีในหน้าหนึ่ง พอใช้ในอีกหน้า

| ที่ | Optimal | Sufficient |
|---|---|---|
| หน้า Sleep (`src/queries/sleep.ts:74`) และหน้า How it works | 85 | 75 |
| Trend View (`src/queries/trendView.ts:190`) | 90 | 80 |

คืนที่ 87% เป็น Optimal ในหน้า Sleep แต่กดเข้าไปดู Trend View แล้วนับเป็น Sufficient คำอธิบายใน Trend View เองก็เขียนว่า "Above 85% is generally considered good" ข้อมูลตัวอย่าง 178 คืนมี 8 คืนที่สองหน้าบอกไม่ตรงกัน

### 2.6 ระยะการนอน: หารด้วยทั้งคืน แต่เทียบกับส่วนของเวลาหลับ

`stagesOf` (`sleep.ts:137–142`) หารทุกระยะด้วยเวลาหลับรวมเวลาตื่น ส่วนกรอบ "Typical range" (`sleep.ts:27–32`) คือค่ามาตรฐานจากตำรา ซึ่งนับ REM, light และ deep เป็นส่วนของ**เวลาหลับ** คนที่ตื่นกลางคืน 12% และมี REM 22% ของเวลาหลับ จะเห็น 19% คือต่ำกว่าปกติทั้งที่ปกติ

กรอบของ light (45–55%) เป็นของระยะ N2 อย่างเดียว แต่ light ของ Fitbit คือ N1 รวมกับ N2 กรอบที่ตรงกันคือ 47–60%

| ข้อมูลตัวอย่าง 118 คืน | วันนี้ | แบบใหม่ |
|---|---|---|
| คืนที่ REM อยู่ในกรอบ | 53 | 68 |
| คืนที่ light อยู่ในกรอบ | 12 | 24 |
| คืนที่ deep อยู่ในกรอบ | 114 | 114 |

ตัวสร้างข้อมูลตัวอย่างให้ light เฉลี่ย 62.5% ของเวลาหลับ จึงยังล้นกรอบอยู่หลายคืน

### 2.7 ทิศที่ดีของเมตริกเดียวกันไม่ตรงกัน

`GOOD_DIRECTION` (`src/lib/bands.ts:139`) ประกาศตัวเป็นแหล่งเดียว แต่มีผู้ใช้ที่เดียวคือ `SleepStages.tsx:51` ที่เหลือพิมพ์เอง

| เมตริก | หน้าแรก | Trends | Trend View | Recovery / Sleep | Chart Explorer |
|---|---|---|---|---|---|
| Respiratory rate | down | neutral | down | neutral | neutral |
| Body fat | neutral | down | – | – | down |
| Lean body mass | neutral | – | up | – | – |
| Skin temperature | toward_zero | toward_zero | – | toward_zero | neutral |

อัตราหายใจที่สูงขึ้นจึงเป็นสีส้มในหน้าแรก แต่เป็นสีเทาในหน้า Recovery ทั้งที่ `docs/design/spec.md` แถว R34 (บรรทัด 3024) ระบุว่าเป็น "down" ทุกที่

### 2.8 Chart Explorer

- **Stress ทุกแท่งเป็นสีเดียว** `ChartExplorer.tsx:95` แบ่งกลุ่มด้วย `v >= 2 ? 2 : v >= 1 ? 1 : 0` ซึ่งเป็นสเกล 0–3 ของเครื่องคำนวณเก่า ค่าปัจจุบันอยู่บนสเกล 0–100 ทุกวันจึงเป็น "high" ข้อมูลตัวอย่าง 179 วัน: high 179 วัน ที่ถูกคือ low 90, medium 89, high 0
- **Energy Bank** วาด `energyBank.value` (`chart.ts:115`) ซึ่งเป็นระดับตอนหมดวันสำหรับวันที่ผ่านมา แต่เป็นระดับปัจจุบันสำหรับวันนี้ แท่งของวันนี้จึงสูงกว่าวันอื่นในตอนเช้าเสมอ (ตัวอย่าง: 48 ตอน 10:00 เทียบกับค่าเฉลี่ยตอนหมดวัน 29) ค่าที่เทียบข้ามวันได้คือระดับตอนตื่น (`startLevel` เฉลี่ย 66)
- **VO2 max** อ่านค่าดิบของวันนั้น (`chart.ts:118`) แต่หน้าแรกและ Trend View ใช้ `vo2Of` (`src/queries/common.ts:93`) คือค่าจากการวิ่งล่าสุดใน 90 วันหรือค่ารายวันล่าสุดของ Fitbit ถ้าไม่มีจึงใช้ค่าประมาณของ Pulse ในข้อมูลตัวอย่างมี 106 วันที่หน้าแรกมีค่าแต่กราฟว่าง และอีก 22 วันที่สองที่บอกคนละตัวเลข
- **Skin temperature** ทิศเป็น neutral (ข้อ 2.7)

### 2.9 หน้ารายละเอียดเมตริก

| จุด | วันนี้ | ปัญหา |
|---|---|---|
| Step goal (`metric.ts:73,365–382`) | 7,000 ทุกคน | ผู้ใช้ตั้งเป้าใน Settings › Goals ได้ และกราฟใน Chart Explorer ใช้เป้านั้นแล้ว สถิติวันติดต่อกันจึงนับคนละเป้า |
| Weekly target (`metric.ts:74,399–418`) | 150 นาทีทุกคน | เหมือนกัน |
| Zones 1–3 / 4–5 ของ Active Zone Minutes (`metric.ts:425–426`) | อ่าน `lightModerateMin`, `vigorousPeakMin` | มีแค่ตัวสร้างข้อมูลตัวอย่างที่เขียนสองช่องนี้ (`src/data/seed.ts:684–694`) `src/health` ไม่เคยเขียน แอปจริงจึงว่างตลอด |
| เป้าโปรตีน (`metric.ts:75,486–501`) | 0.8 g ต่อ kg | หน้า Nutrition ใช้ 1.6 g ต่อ kg หรือค่าที่ผู้ใช้ตั้ง (`src/nutrition/targets.ts`) คน 75 kg เห็น 60 g ในหน้าหนึ่งและ 120 g ในอีกหน้า |
| Unusual days (`metric.ts:344–354`, `sections.tsx:150`) | รายการคือวันที่เกิน ±2 SD แต่ช่วงที่พิมพ์คือ ±1 SD | ปกติราวหนึ่งในสามของวันอยู่นอกช่วงที่พิมพ์ แต่ขึ้นในรายการแค่ราวหนึ่งในยี่สิบ |
| Change over 30/90 days (`metric.ts:513–526`) | การชั่งล่าสุดลบการชั่งครั้งเดียวเมื่อ 30 วันก่อน | น้ำหนักแกว่งตามน้ำและอาหารในแต่ละวัน ดูข้อ 3.4 |

### 2.10 ความดันจากนาฬิกาปนกับเครื่องวัด

`getBloodPressureSummary` (`src/queries/bloodPressure.ts:92–188`) เฉลี่ยทุกค่ารวมถึงค่าที่ `quality` เป็น `"derived"` ซึ่งเป็นค่าที่อุปกรณ์สวมใส่ประมาณ หน้า Home blood pressure ตัดค่าเหล่านี้ออก (`src/queries/homeBp.ts:36–44`) พร้อมบอกจำนวนที่ตัด การ์ดใน Health Monitor จึงมีค่าเฉลี่ยคนละชุดกับหน้าที่มันลิงก์ไป

### 2.11 ข้อความ

- การ์ดปัจจัยของ Pulse Age เขียน "6 Month avg." และเสียงอ่านว่า "6-month average" (`src/i18n/locales/en/ui.json:40,45`) ค่าจริงคือเฉลี่ย 28 วัน
- `TrendChart.tsx:358` ("Shaded: your normal range", "Shaded: your Strain Target", "Line: 7-day average") และ `StressChart.tsx:50–51` เป็นข้อความอังกฤษในโค้ด ทุกภาษาจึงเห็นภาษาอังกฤษ

## 3. ความรู้ที่ต้องใช้

### 3.1 แถวตัวเลขหนึ่งแถวทำงานอย่างไร

หน้าจอส่วนใหญ่วาดด้วย `KeyStatRow` จาก view model ชนิด `KeyStat` (`src/queries/types.ts`):

| field | ความหมาย |
|---|---|
| `metric` | `{ value, reason, provisional }` ค่าของวันนั้น |
| `average`, `sd` | ค่าเฉลี่ยและ SD ที่ใช้เทียบ ปกติมาจาก `priorStats` (30 วันก่อนหน้า ไม่รวมวันนั้น) |
| `direction` | ทิศที่ดี: `up`, `down`, `neutral` (มีลูกศรแต่ไม่มีสี), `toward_zero`, หรือ `none` (ไม่มีลูกศร แต่ค่าเฉลี่ยยังแสดง) |

ลูกศรมาจาก `deltaTone(direction, value, average, sd)` (`src/lib/bands.ts:161`) ต่างไม่เกิน 1 SD ถือว่าเท่าเดิม phase นี้จึงซ่อนลูกศรได้ด้วยการส่ง `direction: "none"` โดยไม่ต้องแก้ kit

phase 10 จะเปลี่ยนกติกาอีกชั้น คือให้มี SD ได้เมื่อมีข้อมูลอย่างน้อย 7 วัน ไม่ต้องทำที่นี่

### 3.2 ค่าไหน "ยังสะสมอยู่"

เมตริกที่เพิ่มขึ้นเรื่อยๆ ระหว่างวันมี `partialToday: true` ในแคตตาล็อก (`EXTRA_METRICS` ใน `src/queries/_lib.ts` และ `CORE_DEFS` ใน `src/queries/trends.ts`) ส่วนค่าที่วัดตอนหลับ (HRV, ชีพจรขณะพัก, อัตราหายใจ, Sleep Performance) ครบตั้งแต่เช้า จึงเทียบได้ทันที

### 3.3 ค่ามาตรฐานของระยะการนอน

ผู้ใหญ่อายุน้อย คิดเป็นส่วนของเวลาหลับ: N1 2–5%, N2 45–55%, N3 13–23%, REM 20–25% ([Merck Manual](https://merckmanuals.com/professional/multimedia/table/typical-sleep-pattern-in-young-adults)) Fitbit เรียก N1 กับ N2 รวมกันว่า light และ N3 ว่า deep และบอกว่าแถว REM, light, deep คือส่วนของการหลับ ([Google](https://support.google.com/googlehealth/answer/14236712)) เวลาตื่นไม่ใช่ส่วนของการหลับ จึงหารด้วยทั้งคืนเหมือนเดิม

### 3.4 น้ำหนักแกว่งแค่ไหน

การชั่งซ้ำทุกวันในคนน้ำหนักคงที่มี SD ราว 0.5% ของน้ำหนักตัว ([British Journal of Nutrition 1964](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/4E78A0DB251133BEF39D73EB50C2F8A2/S0007114564000228a.pdf/div-class-title-measurement-of-change-in-body-weight-div.pdf) อ่านจากสรุปของผลค้นหา ยังไม่ได้เปิดบทความเต็ม) และมีจังหวะรายสัปดาห์ เพิ่มช่วงสุดสัปดาห์ ลดช่วงวันทำงาน ([Orsama 2014](https://pubmed.ncbi.nlm.nih.gov/24504358/)) คน 75 kg ที่น้ำหนักไม่เปลี่ยนเลยจึงเห็นผลต่างของการชั่งสองครั้งมี SD ราว 0.5 kg (√2 × 0.375) ส่วนผลต่างของค่าเฉลี่ย 7 วันมี SD ราว 0.2 kg (√(2/7) × 0.375) และหักจังหวะรายสัปดาห์ไปในตัว

### 3.5 Energy Bank มีสามค่า

`EnergyBankRow` (`src/pipeline/types.ts:321`) มี `startLevel` (ตอนตื่น), `value` (ล่าสุดที่คำนวณได้: ตอนหมดวันของวันก่อนๆ หรือตอนนี้ของวันนี้) และ `charged`/`drained` ค่าที่เทียบข้ามวันได้คือ `startLevel`

### 3.6 เป้าของผู้ใช้อยู่นอก Store

เป้าก้าวและ Active Zone Minutes อยู่ใน `src/state/goals.ts` (`useGoals`) เป้าโภชนาการอยู่ใน `src/state/nutrition.ts` (`useNutritionTargets`) ทั้งสองเก็บเป็นไฟล์ในเครื่อง ไม่ได้อยู่ใน SQLite `src/queries` จึงอ่านเองไม่ได้ ต้องให้หน้าจอส่งเข้าไปเป็น argument และใส่ใน key ของ `useScreen` เพื่อให้คำนวณใหม่เมื่อเป้าเปลี่ยน

## 4. โค้ดที่จะแก้

### 4.1 เกณฑ์สีและทิศทางมีที่เดียว

`src/lib/bands.ts` หลังแก้:

```ts
/** ≥ 67 green, 34-66 yellow, below 34 red, on the whole number the screen shows: 66.5 reads 67% and is green. */
export function recoveryBand(value: number): RecoveryBand {
  const shown = Math.round(value);
  if (shown >= 67) return "green";
  if (shown >= 34) return "yellow";
  return "red";
}
```

```ts
/** On the whole number the screen shows, like Recovery's bands. */
export function stressLevel(value: number): StressLevel {
  const shown = Math.round(value);
  if (shown >= 60) return "high";
  if (shown >= 30) return "medium";
  return "low";
}

// --- Sleep's marks (Sleep's status dashes, the Trend View's breakdown, the insight and How it works) ---

export type SleepStatus = "poor" | "sufficient" | "optimal";
/** From the first number up is optimal, from the second sufficient, in percent. */
export const SLEEP_MARKS = {
  sleep: [85, 70],
  hours_need: [85, 70],
  consistency: [80, 70],
  efficiency: [85, 75],
  restorative: [40, 30],
} as const satisfies Record<string, readonly [number, number]>;
export function sleepStatus(key: keyof typeof SLEEP_MARKS, value: number): SleepStatus {
  const shown = Math.round(value);
  const [optimal, sufficient] = SLEEP_MARKS[key];
  return shown >= optimal ? "optimal" : shown >= sufficient ? "sufficient" : "poor";
}
```

`GOOD_DIRECTION` เพิ่มสามแถว: `weight: "neutral"`, `body_fat: "neutral"`, `lean_mass: "up"`

`src/queries/_lib.ts:111–130` ลบสำเนาของ `recoveryBand`, `stressLevel` และชนิดทั้งสี่ แล้วส่งต่อจากที่เดียว:

```ts
// One definition for the queries and the screens: two copies once read the same value differently.
export { GOOD_DIRECTION, recoveryBand, SLEEP_MARKS, sleepStatus, stressLevel, type ChipTone, type GoodDirection, type RecoveryBand, type StressLevel } from "@/lib/bands";
```

แล้วเปลี่ยนผู้เรียกให้อ่านจากที่นี่:

| ที่ | เปลี่ยนเป็น |
|---|---|
| `sleep.ts:34–35,71–75` | ลบ `status()` ใช้ `marked("hours_need")`, `marked("consistency")`, `marked("efficiency")`, `marked("restorative")` |
| `sleep.ts:200`, `src/screens/sleep/SleepScreen.tsx:112` | `sleepStatus("sleep", perf)` |
| `trendView.ts:70–77,139,164,182,190` | `SLEEP_BANDS(key)` อ่าน `SLEEP_MARKS[key]` และมี `round: 0` แถบของ Recovery (`:101`) เพิ่ม `round: 0` ด้วย |
| `home.ts:306`, `homeExtras.ts:62`, `trends.ts:87`, `sleep.ts:99`, `recovery.ts:143` | `GOOD_DIRECTION.respiratory_rate` |
| `trends.ts:93` | `GOOD_DIRECTION.body_fat` |
| `homeExtras.ts:106` | `GOOD_DIRECTION.lean_mass` และลิงก์ไป `trendHref("lean_mass")` |
| `chart.ts:117` | `GOOD_DIRECTION.skin_temp` |

```ts
// src/queries/sleep.ts
const marked = (key: keyof typeof SLEEP_MARKS) => (v: number | null | undefined): SleepStatus | undefined => (finite(v) ? sleepStatus(key, v) : undefined);

// src/queries/trendView.ts
const SLEEP_BANDS = (key: "sleep" | "hours_need" | "consistency" | "efficiency", [optimal, sufficient]: readonly [number, number] = SLEEP_MARKS[key]) => ({
  title: i18n.t(`trends:bandsTitle.${key}`),
  round: 0,
  // the list stays as it is
```

### 4.2 ค่าที่ยังสะสมอยู่ไม่มีลูกศร

`src/queries/common.ts` เพิ่มเหนือ `priorStats` (import `EXTRA_METRICS` กับ `type ExtraMetric` จาก `./_lib` และ `type KeyStat` จาก `./types`):

```ts
/**
 * A stat's average, range and arrow against the days before. A running total (`soFar`) keeps the average and has no arrow:
 * against whole days it would always read "below".
 */
export const against = (direction: KeyStat["direction"], { mean, sd }: { mean: number | null; sd?: number }, soFar = false): Pick<KeyStat, "average" | "sd" | "direction"> => ({
  average: mean,
  ...(sd !== undefined && { sd }),
  direction: soFar ? "none" : direction,
});

/** Dashboard metrics that build up through the day: today's value is so far. */
export const RUNNING: ReadonlySet<string> = new Set(["calories", "steps", "strain", "stress", ...(EXTRA_METRICS as readonly ExtraMetric[]).filter((m) => m.partialToday).map((m) => m.key)]);
```

`src/queries/home.ts:326–330` ก่อน:

```ts
    const { pick, ...s } = specs[key];
    const { mean, sd } = priorStats(rows, day, pick);
    return { key, label: DASHBOARD_LABEL[key], ...s, average: mean, ...(sd !== undefined && { sd }) };
```

หลัง:

```ts
    const { pick, direction, ...s } = specs[key];
    return { key, label: DASHBOARD_LABEL[key], ...s, ...against(direction, priorStats(rows, day, pick), isToday && RUNNING.has(key)) };
```

`src/queries/strain.ts:67–78` หลังแก้ (`extra()` ส่ง `m.direction` เป็น argument สุดท้ายแทนการเขียนทับ):

```ts
  const stat = (key: string, label: string, read: (d: string) => number | null, unit: string | undefined, why = reason, direction: KeyStat["direction"] = "up"): KeyStat => {
    // In the person's units (src/lib/units.ts): distance in miles, elevation in feet.
    const { pick, unit: shown } = inUnits({ unit, pick: read });
    const prior = meanSd(Array.from({ length: 30 }, (_, k) => pick(addDays(day, -k - 1))));
    return { key, label, metric: maybe(pick(day), why), ...(shown && { unit: shown }), ...against(direction, prior, isToday) };
  };
```

`src/queries/sleep.ts:64–69` แบบเดียวกันแต่ไม่มี `soFar` เพราะค่าของคืนครบแล้ว และรับ `direction` เป็น argument แทนการแทนที่ภายหลัง ส่วน `src/queries/metric.ts:356–360` (แถวใน section) ส่ง `s.isToday` และ `src/queries/mobileExtras.ts:36–49` ใช้ `...against(c.direction, priorStats(...))`

### 4.3 หนึ่งสัปดาห์มีค่าเท่าไร

`src/lib/trend.ts`:

```ts
/** A week's worth of a daily value: its mean × 7, over the days that have one. A day with the band off isn't a day of zero. */
export const weekWorth = (xs: readonly (number | null)[]) => {
  const m = mean(xs);
  return m === null ? null : m * 7;
};
```

`monthSegments` ก่อน (`:94–96`):

```ts
    const vs = ps.flatMap((p) => (p.value === null ? [] : [p.value]));
    // A month's weekly total is its daily mean times seven, so a part-month compares fairly with a whole one.
    const value = vs.length ? (agg === "weekly" ? (vs.reduce((a, b) => a + b, 0) / ps.length) * 7 : vs.reduce((a, b) => a + b, 0) / vs.length) : null;
```

หลัง:

```ts
    // A month's weekly total is its daily mean times seven, so a part-month compares fairly with a whole one.
    const value = (agg === "weekly" ? weekWorth : mean)(ps.map((p) => p.value));
```

`src/queries/homeExtras.ts:47–51` ก่อน:

```ts
/** A daily pick summed over the 7 days ending on the row's day; null when none of them has a value. */
const weekly = (rows: Map<string, DayRow>, pick: (r: DayRow) => number | null | undefined) => (r: DayRow) => {
  const xs = Array.from({ length: 7 }, (_, k) => rows.get(addDays(r.day, -k))).flatMap((d) => (d ? [pick(d)] : [])).filter(finite);
  return xs.length ? xs.reduce((a, b) => a + b, 0) : null;
};
```

หลัง (นอกฟังก์ชัน):

```ts
/** The days of the week ending on `day` that have a value: one with the band off isn't a day of zero minutes. */
const weekOf = (rows: Map<string, DayRow>, day: string, pick: StatSpec["pick"]) =>
  Array.from({ length: 7 }, (_, k) => rows.get(addDays(day, -k))).flatMap((d) => (d ? [pick(d)] : [])).filter(finite);

/** The weeks ending 7 to 36 days before `day`, each its daily mean × 7: none shares a day with the week shown. */
const typicalWeek = (rows: Map<string, DayRow>, day: string, pick: StatSpec["pick"]) =>
  meanSd(Array.from({ length: 30 }, (_, k) => weekOf(rows, addDays(day, -7 - k), pick)).map((xs) => (xs.length >= 4 ? weekWorth(xs) : null)));
```

ใน `statSpecs` ข้าง `scored`:

```ts
  /** The last 7 days' total against a usual week. An arrow needs all 7: a shorter week always reads "below". */
  const weekly = (pick: StatSpec["pick"], href: string): StatSpec => {
    const total = (r: DayRow) => {
      const xs = weekOf(rows, r.day, pick);
      return xs.length ? xs.reduce((a, b) => a + b, 0) : null;
    };
    const whole = !!row && weekOf(rows, row.day, pick).length === 7;
    return { ...scored(total, dailyReason, "min", whole ? "up" : "none", href), ...(row && { typical: typicalWeek(rows, row.day, pick) }) };
  };
```

แล้วแถวทั้งสี่เหลือ `zones13: weekly(zoneSum(0, 3), trendHref("zones13"))` เป็นต้น ชนิดและตอนประกอบแถว:

```ts
type StatSpec = Omit<KeyStat, "key" | "label" | "average" | "sd"> & {
  pick: (r: DayRow) => number | null | undefined;
  /** What the value is usually; without it, the pick over the 30 days before. */
  typical?: { mean: number | null; sd: number | undefined };
};
```

```ts
    const { pick, typical, direction, ...s } = specs[key];
    return { key, label: DASHBOARD_LABEL[key], ...s, ...against(direction, typical ?? priorStats(rows, day, pick), isToday && RUNNING.has(key)) } as KeyStat;
```

ช่วงที่โหลดต้องยาวขึ้น: `addDays(…, -36)` ใน `getHomeDashboard` เป็น `-42` (สัปดาห์ปกติสัปดาห์แรกสุดเริ่ม 42 วันก่อน)

`src/queries/trendView.ts:388–393` ก่อน:

```ts
  // Today's running total is drawn, not averaged.
  const settled = (ps: typeof cur) => (m.agg === "weekly" ? ps : ps.map((p) => (p.provisional ? { ...p, value: null } : p)));

  const headline = (ps: typeof cur) => (m.agg === "weekly" ? mean(weeklyTotals(ps).map((w) => w.value)) : mean(ps.map((p) => p.value)));
  const value = headline(settled(cur));
  const priorValue = headline(old);
```

หลัง:

```ts
  // Today's running total is drawn, not averaged; the week's own total is so far.
  const settled = (ps: typeof cur) => (m.agg === "weekly" && range === "w" ? ps : ps.map((p) => (p.provisional ? { ...p, value: null } : p)));

  const known = (ps: typeof cur) => ps.filter((p) => p.value !== null).length;
  // One week shows what it recorded; an average of weeks counts the days that have a value.
  const headline = (ps: typeof cur) => (m.agg === "weekly" ? (range === "w" ? weeklyTotals(ps)[0]?.value ?? null : weekWorth(ps.map((p) => p.value))) : mean(ps.map((p) => p.value)));
  const value = headline(settled(cur));
  // Two single weeks compare only when the same number of days have a value.
  const priorValue = m.agg === "weekly" && range === "w" && known(old) !== known(cur) ? null : headline(old);
```

ส่วน breakdown (`:421–422`) ก่อน:

```ts
  const weeks = Math.max(1, weeklyTotals(cur).length);
  const perWeek = (total: number) => (range === "w" ? total : total / weeks);
```

หลัง แล้วเปลี่ยน `settled(cur).reduce` และ `cur.reduce` ในสอง breakdown เป็น `valued.reduce`:

```ts
  const valued = settled(cur).filter((p) => p.value !== null);
  const perWeek = (total: number) => (range === "w" ? total : (total / Math.max(1, valued.length)) * 7);
```

### 4.4 สรุปของหน้า Activities

`src/queries/activities.ts` เพิ่มข้าง `itemMinutes`:

```ts
/** What the list adds up: its workouts. Sleep and naps are listed among them, not counted. */
export function workoutSummary(items: readonly TimelineItem[]): { count: number; minutes: number; strain: number | null } {
  const workouts = items.filter((a) => a.kind === "activity");
  const strains = workouts.flatMap((a) => (a.strain.value === null ? [] : [a.strain.value]));
  return { count: workouts.length, minutes: itemMinutes(workouts), strain: strains.length ? strains.reduce((a, b) => a + b, 0) / strains.length : null };
}
```

`Summary` ใน `ActivitiesScreen.tsx` เรียก `workoutSummary(items)` แล้วคืน `null` เมื่อ `count` เป็นศูนย์ (เงื่อนไข `items.length > 0` ที่ผู้เรียกเอาออกได้)

### 4.5 ระยะการนอน

`src/queries/sleep.ts:137` ก่อน:

```ts
  const total = minutes.awake + minutes.rem + minutes.light + minutes.deep;
```

หลัง และในแถวใช้ `pct: share(r.stage)`:

```ts
  // The typical ranges are shares of sleep for the three sleep stages, and of the night for time awake.
  const asleep = minutes.rem + minutes.light + minutes.deep;
  const share = (s: Stage) => {
    const of = s === "awake" ? asleep + minutes.awake : asleep;
    return of > 0 ? (minutes[s] / of) * 100 : 0;
  };
```

กรอบของ light:

```ts
const STAGE_ROWS: { stage: Stage; typical: [number, number] }[] = [
  { stage: "awake", typical: [5, 10] },
  { stage: "rem", typical: [20, 25] },
  { stage: "light", typical: [47, 60] }, // a wearable's light sleep is N1 (2-5%) and N2 (45-55%) together
  { stage: "deep", typical: [13, 23] },
];
```

### 4.6 Chart Explorer

`src/screens/chart/ChartExplorer.tsx:93–96` ก่อน:

```ts
  if (colorBy === "stress") {
    const bands = [0, 30, 60].map((from) => ({ from, color: css(DATA_COLORS[STRESS_COLOR[stressLevel(from)]].css) }));
    return { line: bands[1].color, bands, barColors: bands.map((b) => b.color), group: (v) => (v >= 2 ? 2 : v >= 1 ? 1 : 0), point: (v) => bandColor(v, bands) };
  }
```

หลัง:

```ts
  if (colorBy === "stress") {
    const bands = [0, 30, 60].map((from) => ({ from, color: css(DATA_COLORS[STRESS_COLOR[stressLevel(from)]].css) }));
    return { line: bands[1].color, bands, barColors: bands.map((b) => b.color), group: (v) => (["low", "medium", "high"] as const).indexOf(stressLevel(v)), point: (v) => bandColor(v, bands) };
  }
```

แถว `band` (`:91`) เปลี่ยนแบบเดียวกันด้วย `(["red", "yellow", "green"] as const).indexOf(recoveryBand(v))`

`src/queries/chart.ts`:

| แถว | ก่อน | หลัง |
|---|---|---|
| `energy` (`:115`) | `pick: (r) => r.energyBank?.value` | `pick: (r) => (r.energyBank?.value == null ? null : r.energyBank.startLevel)` และ label เป็น `trends:metric.energyOnWaking` |
| `vo2max` (`:118`) | `r.metrics?.vo2maxRun ?? r.metrics?.vo2maxDaily` | `vo2Of(r)?.value` |

กราฟรายวันของ Energy Bank (กดเข้าไปในวัน) ไม่เปลี่ยน

### 4.7 หน้ารายละเอียดเมตริก

`src/queries/metric.ts`:

```ts
/** The person's own numbers, kept on the phone outside the Store (src/state): their goals and food targets, else Pulse's. */
export type OwnTargets = { steps: number | null; azmWeek: number | null; protein: number | null };
const NO_TARGETS: OwnTargets = { steps: null, azmWeek: null, protein: null };
```

`getMetricDetail(key, day, ctx, own = NO_TARGETS)` ส่ง `own` ต่อเข้า `SectionCtx` แล้วส่วนต้นของ `goal` เป็น (ที่เหลือของฟังก์ชันเหมือนเดิม คืน `target` และ `own: s.own.steps !== null`):

```ts
  goal: (s) => {
    const target = s.own.steps ?? STEP_TARGET;
    const met = (d: string) => (s.raw(d) ?? 0) >= target;
```

`weekly` ของ Active Zone Minutes ใช้ `s.own.azmWeek ?? WEEKLY_TARGET` ทั้ง `target` และจำนวนสัปดาห์ที่ถึงเป้า ส่วน Active minutes ใช้ `WEEKLY_TARGET` เสมอ เพราะเป็นคนละหน่วย ชนิดของ section `goal` เพิ่ม `own: boolean` เพื่อให้ `sections.tsx:41` เลือกข้อความอธิบาย (เป้าของผู้ใช้หรือค่าอ้างอิงจากงานวิจัย)

แถวนาทีโซนอ่านจากโซนชีพจรที่ pipeline คิดไว้แล้ว (`zoneSum` จาก `./trendView`) ค่าจึงตรงกับหน้า Strain:

```ts
            stat(s, "zones13", i18n.t("trends:stat.zones13"), zoneSum(0, 3), "up"),
            stat(s, "zones45", i18n.t("trends:stat.zones45"), zoneSum(3, 5), "up"),
```

เป้าโปรตีน ก่อน:

```ts
    // Protein's reference: 0.8 g per kg of the latest weight on or before the day.
    let weight: number | null = null;
    for (let k = 0; k < 2 * SPAN && weight === null; k++) weight = s.rows.get(addDays(s.day, -k))?.metrics?.weightKg ?? null;
    // In the person's units: 0.36 g per lb at 154.3 lb.
    const kg = quantity("kg");
    if (weight)
      rows.push({
        key: "protein_target",
        label: i18n.t("trends:stat.proteinReference"),
        caption: i18n.t("trends:stat.proteinPerUnit", { perUnit: Number((PROTEIN_G_PER_KG / kg.change(1)).toFixed(2)), unit: kg.unit, weight: `${formatValue("decimal1", kg.value(weight))}${NBSP}${kg.unit}` }),
        metric: ok(weight * PROTEIN_G_PER_KG),
        average: null,
        direction: "none",
        unit: "g",
        format: "int",
      });
```

หลัง (`resolveTargets` และ `NO_CUSTOM` จาก `@/nutrition/targets` ลบ `PROTEIN_G_PER_KG` ในไฟล์นี้):

```ts
    // The target the Nutrition screen measures the day against: the person's own, else 1.6 g per kg of their latest weight.
    let weight: number | null = null;
    for (let k = 0; k < 2 * SPAN && weight === null; k++) weight = s.rows.get(addDays(s.day, -k))?.metrics?.weightKg ?? null;
    const target = resolveTargets({ ...NO_CUSTOM, protein: s.own.protein }, { weightKg: weight, heightCm: s.ctx.profile.heightCm ?? null, burned: [] }).protein;
    rows.push({ key: "protein_target", label: i18n.t("trends:stat.proteinTarget"), caption: target.basis, metric: ok(target.value), average: null, direction: "none", unit: "g", format: "int" });
```

น้ำหนักและองค์ประกอบร่างกาย ใน `readings` แล้วให้ `metric` เป็น `ok(around(latest.day) - around(before.day))`:

```ts
    // One weigh-in swings with the day's food and water: each end is the mean of the week up to it.
    const around = (d: string) => mean(Array.from({ length: 7 }, (_, k) => s.raw(addDays(d, -k))))!;
```

`src/screens/metric/sections.tsx:150` ใช้ `2 * s.sd` ทั้งสองข้าง

`src/screens/metric/MetricScreen.tsx:61`:

```ts
  const { goals } = useGoals();
  const { custom } = useNutritionTargets();
  const own = { steps: goals.enabled.steps ? goals.targets.steps : null, azmWeek: goals.enabled.azm ? goals.targets.azmWeek : null, protein: custom.protein };
  const { data, error, reload } = useScreen((ctx) => getMetricDetail(key as DetailKey, d, ctx, own), ["metric", key, d, own.steps, own.azmWeek, own.protein]);
```

### 4.8 ความดัน

`src/queries/bloodPressure.ts`:

```ts
/** A cuff's readings, or a wearable's estimates where there are none: the two never share an average (homeBp.ts). */
export const measured = (rs: BloodPressureReading[]) => {
  const cuff = rs.filter((r) => r.quality !== "derived");
  return cuff.length ? cuff : rs;
};
```

ใช้ `measured()` กับสี่ที่: ค่าของวัน, baseline 30 วัน, ประวัติ และการกระจายตามระดับ รายการค่าของวัน (`readings`) ยังแสดงครบ โดยเพิ่ม `estimated: r.quality === "derived"` ใน `BloodPressureItem` แล้วให้ `BloodPressureCard.tsx:253` ต่อท้ายหน่วยด้วย "· estimate"

```ts
  const counted = measured(all.filter((r) => r.day === day)).map((r) => toItem(r, ctx.timeZone, guideline));
  const latest: Metric<BloodPressureItem> = counted.length > 0
    ? ok(counted[0])
    : none("no_data");
```

คนที่ไม่มีเครื่องวัดยังเห็นค่าประมาณเหมือนเดิม

## 5. ขั้นตอนทำ

### 5.1 ลำดับ

1. `bands.ts`, `_lib.ts` และผู้เรียกในตารางข้อ 4.1 แก้เทสต์ที่ปักเกณฑ์เดิม (ข้อ 6.2)
2. `against`, `RUNNING` และผู้เรียก (ข้อ 4.2)
3. `weekWorth` กับแถวรายสัปดาห์ (ข้อ 4.3)
4. หน้า Activities, ระยะการนอน, Chart Explorer (ข้อ 4.4–4.6)
5. หน้ารายละเอียดเมตริกและความดัน (ข้อ 4.7–4.8)
6. ข้อความ 8 ภาษาและเอกสาร (ข้อ 7) แล้วเปิดดูบนเครื่อง: Home ตอนเช้า, Strain, Sleep, Activities, Trend View ของ zones13 (W/M/6M), Chart Explorer (Stress, Energy Bank), หน้า Steps, AZM, Protein, Weight และการ์ดความดัน

แต่ละข้อแยก commit ได้ ไม่มีข้อไหนพึ่งข้ออื่นนอกจากข้อ 3 ใช้ `against` จากข้อ 2

### 5.2 เมื่อทำ phase 10 ต่อ

ลองรวม phase 01 เข้ากับ 02–12 แล้ว ทุก phase อยู่ด้วยกันได้ จุดที่โค้ด "ก่อน" ในไฟล์ 10 จะต่างจากของจริงหลังลง 01:

| ที่ | หลังลงทั้งสอง phase |
|---|---|
| `home.ts`, `homeExtras.ts`, `mobileExtras.ts` | `...against(direction, usualFor(rows, day, key, pick), …)` แทนการประกอบ `average` กับ `sd` เอง ใน `homeExtras.ts` คือ `typical ?? usualFor(…)` |
| `strain.ts`, `typicalWeek` | `usualOf(…)` แทน `meanSd(…)` |
| `trend.ts` `monthSegments` | ใช้ `weekWorth`/`mean` ของ 01 และนับ `n` จากวันที่มีค่าเพื่อส่งให้ `changeNoise` |

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/lib/bands.test.ts`:

```ts
describe("bands read the number on screen", () => {
  it("never colours a value differently from the whole number beside it", () => {
    for (let v = 0; v <= 100; v += 0.1) {
      expect(recoveryBand(v), v.toFixed(1)).toBe(recoveryBand(Math.round(v)));
      expect(stressLevel(v), v.toFixed(1)).toBe(stressLevel(Math.round(v)));
      expect(sleepStatus("efficiency", v), v.toFixed(1)).toBe(sleepStatus("efficiency", Math.round(v)));
    }
  });
  it("Sleep Performance is optimal from 85, sufficient from 70", () => {
    expect([84.4, 84.5, 70, 69.4].map((v) => sleepStatus("sleep", v))).toEqual(["sufficient", "optimal", "sufficient", "poor"]);
  });
});
```

`src/lib/trend.test.ts` (ใน `monthSegments`):

```ts
  it("leaves out the days the band was off, as weekWorth does", () => {
    expect(monthSegments(days("2026-03-01", [40, null, 40, 40, null, 40, 40]), "weekly")[0].value).toBe(280);
    expect(weekWorth([40, null, 40, 40, null, 40, 40])).toBe(280);
    expect(weekWorth([null, null])).toBeNull();
  });
```

`src/queries/common.test.ts` (ไฟล์ใหม่):

```ts
// What a stat's arrow compares: whole days with whole days.
import { describe, expect, it } from "vitest";
import { against, RUNNING } from "./common";

describe("against", () => {
  it("carries the average, the range and the metric's good direction", () => {
    expect(against("down", { mean: 4, sd: 2 })).toEqual({ average: 4, sd: 2, direction: "down" });
    expect(against("up", { mean: 4 })).toEqual({ average: 4, direction: "up" });
  });
  it("keeps the average and drops the arrow for a running total", () => {
    expect(against("up", { mean: 9000, sd: 1500 }, true)).toEqual({ average: 9000, sd: 1500, direction: "none" });
  });
  it("knows which dashboard metrics build up through the day", () => {
    for (const key of ["steps", "calories", "strain", "stress", "azm", "active_minutes"]) expect(RUNNING.has(key), key).toBe(true);
    for (const key of ["hrv", "rhr", "sleep", "resp", "weight"]) expect(RUNNING.has(key), key).toBe(false);
  });
});
```

`src/queries/homeExtras.test.ts` (ไฟล์ใหม่ ส่วนเตรียมข้อมูลเหมือน `trendView.test.ts`):

```ts
describe("My Dashboard", () => {
  it("draws no arrow on today's running totals, and one again once the day is over", async () => {
    for (const key of ["steps", "calories", "strain", "stress"]) {
      const today = await row(TODAY, key);
      expect(today.average, key).not.toBeNull();
      expect(today.direction, key).toBe("none");
      expect((await row(YESTERDAY, key)).direction, key).not.toBe("none");
    }
    // A night's reading is whole in the morning.
    expect((await row(TODAY, "hrv")).direction).toBe("up");
  });

  it("points every metric the same way as the Trends page and the Trend View", async () => {
    expect((await row(YESTERDAY, "resp")).direction).toBe(GOOD_DIRECTION.respiratory_rate);
    expect(trendMetric("resp").direction).toBe(GOOD_DIRECTION.respiratory_rate);
    expect(trendMetric("body_fat").direction).toBe(GOOD_DIRECTION.body_fat);
    expect((await getTrendView("lean_mass", YESTERDAY, "m", 0, ctx)).direction).toBe(GOOD_DIRECTION.lean_mass);
  });

  it("sets a week's minutes against whole weeks that share no day with it", async () => {
    const rows = await loadDays(ctx, addDays(YESTERDAY, -60), YESTERDAY);
    // The demo leaves the band off on some days: a week is worth the mean of its worn days × 7.
    const week = (end: string) => weekWorth(Array.from({ length: 7 }, (_, k) => zoneSum(0, 3)(rows.get(addDays(end, -k))!)))!;
    const s = await row(YESTERDAY, "zones13");
    expect(s.metric.value).toBeCloseTo(week(YESTERDAY), 6);
    const typical = Array.from({ length: 30 }, (_, k) => week(addDays(YESTERDAY, -7 - k)));
    expect(s.average).toBeCloseTo(typical.reduce((a, b) => a + b, 0) / 30, 6);
  });

  it("doesn't call a week with the band off two days a light week", async () => {
    // Two worn days of the last week lose their heart rate: the total shows what was recorded, with no arrow.
    const thin = new MemoryStore();
    await seedDemo(thin, { today: TODAY, timeZone: TZ, now: NOW, days: 60 });
    await runPipeline(thin, PROFILE, { today: TODAY });
    for (const r of await thin.scoresIn({ from: addDays(YESTERDAY, -3), to: addDays(YESTERDAY, -2) })) await thin.putScores({ ...r, strain: { ...r.strain!, hrCount: 0 } });
    const s = await row(YESTERDAY, "zones13", { ...ctx, store: thin });
    expect(s.metric.value).toBeGreaterThan(0);
    expect(s.direction).toBe("none");
  });
});
```

`src/queries/trendView.test.ts`:

```ts
  it("an average week counts the days with a value, so a day without the band isn't a day of zero", async () => {
    // Two days of every week without a heart rate.
    const store = new MemoryStore();
    await seedDemo(store, { today: TODAY, timeZone: TZ, now: NOW, days: 75 });
    await runPipeline(store, PROFILE, { today: TODAY });
    const end = addDays(TODAY, -1);
    const days = Array.from({ length: 28 }, (_, k) => addDays(end, -k));
    const off = new Set(days.filter((_, k) => k % 7 === 2 || k % 7 === 5));
    for (const r of await store.scoresIn({ from: days.at(-1)!, to: end })) if (off.has(r.day)) await store.putScores({ ...r, strain: { ...r.strain!, hrCount: 0 } });
    const thin: QueryCtx = { ...ctx, store };
    const vm = await getTrendView("zones13", end, "m", 0, thin);
    const rows = await loadDays(thin, days.at(-1)!, end);
    const minutes = days.flatMap((d) => (off.has(d) ? [] : [zoneSum(0, 3)(rows.get(d)!)!]));
    expect(minutes).toHaveLength(20);
    expect(vm.value).toBeCloseTo((minutes.reduce((a, b) => a + b, 0) / 20) * 7, 6);
    expect(vm.breakdown!.items.reduce((a, i) => a + i.value, 0)).toBeCloseTo(vm.value!, 6);
    // One week shows what it recorded, and compares only with a week of as many days.
    const week = await getTrendView("zones13", end, "w", 0, thin);
    expect(week.value).toBeCloseTo(days.slice(0, 7).reduce((a, d) => a + (off.has(d) ? 0 : zoneSum(0, 3)(rows.get(d)!)!), 0), 6);
    expect(week.prior).not.toBeNull();
    const whole = await getTrendView("zones13", addDays(end, -28), "w", 0, thin);
    expect(whole.prior).not.toBeNull();
    const mixed = await getTrendView("zones13", addDays(end, -21), "w", 0, thin);
    expect(mixed.prior).toBeNull();
    expect(mixed.change).toBeNull();
  }, 60_000);
```

`src/queries/sleep.test.ts` (ไฟล์ใหม่ ข้อมูลตัวอย่าง 60 วัน):

```ts
describe("the stages card", () => {
  it("gives REM, light and deep as shares of sleep, and time awake as a share of the night", async () => {
    const vm = await getSleep(TODAY, ctx);
    const rows = Object.fromEntries(vm.stages!.value!.rows.map((r) => [r.stage, r]));
    expect(rows.rem.pct + rows.light.pct + rows.deep.pct).toBeCloseTo(100, 6);
    const asleep = rows.rem.minutes + rows.light.minutes + rows.deep.minutes;
    expect(rows.deep.pct).toBeCloseTo((rows.deep.minutes / asleep) * 100, 6);
    expect(rows.awake.pct).toBeCloseTo((rows.awake.minutes / (asleep + rows.awake.minutes)) * 100, 6);
  });
});

describe("Sleep's marks", () => {
  it("call a night the same on the Sleep page and in the Trend View", async () => {
    for (const [stat, view] of [["hours", "hours_need"], ["consistency", "consistency"], ["efficiency", "efficiency"]] as const) {
      const trend = await getTrendView(view, TODAY, "m", 0, ctx);
      expect(trend.breakdown!.items.map((i) => i.detail)[0]).toBe(`${SLEEP_MARKS[view][0]}%+`);
      const counts = { optimal: 0, sufficient: 0, poor: 0 };
      for (let d = trend.from; d <= trend.to; d = addDays(d, 1)) {
        const row = (await getSleep(d, ctx)).summary.find((s) => s.key === stat)!;
        if (row.metric.value === null) continue;
        expect(row.status).toBe(sleepStatus(view, row.metric.value));
        counts[row.status!]++;
      }
      expect(Object.fromEntries(trend.breakdown!.items.map((i) => [i.key, i.value])), view).toEqual(counts);
    }
  }, 60_000);
});
```

`src/queries/metric.test.ts`:

```ts
describe("the person's own targets", () => {
  it("counts step days and weekly minutes against their goals, else Pulse's references", async () => {
    const goal = async (own?: Parameters<typeof getMetricDetail>[3]) => (await getMetricDetail("steps", TODAY, ctx, own)).sections.find((s) => s.kind === "goal")!;
    expect(await goal()).toMatchObject({ target: STEP_TARGET, own: false });
    const own = await goal({ steps: 12_000, azmWeek: 300, protein: null });
    expect(own).toMatchObject({ target: 12_000, own: true });
    expect((own as { met: number }).met).toBeLessThan((await goal() as { met: number }).met);
    const weekly = (await getMetricDetail("azm", TODAY, ctx, { steps: null, azmWeek: 300, protein: null })).sections.find((s) => s.kind === "weekly");
    expect(weekly).toMatchObject({ target: 300 });
  });

  it("shows the protein target the Nutrition screen uses", async () => {
    const protein = async (own?: Parameters<typeof getMetricDetail>[3]) => {
      const macros = (await getMetricDetail("protein", TODAY, ctx, own)).sections.find((s) => s.kind === "macros");
      return macros?.kind === "macros" ? macros.rows.find((r) => r.key === "protein_target") : undefined;
    };
    const kg = (await ctx.store.allMetrics()).filter((m) => m.weightKg != null).sort((a, b) => a.day.localeCompare(b.day)).at(-1)!.weightKg!;
    expect((await protein())!.metric.value).toBe(Math.round(1.6 * kg));
    expect((await protein({ steps: null, azmWeek: null, protein: 140 }))!.metric.value).toBe(140);
  });
});

describe("Active zone minutes", () => {
  it("splits the day into its heart-rate zones, which the import has, not Fitbit's own split, which it doesn't", async () => {
    const day = addDays(TODAY, -1);
    const rows = (await getMetricDetail("azm", day, ctx)).sections.find((s) => s.kind === "intensity");
    if (rows?.kind !== "intensity") throw new Error("no intensity section");
    const strain = (await getStrain(day, ctx)).summary;
    for (const key of ["zones13", "zones45"]) expect(rows.rows.find((r) => r.key === key)!.metric.value, key).toBe(strain.find((r) => r.key === key)!.metric.value);
  });
});

describe("Weight", () => {
  it("measures its change between week averages, so one odd weigh-in doesn't make a trend", async () => {
    const store = new MemoryStore();
    // Flat at 70 kg, weighed every day, and 71.4 kg this morning.
    const days = Array.from({ length: 100 }, (_, k) => addDays(TODAY, -k));
    await store.upsertMetrics(days.map((day) => ({ day, weightKg: day === TODAY ? 71.4 : 70 }) as never));
    const vm = await getMetricDetail("weight", TODAY, { ...ctx, store });
    const readings = vm.sections.find((s) => s.kind === "readings");
    if (readings?.kind !== "readings") throw new Error("no readings section");
    expect(readings.changes.map((c) => c.metric.value)).toEqual([expect.closeTo(0.2, 6), expect.closeTo(0.2, 6)]);
  });
});
```

`src/queries/bloodPressure.test.ts`:

```ts
describe("getBloodPressureSummary with a wearable's estimates", () => {
  const estimate = (id: string, day: string, time: string, sys: number, dia: number) => ({ ...makeReading(id, day, time, sys, dia), quality: "derived" as const });

  it("lists them, and leaves them out of every average while there are cuff readings", async () => {
    const store = new MemoryStore();
    await store.upsertBloodPressure([
      makeReading("c-0", "2026-05-10", "09:00:00", 130, 84),
      estimate("w-0", "2026-05-11", "09:00:00", 112, 70),
      makeReading("c-1", "2026-05-15", "08:00:00", 134, 86),
      estimate("w-1", "2026-05-15", "10:00:00", 114, 72),
    ]);
    const s = await getBloodPressureSummary("2026-05-15", await makeCtx(store));
    expect(s.readings.map((r) => [r.id, r.estimated])).toEqual([["w-1", true], ["c-1", false]]);
    expect(s.latest.value).toMatchObject({ id: "c-1", systolic: 134 });
    expect(s.dayStats).toMatchObject({ avgSystolic: 134, avgDiastolic: 86, count: 1 });
    expect(s.baseline).toMatchObject({ avgSystolic: 130, avgDiastolic: 84 });
    expect(s.history.filter((p) => p.systolic !== null).map((p) => p.day)).toEqual(["2026-05-10", "2026-05-15"]);
    expect(Object.values(s.distribution).reduce((a, b) => a + (b ?? 0), 0)).toBe(2);
  });

  it("falls back to them for a person without a cuff", async () => {
    const store = new MemoryStore();
    await store.upsertBloodPressure([estimate("w-0", "2026-05-14", "09:00:00", 112, 70), estimate("w-1", "2026-05-15", "09:00:00", 116, 74)]);
    const s = await getBloodPressureSummary("2026-05-15", await makeCtx(store));
    expect(s.latest.value).toMatchObject({ id: "w-1", estimated: true });
    expect(s.baseline).toMatchObject({ avgSystolic: 112 });
  });
});
```

`src/queries/chart.test.ts`:

```ts
  it("draws the Energy Bank a person woke with, and the VO2 max the Dashboard shows", async () => {
    const energy = await getChartSeries("energy", ctx);
    const rows = await loadDays(ctx, energy.days[0], TODAY);
    expect(chartDef("energy")!.label).toBe("Energy Bank on waking");
    energy.days.forEach((d, i) => {
      const bank = rows.get(d)?.energyBank;
      expect(energy.values[i], d).toBe(bank && bank.value !== null ? bank.startLevel : null);
    });
    const vo2 = await getChartSeries("vo2max", ctx);
    const own = await loadDays(ctx, vo2.days[0], TODAY);
    vo2.days.forEach((d, i) => expect(vo2.values[i], d).toBe((own.get(d) && vo2Of(own.get(d)!)?.value) ?? null));
  });
```

`src/queries/activities.test.ts` (ไฟล์ใหม่ `workout()` และ `night` คือ `TimelineItem` ที่ปั้นเอง):

```ts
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
```

### 6.2 เทสต์เดิมที่ต้องแก้

ทั้งหมดปักเกณฑ์สีที่ทศนิยมไว้:

- `src/lib/bands.test.ts:15,17`: 66.9 เป็นเหลืองและ 33.9 เป็นแดง เปลี่ยนเป็น 66.5 เขียว, 66.4 เหลือง, 33.5 เหลือง, 33.4 แดง
- `src/lib/calendar.test.ts:17–20`: ใช้ค่าชุดเดียวกัน
- `src/background/decide.test.ts:28`: เทสต์คาดหวัง "67%: Ready for strain" ที่ 66.9 อยู่แล้ว แก้แค่ชื่อเทสต์ซึ่งเขียนสวนทางกับเนื้อใน

`src/core/scoring/recovery.test.ts:253–255` เป็นแถบของเครื่องคำนวณ halo ที่ไม่แสดงบนจอ ไม่ต้องแก้

### 6.3 ผลที่ได้ตอนลอง

เทสต์ผ่านทั้งหมดรวมถึง golden fingerprint (คะแนนที่เก็บไม่เปลี่ยน) typecheck และ lint ผ่าน ยกเว้น `src/i18n/i18n.test.ts` เพราะตอนลองแก้เฉพาะภาษาอังกฤษ

ข้อมูลตัวอย่าง 180 วัน (ขาดข้อมูลเพียงไม่กี่วัน คนที่ใส่สายไม่ครบจะต่างมากกว่านี้):

| ค่า | ก่อน | หลัง |
|---|---|---|
| Zones 1–3 ช่วง M (นาทีต่อสัปดาห์) | 274 | 274 |
| Zones 4–5 ช่วง M | 32 | 34 |
| Strength ช่วง M | 42 | 45 |
| คืนที่ Sleep efficiency เป็น Optimal ใน Trend View 6M | 170 | 178 |
| ป้าย Poor/Sufficient/Optimal ในหน้า Sleep ที่เปลี่ยน (120 วัน) | – | 7 |
| วันที่สีของ Recovery เปลี่ยน | – | 1 (66.8) |

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

ไม่ต้อง ไม่มีข้อไหนกลับการตัดสินใจเดิม

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 7 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `trends:metric.energyOnWaking` (ใหม่) | Energy Bank on waking |
| `trends:section.usualRange` | `Your usual range over the last 90 days is {{range}}. Days outside it are listed here.` |
| `trends:section.stepGoal` (ใหม่) | This is your step goal, from Settings › Goals. |
| `trends:stat.proteinTarget` (ใหม่) | Protein target |
| `trends:stat.proteinReference`, `trends:stat.proteinPerUnit` | ลบ ใช้ `nutrition:basis.*` ที่มีอยู่แล้วแทน |
| `trends:stat.since` | `7-day averages, since {{day}}` |
| `ui:contributor.avg28d` (แทน `avg6m`) | 28-day avg. |
| `ui:contributor.healthspanSentence` | `{{label}}: 28-day average {{value}}{{recent}}{{years}}` |
| `ui:trend.shadedTarget` (ใหม่) | Shaded: your Strain Target |
| `ui:trend.shadedNormal` (ใหม่) | Shaded: your normal range |
| `ui:trend.smoothLine` (ใหม่) | `Line: {{days}}-day average` |
| `ui:stressChart.summary` (ใหม่) | Stress through the day. |
| `ui:stressChart.summaryLatest` (ใหม่) | `Stress through the day, latest {{value}}, {{level}}, at {{time}}.` |
| `health:bloodPressure.estimate` (ใหม่) | estimate |

### 7.3 เอกสาร

- `docs/design/spec.md`: บรรทัด 1822 และ 1833 ระยะการนอนเป็นส่วนของเวลาหลับ เวลาตื่นเป็นส่วนของทั้งคืน กรอบของ light เป็น 47–60%; แถว R9 (2999) ประโยค "Typical ranges are shares of the night"; แถว R30 (3020) ค่าเฉลี่ยรายสัปดาห์นับเฉพาะวันที่มีข้อมูล; แถว R43 (3033) "6 Month avg." เป็น "28-day avg."
- แถว R34 (3024) ไม่ต้องแก้ โค้ดจะตรงกับที่เขียนไว้แล้ว

## 8. เสร็จเมื่อ

- [ ] เปิดแอปตอนเช้า แถวก้าวเดินและแคลอรีมีค่าเฉลี่ยแต่ไม่มีลูกศร พรุ่งนี้ย้อนดูแล้วมีลูกศร
- [ ] สรุปหน้า Activities ไม่นับการนอน
- [ ] Recovery ที่แสดง 67% เป็นสีเขียวทุกหน้า
- [ ] กราฟ Stress ใน Chart Explorer มีมากกว่าหนึ่งสี
- [ ] หน้า Active Zone Minutes มีค่าในแถว Zones 1–3 และ 4–5
- [ ] ตั้งเป้าก้าว 10,000 แล้วหน้า Steps ใช้ 10,000
- [ ] `rg "avg6m|proteinReference|lightModerateMin" src/queries src/ui src/i18n` ไม่เจออะไร
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน โดย golden fingerprint ไม่ขยับ และแปลครบ 8 ภาษา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **เป้าก้าวเริ่มต้น** วันนี้ `src/state/goals.ts` ตั้ง 10,000 ให้ทุกคนตาม Fitbit แต่ Weekly Plan ใช้ 8,000 และ Pulse Age ใช้ 8,000 (6,000 เมื่ออายุ 60 ขึ้นไป) แนะนำให้เปลี่ยนค่าเริ่มต้นเป็น 8,000 คนที่ตั้งเองแล้วไม่กระทบ ในแผนนี้ยังไม่เปลี่ยน
- **ทิศของ Body fat** เลือก neutral เพราะลดลงไม่ได้ดีกับทุกคน เช่นคนที่ผอมอยู่แล้ว ถ้าเจ้าของอยากให้ลดลงเป็นสีเขียว แก้ที่ `GOOD_DIRECTION.body_fat` ที่เดียว
- **ทิศของ Respiratory rate** เลือก down ตาม spec R34 สูงขึ้นเกิน 1 SD จึงเป็นสีส้มใน Trends, Sleep และ Recovery ด้วย
- **แถวรายสัปดาห์ของวันนี้ยังรวมวันนี้ที่ไม่จบ** ขาดได้ไม่เกินหนึ่งในเจ็ด ซึ่งในข้อมูลตัวอย่างเล็กกว่า 1 SD ของผลรวมนาทีโซน (19%) Trend View ช่วง W เป็นแบบเดียวกัน
- **ผลรวม 7 วันยังเป็นยอดที่บันทึกจริง** ไม่ได้คูณชดเชยวันที่หาย เพราะแอปไม่แสดงค่าที่ไม่ได้วัด สัปดาห์ที่ขาดวันจึงไม่มีลูกศรแทน
- **เกณฑ์ efficiency** เลือก 85/75 เพราะหน้า Sleep, How it works และคำอธิบายใช้อยู่แล้ว phase 05 เปลี่ยนวิธีให้คะแนน efficiency แต่ไม่ได้เปลี่ยนป้ายนี้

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

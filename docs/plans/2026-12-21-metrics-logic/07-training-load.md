# Phase 07: Training Load และ Strain Target

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-24 (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง สถานะ Training Load ผิดในช่วงหกสัปดาห์แรกและหลังวันที่ไม่ได้ใส่นาฬิกา และแกว่งตามวันในสัปดาห์ |
| ต้องทำ phase ไหนก่อน | 03 (max HR ค่าเดียว) และ 06 (TRIMP) เพราะค่าภาระต่อวันมาจากสองเรื่องนั้น |
| phase ที่รอไฟล์นี้ | 12 (ลบโค้ดเก่าของ halo ที่ไม่มีใครเรียกแล้ว) |
| SCORING_VERSION | เพิ่มหนึ่ง (43 → 44 ถ้าลงต่อจาก 06) |
| ADR | ต้องเพิ่ม `docs/adr/0006-one-training-load-from-observed-days.md` |
| ไฟล์หลัก | `src/core/engine/load.ts` (ใหม่), `src/core/engine/strain.ts`, `src/pipeline/engine.ts`, `src/pipeline/scores.ts`, `src/queries/health.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

**เปลี่ยนสูตรใหม่** สำหรับ Training Load และแก้ฐานของ Strain Target:

1. ค่าเฉลี่ยระยะสั้นและระยะยาวเป็นค่าเฉลี่ยของวันที่วัดได้จริง ไม่เริ่มจากศูนย์ อัตราส่วนจึงถูกตั้งแต่วันแรก
2. วันที่ไม่ได้ใส่นาฬิกาไม่ใช่วันพัก ให้ข้ามไป ไม่นับเป็นภาระ 0
3. อัตราส่วนที่ใช้ตัดสินเป็นค่าเฉลี่ย 7 วัน แผนซ้อมที่เหมือนเดิมทุกสัปดาห์จึงอ่านนิ่งทุกวัน
4. ทั้งแอปใช้อัตราส่วนเดียวและเกณฑ์ชุดเดียว (`LOAD_BANDS`) วันนี้มีสองโมเดลที่ขัดกันเอง
5. ฐานของ Strain Target นับแต่ละวันครั้งเดียว และข้ามวันที่ไม่มีข้อมูล

ข้อ 1–3 และ 5 เปลี่ยนสิ่งที่หน้าอธิบายสูตรเขียนไว้ว่าตั้งใจ ("Fitness starts from zero, so the ratio reads high in your first weeks", "a day without Strain counts as 0", "The base starts at the oldest day") จึงต้องมี ADR และแก้ข้อความทั้ง 8 ภาษา

## 2. ปัญหาและหลักฐาน

ตัวเลขทั้งหมดได้จากการรันโมดูลจริงของวันนี้เทียบกับโค้ดในข้อ 4

### 2.1 เริ่มจากศูนย์ อัตราส่วนจึงสูงเกินจริงหลายสัปดาห์

`loadStep` (`src/core/engine/strain.ts:174–177`) เริ่ม ATL และ CTL ที่ 0 ค่าระยะสั้นไต่ถึงระดับจริงเร็วกว่าค่าระยะยาวมาก คนที่ซ้อมเท่าเดิม 60 TRIMP ทุกวันควรได้ 1.00 ตลอด:

| วันที่ | 7 | 14 | 21 | 28 | 42 |
|---|---|---|---|---|---|
| วันนี้ | 3.06 | 2.02 | 1.58 | 1.36 | 1.16 |
| สูตรใหม่ | 1.00 | 1.00 | 1.00 | 1.00 | 1.00 |

ใน 60 วันแรกคนนี้จึงเห็น "High risk … Injury and illness risk rise" 17 วัน และ productive อีก 34 วัน โดยไม่ได้เปลี่ยนอะไรเลย สูตรใหม่ได้ calibrating 13 วันแล้ว maintaining ทุกวัน

### 2.2 วันที่ไม่ได้ใส่นาฬิกานับเป็นวันพัก

`scoreCardioLoad` (`src/pipeline/engine.ts:335–358`) ใช้ `d.s1.engine?.load ?? 0` วันที่นาฬิกาอยู่บนแท่นชาร์จทั้งวันจึงมีภาระ 0 ซ้อมคงที่ 90 วันแล้วไม่ได้ใส่ 7 วัน: อัตราส่วนวันนี้ลงไปถึง 0.19 และ CTL หายจาก 59.2 เหลือ 42.4 สูตรใหม่คง 1.00 และ 60.0 แค่ความมั่นใจลดลง

โค้ดของ halo ใน repo เดียวกันแยกสองกรณีนี้อยู่แล้ว (`src/core/scoring/trainingLoad.ts:30` "`load == null` is no usable observation; `load == 0` is a measured rest day")

### 2.3 อัตราส่วนแกว่งตามวันในสัปดาห์

ค่าระยะสั้นยาวประมาณสี่วัน (α 0.25) จึงขึ้นลงตามวันซ้อมกับวันพัก แผนที่ทำซ้ำทุกสัปดาห์ ดูตั้งแต่วันที่ 61:

| แผน | ช่วงของอัตราส่วน วันนี้ → ใหม่ | จำนวนครั้งที่สถานะเปลี่ยน วันนี้ → ใหม่ |
|---|---|---|
| 4 วันต่อสัปดาห์ (92 วัน) | 0.83–1.24 → 1.00–1.00 | 78 → 0 |
| เฉพาะเสาร์อาทิตย์ (92 วัน) | 0.47–1.66 → 0.99–1.01 | 75 → 0 |
| สุ่มวัน เฉลี่ย 4 วันต่อสัปดาห์ (305 วัน) | 0.08–1.76 → 0.36–1.49 | 144 → 50 |

บนข้อมูลตัวอย่าง 180 วัน สถานะเปลี่ยน 55 ครั้ง → 9 ครั้ง และ "overtraining" ลดจาก 33 วันเหลือ 18 วัน

### 2.4 มีสองโมเดลที่ขัดกันเอง

แอปคำนวณภาระสองชุดจากสองนิยาม แล้วคนละหน้าอ่านคนละชุด:

| | โมเดลของ Pulse engine | โมเดลของ halo |
|---|---|---|
| เก็บใน | `training_load.cardio` | `training_load.acwr`, `acute`, `chronic`, … |
| ภาระต่อวัน | TRIMP ของการออกกำลังกายที่บันทึก | TRIMP ทั้งวัน รวมการเดินและชีพจรสูงนอกการออกกำลังกาย |
| หน้าต่าง | EWMA ราว 4 / 21 วัน | ค่าเฉลี่ย 7 / 28 วัน |
| เกณฑ์สูง | เกิน 1.4 | 1.5 และ 2.0 (ช่วงของ Garmin) |
| ใครอ่าน | Fitness, Health hub, Reports | Training Readiness, Training Status, Recovery Time, โค้ช AI |

บนข้อมูลตัวอย่าง ป้ายจากสองชุดไม่ตรงกัน 46 จาก 160 วัน โค้ชจึงพูดคนละอย่างกับหน้า Fitness ได้ในวันเดียวกัน

แม้ในหน้า Fitness หน้าเดียวก็ขัดกัน: ป้ายขึ้น High risk เมื่อเกิน 1.40 แต่ไม้บรรทัดระบายสีเขียวถึง 1.49 (`src/screens/health/FitnessScreen.tsx:116–128`) และคำอธิบายบอกว่า "0.8 to 1.5 is optimal"

### 2.5 ฐานของ Strain Target นับวันแรกสองครั้ง และนับวันที่ไม่มีข้อมูลเป็น 0

`targetBase` (`src/core/engine/strain.ts:213–219`) ตั้ง `b = h[0]` แล้ววนตั้งแต่ `h[0]` อีกรอบ มีประวัติสามวันแรกจึงให้น้ำหนักวันแรก 56% (80, 40, 40 ได้ 62.5 ค่าเฉลี่ยถ่วงน้ำหนักที่ถูกคือ 49.7)

คนที่ปกติได้ Strain 50 และ Recovery 60:

| กรณี | ฐานวันนี้ → เป้าหมาย | ฐานใหม่ → เป้าหมาย |
|---|---|---|
| เมื่อวานไม่ได้ใส่ | 37.5 → 32–62% | 50.0 → 45–75% |
| สองวันล่าสุดไม่ได้ใส่ | 28.1 → 22–52% | 50.0 → 45–75% |
| 4 จาก 14 วันไม่ได้ใส่ | 38.2 → 33–63% | 50.0 → 45–75% |

ในข้อมูลตัวอย่าง นาฬิกาหลุดช่วง 2–4 กันยายน 2026 ฐานวันนี้ตกจาก 39.9 เหลือ 18.1 ในวันที่ 5 สูตรใหม่อยู่ที่ 40.4

## 3. ความรู้ที่ต้องใช้

### 3.1 คำย่อ

- **TRIMP**: ภาระของการออกกำลังกายหนึ่งครั้งจากชีพจร (นาที × สัดส่วนของช่วงชีพจร × ตัวคูณเลขชี้กำลัง) คิดใน stage 1 อยู่ที่ `Stage1Day.engine.load` เป็นผลรวมของการออกกำลังกายที่บันทึกในวันนั้น ถ้าไม่มีการออกกำลังกาย ไม่มีชีพจรในนั้น หรือไม่มี baseline ของชีพจรขณะพัก field นี้จะไม่มี
- **ATL / CTL**: ภาระเฉลี่ยระยะสั้น / ระยะยาว บนจอเรียก Fatigue และ Fitness ส่วน Form คือ CTL − ATL
- **Ratio (ACWR)**: ATL ÷ CTL เท่ากับ 1 แปลว่าสัปดาห์นี้เท่ากับที่เคยทำ

### 3.2 EWMA ที่รู้ว่าตัวเองมีข้อมูลแค่ไหน

ค่าเฉลี่ยแบบถ่วงน้ำหนักถอยหลังเก็บสองตัว คือผลรวมถ่วงน้ำหนัก `s` และน้ำหนักรวม `w`

- ทุกวัน: `s` และ `w` คูณ `e^(−1/τ)` ของเดิมเก่าลงหนึ่งวัน
- วันที่วัดได้: บวก `x·(1 − e^(−1/τ))` ใน `s` และ `1 − e^(−1/τ)` ใน `w`
- ค่าเฉลี่ยคือ `s / w` ช่วงแรกจึงไม่เอนไปหาศูนย์ และวันที่ไม่มีข้อมูลไม่เปลี่ยนค่า เปลี่ยนแค่ `w`

นี่คือการแก้ bias แบบเดียวกับที่ใช้กับค่าเฉลี่ยเลขชี้กำลังทั่วไป (หารด้วย 1 − β^t, [คำอธิบาย](https://napsterinblue.github.io/notes/stats/techniques/ewma)) การให้ช่วงว่างลดน้ำหนักตามเวลาที่ผ่านไปมาจากสูตรของข้อมูลที่เว้นระยะไม่เท่ากัน ([arXiv 1608.03759](https://arxiv.org/pdf/1608.03759)) ส่วนการรวมสองอย่างนี้ด้วยการหารน้ำหนักสะสมเป็นการต่อยอดในแผนนี้

`w` ของ CTL ใช้เป็นความมั่นใจได้เลย: ข้อมูลครบ 14 วันได้ 1 − e^(−14/42) = 0.283 ครบ 30 วันได้ 0.51 จึงแทน `loadConfidence` เดิมที่ผูกกับจำนวนวันซ้อม คนที่ซ้อมสัปดาห์ละสองวันไม่เคยผ่านเกณฑ์เดิม

### 3.3 ที่มาของค่าคงที่

| ค่า | เหตุผล |
|---|---|
| `ATL_DAYS` 7, `CTL_DAYS` 42 | ค่ามาตรฐานของแบบจำลอง fitness–fatigue และตรงกับข้อความในแอปอยู่แล้ว ("your last week … against your last six weeks") |
| `RATIO_DAYS` 7 | เฉลี่ยอัตราส่วนหนึ่งสัปดาห์เต็มลบผลของวันในสัปดาห์ (ตารางข้อ 2.3) แลกกับการตอบสนองช้าลงไม่กี่วัน |
| `LOAD_BANDS` 0.8 / 1.25 / 1.45 | อ่านจากการเพิ่มภาระแบบขั้นบันไดในตารางถัดไป |
| `TREND_PCT` 10 ใน 28 วัน | แผนสุ่มที่ไม่เปลี่ยนมีแนวโน้ม 28 วันแกว่ง SD 11% เพิ่มภาระจริง 1.2 เท่าได้ +10% หลัง 28 วัน 1.3 เท่าได้ +15% |
| `MIN_CONFIDENCE` 0.28 | ข้อมูลสองสัปดาห์ |
| Recovery ต่ำกว่า 34 = fatigued | ใช้ขอบแถบแดงของ Recovery แทนเลข 20 เดิม |

ซ้อมคงที่ 90 วันแล้วเปลี่ยนภาระเป็น k เท่าทุกวัน:

| k | ค่าสูงสุด/ต่ำสุด | ข้ามเกณฑ์วันที่ | กลับเข้าช่วงวันที่ |
|---|---|---|---|
| ×1.5 | 1.24 | ไม่ข้าม 1.25 | – |
| ×1.75 | 1.34 | 1.25 วันที่ 9 | 32 |
| ×2 | 1.43 | 1.25 วันที่ 7 | 38 |
| ×2.5 | 1.58 | 1.25 วันที่ 6, 1.45 วันที่ 8 | 46 (1.45: 27) |
| ×3 | 1.71 | 1.25 วันที่ 5, 1.45 วันที่ 7 | 50 (1.45: 32) |
| ×0.5 | 0.66 | ต่ำกว่า 0.8 วันที่ 9 | 58 |
| หยุดซ้อม | 0 | ต่ำกว่า 0.8 วันที่ 5 | – |

สรุปเป็นความหมาย: 1.25 คือซ้อมมากกว่าปกติประมาณเท่าครึ่งขึ้นไป 1.45 คือมากกว่าสองเท่า

### 3.4 ห้ามพูดเรื่องความเสี่ยงบาดเจ็บ

ACWR เคยใช้ทำนายการบาดเจ็บ แต่งานวิจารณ์ชี้ว่าหลักฐานไม่พอ: ตัวเศษอยู่ในตัวหารด้วย จึงเกิดความสัมพันธ์ปลอม (r ≈ 0.52 จากข้อมูลสุ่ม, [Lolli และคณะ BJSM](https://bjsm.bmj.com/content/53/15/921.full)) และการควบคุมอัตราส่วนไม่ได้แสดงว่าลดการบาดเจ็บ ([Impellizzeri 2021](https://iris.univr.it/retrieve/e34cfb98-e922-4c2f-aab5-18583ab7e31b/Impellizzeri_What%20Role%20Do%20Chronic%20Workloads%20Play_SportMed_2021.pdf)) ใช้ได้แค่บอกว่า "สัปดาห์นี้เทียบกับที่เคยทำ" ข้อความบนจอที่บอกว่า "Injury and illness risk rise" จึงต้องแก้

### 3.5 วันไหนถือว่ารู้ภาระ

| กรณี | ภาระ | เหตุผล |
|---|---|---|
| มีการออกกำลังกายที่มีชีพจร | TRIMP | วัดได้ แม้ใส่แค่ตอนซ้อม |
| ไม่มีการออกกำลังกาย ใส่อย่างน้อย 12 ชั่วโมง และวันจบแล้ว | 0 | วันพักจริง |
| ไม่มีการออกกำลังกาย ใส่น้อยกว่า 12 ชั่วโมง | null | ไม่รู้ |
| มีการออกกำลังกายแต่ไม่มีชีพจร | null | ไม่รู้ว่าหนักแค่ไหน |
| วันนี้ ยังไม่มีการออกกำลังกาย | null | ตอนเช้ายังไม่ใช่วันพัก |

ชั่วโมงที่ใส่วัดด้วย `hrHours` คือจำนวนชั่วโมงที่มีค่าชีพจรอย่างน้อยหนึ่งค่า ห้ามใช้ `hrMinutesAm + hrMinutesPm` (จำนวนนาทีที่มีค่า) เพราะข้อมูลจริงบางช่วงมาทุก 10 นาที (ADR 0001) วันที่ใส่ครบจึงได้แค่ 144 นาที แล้วจะไม่มีวันพักเลย

วันสุดท้ายที่มีข้อมูลถูกคิดซ้ำทุกครั้งที่ sync เพราะ checkpoint เริ่มใหม่ก่อนวันสุดท้าย 14 วัน (`src/pipeline/checkpoint.ts` `CHECKPOINT_DAYS`) เมื่อวันใหม่มาถึง เมื่อวานจึงเปลี่ยนจาก null เป็น 0 ได้ถูกต้อง

### 3.6 ใครใช้อัตราส่วนนี้

| ผู้ใช้ | ที่อยู่ | ใช้อย่างไร |
|---|---|---|
| ป้ายและไม้บรรทัดใน Fitness, Health hub | `src/queries/health.ts` `getFitness`, `getHealthHub` | สถานะ |
| โค้ช AI | `src/coach/tools.ts:114` → `src/core/algorithms/coaching.ts` | high_risk → `rest_or_easy` |
| Training Readiness | `scores.ts` `scoreTraining` → `trainingReadiness.ts` `loadFactor` | น้ำหนัก 15% ตอนตื่นใช้ค่าของเมื่อวาน |
| Training Status | `trainingStatus.ts` | แยก productive, overreaching, recovery |
| Recovery Time | `trainingEffect.ts` `recoveryTimeConfig.highLoadFrom` | เวลาพักเพิ่ม 15% เมื่อภาระสูง |
| Reports | `scores.ts` `recordOutcomes` → `queries/reports.ts` `BALANCE` | Training balance ของสัปดาห์ |

## 4. โค้ดที่จะแก้

### 4.1 `src/core/engine/load.ts` (ไฟล์ใหม่)

```ts
// Training Load: the last week's training against the usual, from each day's TRIMP. Departs from the reference study
// (strain-load.md § Cardio Load) in docs/adr/0006: averages that know how much data stands behind them, a day the band was
// off left out, and a status read from the ratio's weekly mean.

export type LoadStatus = "calibrating" | "detraining" | "maintaining" | "peaking" | "productive" | "fatigued" | "overtraining";

/** A running mean over the days that were observed: `s` the weighted sum, `w` the weight behind it, 0 to 1. */
export type Ewma = { s: number; w: number };
export const EMPTY_EWMA: Ewma = { s: 0, w: 0 };

/** One day forward: every day ages what came before; a day without a value (null) ages it and adds nothing. */
export const ewmaStep = (e: Ewma, x: number | null, tauDays: number): Ewma => {
  const keep = Math.exp(-1 / tauDays);
  return x == null ? { s: e.s * keep, w: e.w * keep } : { s: e.s * keep + x * (1 - keep), w: e.w * keep + (1 - keep) };
};

/** The mean of the observed days, whatever their number; null before any. */
export const ewmaValue = (e: Ewma): number | null => (e.w > 0 ? e.s / e.w : null);

/** Short-term load over about a week, long-term over about six. */
export const ATL_DAYS = 7;
export const CTL_DAYS = 42;
/** The ratio is its mean over a week, so a plan repeated every week reads steady on every weekday. */
export const RATIO_DAYS = 7;
/** Long-term load's trend: against this many days before, once that point itself rests on a month (1 − e^(−30/42) = 0.51). */
export const TREND_DAYS = 28;
const TREND_MIN_WEIGHT = 0.5;
/** A trend smaller than this percentage is the plan's own ripple (its SD on an unchanged random plan is about 11 %). */
export const TREND_PCT = 10;
/** No status before two weeks of data (1 − e^(−14/42) = 0.283). */
export const MIN_CONFIDENCE = 0.28;
/** Where the ratio reads low, high and very high. Every screen, Training Readiness and the coach use these. */
export const LOAD_BANDS = { low: 0.8, high: 1.25, veryHigh: 1.45 } as const;

export type LoadFold = { atl: Ewma; ctl: Ewma; ratios: (number | null)[]; ctls: (number | null)[] };
export const newLoadFold = (): LoadFold => ({ atl: EMPTY_EWMA, ctl: EMPTY_EWMA, ratios: [], ctls: [] });

export type Load = { atl: number | null; ctl: number | null; ratio: number | null; trendPct: number | null; confidence: number; status: LoadStatus };

/** Folds one day in. `load`: the day's TRIMP, 0 on a worn day without a workout, null on a day nothing is known about. */
export function loadDay(f: LoadFold, load: number | null, recovery: number | null): Load {
  f.atl = ewmaStep(f.atl, load, ATL_DAYS);
  f.ctl = ewmaStep(f.ctl, load, CTL_DAYS);
  const atl = ewmaValue(f.atl);
  const ctl = ewmaValue(f.ctl);
  f.ratios = [...f.ratios, atl != null && ctl != null && ctl > 0 ? atl / ctl : null].slice(-RATIO_DAYS);
  f.ctls = [...f.ctls, f.ctl.w >= TREND_MIN_WEIGHT ? ctl : null].slice(-(TREND_DAYS + 1));
  const known = f.ratios.filter((x): x is number => x != null);
  const ratio = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  const before = f.ctls.length > TREND_DAYS ? f.ctls[0] : null;
  const trendPct = ctl != null && before != null && before > 0 ? (ctl / before - 1) * 100 : null;
  return { atl, ctl, ratio, trendPct, confidence: f.ctl.w, status: loadStatus({ ratio, trendPct, confidence: f.ctl.w, recovery }) };
}

/**
 * The status: very high load, then high load (fatigued with a red Recovery), then low load (peaking when the long-term load
 * still rose over the month, else detraining), and in between the month's trend decides. It describes load, not injury risk.
 */
export function loadStatus(a: { ratio: number | null; trendPct: number | null; confidence: number; recovery: number | null }): LoadStatus {
  if (a.ratio == null || a.confidence < MIN_CONFIDENCE) return "calibrating";
  if (a.ratio >= LOAD_BANDS.veryHigh) return "overtraining";
  if (a.ratio >= LOAD_BANDS.high) return a.recovery != null && a.recovery < 34 ? "fatigued" : "productive";
  const trend = a.trendPct ?? 0;
  if (a.ratio < LOAD_BANDS.low) return trend > TREND_PCT ? "peaking" : "detraining";
  return trend > TREND_PCT ? "productive" : trend < -TREND_PCT ? "detraining" : "maintaining";
}
```

ลบหัวข้อ "── Cardio Load ──" ออกจาก `src/core/engine/strain.ts` (`LoadStatus`, `loadStep`, `loadConfidence`, `loadStatus`) แล้วแก้ import ของ `LoadStatus` ใน `src/pipeline/types.ts`, `src/queries/health.ts` และ `src/core/algorithms/reports.ts`

### 4.2 ฐานของ Strain Target (`src/core/engine/strain.ts`)

ก่อน:

```ts
/** The base: an EWMA (0.75 / 0.25) over the last 14 days' strain, oldest first, a missing day as 0. */
export function targetBase(history: readonly (number | null)[]): number {
  const h = history.slice(-14);
  if (!h.length) return 0;
  let b = h[0] ?? 0;
  for (const v of h) b = b * 0.75 + (v ?? 0) * 0.25;
  return b;
}
```

หลัง:

```ts
/** The base: the last 14 days' strain, each day weighing three quarters of the one after it, over the days that have one; 0 before any. */
export function targetBase(history: readonly (number | null)[]): number {
  let sum = 0;
  let weight = 0;
  history.slice(-14).forEach((v, i, h) => {
    if (v == null) return;
    const w = 0.75 ** (h.length - 1 - i);
    sum += v * w;
    weight += w;
  });
  return weight > 0 ? sum / weight : 0;
}
```

`targetRange` ไม่เปลี่ยน

### 4.3 ต่อเข้ากับ pipeline

ก่อน (`src/pipeline/engine.ts:335–358`):

```ts
export function scoreCardioLoad(f: Fold, d: Day, recoveryValue: number | null): CardioLoadRow {
  const e = f.engine;
  const load = d.s1.engine?.load ?? 0;
  push(e.loads28, load, 28);
  push(e.active42, load > 5, 42);
  const { atl, ctl } = loadStep(e, load);
  e.atl = atl;
  e.ctl = ctl;
  push(e.ctls, ctl, 10);
  const meanOf = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);
  const a = meanOf(e.ctls.slice(-5));
  const b = e.ctls.length > 5 ? meanOf(e.ctls.slice(0, -5)) : null;
  const ctlTrendPct = a != null && b != null && b !== 0 ? ((a - b) / b) * 100 : null;
  const confidence = loadConfidence(e.loads28, e.active42.filter(Boolean).length);
  const r4 = (x: number) => roundHalfAway(x, 4);
  return {
    load: r4(load),
    atl: r4(atl),
    ctl: r4(ctl),
    ratio: ctl > 0 ? r4(atl / ctl) : null,
    confidence: r4(confidence),
    status: loadStatus({ atl, ctl, confidence, ctlTrendPct, recovery: recoveryValue }),
  };
}
```

หลัง:

```ts
/** A day whose heart rate covers half its hours or more: what it lacks (a workout, minutes in a zone) it really lacks. */
export const wornDay = (s1: Stage1Day): boolean => (s1.hrHours ?? 0) >= 12;

/**
 * The day's Training Load: its workouts' TRIMP (stage 1's, a second under two of them once). A finished, worn day without a
 * workout is a rest day, 0. Otherwise null, not known: a day the band was off, today before its first workout, a workout
 * without heart rate.
 */
function dayLoad(data: Data, d: Day): number | null {
  const load = d.s1.engine?.load;
  if (load != null) return load;
  return !data.exercisesByDay.get(d.day)?.length && d.day < data.last && wornDay(d.s1) ? 0 : null;
}

/** Training Load for day D (core/engine/load.ts); the status reads the same day's Recovery. No ratio while it calibrates. */
export function scoreCardioLoad(f: Fold, data: Data, d: Day, recoveryValue: number | null): CardioLoadRow {
  const load = dayLoad(data, d);
  const r = loadDay(f.engine.load, load, recoveryValue);
  const r4 = (x: number | null) => (x == null ? null : roundHalfAway(x, 4));
  return { load: r4(load), atl: r4(r.atl), ctl: r4(r.ctl), ratio: r.status === "calibrating" ? null : r4(r.ratio), trendPct: r.trendPct == null ? null : roundHalfAway(r.trendPct, 1), confidence: r4(r.confidence)!, status: r.status };
}

/**
 * Target Strain for day D (strain-load.md § Target Strain): the known days of the 14 before, weighted, scaled by today's
 * Recovery. On the percent scale; always present (a short history uses what there is).
 */
export function scoreEngineStrainTarget(f: Fold, recoveryValue: number | null): StrainTargetRow {
  const hist = f.engine.strainHist.slice(-14);
  const known = hist.filter((v) => v != null).length;
  const base = targetBase(hist);
  const { low, high } = targetRange(base, recoveryValue);
  return {
    reason: null,
    low: roundHalfAway(low, 1),
    high: roundHalfAway(high, 1),
    base: known ? roundHalfAway(base, 1) : null,
    band: band(recoveryValue ?? 50),
    // Seven known days carry 87 % of the base's weight; with fewer it is an estimate.
    coldStart: known < 7,
    acwrRule: null,
  };
}
```

ใน `newEngineFold()` ใช้ `load: newLoadFold()` แทน `atl`, `ctl`, `loads28`, `active42`, `ctls` และใน `foldEngineDay` เพิ่มพารามิเตอร์ `known: boolean` แล้วเปลี่ยนบรรทัดเดียว:

```ts
  // A day whose load is unknown (the band mostly off) says nothing about the usual strain either.
  push(e.strainHist, known ? strain : null, 15);
```

`stage2.ts` เรียก `foldEngineDay(f, d, engineSleep, engineStrain(d), load.load != null)`

### 4.4 ชั่วโมงที่ใส่นาฬิกา (`src/pipeline/stage1.ts`, `types.ts`)

ใน `stage1Day` ต่อจาก `hrMinutesPm` (`withHr` และ `n` มีอยู่แล้ว):

```ts
    hrHours: Array.from({ length: Math.ceil(n / 60) }, (_, h) => withHr(h * 60, h * 60 + 60) > 0).filter(Boolean).length,
```

ใน `Stage1Day`:

```ts
  /** Hours of the day that hold a heart-rate reading: how much of it the band was on, however sparse its readings. Absent on older rows. */
  hrHours?: number;
```

แถวเก่าที่ไม่มี field นี้ไม่เป็นปัญหา เพราะ `SCORING_VERSION` ที่เพิ่มทำให้ stage 1 คิดใหม่ทุกวัน

### 4.5 เหลือโมเดลเดียว

`src/pipeline/types.ts`:

```ts
/** Training Load on the Pulse engine, the one load model (src/core/engine/load.ts). */
export type TrainingLoadRow = { cardio: CardioLoadRow };

/**
 * `training_load.cardio`: the day's TRIMP (null when nothing is known about the day), short- and long-term load, the
 * ratio's mean over the last week (null while calibrating), long-term load's trend over 28 days in percent, how much
 * data stands behind it (0–1) and the status.
 */
export type CardioLoadRow = { load: number | null; atl: number | null; ctl: number | null; ratio: number | null; trendPct: number | null; confidence: number; status: LoadStatus };
```

- `src/pipeline/scores.ts`: ลบ `scoreTrainingLoad`, `Fold.readinessRows` และเปลี่ยน `Fold.prevAcwr` เป็น `prevLoadRatio` ให้ `scoreTraining` และ `recordOutcomes` รับ `load: CardioLoadRow` แทน `tl: TrainingLoadRow`
- ใน `scoreTraining`: `tl.acwr` → `load.ratio`, `tl.acwrPrior` → `f.prevLoadRatio`, `tl.acute` → `load.atl`
- `src/pipeline/stage2.ts`: `const load = scoreCardioLoad(f, data, d, recovery.value);` เก็บ `training_load: { cardio: load }` และปิดวันด้วย `f.prevLoadRatio = load.ratio;`
- `load.ratio` เป็น null ระหว่าง calibrating ทุกที่ที่อ่านจึงรอพร้อมกัน ถ้าลืมข้อนี้ Training Status จะขึ้นตั้งแต่สัปดาห์แรก (เทสต์ "calibrates in the first weeks" ใน `src/queries/training.test.ts` จับได้)

อย่าลบ `src/core/scoring/readiness.ts` และ `trainingLoad.ts` ใน phase นี้ phase 12 จัดการโค้ดของ halo ที่ไม่มีใครเรียกแล้วทีเดียว

### 4.6 เกณฑ์ของสูตรที่อ่านอัตราส่วน

`src/core/algorithms/trainingReadiness.ts`:

```ts
  /**
   * The load ratio's factor: 100 across the optimal band (LOAD_BANDS), falling linearly to 30 at 1.7, what a tripled load
   * peaks at, and staying there; 90 below the band.
   */
  load: { optimalFrom: LOAD_BANDS.low, optimalTo: LOAD_BANDS.high, floorAt: 1.7, floor: 30, under: 90 },
```

`src/core/algorithms/trainingStatus.ts`: เปลี่ยนเลข 0.8 และ 1.5 เป็น `LOAD_BANDS.low` และ `LOAD_BANDS.high`

```ts
  const productiveLoad = r >= LOAD_BANDS.low && r < LOAD_BANDS.high;
  // …
  else if ((hrvLow || unbalancedLow) && r >= LOAD_BANDS.low) status = "strained";
  else if (r >= LOAD_BANDS.high && (falling || hrvLow)) status = "overreaching";
  else if (r < LOAD_BANDS.low && loadFalling) status = "recovery";
```

`src/core/algorithms/trainingEffect.ts`: `recoveryTimeConfig.highLoadFrom` เป็น `LOAD_BANDS.high`

ที่ต้องเปลี่ยนเลขเพราะอัตราส่วนใหม่นิ่งกว่า ภาระสองเท่าของ halo ขึ้นไปถึง 1.65 แต่ของใหม่ถึง 1.43 ถ้าคง 1.5 ไว้ สองเท่าจะไม่มีผลอะไรเลย เกณฑ์ของ Garmin ใช้กับอัตราส่วนของ Garmin เท่านั้น

### 4.7 หน้าจอและโค้ชใช้ป้ายเดียวกัน

`src/queries/health.ts` แทน `ACWR_STATUS`, `CARDIO_STATUS`, `acwrStatus`:

```ts
type LoadChip = NonNullable<FitnessVM["trainingLoad"]["value"]>["status"];
const STATUS_TONE: Record<LoadChip, ChipTone> = { detraining: "neutral", optimal: "optimal", pushing: "warning", high_risk: "alert" };
/** Training Load's statuses on the screens' four chips. The chip, its color and the ruler all follow LOAD_BANDS. */
const LOAD_CHIP: Record<Exclude<LoadStatus, "calibrating">, LoadChip> = {
  detraining: "detraining",
  maintaining: "optimal",
  peaking: "optimal",
  productive: "optimal",
  fatigued: "pushing",
  overtraining: "high_risk",
};

/** Training Load as a chip: what Fitness, the Health hub and the coach all say. High load (LOAD_BANDS.high) reads as pushing. */
export function loadChip(c: CardioLoadRow | null | undefined): { acwr: number; status: LoadChip; tone: ChipTone } | null {
  if (!c || c.status === "calibrating" || c.ratio == null) return null;
  const status = c.status === "productive" && c.ratio >= LOAD_BANDS.high ? "pushing" : LOAD_CHIP[c.status];
  return { acwr: c.ratio, status, tone: STATUS_TONE[status] };
}
```

ใน `getFitness`:

```ts
  const chip = loadChip(row?.trainingLoad?.cardio);
  const trainingLoad: FitnessVM["trainingLoad"] = chip ? ok(chip) : none("calibrating");
```

`src/coach/tools.ts`:

```ts
      loadStatus: loadChip(rows.get(day)?.trainingLoad?.cardio)?.status ?? null,
```

`src/screens/health/FitnessScreen.tsx` (ต้องเพิ่ม `"alert"` ใน type และ `BAND_TICK` ของ `src/ui/metrics/TickScale.tsx`: `alert: "bg-recovery-red/60"`):

```tsx
                      bands={[
                        { from: LOAD_BANDS.low, to: LOAD_BANDS.high, tone: "optimal" },
                        { from: LOAD_BANDS.high, to: LOAD_BANDS.veryHigh, tone: "warning" },
                        { from: LOAD_BANDS.veryHigh, to: 2, tone: "alert" },
                      ]}
```

ลบ `acwrTone` ทั้งสองที่ (`src/lib/bands.ts:188` และ `src/queries/_lib.ts:135`) เพราะไม่มีใครเรียกแล้ว `src/queries/training.ts` อ่าน `row?.trainingLoad?.cardio.ratio`

## 5. ขั้นตอนทำ

1. เพิ่ม `src/core/engine/load.ts` กับเทสต์ในข้อ 6 รันเฉพาะไฟล์นั้นให้ผ่านก่อน
2. แก้ `targetBase` และย้าย `LoadStatus`
3. เพิ่ม `hrHours` ใน stage 1 แล้วต่อ `scoreCardioLoad`, `dayLoad`, `foldEngineDay`
4. ลบโมเดลของ halo ออกจาก stage 2 แล้วเปลี่ยนผู้อ่านทั้งหมดในข้อ 3.6 `pnpm typecheck` จะชี้จุดที่เหลือให้เอง
5. เปลี่ยนเกณฑ์ใน readiness, status, recovery time แล้วแก้ป้ายกับไม้บรรทัด
6. เพิ่ม `SCORING_VERSION` และแก้ hash ตามภาคผนวก B
7. แก้ข้อความ 8 ภาษา เขียน ADR แก้เอกสารตามข้อ 7
8. รันข้อมูลตัวอย่างก่อนและหลัง (ภาคผนวก A7) แล้วเทียบกับตารางในข้อ 6.3

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/core/engine/load.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { EMPTY_EWMA, ewmaStep, ewmaValue, type Load, loadDay, loadStatus, newLoadFold } from "./load";

/** The row after each day of `loads`, Recovery 60 unless given. */
const run = (loads: (number | null)[], recovery = 60): Load[] => {
  const f = newLoadFold();
  return loads.map((l) => loadDay(f, l, recovery));
};
const days = (n: number, load: (i: number) => number | null) => Array.from({ length: n }, (_, i) => load(i));

describe("the running mean", () => {
  it("is the mean of what was observed from the first day on, and keeps it across missing days", () => {
    let e = EMPTY_EWMA;
    expect(ewmaValue(e)).toBeNull();
    for (let i = 0; i < 3; i++) e = ewmaStep(e, 60, 42);
    expect(ewmaValue(e)).toBeCloseTo(60, 10);
    const w = e.w;
    for (let i = 0; i < 5; i++) e = ewmaStep(e, null, 42);
    expect(ewmaValue(e)).toBeCloseTo(60, 10);
    expect(e.w).toBeLessThan(w); // less sure, not lower
  });
});

describe("Training Load", () => {
  it("a steady plan reads 1.00 from the first day, not three times too high", () => {
    for (const r of run(days(60, () => 60))) expect(r.ratio).toBeCloseTo(1, 6);
  });
  it("a plan repeated every week stays in band and in one status, on every weekday", () => {
    const rows = run(days(120, (i) => (i % 7 >= 5 ? 90 : 0))).slice(60); // weekends only
    for (const r of rows) expect(r.ratio).toBeGreaterThan(0.95);
    for (const r of rows) expect(r.ratio).toBeLessThan(1.05);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["maintaining"]));
  });
  it("a week with the band off changes nothing; a week of rest lowers it", () => {
    const before = days(90, () => 60);
    expect(run([...before, ...days(7, () => null)]).at(-1)!.ratio).toBeCloseTo(1, 6);
    expect(run([...before, ...days(7, () => 0)]).at(-1)!.status).toBe("detraining");
  });
  it("doubling the load reads high within a week, and never very high; tripling does", () => {
    const step = (k: number) => run([...days(90, () => 60), ...days(28, () => 60 * k)]).slice(90);
    const two = step(2);
    expect(two.findIndex((r) => r.ratio! >= 1.25)).toBe(6); // day 7
    expect(Math.max(...two.map((r) => r.ratio!))).toBeLessThan(1.45);
    expect(step(3).some((r) => r.status === "overtraining")).toBe(true);
  });
  it("gives no status before two weeks of data", () => {
    const rows = run(days(20, () => 60));
    expect(rows.findIndex((r) => r.status !== "calibrating")).toBe(13);
  });
  it("status", () => {
    const s = (ratio: number, trendPct: number | null, recovery: number | null = 60) => loadStatus({ ratio, trendPct, confidence: 1, recovery });
    expect(loadStatus({ ratio: 1, trendPct: null, confidence: 0.2, recovery: null })).toBe("calibrating");
    expect(s(1.5, null)).toBe("overtraining");
    expect(s(1.3, null)).toBe("productive");
    expect(s(1.3, null, 20)).toBe("fatigued");
    expect(s(1, 15)).toBe("productive");
    expect(s(1, 0)).toBe("maintaining");
    expect(s(1, -15)).toBe("detraining");
    expect(s(0.7, 15)).toBe("peaking");
    expect(s(0.7, 0)).toBe("detraining");
  });
});
```

ใน `src/core/engine/strain.test.ts` แทนเทสต์ "the base folds the last 14 days, a missing day as 0":

```ts
  it("the base weighs the last 14 days, a missing day left out", () => {
    expect(targetBase([40])).toBe(40);
    expect(targetBase(Array(20).fill(50))).toBeCloseTo(50);
    expect(targetBase([50, null])).toBe(50);
    expect(targetBase([30, 50])).toBeCloseTo((30 * 0.75 + 50) / 1.75);
    expect(targetBase([null, null])).toBe(0);
  });
```

ใน `src/pipeline/pipeline.test.ts` แทนเทสต์ "Training load counts one row per calendar day":

```ts
  it("Training Load leaves the band-off days out: their load is unknown, not rest", () => {
    const off = allDays.filter((d) => col(d, "strain").hrCount === 0);
    expect(off.length).toBeGreaterThan(0);
    for (const d of off) {
      const { cardio } = col(d, "training_load") as TrainingLoadRow;
      expect(cardio.load, d).toBeNull();
      const before = (col(addDays(d, -1), "training_load") as TrainingLoadRow).cardio;
      expect(cardio.ctl!, d).toBeCloseTo(before.ctl!, 3);
      expect(cardio.confidence, d).toBeLessThan(before.confidence);
    }
  });
```

ใน `src/pipeline/sparse.test.ts` แทนเทสต์ "leaves a worn day without an Effort out":

```ts
  it("a day with a scrap of heart rate has no known load; a covered day without a workout is a rest day", async () => {
    const load = async (i: number) => ((await store.getScores(dayAt(i)))!.training_load as TrainingLoadRow).cardio.load;
    expect((await s1(SCRAP_DAY)).hrCount).toBe(10);
    expect(await load(SCRAP_DAY)).toBeNull();
    expect((await s1(SHORT_DAY)).hrHours).toBeLessThan(12);
    expect(await load(SHORT_DAY)).toBeNull();
    expect(await load(SCRAP_DAY + 1)).toBe(0);
  });
```

### 6.2 เทสต์เดิมที่ต้องแก้

| ไฟล์ | แก้อะไร |
|---|---|
| `src/core/engine/strain.test.ts` | ลบ `describe("Cardio Load")` ย้ายไป `load.test.ts` |
| `src/lib/bands.test.ts:63–82` | ลบเทสต์ `acwrTone` สองตัว |
| `src/core/algorithms/trainingReadiness.test.ts:41` | `loadFactor`: 1.25 → 100, 1.475 → 65, 1.7 → 30 |
| `src/pipeline/pipeline.test.ts:973` | เทียบ `training_load` ทั้งแถวแทน `.acwr` |
| `src/pipeline/pipeline.test.ts` `GOLDEN_9` | ตามตารางถัดไป |

### 6.3 ผลที่ได้ตอนลอง

เทสต์ผ่าน ยกเว้นสองอย่างที่คาดไว้: `src/i18n/i18n.test.ts` (ข้อความ Strain ของ phase 06 ยังไม่ได้แปลในสำเนาที่ลอง) และ golden fingerprint ซึ่งต้องแก้ hash คอลัมน์ที่ขยับ (เมื่อทำต่อจาก phase 06):

| คอลัมน์ | hash ใหม่ |
|---|---|
| `training_load` | `b7a874a11b659f8d` |
| `strain_target` | `3cc75f2be4f7c400` |
| `training` | `3c75840ee11e18c5` |
| `reports` | `56c191ac107b1458` |
| `scoring_version` | `426c4053c80e0fb3` |

ข้อมูลตัวอย่าง 180 วัน:

| ค่า | ก่อน | หลัง |
|---|---|---|
| สถานะ Training Load (วัน) | calibrating 15, overtraining 33, productive 54, maintaining 29, peaking 4, detraining 45 | calibrating 14, overtraining 18, fatigued 2, productive 11, maintaining 71, peaking 1, detraining 63 |
| จำนวนครั้งที่สถานะเปลี่ยน | 55 | 9 |
| Training Status เปลี่ยน | 51 ครั้ง | 14 ครั้ง |
| Training Readiness เฉลี่ย | 74.3 | 73.7 |
| Recovery Time เฉลี่ย | 25.8 ชม. | 26.7 ชม. |
| Strain ต่ำกว่า / ใน / เกินเป้าหมาย | 86 / 62 / 31 | 88 / 58 / 33 |
| Strain Target ติดป้าย estimate | 14 วัน | 8 วัน |

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

`docs/adr/0006-one-training-load-from-observed-days.md`:

```md
# One training load, from the days that were observed

The Pulse engine follows a reference study, and its load model starts both averages at zero, reads a day the band was off as rest and compares a four-day average with a three-week one. The same steady plan then reads three times too high in its first week, one unworn week looks like detraining, and a plan repeated every week changes status about 75 times in three months. The app also carried a second model with other windows and other marks for Training Readiness, Training Status and the coach, and the two disagreed on 46 of 160 sample days. We keep one model: short-term load over 7 days and long-term over 42, each the mean of the days that were observed, and a ratio averaged over a week. Every reader uses its bands: 0.8, 1.25 and 1.45. The Strain Target's base counts the same observed days once each.

## Considered options

- **Keep the study's averages and hide the first six weeks.** The ratio still swings with the weekday, and an unworn day still reads as rest.
- **halo's 7 and 28 day means.** They leave unworn days out, but a weekend-only plan swings between 0.57 and 1.53 for as long as it lasts.
- **7 and 42 days without the weekly mean.** It answers a doubled load on day 3 instead of day 7, but the weekend-only plan still swings between 0.72 and 1.30.
- **Fill an unworn day with the usual load.** It gives the same ratio, but stores a load nobody measured.

## Consequences

- The ratio answers a sudden change a few days later than before.
- Garmin's marks (0.8 to 1.5) no longer apply, because they belong to Garmin's ratio. Doubling the load peaks at 1.43 here.
- The words about injury risk go: the ratio describes load, and the evidence that it predicts injury does not hold up.
- The whole history is rescored once.
```

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 7 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `howItWorks:trainingLoad.s0P0` | Training Load: each day's training impulse (TRIMP), summed over its recorded workouts from their heart rate against your 60-day resting baseline. A day you wore your band without a workout counts as 0. A day you didn't wear it is left out. |
| `howItWorks:trainingLoad.s1P0` | Both are averages of the days Pulse could measure, the newest counting most. |
| `howItWorks:trainingLoad.s1R0Detail` | Your average daily load over about six weeks (each day counts 2.4% less than the one after it). |
| `howItWorks:trainingLoad.s1R1Detail` | Your average daily load over about a week (each day counts 13% less than the one after it). |
| `howItWorks:trainingLoad.s3P1` | Fatigue, the last week or so, comes to 44.5. Fitness, over the whole period, comes to 41.4. Form is Fitness minus Fatigue: 41.4 - 44.5 = -3.1. |
| `howItWorks:trainingLoad.s3P2` | A negative Form means recent load is heavier than the longer-term average. With only two weeks of data the two stay close; they part as your history grows. |
| `howItWorks:trainingLoad.s4P0` | Heart rate is its only input, so load that barely raises heart rate is missed. The status shows as calibrating until Pulse has about two weeks of days. |
| `howItWorks:trainingBalance.s1P0` | Each day Pulse divides Fatigue by Fitness: about a week of load against about six. Training load is the average of that over the last 7 days, so the same plan reads the same on every weekday. 1.00 means this week matches your usual. Pulse also checks whether Fitness is more than 10% above or below where it was 28 days ago. |
| `howItWorks:trainingBalance.s2R0Detail` | Below 0.80, or Fitness down more than 10% in 28 days: you are training less than you used to. |
| `howItWorks:trainingBalance.s2R1Detail` | From 0.80 to 1.25: this week is close to your usual. |
| `howItWorks:trainingBalance.s2R2Detail` | From 1.25 to 1.45: about one and a half to two times your usual load. |
| `howItWorks:trainingBalance.s2R3Term` | Very high |
| `howItWorks:trainingBalance.s2R3Detail` | 1.45 and above: more than double your usual load. |
| `howItWorks:trainingBalance.s3P0` | Training load needs about two weeks of days with your band on. Days without it are left out, not counted as rest. It compares you with yourself, so it says nothing about whether your usual load suits your goals, and it does not predict injury. |
| `howItWorks:trainingReadiness.s0R3Detail` | Your Training Load ratio: this week against your usual. |
| `howItWorks:trainingReadiness.s1P0` | แก้เฉพาะช่วง load: "load ratio 100 from 0.8 to 1.25, falling to 30 at 1.7, and 90 under 0.8" |
| `howItWorks:trainingReadiness.s1P2` | แก้ท้ายประโยค: "and 15% more with a load ratio of 1.25 or more" |
| `howItWorks:trainingStatus.s0R0Detail` | Your Training Load ratio, and whether this week's load is falling (under 90% of a week ago). |
| `howItWorks:trainingStatus.s1P0` | แทน 1.5 ด้วย 1.25 ทั้งสามแห่งที่พูดถึงอัตราส่วน (ห้ามแตะ "1.5 a month" ของ VO2 max) |
| `howItWorks:trainingStatus.s3P0` | แก้ "about 3 weeks" เป็น "about 2 weeks" |
| `howItWorks:strainTarget.s0R1Detail` | Averaged into a base, the newest days counting most; a day you didn't wear your band is left out. |
| `howItWorks:strainTarget.s1P0` | แทนประโยคแรก: "The base is the average of those days, each counting three quarters of the one after it." |
| `howItWorks:strainTarget.s3P0` | แทนประโยคท้าย: "Weighted that way, the base comes to 48.0." |
| `howItWorks:strainTarget.s3P1` | Today's Recovery is 72%, so the centre is 48.0 × 1.13 = 54.3. The range runs from 54.3 − 8.6 to 54.3 + 24.4: a target of 46 - 79%. With the same history and a Recovery of 30%, the centre drops to 42.2 and the target to 36 - 58%. |
| `howItWorks:strainTarget.s4P0` | แก้ประโยคแรก: "With fewer than 7 measured days in the last 14, the range reads as an estimate." |
| `health:load.pushing` / `pushingBody` | Pushing / Your load is well above your usual. Keep the next days easier if you feel it. |
| `health:load.highRisk` / `highRiskBody` | Very high / Your load is more than double your usual. Build up more gradually. |
| `health:load.detrainingBody` | You are training less than you used to. |
| `health:fitness.noLoad` | Needs about two weeks of days with your band on. |
| `health:fitness.ffsCaption` | Fitness is your average load over about six weeks, Fatigue over about one. Form is the difference. |
| `health:fitness.loadInfo` | Your last week of workout load against your last six weeks. 0.8 to 1.25 is close to your usual; 1.45 and above is more than double it. |

ตัวเลขในตัวอย่างของ `trainingLoad.s3P1` คำนวณจาก 14 วันในข้อความเดิม (30, 45, 0, 50, 40, 35, 55, 45, 60, 0, 50, 55, 40, 65) ได้ Fatigue 44.5 และ Fitness 41.4

ข้อความ insight ใน `reports.json` (`balance.*`) และคำแนะนำของโค้ช (`trainingGuidance`) ใช้รหัสเดิม ไม่ต้องแก้ key แต่ให้ตรวจว่าไม่มีคำว่า injury

### 7.3 เอกสาร

- `docs/engine.md`: เพิ่มใน Fixes ว่า Cardio Load และฐานของ Target Strain ต่างจาก study ตาม ADR 0006
- `docs/design/spec.md`: บรรทัด 174, 2265 (ช่วงของไม้บรรทัด 0.8–1.25–1.45) และ 1270 (เพิ่ม tone alert)
- `CONTEXT.md` หัวข้อ Load: เพิ่มว่า Training load คือค่าเฉลี่ยของวันที่วัดได้ และ "_Avoid_: ACWR, injury risk"

## 8. เสร็จเมื่อ

- [ ] ซ้อมคงที่ได้ 1.00 ตั้งแต่วันแรก และแผนที่ซ้ำทุกสัปดาห์มีสถานะเดียว (เทสต์ในข้อ 6.1)
- [ ] ไม่ได้ใส่นาฬิกาหนึ่งสัปดาห์แล้วอัตราส่วนกับ Strain Target ไม่ขยับ
- [ ] `grep -rn "scoreTrainingLoad\|acwrStatus\|acwrTone(\|CARDIO_STATUS\|prevAcwr" src` ไม่พบอะไรนอกจากชื่อ field `acwrTone` ของ view model และคอมเมนต์ประวัติของ hash ใน `pipeline.test.ts`
- [ ] ป้ายใน Fitness, Health hub และ `loadStatus` ของโค้ชมาจาก `loadChip` ที่เดียว และไม้บรรทัดวาดจาก `LOAD_BANDS`
- [ ] ไม่มีข้อความบนจอที่บอกว่าอัตราส่วนนี้ทำนายการบาดเจ็บ
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน รวมถึง hash ใหม่และการแปลครบ 8 ภาษา
- [ ] เปิดหน้า Fitness, Health, Activity และรายงานรายสัปดาห์บนเครื่องจริงแล้วตัวเลขตรงกัน

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **คำว่า High risk**: แผนเสนอเปลี่ยนเป็น "Very high" เพราะหลักฐานเรื่องการบาดเจ็บไม่พอ ถ้าอยากคงคำเดิมให้ตัดเฉพาะประโยคเรื่องความเสี่ยง
- **ตอบสนองช้าลง**: เพิ่มภาระสองเท่าแล้วป้ายเปลี่ยนวันที่ 7 (วันนี้วันที่ 3) ถ้าอยากเร็วขึ้นให้ลด `RATIO_DAYS` เป็น 4 ป้ายจะเปลี่ยนวันที่ 5 แต่แผนที่ซ้อมเฉพาะเสาร์อาทิตย์จะกลับมาแกว่งระหว่าง 0.86–1.14
- **เกณฑ์ 12 ชั่วโมง**: คนที่ใส่นาฬิกาเฉพาะเวลางานจะไม่มีวันพักเลย สถานะจะอยู่ที่ calibrating ซึ่งตรงกับความจริงว่าแอปไม่รู้ว่าวันนั้นไม่ได้ซ้อม
- **ข้อมูลตัวอย่างไม่ใช่คนจริง**: ค่าคงที่ใน 3.3 มาจากแผนซ้อมจำลอง ควรดูสถานะย้อนหลังบนเครื่องของเจ้าของหนึ่งรอบก่อนปล่อย ถ้าช่วง productive แคบเกินไปให้ปรับ `TREND_PCT` ก่อนแตะ `LOAD_BANDS`
- **Training Readiness** ยังใช้น้ำหนักและเกณฑ์ที่ halo เดาไว้ (คอมเมนต์ในไฟล์เขียนว่า guess) phase นี้เปลี่ยนเฉพาะส่วนภาระ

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

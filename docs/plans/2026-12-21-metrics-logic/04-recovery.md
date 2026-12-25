# Phase 04: สูตร Recovery ใหม่

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-23 ใน [pahnkcn/pulse-mobile#12](https://github.com/pahnkcn/pulse-mobile/pull/12) (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง Recovery เป็นตัวเลขหลักของแอป และเป็นตัวป้อนของ Strain Target กับ Training Load |
| ต้องทำ phase ไหนก่อน | 03 (ชีพจรขณะพักสเกลเดียวและอุณหภูมิผิวหนังที่ถูกต้อง) ตรวจว่าลงแล้วด้วย `ls src/core/engine/maxHr.ts` |
| SCORING_VERSION | เพิ่มหนึ่ง (40 → 41 ถ้าลงต่อจาก 03) |
| ADR | ต้องเพิ่ม `docs/adr/0003-recovery-on-robust-baselines.md` เพราะต่างจาก study สี่จุด |
| ไฟล์หลัก | `src/core/engine/recovery.ts`, `src/pipeline/engine.ts`, `src/pipeline/stage2.ts`, `src/pipeline/scores.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

น้ำหนักของ Recovery (HRV 40%, ชีพจรขณะพัก 30%, Sleep Performance 30%) สมเหตุสมผลและแผนนี้คงไว้ ส่วนที่ควรเปลี่ยนคือวิธีแปลง HRV กับชีพจรขณะพักเป็นคะแนน 0–100 ซึ่งวันนี้ชนเพดานหรือพื้นเกือบทุกสามวัน และแกว่งแรงจากการเปลี่ยนแปลงเล็กน้อย

เปลี่ยนสี่อย่าง:

1. เทียบ HRV บนสเกล ln แทนมิลลิวินาทีดิบ
2. ใช้ baseline แบบทนค่าผิดปกติที่มีอยู่แล้วในโค้ด (`src/core/scoring/baselines.ts`) แทนค่าเฉลี่ย 60 วันแบบแบน และมีค่าต่ำสุดของส่วนเบี่ยงเบน
3. ใช้เส้นโค้งที่ค่อย ๆ อิ่มตัวแทนเส้นตรงที่ตัดที่ ±1 SD
4. อัตราหายใจที่ต่ำกว่าปกติไม่บวกคะแนนอีก

## 2. ปัญหาและหลักฐาน

สูตรวันนี้ (`src/core/engine/recovery.ts:9–66`): `z = (ค่าคืนนี้ − ค่าเฉลี่ย 60 วัน) / SD` แล้วแปลง z ช่วง −1 ถึง 1 เป็น 0–100 แบบเส้นตรง นอกช่วงนี้เป็น 0 หรือ 100

**2.1 ชนเพดานบ่อยมาก** ประมาณหนึ่งในสามของคืนปกติอยู่นอก ±1 SD บนข้อมูลตัวอย่าง ส่วนของ HRV ชน 0 หรือ 100 อยู่ 37% ของวัน และส่วนของชีพจรขณะพัก 39% คืนที่ HRV สูงขึ้นมากกับสูงขึ้นนิดเดียวจึงได้คะแนนเท่ากัน

**2.2 เปลี่ยน 1 bpm แล้ว Recovery ขยับ 15 คะแนน** คนที่ชีพจรนิ่งมาก (58 ± 1) คืนที่ได้ 57 ได้ +15 คะแนน คืนที่ได้ 59 เสีย 15 คะแนน ทั้งที่ค่าจากนาฬิกาเป็นจำนวนเต็มและคลาดได้ราว 1 bpm อยู่แล้ว

**2.3 คืนแรก ๆ แกว่งสุดขั้ว** มีแค่สองคืนก็คำนวณ SD แล้ว โดยไม่มีค่าต่ำสุด

| สองคืนก่อน | คืนนี้ (Sleep Performance 75) | Recovery วันนี้ | สูตรใหม่ |
|---|---|---|---|
| HRV 45, 46 ชีพจร 58, 59 | HRV 47 ชีพจร 58 | 88.1 | 66.1 |
| HRV 45, 46 ชีพจร 58, 59 | HRV 44 ชีพจร 60 | 22.5 | 43.0 |

ต่างกัน 3 ms กับ 2 bpm แต่ได้เขียวกับแดง

**2.4 HRV ดิบเบ้ขวา** จาก 50 ms ขึ้นไป 60 กับลงมา 40 ห่างเท่ากันในหน่วย ms แต่ในทางสรีรวิทยาการลดลงแรงกว่า (ln เปลี่ยน +0.18 กับ −0.22) งานวิจัยและโค้ดเดิมของ halo จึงใช้ ln

**2.5 คืนที่ผิดปกติลาก baseline ไป 60 วัน** ค่าเฉลี่ยแบบแบนให้น้ำหนักคืนป่วยเมื่อสองเดือนก่อนเท่าเมื่อคืน และไม่มีการจำกัดค่าสุดโต่ง

**2.6 หายใจช้าลงแล้วได้คะแนนเพิ่ม** `rrAdjust` ให้ −10 ถึง +10 ข้อความในแอปบอกคนละอย่างสองที่: `howItWorks.recovery.s0R3Detail` บอกว่าสูงกว่าปกติเท่านั้นที่ถูกหัก ส่วน `s1R3Detail` บอก "up or down" ไม่มีหลักฐานว่าอัตราหายใจที่ต่ำกว่าปกติแปลว่าฟื้นตัวดีกว่า

**2.7 นิยาม SD ไม่เท่ากันทุกค่า** `POOLING` ใน `src/core/engine/days.ts:63–70` ทำให้ HRV กับอุณหภูมิใช้ SD แบบประชากร ส่วนชีพจรกับอัตราหายใจใช้แบบตัวอย่าง ต่างกัน 1.41 เท่าที่ 2 คืน และ 1.05 เท่าที่ 10 คืน

**2.8 baseline ของ halo มีกับดักที่ต้องเลี่ยง** `update()` ปฏิเสธค่าที่ห่างเกิน 5 เท่าของ spread ทุกคืน โดยไม่ขยับ baseline เลย ถ้าระดับเปลี่ยนถาวรแรงพอ (เริ่มยาเบต้าบล็อกเกอร์ เปลี่ยนรุ่นนาฬิกา) จะไม่มีวันเรียนรู้ค่าใหม่ ผลจากการรันโมดูลจริง หลังนิ่งที่ 58 bpm 60 คืนแล้วเปลี่ยนเป็น 72 ถาวร:

| คืนหลังเปลี่ยน | มีตัวกรองค่าสุดโต่ง (ค่าเริ่มต้น) | ปิดตัวกรอง |
|---|---|---|
| 7 | 58.0 | 61.1 |
| 30 | 58.0 | 68.6 |
| 60 | 58.0 | 71.0 |
| 120 | 58.0 | 71.9 |

ปิดตัวกรองแล้วคืนเดียวที่ 85 bpm ขยับ baseline แค่ 58.3 → 58.6 เพราะยังมีการจำกัดที่ 3 เท่าของ spread อยู่ แผนนี้จึงปิดตัวกรองสำหรับ Recovery

## 3. ความรู้ที่ต้องใช้

**ทำไมใช้ ln(RMSSD)** การแจกแจงของ RMSSD เบ้ขวา การแปลง ln ทำให้สมมาตรและทำให้ "เปลี่ยน 10%" มีความหมายเท่ากันทุกคน เป็นวิธีที่คู่มือใช้งานจริงแนะนำ ([Australian Institute of Sport](https://www.ais.gov.au/__data/assets/pdf_file/0013/1130260/HRV-BPG_FINAL.pdf), [PMC5721172](https://pmc.ncbi.nlm.nih.gov/articles/PMC5721172/))

**baseline แบบทนค่าผิดปกติ** `src/core/scoring/baselines.ts` เก็บ state `{ baseline, spread, nValid, nightsSinceUpdate, status }` และพับทีละคืน

- ค่ากลางเป็นค่าเฉลี่ยถ่วงน้ำหนักแบบเอกซ์โพเนนเชียล ครึ่งชีวิต 21 คืนสำหรับ ln HRV (`recoveryHRVLnCfg`) และ 14 คืนสำหรับค่าอื่น แต่ละคืนถูกจำกัดไว้ที่ 3 เท่าของ spread
- `sigma(b) = 1.253 × spread` คือ SD ที่แปลงจากค่าเบี่ยงเบนสัมบูรณ์เฉลี่ย
- `floorSpread` คือค่าต่ำสุดของ spread ทำให้คนที่นิ่งมากไม่ถูกขยายสัญญาณรบกวน

| ค่า | cfg | floorSpread | σ ต่ำสุด |
|---|---|---|---|
| ln HRV | `recoveryHRVLnCfg` | 0.08 | 0.10 (ราว 10%) |
| ชีพจรขณะพัก | `restingHRCfg` | 2 | 2.5 bpm |
| อัตราหายใจ | `respCfg` | 0.5 | 0.63 ครั้ง/นาที |
| อุณหภูมิผิวหนังเทียบค่าฐาน | `healthMonitorConfig.skinTempDevCfg` | 0.3 | 0.38 °C |

status เป็น `trusted` เมื่อมี 14 คืน และเป็น `stale` เมื่อขาดเกิน 14 คืน

**ใครใช้ baseline พวกนี้อยู่แล้ว** `stage2.ts:138–142` พับ `f.hrvB`, `f.hrvLnB`, `f.rhrB`, `f.respB`, `f.skinB` ทุกวัน แต่ไม่มีใครอ่านแล้วตั้งแต่ Pulse engine มาแทน แผนนี้ย้ายมาไว้ใน Fold ของ engine และลบตัวเก่า

**เส้นโค้ง** `100 / (1 + e^(−2z))`

| z | −2 | −1 | −0.5 | 0 | 0.5 | 1 | 2 |
|---|---|---|---|---|---|---|---|
| วันนี้ | 0 | 0 | 25 | 50 | 75 | 100 | 100 |
| ใหม่ | 2 | 12 | 27 | 50 | 73 | 88 | 98 |

ช่วงกลางแทบเท่าเดิม ต่างกันที่ปลาย จึงไม่ทำให้คนส่วนใหญ่งง

**อัตราหายใจ** คนสุขภาพดี 90% อยู่ที่ 11.8–19.2 ครั้งต่อนาที และค่าจะสูงขึ้นเมื่อป่วย ([Natarajan และคณะ](https://pmc.ncbi.nlm.nih.gov/articles/PMC8443549/)) ไม่มีเกณฑ์ที่ผ่านการพิสูจน์สำหรับการหักแบบด้านเดียว ตัวเลข "เริ่มหักที่ +1 SD, SD ละ 5 คะแนน สูงสุด 10" เป็นการออกแบบ ให้เขียนใน ADR ตามตรง

**มติเดิมที่เกี่ยวข้อง** `docs/engine.md` ข้อ fix 17: แสดง Recovery ตั้งแต่วันแรกที่คำนวณได้ และติดป้าย Provisional จนกว่าจะครบ 60 วัน แผนนี้คงส่วนแรก แต่เปลี่ยน 60 วันเป็น "baseline ทั้งสองมีครบ 14 คืน" เพราะหน้าต่างแบบ 60 วันไม่มีแล้ว

## 4. โค้ดที่จะแก้

### 4.1 สูตร: `src/core/engine/recovery.ts` (แทนทั้งไฟล์)

ก่อน (ส่วนที่เปลี่ยน):

```ts
export function compUp(cur: number, b: Agg): number {
  const z = b.sd === 0 ? 0 : (cur - b.avg) / b.sd;
  return z < -1 ? 0 : (Math.min(z, 1) * 0.5 + 0.5) * 100;
}
export const rrAdjust = (cur: number, b: Agg) => (compDown(cur, b) - 50) * 0.2;
// parts: hrv: compUp(a.hrv, a.hrvBase), rhr: compDown(a.rhr, a.rhrBase), resp: rrAdjust(…), temp: tempAdjust(…)
```

หลัง:

```ts
// Recovery, 1–100: 0.4·HRV + 0.3·resting HR + 0.3·Sleep Performance, less what a raised respiratory rate or skin
// temperature takes off (docs/adr/0003, which leaves the reference study, recovery-stress-energy.md § Recovery, on three
// points: HRV is judged as ln(RMSSD), each vital against the robust baselines in core/scoring/baselines.ts, and a vital's
// part follows a smooth curve instead of a line cut off at ±1 SD). SpO2 is left out: Fitbit does not write it to Health
// Connect.
import { sigma } from "@/core/scoring/baselines";
import type { BaselineState } from "@/core/scoring/types";
import { clamp } from "./math";

/** A reading against its baseline, in SDs. The baseline's spread has a floor, so a quiet week can't turn 1 bpm into 1 SD. */
export const zOf = (x: number, b: BaselineState): number => (x - b.baseline) / sigma(b);

/** 0–100 from a z-score: 50 at the baseline, 88 one SD better, 12 one SD worse. It flattens out and never pins. */
export const squash = (z: number): number => 100 / (1 + Math.exp(-2 * z));

/** Points a raised respiratory rate takes off: none up to +1 SD, 5 for each SD past it, at most 10. A low one adds nothing. */
export const respAdjust = (z: number): number => -clamp((z - 1) * 5, 0, 10);

/** Points a raised skin temperature takes off: 30·atan(z / 10), so 3 at one SD and 9 at three. A low one adds nothing. */
export const tempAdjust = (z: number): number => -30 * Math.atan(Math.max(0, z) / 10);

/** The baselines over the nights before: HRV's in ln(ms). A baseline without a single night yet is null or has nValid 0. */
export type RecoveryBaselines = { lnHrv: BaselineState | null; rhr: BaselineState | null; resp: BaselineState | null; temp: BaselineState | null };

export type RecoveryInput = {
  /** ln of the night's HRV, ms. */
  lnHrv: number | null;
  rhr: number | null;
  sleepScore: number | null;
  resp?: number | null;
  /** Skin temperature against the source's own baseline, °C. */
  temp?: number | null;
  base: RecoveryBaselines;
};

export type RecoveryMissing = "hrv" | "hrvBaseline" | "rhr" | "rhrBaseline" | "sleepScore";

export type RecoveryResult =
  | { value: number; parts: { hrv: number; rhr: number; sleep: number; resp: number; temp: number } }
  | { value: null; missing: RecoveryMissing[] };

/** A baseline with at least one night in it. */
const known = (b: BaselineState | null): b is BaselineState => b != null && b.nValid > 0;

/** The score, or what it lacks (HRV, resting HR, their baselines, the Sleep Score; the adjustments never gate). */
export function recovery(a: RecoveryInput): RecoveryResult {
  const { base } = a;
  const missing: RecoveryMissing[] = [];
  if (a.lnHrv == null) missing.push("hrv");
  if (!known(base.lnHrv)) missing.push("hrvBaseline");
  if (a.rhr == null) missing.push("rhr");
  if (!known(base.rhr)) missing.push("rhrBaseline");
  if (a.sleepScore == null) missing.push("sleepScore");
  if (missing.length) return { value: null, missing };
  const parts = {
    hrv: squash(zOf(a.lnHrv!, base.lnHrv!)),
    rhr: squash(-zOf(a.rhr!, base.rhr!)),
    sleep: a.sleepScore!,
    resp: a.resp != null && known(base.resp) ? respAdjust(zOf(a.resp, base.resp)) : 0,
    temp: a.temp != null && known(base.temp) ? tempAdjust(zOf(a.temp, base.temp)) : 0,
  };
  const sum = parts.hrv * 0.4 + parts.rhr * 0.3 + parts.sleep * 0.3 + parts.resp + parts.temp;
  return { value: clamp(sum, 1, 100), parts };
}

/** Recovery bands: high from 67, medium from 34 (reference study, shared-machinery.md § G09). */
export const recoveryBand = (v: number) => (v >= 67 ? "high" : v >= 34 ? "medium" : "low");
```

### 4.2 baseline ใน Fold: `src/pipeline/engine.ts`

```ts
// newEngineFold: Recovery's own baselines. DayAggRow keeps only averageHRV and inactiveHR.
base: { lnHrv: null, rhr: null, resp: null, temp: null } as RecoveryBaselines,

// foldEngineDay, before: push(e.aggs, { restingHRV: …, averageHRV: …, restingHR: …, inactiveHR: …, resp: …, temp: … }, 60)
// after:
// The hard-outlier gate stays off: with it, a lasting change of level past 5 spreads (a new watch, a new medicine) is
// rejected every night and never learned. Winsorising at 3 spreads already bounds what one odd night can do.
const learn = (b: BaselineState | null, x: number | null, cfg: MetricCfg) => update(b, x, cfg, false);
e.base = {
  lnHrv: learn(e.base.lnHrv, lnHrv(d.dm?.hrvMs ?? null), recoveryHRVLnCfg),
  rhr: learn(e.base.rhr, d.rhr, restingHRCfg),
  resp: learn(e.base.resp, d.dm?.respBpm ?? null, respCfg),
  temp: learn(e.base.temp, tempDelta(d), healthMonitorConfig.skinTempDevCfg),
};
push(e.aggs, { averageHRV: a?.averageHRV ?? null, inactiveHR: a?.inactiveHR ?? null }, 60);
```

แล้วลบ `f.hrvB`, `f.hrvLnB`, `f.rhrB`, `f.respB`, `f.skinB` ออกจาก `newFold` (`scores.ts`) กับห้าบรรทัดที่อัปเดตมันใน `stage2.ts:137–142` พร้อม import ที่ไม่ใช้แล้ว

### 4.3 แถวที่เก็บ: `scoreEngineRecovery` ใน `src/pipeline/engine.ts`

```ts
// before
const pool = (k: keyof DayAggRow) => baseline(e.aggs.map((x) => x[k]), POOLING[k]);
const base = { hrv: pool("restingHRV"), rhr: pool("restingHR"), resp: pool("resp"), temp: pool("temp") };
const r = recovery({ hrv, hrvBase: base.hrv, rhr, rhrBase: base.rhr, sleepScore: sleep.score, resp, respBase: base.resp, temp, tempBase: base.temp });
const ok = r.value != null && calibrated(first, today, e.recoveryDays + 1, RECOVERY_CALIBRATION_DAYS);

// after
const { base } = e;
const r = recovery({ lnHrv: lnHrv(hrv), rhr, sleepScore: sleep.score, resp, temp, base });
const settled = r.value != null && isTrusted(base.lnHrv!) && isTrusted(base.rhr!);
```

ค่าที่เก็บในแถวเปลี่ยนตาม:

```ts
provisional: value != null && !settled,
stale: (["hrv", "rhr", "resp", "skinTemp"] as const).filter(
  (k) => terms.includes(k) && { hrv: base.lnHrv, rhr: base.rhr, resp: base.resp, skinTemp: base.temp }[k]?.status === "stale",
),
baselines: { hrv: summaryMs(base.lnHrv), rhr: summary(base.rhr), resp: summary(base.resp), skinTemp: summary(base.temp) },
hrvZ: hrv != null && base.lnHrv?.nValid ? roundHalfAway(zOf(lnHrv(hrv)!, base.lnHrv), 2) : null,
```

```ts
/** A baseline as the screens show it: its centre and σ. */
const summary = (b: BaselineState | null): BaselineSummary =>
  b && b.nValid > 0 ? { mean: roundHalfAway(b.baseline, 2), sd: roundHalfAway(sigma(b), 3), status: b.status, nValid: b.nValid } : null;

/** HRV's baseline is kept in ln(ms); shown in ms, its centre is the geometric mean and its σ the same share of it. */
const summaryMs = (b: BaselineState | null): BaselineSummary => {
  if (!b || b.nValid === 0) return null;
  const mean = Math.exp(b.baseline);
  return { mean: roundHalfAway(mean, 2), sd: roundHalfAway(mean * sigma(b), 3), status: b.status, nValid: b.nValid };
};
```

`drivers()` รับ `RecoveryBaselines` แทน `Agg` แล้วแปลงค่ากลางของ HRV กลับเป็น ms ด้วย `Math.exp` ก่อนแสดง ส่วนที่เหลือของฟังก์ชันไม่เปลี่ยน เพราะคะแนนของแต่ละตัวยังวัดจากระยะห่างจาก 50 เหมือนเดิม

`recoveryFirst` และ `recoveryDays` ใน Fold กับ `RECOVERY_CALIBRATION_DAYS` (`src/core/engine/baselines.ts:96`) ไม่มีใครใช้แล้ว ให้ลบ และตัด "Recovery 60 days" ออกจากคอมเมนต์ของ `calibrated` ในไฟล์เดียวกัน

### 4.4 ผู้อ่านที่ได้รับผลโดยไม่ต้องแก้โค้ด

| ผู้อ่าน | ผล |
|---|---|
| `contributors` (`src/queries/recovery.ts:100`) | baseline แสดงเมื่อมีอย่างน้อย 4 คืน และป้าย stale baseline ทำงานจริงเป็นครั้งแรก |
| Journal impact (`hrvZ`) | หน่วยยังเป็น SD จาก baseline แต่อยู่บนสเกล ln |
| Heart rhythm (`heartRhythmExtras.ts:26`, เกณฑ์ 0.5) | ความหมายเดิม |
| Strain Target, Training Load, รายงาน | ค่าขยับตาม Recovery |

## 5. ขั้นตอนทำ

1. เขียน `recovery.test.ts` ใหม่และ `recoveryBaselines.test.ts` (หัวข้อ 6) ให้ไม่ผ่านก่อน
2. แทน `recovery.ts` แล้วแก้ `engine.ts` ตาม 4.2–4.3
3. ลบ baseline ห้าตัวที่ไม่มีคนอ่านใน `scores.ts` และ `stage2.ts`
4. แก้เทสต์เดิมสองจุด: `pipeline.test.ts:579–585` (Provisional ถึงวันที่ 13 และไม่ Provisional วันที่ 14) และ `checkpoint.test.ts:89` (`delete cp.fold.hrvB` → `delete cp.fold.nights`)
5. ทำตามภาคผนวก B คอลัมน์ที่ควรขยับ: `recovery`, `health_monitor` (เฉพาะป้าย stale), `strain_target`, `training_load`, `scoring_version`, `reports`
6. เขียน ADR และแก้ข้อความตามหัวข้อ 7

## 6. เทสต์

`src/core/engine/recovery.test.ts` (แทนทั้งไฟล์):

```ts
import { describe, expect, it } from "vitest";
import type { BaselineState } from "@/core/scoring/types";
import { recovery, respAdjust, squash, tempAdjust, zOf } from "./recovery";

/** A settled baseline whose σ is `sd` (the stored spread is σ / 1.253). */
const b = (baseline: number, sd: number): BaselineState => ({ baseline, spread: sd / 1.253, nValid: 30, nightsSinceUpdate: 0, status: "trusted" });
const base = { lnHrv: b(Math.log(50), 0.2), rhr: b(58, 3), resp: b(15, 0.7), temp: b(0, 0.4) };

describe("components", () => {
  it("place z on a curve that is steepest at the baseline and never reaches 0 or 100", () => {
    expect(squash(0)).toBe(50);
    expect(squash(1)).toBeCloseTo(88.08, 2);
    expect(squash(-1)).toBeCloseTo(11.92, 2);
    expect(squash(2.5)).toBeLessThan(100);
    expect(squash(-2.5)).toBeGreaterThan(0);
  });

  it("a raised respiratory rate or skin temperature only lowers the score; a low one is neutral", () => {
    expect([-2, 0, 1, 2, 3, 5].map(respAdjust).map(Math.abs)).toEqual([0, 0, 0, 5, 10, 10]);
    expect(Math.abs(tempAdjust(-1))).toBe(0);
    expect(tempAdjust(1)).toBeCloseTo(-2.99, 2);
    expect(tempAdjust(3)).toBeCloseTo(-8.74, 2);
  });
});

describe("recovery", () => {
  it("golden: HRV half an SD up, resting HR at baseline, sleep 80, respiration two SDs up", () => {
    // 0.4 · 73.11 + 0.3 · 50 + 0.3 · 80 − 5 = 63.24
    const r = recovery({ lnHrv: Math.log(50) + 0.1, rhr: 58, sleepScore: 80, resp: 16.4, base });
    expect(r.value).toBeCloseTo(63.24, 1);
  });

  it("a 1 bpm change in resting HR moves it by a few points, not by fifteen", () => {
    const at = (rhr: number) => recovery({ lnHrv: Math.log(50), rhr, sleepScore: 75, base }).value!;
    expect(at(57) - at(58)).toBeGreaterThan(0);
    expect(at(57) - at(58)).toBeLessThan(6);
  });

  it("tells a very good morning from a good one", () => {
    const at = (z: number) => recovery({ lnHrv: Math.log(50) + 0.2 * z, rhr: 58, sleepScore: 75, base }).value!;
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(-2)).toBeLessThan(at(-1));
  });

  it("lists what it lacks; a baseline without a night counts as lacking and the adjustments never gate", () => {
    const none = { lnHrv: null, rhr: { ...b(75, 2), nValid: 0 }, resp: null, temp: null };
    expect(recovery({ lnHrv: null, rhr: 60, sleepScore: null, base: none })).toEqual({ value: null, missing: ["hrv", "hrvBaseline", "rhrBaseline", "sleepScore"] });
    expect(recovery({ lnHrv: Math.log(50), rhr: 58, sleepScore: 70, resp: null, base: { ...base, resp: null } }).value).toBeCloseTo(56);
  });

  it("clamps to [1, 100]", () => {
    expect(recovery({ lnHrv: 2, rhr: 99, sleepScore: 0, temp: 9, base }).value).toBe(1);
  });

  it("z is measured on the baseline's floored spread", () => {
    expect(zOf(61, b(58, 3))).toBeCloseTo(1);
  });
});
```

`src/pipeline/recoveryBaselines.test.ts` (ใหม่):

```ts
// Recovery's baselines in the fold: a lasting change of level is learned, a single odd night barely counts.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type Metrics, type Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline, type RecoveryRow } from "@/pipeline";

const TZ = "UTC";
const TODAY = "2026-10-07";
const PROFILE: Profile = { birthDate: "1990-06-01", sex: "male", maxHr: null, heightCm: 180, timeZone: TZ };

/** `days` nights of 8 h; HRV 50 ms ± 8 %, resting HR from `rhrAt(i)`. */
async function recoveries(days: number, rhrAt: (i: number) => number) {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  const first = addDays(TODAY, 1 - days);
  const metrics: Metrics[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(first, i);
    const wake = localMidnight(day, TZ) + 7 * 3600;
    const bed = wake - 8 * 3600;
    await store.upsertSessions(
      [{ id: `s-${day}`, day, startTs: bed, endTs: wake, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: 480, awakeMin: 0, deepMin: 80, lightMin: 290, remMin: 110 }],
      [
        { sessionId: `s-${day}`, startTs: bed, endTs: bed + 80 * 60, stage: "deep" },
        { sessionId: `s-${day}`, startTs: bed + 80 * 60, endTs: bed + 190 * 60, stage: "rem" },
        { sessionId: `s-${day}`, startTs: bed + 190 * 60, endTs: wake, stage: "light" },
      ],
    );
    await store.putHr(Array.from({ length: 480 }, (_, m) => ({ ts: bed + m * 60, bpm: 55 })));
    metrics.push({ ...emptyMetrics(day), hrvMs: 50 * (1 + 0.08 * Math.sin(i * 2.1)), rhrBpm: rhrAt(i), respBpm: 15 });
  }
  await store.upsertMetrics(metrics);
  await runPipeline(store, PROFILE, { today: TODAY });
  return Promise.all(metrics.map(async (m) => (await store.getScores(m.day))!.recovery as RecoveryRow));
}

describe("Recovery's baselines", () => {
  it("learn a lasting change of level instead of judging every later night against the old one", async () => {
    const rows = await recoveries(100, (i) => (i < 40 ? 58 : 72) + (i % 3) - 1);
    expect(rows[39].baselines.rhr!.mean).toBeCloseTo(58, 0);
    expect(rows[99].baselines.rhr!.mean).toBeGreaterThan(70);
  });

  it("barely move on one odd night", async () => {
    const rows = await recoveries(42, (i) => (i === 40 ? 85 : 58 + (i % 3) - 1));
    expect(Math.abs(rows[41].baselines.rhr!.mean - rows[40].baselines.rhr!.mean)).toBeLessThan(0.5);
  });

  it("are Provisional until both HRV's and resting HR's hold 14 nights", async () => {
    const rows = await recoveries(20, () => 58);
    expect(rows[0]).toMatchObject({ value: null, reason: "calibrating" });
    expect(rows[1].value).toBeTypeOf("number");
    expect(rows[13].provisional).toBe(true);
    expect(rows[14].provisional).toBe(false);
  });
});
```

ผลตอนลองในสำเนา repo: typecheck ผ่าน เทสต์ฝั่ง pipeline, core, queries, coach, screens, live และ health เหลือไม่ผ่านแค่ golden fingerprint

hash ใหม่เมื่อทำต่อจาก phase 03: `recovery` `02adf34cc2020bd7`, `health_monitor` `5f44594395bacf37`, `strain_target` `0941153b029aac81`, `training_load` `40500ca42647dd98`, `scoring_version` `e098e7b9ab445581`, `reports` `c7711fae3ae4a72e`

ผลบนข้อมูลตัวอย่าง 176 วันที่มีคะแนน:

| ค่า | ก่อน | หลัง |
|---|---|---|
| เฉลี่ย ± SD | 60.0 ± 24.9 | 60.2 ± 19.0 |
| เขียว / เหลือง / แดง | 43 / 40 / 17% | 38 / 51 / 11% |
| เปลี่ยนจากวันก่อนเฉลี่ย (เปอร์เซ็นไทล์ 90) | 26.5 (54.3) | 20.9 (40.2) |
| ส่วน HRV / ชีพจรที่ชน 0 หรือ 100 | 37 / 39% | 5 / 0% |
| วันที่ติดป้าย Provisional | 60 | 13 |

30 วันจาก 176 วันเปลี่ยนสี

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

ADR ใหม่ `docs/adr/0003-recovery-on-robust-baselines.md`:

```markdown
# Recovery judges the night against a robust baseline, on a smooth curve

The reference study places HRV and resting heart rate on 0 to 100 by a straight line cut off at one standard deviation
of a flat 60-day average. About a third of ordinary nights fall outside one deviation, so those parts sat at 0 or 100 on
more than a third of the demo's days, one bpm could move Recovery by 15 points for a steady sleeper, and the second
night already read green or red. We leave the study on four points: HRV is judged as ln(RMSSD); each vital against a
winsorised running baseline whose spread has a floor; the part follows a logistic curve, 50 at the baseline, 88 one
deviation better, 12 one worse; and a low respiratory rate adds nothing. The weights (40, 30, 30) and the bands stay.

## Considered options

- **Keep the line and widen it to two deviations.** It still pins one night in twenty and flattens the middle, where most
  mornings are.
- **Keep the 60-day average and add a floor.** An illness two months ago then weighs as much as last night.
- **Use the baselines' outlier gate.** A lasting change past five spreads is then rejected every night and never learned.

## Consequences

- Fewer green and red mornings: on the demo 38, 51 and 11 % green, yellow and red, from 43, 40 and 17.
- Recovery is Provisional for 14 nights instead of 60 days.
- The respiratory penalty (from one deviation up, 5 points each, at most 10) is a design choice, not a published threshold.
```

| key | ข้อความอังกฤษที่เสนอ |
|---|---|
| `howItWorks.recovery.s0P0` | Pulse scores Recovery each morning from last night’s main sleep, comparing each vital with your own baseline: a running average and spread of your nights, where recent ones count most and one odd night counts little. |
| `howItWorks.recovery.s0R1Detail` | Fitbit’s resting heart rate for the day, in bpm. Lower is better. (ข้อความเดิม "mean heart rate while you slept" ผิดตั้งแต่ version 29) |
| `howItWorks.recovery.s1P0` | HRV and resting heart rate are each placed on 0 to 100 by how far last night sits from your baseline, in units of its usual spread: 50 at your baseline, 88 one spread better, 12 one spread worse. Changes count most near your baseline and less further out. HRV is compared as a percent change, not in ms. |
| `howItWorks.recovery.s1R3Detail` | Then up to 10 points down when it is clearly higher than usual; never up. |
| `howItWorks.recovery.s3P0` | แทน "is Provisional until your data spans 60 days" ด้วย "is Provisional until your baseline holds 14 nights" |
| `howItWorks.healthMonitor.s0R0Detail` | Fitbit’s resting heart rate for the day, in bpm. |
| `ui.infoCards.recoveryIntro` | แทน "the first two against your last 60 days" ด้วย "the first two against your own baseline" |
| `ui.infoCards.recoveryNote` | แทน "until your data spans 60 days" ด้วย "for your first 14 nights" |

- `docs/engine.md` ข้อ fix 17: เติมว่าเปลี่ยนเป็น 14 คืนตาม ADR 0003
- `src/coach/texts.ts:19`: ตรวจคำอธิบายหน่วยของ HRV journal effects ว่ายังตรง (SD จาก baseline)
- `docs/plans/2026-12-05-tier1-features-plan.md` หัวข้อ U1 (คืนที่ติดแท็กไม่นับใน baseline): หลัง phase นี้ จุดที่ต้องข้ามคือ `learn(...)` ใน `foldEngineDay` ส่งค่า null แทนค่าของคืนนั้น ไม่ใช่ `e.aggs`

## 8. เสร็จเมื่อ

- เทสต์ในหัวข้อ 6 ผ่าน และคอลัมน์ที่ขยับตรงกับรายการในขั้นตอนที่ 5
- `grep -rn "compUp\|rrAdjust\|RECOVERY_CALIBRATION_DAYS" src` ไม่เจออะไร
- หน้า Recovery แสดง baseline ของ HRV เป็น ms และคะแนนของแต่ละตัวรวมกันสอดคล้องกับคะแนนรวม

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

**ความชันของเส้นโค้ง (k)** แผนนี้เลือก 2 ตารางนี้จำลองคนสามแบบกับข้อมูลตัวอย่าง (เขียว/เหลือง/แดง เป็น %)

| k | z = +1 ได้ | ข้อมูลตัวอย่าง | คนทั่วไป | คนที่ค่านิ่ง | คนที่ค่าแกว่ง |
|---|---|---|---|---|---|
| 1.6 | 83 | 36/55/9 | 32/62/6 | 26/73/1 | 35/55/10 |
| **2** | **88** | **38/51/11** | **34/57/9** | **30/68/2** | **37/50/13** |
| 2.5 | 92 | 39/48/13 | 37/50/13 | 34/61/5 | 38/46/16 |
| 3 | 95 | 39/48/14 | 38/46/16 | 37/56/7 | 39/43/18 |

**ค่าต่ำสุดของ σ ชีพจรขณะพัก** ใช้ `restingHRCfg` เดิม (2.5 bpm) คนที่ค่านิ่งจะเห็นแดงแค่ 2% ถ้าลดเป็น 1.3 bpm จะเป็น 6% แต่การขยับ 1 bpm จะมีผลราวสองเท่า

**เรื่องที่ต้องบอกผู้ใช้** คะแนนย้อนหลังเปลี่ยน และวันที่เคยได้ 95+ จะน้อยลง ควรอยู่ใน release note

**Recovery ยังเก็บทศนิยมหนึ่งตำแหน่งแต่แสดงจำนวนเต็ม** ค่า 66.5–66.9 จึงแสดง 67% สีเหลือง phase 01 จัดการเรื่องนี้ที่ชั้นแสดงผล ไม่ต้องแก้ที่นี่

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

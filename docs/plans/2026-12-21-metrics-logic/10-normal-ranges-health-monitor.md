# Phase 10: ช่วงค่าปกติและ Health Monitor

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-24 (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง (แจ้งเตือนเรื่องสุขภาพผิดบ่อย) |
| ต้องทำ phase ไหนก่อน | 04 (ใช้ baseline ของ Recovery) |
| phase ที่รอไฟล์นี้ | ไม่มี |
| SCORING_VERSION | เพิ่มหนึ่ง (46 → 47 ถ้าลงต่อจาก 09) |
| ADR | ต้องเพิ่ม `docs/adr/0009-health-monitor-judges-by-recoverys-baselines.md` |
| ไฟล์หลัก | `src/core/engine/monitor.ts` (ใหม่), `src/pipeline/engine.ts`, `src/background/smart.ts`, `src/lib/trend.ts`, `src/lib/bands.ts`, `src/queries/common.ts`, `src/queries/trendView.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

แบ่งเป็นสองส่วนที่ลงแยก commit ได้: **ส่วน ก** Health Monitor (ข้อ 4.1–4.3 เปลี่ยนคะแนนที่เก็บ) และ **ส่วน ข** หน้าจอแนวโน้ม (ข้อ 4.4–4.6 ไม่ต้องเพิ่ม version)

## 1. สรุป

1. **Health Monitor ใช้ baseline เดียวกับ Recovery ± 2σ** จากคืนก่อนหน้าเท่านั้น วันนี้ใช้ ±1 SD ของ 30 คืนที่รวมคืนนี้ จึงขึ้นนอกช่วงราวสามในสี่ของคืนปกติ
2. **แจ้งเตือนเมื่อมีเหตุผล**: สองค่าออกนอกช่วงพร้อมกัน หรือค่าเดียวเกิน 3σ วันนี้ค่าเดียวเกินนิดเดียวก็แจ้ง
3. **สัปดาห์แรกบอกว่ากำลังเรียนรู้** แทนการตีว่าอยู่ในช่วงหรือนอกช่วงจากข้อมูลสองคืน
4. **สีดีหรือแย่ของแนวโน้มขึ้นเมื่อต่างเกินความแปรปรวนปกติ** วันนี้ทุกการเปลี่ยนแปลงที่ไม่ใช่ศูนย์มีสี
5. **"ช่วงปกติของคุณ" มีนิยามเดียวต่อค่า** วันนี้มีเจ็ดนิยาม

โครงเดิมที่ยังใช้: สัญญาณป่วยของ halo (`illness`), HRV เตือนเฉพาะด้านต่ำ (issue #112), แจ้งเตือนเฉพาะตอนระดับสูงขึ้น

## 2. ปัญหาและหลักฐาน

### 2.1 ช่วงแคบจนคืนปกติออกนอกช่วง

`engineMonitor` (`src/pipeline/engine.ts:681–699`) ใช้ค่าเฉลี่ย ± 1 SD ของ 30 คืนล่าสุด **รวมคืนที่กำลังตัดสิน** หน้าอธิบายบอกว่าตั้งใจ: "narrow on purpose: about a third of ordinary nights fall outside it" (`howItWorks:healthMonitor.s3P0`) แผนนี้เปลี่ยนการตัดสินใจนั้น

หนึ่งในสามเป็นต่อหนึ่งค่า แต่หน้าจอดูสี่ค่าพร้อมกัน จำลอง 1,500 คนที่ไม่มีอะไรผิดปกติ:

| คืนที่มีข้อมูลก่อนหน้า | มีอย่างน้อยหนึ่งค่านอกช่วง (วันนี้) | แบบใหม่ | เข้าเกณฑ์แจ้งเตือนใหม่ |
|---|---|---|---|
| 7–10 | 77–80% | 20–22% | 6% |
| 14–21 | 75–78% | 17–18% | 4% |
| 30–70 | 74–76% | 11–12% | 1% |

ข้อมูลตัวอย่าง 178 คืน: วันนี้ 118 คืน (66%) มีค่านอกช่วง แบบใหม่ 8 คืน

### 2.2 แจ้งเตือนทุกครั้งที่จากปกติเป็นนอกช่วง

`monitorAlert` (`src/background/smart.ts:132–139`) ส่งเมื่อระดับสูงขึ้นจาก clear เมื่อค่าเดียวก็พอ ข้อมูลตัวอย่างจึงได้ 40 ครั้งใน 180 วัน ข้อความคือ "This can be an early sign of illness or heavy strain" เกณฑ์ใหม่ได้ 3 ครั้ง

การแจ้งเตือนผิดบ่อยทำให้คนปิดหรือเลิกสนใจ รวมถึงครั้งที่จริง

### 2.3 ของที่ถูกอยู่แล้วโดนเขียนทับ

`healthMonitor()` ของ halo (`src/core/algorithms/healthMonitor.ts:62–93`) ใช้คืนก่อนหน้าและ ±2σ อยู่แล้ว แต่ `engineMonitor` เขียนทับช่วงและสถานะ ส่วน `googleRanges` (`src/pipeline/scores.ts:568–578`) ก็คำนวณช่วงจาก Google ที่ Health Connect ไม่เคยส่ง แล้วโดนทับเช่นกัน

### 2.4 สีของแนวโน้มไม่มีเกณฑ์

- ป้าย "+2 ms vs. the 7 days before" ใช้ `deltaTone(direction, delta, 0)` (`src/screens/trends/parts.tsx:134`, `TrendViewChart.tsx:256`, `TrendChart.tsx:125`, `src/queries/trendView.ts:395`) ต่างกัน 0.1 ก็เป็นเขียวหรือเหลือง
- แถวที่มีค่าเฉลี่ยแต่ไม่มี SD ก็เช่นกัน เพราะ `deltaTone` ใช้ `sd = 0` เป็นค่าเริ่มต้น (`src/lib/bands.ts:161`)
- ประโยคสรุปรายสัปดาห์ผิดอีกทาง: เอาค่าเฉลี่ย 7 วันไปเทียบช่วง ±1 SD ของรายวัน ซึ่งค่าเฉลี่ยแทบไม่มีทางออก ถ้าทั้งสัปดาห์สูงขึ้นจริง 1 SD ประโยคยังบอกว่า "within your usual range" สองในสามครั้ง

### 2.5 "ปกติของคุณ" เจ็ดแบบ

| ที่ไหน | วันนี้ | หลังแก้ |
|---|---|---|
| Health Monitor | 30 คืนรวมคืนนี้ ±1 SD | baseline ของ Recovery ±2σ |
| ปัจจัยของ Recovery | 60 คืนก่อนหน้า (phase 04 เปลี่ยนเป็น baseline) | baseline ของ Recovery ±1σ |
| แถวใน Home และหน้า Recovery (HRV, RHR, หายใจ) | 30 วันก่อน ±1 SD | baseline ของ Recovery ±1σ |
| แถวอื่นใน Home, Strain, Sleep | 30 วันก่อน ±1 SD | เหมือนเดิม แต่สีขึ้นเมื่อมีอย่างน้อย 7 วัน |
| Trend View | 60 วันรวมหน้าต่างที่ดู ±1 SD | 30 วันก่อนหน้าต่าง ±1 SD |
| Chart explorer | 90 วันรวมวันนี้ ±1 SD | 30 วันก่อนวันนี้ ±1 SD |
| วันผิดปกติในหน้า metric | 90 วัน ±2 SD แต่ข้อความพิมพ์ ±1 SD | ±2 SD ทั้งคู่ (แก้ข้อความใน phase 01) |

## 3. ความรู้ที่ต้องใช้

### 3.1 baseline ของ Recovery (จาก phase 04)

`RecoveryRow.baselines` มี `{ mean, sd, status, nValid }` ของ `hrv`, `rhr`, `resp`, `skinTemp` ก่อนรวมคืนนี้ เป็นค่าเฉลี่ยถ่วงน้ำหนักที่ตัดค่าสุดโต่ง (Winsorized EWMA) มี σ ขั้นต่ำกันช่วงแคบเกิน และปิดประตู outlier แล้ว ระดับที่เปลี่ยนถาวรจึงถูกเรียนรู้

- `hrv` เก็บใน ln(ms): `mean` คือค่าเฉลี่ยเรขาคณิต `sd` คือ `mean × σ` ของ ln จึงต้องคิดช่วงเป็นอัตราส่วน
- `skinTemp` เป็นส่วนต่างจาก baseline ของแหล่งข้อมูล หน่วย °C
- `status`: `calibrating` ใต้ 4 คืน, `provisional` ใต้ 14, `trusted`, `stale` เมื่อขาดเกิน 14 วัน

### 3.2 ทำไม 2σ และทำไมสองค่า

ค่าเดียว ±2σ ออกนอกช่วงราว 1 ใน 20 คืน สี่ค่า (HRV ดูด้านเดียว) รวมกันราว 1 ใน 8 คืน แสดงบนการ์ดได้แต่ไม่ควรปลุกคน สองค่าพร้อมกันหรือค่าเดียวเกิน 3σ เกิดราว 1 ใน 100 คืนในคนปกติ

สัญญาณป่วยของ halo ยังทำงานแยก และเป็นระดับสูงสุดเสมอ

### 3.3 ความแปรปรวนของค่าเฉลี่ย

ค่าเฉลี่ย n วันแกว่งน้อยกว่ารายวัน: SE = `SD/√n` ผลต่างของสองค่าเฉลี่ยมี SE = `SD·√(1/n₁ + 1/n₂)` วันติดกันมักคล้ายกัน จำนวนวันที่เป็นอิสระจริงจึงน้อยกว่า ต้องคูณ `√((1+r)/(1−r))` โดย r คือสหสัมพันธ์กับวันก่อน (จำกัด 0–0.8)

`changeNoise` = 1.64 เท่าของค่านั้น: คนที่ไม่มีอะไรเปลี่ยนจะเกินเส้นราว 1 ใน 10 ครั้ง

| สถานการณ์ (จำลอง 3,000 ครั้ง) | วันนี้มีสี | ใหม่ |
|---|---|---|
| 7 เทียบ 7 วัน ไม่มีอะไรเปลี่ยน | 100% | 4–9% |
| 30 เทียบ 30 วัน ไม่มีอะไรเปลี่ยน | 100% | 8–10% |
| 30 เทียบ 30 วัน เปลี่ยนจริง 1 SD | 100% | 51–98% ตามความคล้ายของวันติดกัน |
| ประโยครายสัปดาห์ ไม่มีอะไรเปลี่ยน | 1–10% | 10–11% |
| ประโยครายสัปดาห์ เปลี่ยนจริง 1 SD | 32–42% | 40–76% |

### 3.4 ลูกศรกับสี

ลูกศรบอกทิศของตัวเลข สีบอกว่าดีหรือแย่ เมื่อยังไม่รู้ความแปรปรวนให้แสดงลูกศรแต่ไม่ลงสี

## 4. โค้ดที่จะแก้

### 4.1 `src/core/engine/monitor.ts` (ใหม่)

```ts
// Health Monitor: last night's vitals against the baselines Recovery uses, the nights before this one. The study's rule is
// ±1 SD of the last 30 nights with tonight among them, which three ordinary nights in four break (docs/adr/0009).
import type { VitalKey, VitalReading } from "../algorithms/healthMonitor";
import { roundHalfAway } from "./math";

/** A vital's range is its baseline ± this many σ: about one ordinary night in twenty falls outside. */
export const MONITOR_SIGMAS = 2;
/** Nights before a vital has a range at all. Until its baseline is trusted (14 nights) the range is provisional. */
export const MONITOR_MIN_NIGHTS = 7;
/** Which of Recovery's baselines each vital is judged by. No SpO2: Fitbit does not write it to Health Connect. */
export const MONITOR_BASELINE = { restingHr: "rhr", hrv: "hrv", resp: "resp", skinTempDev: "skinTemp" } as const;

/** A baseline as the Recovery row stores it. HRV's σ is a share of its centre: Recovery keeps it in ln(ms). */
type Baseline = { mean: number; sd: number; status: string; nValid: number } | null;

export function judgeVital(key: Exclude<VitalKey, "spo2">, value: number | null, b: Baseline): VitalReading {
  if (!b || b.nValid < MONITOR_MIN_NIGHTS || b.sd <= 0) return { key, value, range: null, rangeSource: "pulse", status: "no_data" };
  const ratio = key === "hrv";
  const at = (z: number) => roundHalfAway(ratio ? b.mean * Math.exp((z * b.sd) / b.mean) : b.mean + z * b.sd, 2);
  const z = value == null ? null : ratio ? Math.log(value / b.mean) / (b.sd / b.mean) : (value - b.mean) / b.sd;
  // HRV is one-sided: above the range is good recovery, not a flag (issue #112).
  const status = z == null ? "no_data" : z < -MONITOR_SIGMAS ? "low" : z > MONITOR_SIGMAS && !ratio ? "high" : "in_range";
  return {
    key,
    value,
    range: { low: at(-MONITOR_SIGMAS), high: at(MONITOR_SIGMAS) },
    rangeSource: "pulse",
    status,
    z: z == null ? null : roundHalfAway(z, 2),
    ...(b.status !== "trusted" && { provisional: true }),
  };
}
```

`VitalReading` ใน `src/core/algorithms/healthMonitor.ts` เพิ่ม `z?: number | null` และ `provisional?: boolean`

### 4.2 `src/pipeline/engine.ts`

ก่อน:

```ts
  const nights = f.monitorRows.slice(-MONITOR_WINDOW);
  // No SpO2: Fitbit does not write it to Health Connect, so it is left out rather than shown empty.
  const vitals = row.vitals.filter((v) => v.key !== "spo2").map((v) => {
    const xs = nights.map((n) => n[MONITOR_FIELD[v.key]]).filter((x): x is number => x != null && Number.isFinite(x));
    const s = popStats(xs);
    const range = s && { low: roundHalfAway(s.mean - s.sd, 2), high: roundHalfAway(s.mean + s.sd, 2) };
    const status: typeof v.status =
      v.value == null || !s ? "no_data" : s.sd === 0 ? "in_range" : v.value < s.mean - s.sd ? "low" : v.value > s.mean + s.sd && v.key !== "hrv" ? "high" : "in_range";
  
```

หลัง (แทนทั้งฟังก์ชัน ลบ `MONITOR_WINDOW` และ `MONITOR_FIELD`):

```ts
/** Health Monitor's vitals on the engine's rule (core/engine/monitor.ts); halo's illness signal stays. */
export function engineMonitor(row: HealthMonitorRow, rec: RecoveryRow): HealthMonitorRow {
  if (row.reason !== null) return row;
  const vitals = row.vitals.flatMap(({ key, value }) => (key === "spo2" ? [] : [judgeVital(key, value, rec.baselines[MONITOR_BASELINE[key]])]));
  return {
    ...row,
    vitals,
    inRange: vitals.filter((v) => v.status === "in_range").length,
    flagged: vitals.filter((v) => v.status === "high" || v.status === "low").length,
  };
}
```

ใน `src/pipeline/stage2.ts:115`:

```ts
    const healthMonitor = engineMonitor(scoreHealthMonitor(f, d, inputs, recovery), recovery);
```

ต้องส่ง `recovery` ของวัน ไม่ใช่อ่าน `f.engine.base` เพราะตอนนั้น Fold รวมคืนนี้เข้าไปแล้ว

ลบ `googleRanges` ใน `scores.ts` และ argument ตัวที่สามตอนเรียก `healthMonitor()`

### 4.3 แจ้งเตือนและการ์ด

`src/background/smart.ts`:

```ts
/** One vital this many σ from its baseline is worth a notification by itself. */
const FAR_SIGMAS = 3;

/**
 * A night's Health Monitor as a notification reads it: the illness flag, else two vitals out of range together or one far
 * out, else clear; null with no result. Home's card shows a single vital a little out; at one night in eight that is no
 * news. A vital whose baseline is under two weeks old does not count.
 */
export function monitorState(hm: ScoreRow["health_monitor"] | undefined): MonitorState | null {
  if (!hm || hm.reason !== null) return null;
  const out = hm.vitals.filter((v) => (v.status === "high" || v.status === "low") && !v.provisional);
  const notable = out.length >= 2 || out.some((v) => Math.abs(v.z ?? 0) >= FAR_SIGMAS);
  return { level: illnessRaised(hm) ? "illness" : notable ? "flagged" : "clear", names: out.map((v) => VITAL_LABEL[v.key]) };
}
```

`src/queries/health.ts` `getMonitor` และ `src/queries/home.ts` `monitorSummary`: นับเฉพาะค่าที่มีช่วงแล้ว

```ts
    const judged = hm.vitals.filter((v) => v.status !== "no_data");
    // Vitals without a range yet (their first week) are not "out of range".
    count = judged.length
      ? ok({ inRange: hm.inRange, total: judged.length, outOfRange: hm.flagged, status: raised ? "illness" : hm.flagged ? "out" : "within" }, judged.some((v) => v.provisional))
      : none("calibrating");
```

แต่ละค่าที่มีตัวเลขแต่ยังไม่มีช่วง:

```ts
      ...(finite(value) && !range && { caption: reasonCopy("calibrating", Math.max(1, MONITOR_MIN_NIGHTS - (row?.recovery?.baselines[MONITOR_BASELINE[v.key]]?.nValid ?? 0))).long }),
```

### 4.4 `src/lib/trend.ts`: ความต่างที่ไม่มีความหมาย

```ts
/** Values a change's noise is judged from: two weeks at least. */
const NOISE_MIN_DAYS = 14;

/**
 * The difference between two averages, of `n1` and `n2` days, that the days' own ups and downs explain nine times in ten;
 * null with too few days to tell. `values` is the history they come from, oldest first. Days that follow each other are
 * alike, which makes an average less certain than its count of days says: the lag-1 correlation widens the noise for it.
 */
export function changeNoise(values: readonly (number | null)[], n1: number, n2 = n1): number | null {
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x));
  if (v.length < NOISE_MIN_DAYS || !n1 || !n2) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const sumSq = v.reduce((a, x) => a + (x - m) ** 2, 0);
  if (sumSq === 0) return 0;
  let cross = 0;
  for (let i = 1; i < values.length; i++) if (values[i] !== null && values[i - 1] !== null) cross += (values[i]! - m) * (values[i - 1]! - m);
  const r = Math.min(0.8, Math.max(0, cross / sumSq));
  return 1.64 * Math.sqrt((sumSq / (v.length - 1)) * (1 / n1 + 1 / n2) * ((1 + r) / (1 - r)));
}
```

`monthSegments` เพิ่ม `real: boolean` ให้แต่ละเดือน (เก็บ `before = { n, value }` ของเดือนก่อน):

```ts
    const noise = changeNoise(values, vs.length, before.n);
    const real = value !== null && before.value !== null && noise !== null && Math.abs(value - before.value) > noise * (agg === "weekly" ? 7 : 1);
    segs.push({ month, from: ps[0].day, to: ps.at(-1)!.day, value, change: relativeChange(value, before.value), real });
    before = { n: vs.length, value };
```

### 4.5 `src/lib/bands.ts`: ไม่รู้ความแปรปรวน ไม่ลงสี

```ts
/**
 * Tone of `value` against `average`. `spread` is the difference that means nothing: one SD of the days for a day's value,
 * changeNoise (src/lib/trend.ts) for an average. Inside it the tone is neutral (dir "flat"); outside, the metric's good
 * direction decides. With no spread known the arrow stands but the tone stays neutral.
 */
export function deltaTone(
  direction: GoodDirection,
  value: number,
  average: number,
  spread?: number | null,
): { dir: DeltaDir; tone: Tone } {
  const diff = value - average;
  const dir: DeltaDir = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
  if (spread == null) return { dir, tone: "neutral" };
  if (Math.abs(diff) <= Math.abs(spread)) return { dir: "flat", tone: "neutral" };
```

ผู้เรียกที่เคยส่ง `0` หรือไม่ส่ง เปลี่ยนเป็นส่ง noise:

| ไฟล์ | แก้ |
|---|---|
| `src/queries/metric.ts` `rangeStats` | เพิ่ม `noise: changeNoise(values, have.length, priorV.length)` ใน `RangeStats` |
| `src/queries/trends.ts` `periods` | เพิ่ม `noise` แบบเดียวกันจาก `settled` |
| `src/screens/metric/MetricScreen.tsx`, `src/screens/trends/TrendsScreen.tsx` `shape()` | ส่ง `noise` ต่อช่วงให้ `HistoryChart` |
| `src/screens/trends/parts.tsx`, `src/ui/charts/TrendChart.tsx` | `deltaTone(p.direction, delta, 0, p.noise[range])` |
| `src/screens/trends/TrendViewChart.tsx` | `!s.real ? "neutral" : deltaTone(direction, s.change, 0, 0).tone` |
| `src/screens/metric/RangeStats.tsx`, แถวค่าเฉลี่ยใน `TrendsScreen.tsx` | `sd={noise ?? undefined}` |

### 4.6 นิยามเดียวของช่วงปกติ

`src/queries/common.ts`:

```ts
/** Days with a value before their spread says what is usual. */
export const USUAL_MIN_DAYS = 7;

/** Your usual: the mean of the values given, and their SD once there are a week of them (no SD, no good or bad). */
export function usualOf(xs: (number | null | undefined)[]): { mean: number | null; sd: number | undefined } {
  const { mean, sd } = meanSd(xs);
  return { mean, sd: xs.filter(finite).length >= USUAL_MIN_DAYS ? sd : undefined };
}

/** Your usual over the `n` days before `day` (exclusive). */
export function priorStats(rows: Map<string, DayRow>, day: string, pick: (r: DayRow) => number | null | undefined, n = 30) {
  const xs: (number | null | undefined)[] = [];
  for (let k = 1; k <= n; k++) {
    const r = rows.get(addDays(day, -k));
    if (r) xs.push(pick(r));
  }
  return usualOf(xs);
}

const NIGHT_BASELINE = { hrv: "hrv", rhr: "rhr", resp: "resp" } as const;

/** A dashboard metric's usual. A night vital's is the baseline Recovery and Health Monitor judge it by. */
export function usualFor(rows: Map<string, DayRow>, day: string, key: string, pick: (r: DayRow) => number | null | undefined) {
  const b = key in NIGHT_BASELINE ? rows.get(day)?.recovery?.baselines[NIGHT_BASELINE[key as keyof typeof NIGHT_BASELINE]] : null;
  return b && b.nValid >= USUAL_MIN_DAYS ? { mean: b.mean, sd: b.sd } : priorStats(rows, day, pick);
}
```

- `src/queries/home.ts`, `homeExtras.ts` และ `mobileExtras.ts` (แถวของ Recovery) ใช้ `usualFor(rows, day, key, pick)` แทน `priorStats`
- `src/queries/strain.ts:71` ใช้ `usualOf` แทน `meanSd`
- `src/queries/chart.ts:196–201`: `usualOf(values.slice(-31, -1))`

`src/queries/trendView.ts`:

```ts
  // Your usual is the 30 days before the window; over 6 months, the window's own last 30.
  const usualTo = range === "6m" ? win.to : addDays(win.from, -1);
  const usualFrom = addDays(usualTo, -29);
  const loadFrom = m.typical && usualFrom < prior.from ? usualFrom : prior.from;
```

```ts
  const days = (ps: typeof cur) => settled(ps).map((p) => p.value);
  const counted = (ps: typeof cur) => days(ps).filter(finite).length;
  // A weekly total is seven days' worth, and so is its noise.
  const noise = changeNoise([...days(old), ...days(cur)], counted(cur), counted(old));
  const tone: Tone = value === null || priorValue === null ? "neutral" : deltaTone(m.direction, value, priorValue, noise === null ? null : noise * (m.agg === "weekly" ? 7 : 1)).tone;

  const before = m.typical ? span(usualFrom, usualTo).map((p) => p.value) : [];
  const usual = usualOf(before);
  const typical: [number, number] | null = usual.mean !== null && usual.sd !== undefined ? [usual.mean - usual.sd, usual.mean + usual.sd] : null;
  // A week's average moves less than a day does, so the sentence judges it by the range of a week's average.
  const weekNoise = changeNoise(before, counted(cur), before.filter(finite).length);
  const typicalWeek: [number, number] | null = usual.mean !== null && weekNoise !== null ? [usual.mean - weekNoise, usual.mean + weekNoise] : null;
```

แล้วส่ง `typical: typicalWeek` ให้ `verdict()` ส่วนแถบที่วาดยังใช้ `typical` รายวัน

**ถ้าลง phase 01 แล้ว** โค้ด "ก่อน" ของข้อนี้กับข้อ 4.4 จะต่างไปเล็กน้อย ลองรวมกันแล้วได้แบบนี้:

- `home.ts` และ `mobileExtras.ts`: ค่าเฉลี่ย SD และทิศประกอบผ่าน `against()` ให้เปลี่ยน argument ที่สองเป็น `usualFor(rows, day, key, pick)`
- `homeExtras.ts`: argument ที่สองเป็น `typical ?? usualFor(rows, day, key, pick)` และ `typicalWeek` ใช้ `usualOf` แทน `meanSd`
- `strain.ts`: `const prior = usualOf(…)`
- `monthSegments` ใช้ `weekWorth` กับ `mean` ของ phase 01 และนับ `n` เอง:

```ts
    const known = ps.map((p) => p.value);
    const value = (agg === "weekly" ? weekWorth : mean)(known);
    const n = known.filter((v) => v !== null).length;
    const noise = changeNoise(values, n, before.n);
```

## 5. ขั้นตอนทำ

ส่วน ก

1. เพิ่ม `monitor.ts` พร้อมเทสต์
2. เปลี่ยน `engineMonitor`, `stage2.ts` ลบ `googleRanges` เพิ่ม `SCORING_VERSION`
3. แก้ `smart.ts`, `health.ts`, `home.ts` แล้วแก้เทสต์
4. แก้ hash ตามภาคผนวก B เขียน ADR

ส่วน ข

5. เพิ่ม `changeNoise` และเปลี่ยน `deltaTone` แล้วไล่ผู้เรียกตามตารางในข้อ 4.5
6. เปลี่ยนช่วงปกติตามข้อ 4.6
7. แก้ข้อความ 8 ภาษา เปิดดูหน้า Home, Recovery, Trends, Trend View (W/M/6M), หน้า metric, Chart explorer

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/core/engine/monitor.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { judgeVital } from "./monitor";

const rhr = { mean: 55, sd: 2, status: "trusted", nValid: 40 };
const hrv = { mean: 50, sd: 10, status: "trusted", nValid: 40 }; // σ of 0.2 in ln(ms)

describe("Health Monitor", () => {
  it("is in range within 2 σ of the nights before", () => {
    expect(judgeVital("restingHr", 58.9, rhr)).toEqual({ key: "restingHr", value: 58.9, range: { low: 51, high: 59 }, rangeSource: "pulse", status: "in_range", z: 1.95 });
    expect(judgeVital("restingHr", 59.1, rhr).status).toBe("high");
    expect(judgeVital("restingHr", 50.9, rhr).status).toBe("low");
  });
  it("reads HRV as a ratio, and never flags a high one", () => {
    const r = judgeVital("hrv", 90, hrv);
    expect(r.range).toEqual({ low: 33.52, high: 74.59 });
    expect(r.status).toBe("in_range");
    expect(judgeVital("hrv", 33, hrv).status).toBe("low");
  });
  it("has no range for a week, and a provisional one until two", () => {
    expect(judgeVital("restingHr", 70, null)).toMatchObject({ range: null, status: "no_data" });
    expect(judgeVital("restingHr", 70, { ...rhr, nValid: 6, status: "provisional" })).toMatchObject({ range: null, status: "no_data" });
    expect(judgeVital("restingHr", 70, { ...rhr, nValid: 7, status: "provisional" })).toMatchObject({ status: "high", provisional: true });
    expect(judgeVital("restingHr", 70, rhr).provisional).toBeUndefined();
  });
  it("keeps the range when last night has no value", () => {
    expect(judgeVital("restingHr", null, rhr)).toMatchObject({ value: null, range: { low: 51, high: 59 }, status: "no_data", z: null });
  });
});
```

`src/lib/trend.test.ts`:

```ts
describe("changeNoise", () => {
  // Mulberry32 through Box–Muller: the same days every run. `alike` is how much a day takes after the one before.
  const noisy = (seed: number, n: number, alike = 0) => {
    let s = seed;
    const u = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out: number[] = [];
    let x = 0;
    for (let i = 0; i < n; i++) {
      x = alike * x + Math.sqrt(1 - alike ** 2) * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
      out.push(50 + 5 * x);
    }
    return out;
  };
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  /** The share of steady people whose last `n` days read as a change from the `n` before. */
  const falseAlarms = (n: number, alike: number, shift = 0) => {
    let hits = 0;
    for (let p = 0; p < 1000; p++) {
      const xs = noisy(p, 90, alike).map((v, i) => (i >= 90 - n ? v + shift : v));
      if (Math.abs(avg(xs.slice(-n)) - avg(xs.slice(-2 * n, -n))) > changeNoise(xs, n)!) hits++;
    }
    return hits / 1000;
  };
  it("lets about one steady week in ten through, also when days take after each other", () => {
    for (const alike of [0, 0.3, 0.6]) {
      expect(falseAlarms(7, alike), `week ${alike}`).toBeLessThan(0.13);
      expect(falseAlarms(30, alike), `month ${alike}`).toBeLessThan(0.13);
    }
  });
  it("sees a real change of one SD over a month", () => {
    expect(falseAlarms(30, 0.3, 5)).toBeGreaterThan(0.75);
  });
  it("says nothing with under two weeks of days, and skips gaps", () => {
    expect(changeNoise(noisy(1, 13), 7)).toBeNull();
    expect(changeNoise([...noisy(1, 20), null, null, ...noisy(2, 20)], 7)).toBeGreaterThan(0);
    expect(changeNoise(noisy(1, 30), 7, 0)).toBeNull();
  });
});
```

`src/lib/bands.test.ts`:

```ts
  it("without a spread the arrow stands and the tone stays neutral", () => {
    expect(deltaTone("up", 108, 100)).toEqual({ dir: "up", tone: "neutral" });
    expect(deltaTone("up", 108, 100, null)).toEqual({ dir: "up", tone: "neutral" });
    expect(deltaTone("up", 108, 100, 0)).toEqual({ dir: "up", tone: "good" });
  });
```

`src/background/smart.test.ts`:

```ts
  it("one vital a little out is no news; one far out is, unless its baseline is under two weeks old", () => {
    const one = (o: { z: number; provisional?: boolean }) => {
      const m = hm({ restingHr: "high" });
      if (!m || m.reason !== null) throw new Error("no result");
      return monitorState({ ...m, vitals: m.vitals.map((v) => (v.key === "restingHr" ? { ...v, ...o } : v)) })?.level;
    };
    expect(one({ z: 2.4 })).toBe("clear");
    expect(one({ z: 3.1 })).toBe("flagged");
    expect(one({ z: 3.1, provisional: true })).toBe("clear");
  });
```

### 6.2 เทสต์เดิมที่ต้องแก้

- `smart.test.ts` "rises from the newest earlier night…": แถวที่ต้องเป็น flagged ให้มีสองค่านอกช่วง (`{ hrv: "low", restingHr: "high" }`)
- `trend.test.ts` `monthSegments`: เพิ่ม `real: false`

### 6.3 ผลที่ได้ตอนลอง

เทสต์ผ่าน ยกเว้นสองอย่างที่คาดไว้: `src/i18n/i18n.test.ts` (ข้อความ Strain ของ phase 06 ยังไม่ได้แปลในสำเนาที่ลอง) และ golden fingerprint ซึ่งต้องแก้ hash สองรายการ (เมื่อทำต่อจาก phase 09):

| คอลัมน์ | hash ใหม่ |
|---|---|
| `daily_scores.health_monitor` | `295d470564f4d864` |
| `daily_scores.scoring_version` | `3d53966185b24cf2` |

ข้อมูลตัวอย่าง 178 คืน:

| ค่า | ก่อน | หลัง |
|---|---|---|
| คืนที่มีอย่างน้อยหนึ่งค่านอกช่วง | 118 (66%) | 8 (4%) |
| คืนที่มีสองค่าขึ้นไป | 52 | 1 |
| แจ้งเตือนใหม่ | 40 | 3 |
| คืนที่ยังไม่มีช่วงเลย | 0 | 7 (สัปดาห์แรก) |
| ช่วงของ RHR คืนสุดท้าย (ค่า 58) | 54.4–58.9 | 51.3–61.6 |
| ช่วงของ HRV คืนสุดท้าย (ค่า 62) | 43.6–62.7 | 36.5–74.0 |

ข้อมูลตัวอย่างนิ่งกว่าคนจริง ให้ดูตัวเลขจำลองในข้อ 2.1 เป็นหลัก

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

`docs/adr/0009-health-monitor-judges-by-recoverys-baselines.md`:

```md
# Health Monitor judges by Recovery's baselines, and notifies on two vitals

The Pulse engine follows a reference study, whose vitals are normal within one standard deviation of the last 30 nights, tonight included. With four vitals on the screen, something is out of range on about three ordinary nights in four, and each rise sent a notification that named illness. We leave the study here. A vital is in range within two sigmas of the baseline Recovery already keeps for it, from the nights before; a range appears after seven nights and is provisional until fourteen. A notification needs two vitals out of range, or one past three sigmas. halo's illness signal is unchanged and still ranks first.

## Considered options

- **Keep the narrow range and explain it.** The explainer did, and people were still told that a normal night can be an early sign of illness.
- **halo's own ranges.** Two sigmas from earlier nights as well, but a second set of baselines, with an outlier gate that never learns a lasting change.
- **Widen to two standard deviations of the same 30 nights.** Tonight pulls its own range, and one bad week widens it for a month.

## Consequences

- About one ordinary night in eight shows a vital out of range, and about one in a hundred notifies.
- Recovery's contributors, the dashboard and Health Monitor agree on what is usual for a vital.
- A trend is coloured good or bad only when it is larger than the days' own ups and downs.
```

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 7 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `howItWorks:healthMonitor.s1P0` | For every vital, your normal range is its baseline over the nights before, ± two standard deviations: the same baseline Recovery uses. HRV’s range is a ratio, because HRV varies in proportion to its size. A value inside it is within range; below or above it is low or elevated. A high HRV is never flagged. |
| `howItWorks:healthMonitor.s3P0` | A range appears after 7 nights and is Provisional until 14. About one ordinary night in twenty falls outside a single range, so one flagged vital on its own is common; Pulse notifies you only when two are out of range together or one is far out. The illness signal stays quiet until 14 of your last 30 nights have resting heart rate or HRV. A flagged vital is a prompt to notice, not a diagnosis. |
| `health:info.monitorBody` | Health Monitor compares last night’s vitals with your usual range, learned from the nights before. Several changing at once can be an early sign of illness. Pulse is not a medical device; if you feel unwell, talk to a doctor. |
| `notifications:monitor.body_one` | `{{names}} is far outside your usual range. This can be an early sign of illness or heavy strain.` |
| `home:alert.flaggedBody_one` | `{{names}} is a little outside your usual range. On its own that is common.` |
| `ui:verdict.typical` | `Your average {{label}} during this 7-day period was {{where}} what your weeks usually average ({{lo}} - {{hi}}).` |
| `trends:metricSource.vitals` | ประโยคสุดท้ายเป็น "Pulse shades your usual range from the 30 days before." |
| `health:vital.below95` | ลบ (ไม่มีใครใช้แล้ว) |

`home:alert.flaggedBody_one` ใช้กับกรณีค่าเดียวเกินนิดเดียว ถ้าค่าเดียวเกิน 3σ ให้ใช้ข้อความของ notification (ส่ง `far` ออกจาก `monitorAlert` ใน `home.ts`)

### 7.3 เอกสาร

- `docs/engine.md`: เพิ่มใน Fixes ว่า vitals ใช้ baseline ของ Recovery ตาม ADR 0009
- `CONTEXT.md`: เพิ่มหัวข้อ Ranges: **Usual range** (±1σ ของตัวเอง สองในสามของวัน) และ **Health Monitor range** (±2σ) พร้อม "_Avoid_: normal range (สำหรับเกณฑ์ทางการแพทย์), typical range"
- `docs/design/spec.md` §5.5 TrendChart และ §7.8 Health Monitor: สีของป้ายขึ้นเมื่อเกิน `changeNoise`

## 8. เสร็จเมื่อ

- [ ] ผู้ใช้ใหม่เห็น "Calibrating: n nights left" ใน Health Monitor สัปดาห์แรก ไม่ใช่ "4 of 4 within range"
- [ ] HRV สูงผิดปกติไม่ขึ้นเตือน
- [ ] ค่าเดียวเกินช่วงนิดเดียวเห็นบนการ์ดแต่ไม่มี notification
- [ ] ป้ายใน Trends เป็นสีเทาเมื่อค่าเฉลี่ยขยับเล็กน้อย
- [ ] HRV ใน Home, Recovery และ Health Monitor บอกค่ากลางตรงกัน
- [ ] `rg "MONITOR_WINDOW|googleRanges" src` ไม่เจออะไร
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน รวมถึง hash ใหม่และการแปลครบ 8 ภาษา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **พลาดคืนที่ป่วยจริงได้มากขึ้น** เกณฑ์ใหม่แลกความไวกับจำนวนครั้งที่เตือนผิด สัญญาณป่วยของ halo ซึ่งดูหลายค่าร่วมกันยังเป็นตัวหลัก ถ้าอยากไวขึ้นให้ลด `FAR_SIGMAS` เป็น 2.5 ก่อนแตะ `MONITOR_SIGMAS`
- **σ ขั้นต่ำ** (`floorSpread` ใน `src/core/scoring/baselines.ts:20–40`) ทำให้ช่วงของคนที่นิ่งมากกว้างกว่าที่วัดได้ เช่น อัตราหายใจอย่างน้อย ±1.25 ครั้งต่อนาที เป็นค่าที่ halo ตั้งไว้ ให้ดูกับข้อมูลจริงก่อนลด
- **`changeNoise` ใช้ข้อมูลทั้งช่วงที่โหลด** แนวโน้มระยะยาวที่ขึ้นจริงทำให้ SD กว้างขึ้นและสีขึ้นช้าลง ยอมรับได้เพราะตัวเลขกับลูกศรยังแสดง
- **ค่าที่วัดนานๆ ครั้ง** (น้ำหนัก ความดัน) มีค่าน้อยกว่า 14 ค่า ป้ายจะเป็นสีเทาเสมอ
- **ชื่อปุ่มและ prop**: `HistoryChart` และ `TrendChart` ได้ prop `noise` เพิ่ม ถ้าทำหลาย stream พร้อมกัน ให้แก้ใน session หลักตามกฎใน AGENTS.md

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

# Phase 11: Journal insights และการเปรียบเทียบพฤติกรรม

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-25 (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง (แอปบอกว่า "ชัดเจน" กับสิ่งที่เกิดจากโชค) |
| ต้องทำ phase ไหนก่อน | ไม่บังคับ แต่ควรทำหลัง 04 และ 05 เพราะใช้ Recovery และ Sleep Performance เป็นผลลัพธ์ |
| phase ที่รอไฟล์นี้ | 12 (ลบโค้ด bootstrap ของ halo ที่ไม่มีใครใช้แล้ว) |
| SCORING_VERSION | เพิ่มหนึ่ง (47 → 48 ถ้าลงต่อจาก 10) |
| ADR | ต้องเพิ่ม `docs/adr/0010-clear-effects-allow-for-every-habit-compared.md` |
| ไฟล์หลัก | `src/core/engine/compare.ts` (ใหม่ แทน `journal.ts`), `src/pipeline/engine.ts`, `src/core/algorithms/drivers.ts`, `src/core/algorithms/activityCost.ts`, `src/queries/mobileExtras.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

1. **"Clear effect" ต้องผ่านเกณฑ์ที่นับจำนวนพฤติกรรมที่เทียบพร้อมกัน** วันนี้ทดสอบทีละอันที่ความเชื่อมั่น 70% จึงมีสามในสิบที่ "ชัดเจน" ทั้งที่ไม่มีผล
2. **นับวันที่เป็นอิสระจริง** พฤติกรรมที่ทำติดกันหลายวันในช่วงที่คะแนนดีอยู่แล้วไม่ใช่หลักฐานหลายชิ้น
3. **ใช้กฎเดียวทั้งแอป** วันนี้ Journal, ป้ายพฤติกรรมในหน้า Recovery, ปัจจัยของความดันกับน้ำตาล และ Activity Cost ใช้คนละเกณฑ์
4. **Activity Cost บอกเมื่อยังไม่ชัด** แทนการบอกว่าการวิ่ง "costs you" จากค่าเฉลี่ยสี่ครั้ง
5. **เอาป้าย "86%+ Sleep Performance" ออก** เพราะ Sleep Performance เป็น 30% ของ Recovery อยู่แล้ว ผลจึงเป็นบวกเสมอ

สิ่งที่ผู้ใช้เห็นเปลี่ยน: จำนวนแถว "Clear effect" ลดลงมาก ค่าความต่างและจำนวนวันยังแสดงเหมือนเดิม

## 2. ปัญหาและหลักฐาน

### 2.1 การทดสอบหลวมเกินเมื่อมีหลายพฤติกรรม

`effect()` (`src/core/engine/journal.ts:25–47`) เรียกว่าชัดเจนเมื่อ |t| เกินควอนไทล์ 0.85 ด้านเดียว หรือช่วง 70% ไม่คร่อมศูนย์ หน้าอธิบายบอกตรงๆ: "loose on purpose: about 3 in 10 behaviours with no real effect will still show a clear one by chance" (`howItWorks:journalImpact.s4P0`) แผนนี้เปลี่ยนการตัดสินใจนั้น

ปัญหาคือคนไม่ได้ดูพฤติกรรมเดียว จำลอง 1,500 คน บันทึก 90 วัน:

| สถานการณ์ | ผลปลอมต่อคน วันนี้ → ใหม่ | คนที่เห็นผลปลอมอย่างน้อยหนึ่ง | ผลจริงที่พบ |
|---|---|---|---|
| 10 พฤติกรรม ไม่มีอันไหนมีผล | 2.93 → 0.12 | 97% → 10% | – |
| เหมือนกัน แต่คะแนนวันติดกันคล้ายกัน | 2.96 → 0.11 | 97% → 9% | – |
| เหมือนกัน แต่พฤติกรรมมาเป็นช่วงและคะแนนขยับช้า | 6.26 → 0.24 | 100% → 17% | – |
| 3 ใน 10 มีผลจริง (+15, +10, −12) | 2.05 → 0.23 | 91% → 19% | 2.78 → 1.87 |
| เหมือนกัน แต่มีข้อมูล 30 วัน | 2.00 → 0.08 | 90% → 7% | 2.01 → 0.36 |
| พฤติกรรมเดียว มีผลจริง −10 | – | – | 0.91 → 0.77 |

วันนี้ในสถานการณ์ที่มีผลจริงสามอัน รายการ "ชัดเจน" 4.8 แถวเป็นของปลอมสองแถว

### 2.2 ข้อมูลตัวอย่างแสดงตัวอย่างที่ผิดชัดเจน

`src/data/seed.ts:54` ใส่ผลจริงไว้แค่สามอย่าง: ป่วย แอลกอฮอล์ และ meditation วันสุดท้ายของข้อมูลตัวอย่าง:

| พฤติกรรม | วันนี้ | หลังแก้ |
|---|---|---|
| alcohol (จริง) | ชัดเจนทั้งสามคะแนน | ชัดเจนทั้งสามคะแนน |
| meditation (จริง) | ชัดเจนสอง | HRV ชัดเจน |
| illness (จริง แต่มี 6 วัน) | Recovery ชัดเจน | ยังไม่ชัด |
| late_caffeine (ไม่มีผล) | **Recovery +13 "Raises" ชัดเจน**, Sleep +7 ชัดเจน | Sleep +7 ชัดเจน |
| late_meal, stretching, sauna (ไม่มีผล) | ชัดเจนรวม 4 | ไม่มี |

รวมชัดเจน 12 รายการ เป็นของปลอม 6 หลังแก้เหลือ 5 รายการ ปลอม 1 ตลอด 180 วัน ป้ายของ Recovery กลับไปมา 41 ครั้ง เหลือ 5

### 2.3 สี่ที่สี่เกณฑ์

| ที่ไหน | วันนี้ | หลังแก้ |
|---|---|---|
| Journal insights, รายงาน, coach | t-test ความแปรปรวนรวม 70% | `compareAll` |
| ป้ายพฤติกรรมในหน้า Recovery (`src/queries/mobileExtras.ts:54–91`) | bootstrap 90% ของ halo | `compareAll` |
| ปัจจัยของความดันและน้ำตาล (`src/core/algorithms/drivers.ts`) | bootstrap 90% | `compareAll` |
| Activity Cost (`src/core/algorithms/activityCost.ts`) | ไม่มีการทดสอบ ต่าง 1 จุดก็พอ | `compareAll` |

Journal insights บอกว่า Alcohol ชัดเจน แต่ถ้า coach หรือหน้าความดันดูข้อมูลชุดเดียวกันอาจตอบต่างกันเพราะเกณฑ์ต่างกัน

### 2.4 Activity Cost พูดเกินหลักฐาน

แสดงเมื่อมี 4 ครั้งขึ้นไป และถือว่ามีผลเมื่อต่างจากวันพักเกิน 1 จุด Recovery ขึ้นลงวันละ 15–20 จุด จำลองคนที่ออกกำลังกายสามแบบโดย**ไม่มีผลต่อ Recovery เลย** 26 สัปดาห์: 83% ของแบบถูกบอกว่ามีผล ขนาดกลาง 3 จุด หนึ่งในสิบเกิน 9.7 จุด หลังแก้เหลือ 5%

ถ้ามีผลจริง −15 จุด พบ 65% ถ้า −8 จุด พบ 27% นี่คือสิ่งที่ข้อมูลครึ่งปีบอกได้จริง

### 2.5 ป้ายที่วัดตัวเอง

ป้าย `sleep86` ถามว่าคืนที่ Sleep Performance ≥ 86 ทำให้ Recovery วันถัดไปสูงขึ้นไหม แต่ Sleep Performance ของคืนนั้นคือ 30% ของ Recovery วันนั้น คะแนนนอน 90 เทียบ 70 เพิ่ม Recovery 6 จุดโดยนิยาม ป้ายจึงขึ้นลูกศรเขียวเสมอโดยไม่ได้บอกอะไรเรื่องร่างกาย

## 3. ความรู้ที่ต้องใช้

### 3.1 ข้อมูล

- `journal_entries`: หนึ่งแถวต่อ (day, tag) `value > 0` คือ yes, 0 คือ no วันที่ไม่ตอบไม่มีแถว
- คำตอบของวัน D เทียบกับคะแนนของวัน **D + 1** (คืนที่นอนต่อจากวัน D และเช้าวันนั้น)
- คะแนนสามตัว: Recovery (0–100), `hrvZ` (จำนวน SD จาก baseline), Sleep Performance (0–100)
- ผลเก็บใน `daily_scores.journal_impact` เป็น `{ key, impacts: TagImpact[] }` `key` คือ hash ของข้อมูลเข้า ใช้ข้ามการคำนวณซ้ำ ต้องเปลี่ยนคำนำหน้าใน key เมื่อกฎเปลี่ยน

### 3.2 Welch's t

เทียบค่าเฉลี่ยสองกลุ่มโดยไม่สมมติว่าแปรปรวนเท่ากัน:

```
se = √(s₁²/n₁ + s₀²/n₀)      t = (m₁ − m₀)/se
df = (s₁²/n₁ + s₀²/n₀)² / ((s₁²/n₁)²/(n₁−1) + (s₀²/n₀)²/(n₀−1))
```

ค่า p จาก t ใช้การประมาณของ Wallace: `z = (8df+1)/(8df+3) · √(df · ln(1 + t²/df))` แล้วเปิดตารางปกติ ตรวจกับตาราง t แล้วคลาดไม่เกิน 0.002 ตั้งแต่ df 4

### 3.3 วันติดกันไม่ใช่หลักฐานอิสระ (Bartlett)

ลาพักสิบวันในช่วงที่ร่างกายดีอยู่แล้ว ได้ "yes" สิบวันกับคะแนนสูงสิบวัน แต่เป็นเหตุการณ์เดียว ความแปรปรวนของผลต่างต้องคูณด้วย

```
inflation = max(1, 1 + 2 · Σ (1 − k/15) · r_yes(k) · r_score(k))    k = 1…14
```

`r(k)` คือสหสัมพันธ์กับตัวเองเมื่อเลื่อน k วัน ถ้าฝ่ายใดฝ่ายหนึ่งสุ่มอิสระ ผลคูณเป็นศูนย์และไม่มีอะไรเปลี่ยน มีผลเฉพาะเมื่อ**ทั้งพฤติกรรมและคะแนนมาเป็นช่วง** ถ้าไม่ปรับ คนกลุ่มนี้เห็นผลปลอม 58% แม้ใช้ข้อ 3.4 แล้ว

### 3.4 Benjamini–Hochberg

เรียง p จากน้อยไปมาก หา k มากสุดที่ `p(k) ≤ (k/m) · 0.10` ทุกอันจนถึง k ถือว่าชัดเจน ความหมายที่บอกผู้ใช้ได้: ของที่บอกว่าชัดเจน ราวหนึ่งในสิบเกิดจากโชค

- m คือจำนวนพฤติกรรมที่มีข้อมูลพอ **ต่อหนึ่งคะแนน** เพราะหน้าจอแสดงทีละคะแนน
- พฤติกรรมเดียว (m = 1) เกณฑ์คือ p ≤ 0.10 เหมือนช่วง 90% ทั่วไป
- ใช้ได้กับการทดสอบที่สัมพันธ์กันทางบวก ซึ่งเป็นกรณีของพฤติกรรมที่มักทำด้วยกัน

### 3.5 ช่วงของผลต่าง

ช่วงคำนวณที่ระดับ `1 − (max(1, k)/m) · 0.10` แทนระดับตายตัว ทำให้คุณสมบัติเดิมยังจริง: **ช่วงไม่คร่อมศูนย์ก็ต่อเมื่อป้ายบอกว่าชัดเจน** (ช่วงแบบ false coverage rate ของ Benjamini และ Yekutieli)

### 3.6 สิ่งที่วิธีนี้ยังไม่ทำ

ไม่ปรับอิทธิพลร่วม ดื่มแอลกอฮอล์กับนอนดึกมักมาด้วยกัน ทั้งคู่จะดูมีผล หน้าอธิบายบอกไว้แล้วและต้องคงไว้

## 4. โค้ดที่จะแก้

### 4.1 `src/core/engine/compare.ts` (ใหม่ ลบ `journal.ts` และเทสต์ของมัน)

ก่อน (`src/core/engine/journal.ts`):

```ts
  const df = nYes + nNo - 2;
  const sp2 = (ss(no, m1) + ss(yes, m2)) / df;
  const se = Math.sqrt(sp2 / nNo + sp2 / nYes);
  const crit = T85[Math.min(df, 30) - 1];
  const diff = m2 - m1;
  const clear = se === 0 ? diff !== 0 : Math.abs(diff) / se > crit;
  const delta = roundHalfAway(diff, dp);
```

หลัง:

```ts
// Which habits go with a different score. One rule for the journal, Recovery's behaviour chips, the drivers of blood pressure
// and glucose, and Activity Cost, where each had its own. It leaves the reference study (docs/adr/0010), whose test takes one
// habit at a time at 70 %: with ten habits logged, three look clear by chance alone. Here:
//   1. Welch's t compares the days after a "yes" with the days after a "no" (the two groups may vary differently).
//   2. Bartlett's correction counts independent days, not days: a holiday of ten days in one good fortnight says little more
//      than one day would.
//   3. Benjamini–Hochberg looks at every comparison made together: of the effects called clear, about one in ten is chance.
import { mean } from "./math";

/** Days of each answer a comparison needs. */
export const MIN_DAYS = 5;
/** The share of the clear effects that may be chance. */
export const FALSE_SHARE = 0.1;
/** Days apart over which two series can move together. */
const LAGS = 14;
/** Pairs of days a lag needs before its correlation counts. */
const MIN_PAIRS = 10;

/** A yes/no answer and a score over the same days, in day order; null where there was no answer or no score. */
export type Comparison = { yes: readonly (boolean | null)[]; score: readonly (number | null)[] };
/** `ciLow`–`ciHigh` leaves out zero exactly when the effect is clear. */
export type Compared = { nYes: number; nNo: number; meanYes: number; meanNo: number; delta: number; ciLow: number; ciHigh: number; clear: boolean };

/** Comparisons made together (every habit against one score); null for one with under MIN_DAYS of either answer. */
export function compareAll(tests: readonly Comparison[]): (Compared | null)[] {
  const acf = new Map<unknown, number[]>();
  const correlations = (xs: readonly (number | null)[], key: unknown = xs) => {
    const known = acf.get(key) ?? autocorrelations(xs);
    acf.set(key, known);
    return known;
  };
  const stats = tests.map(({ yes, score }) => {
    const arm = (answer: boolean) => score.filter((v, i): v is number => v !== null && yes[i] === answer);
    const [a, b] = [arm(true), arm(false)];
    if (a.length < MIN_DAYS || b.length < MIN_DAYS) return null;
    const rYes = correlations(yes.map((v) => (v === null ? null : Number(v))), yes);
    const rScore = correlations(score);
    const inflation = Math.max(1, 1 + 2 * rYes.reduce((sum, r, k) => sum + (1 - (k + 1) / (LAGS + 1)) * r * rScore[k], 0));
    const [meanYes, meanNo] = [mean(a)!, mean(b)!];
    const [va, vb] = [sampleVar(a, meanYes) / a.length, sampleVar(b, meanNo) / b.length];
    const se = Math.sqrt((va + vb) * inflation);
    const df = se === 0 ? 1 : Math.max(3, (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1)) / inflation);
    const delta = meanYes - meanNo;
    return { nYes: a.length, nNo: b.length, meanYes, meanNo, delta, se, df, p: se === 0 ? (delta === 0 ? 1 : 0) : tPValue(delta / se, df) };
  });
  // Benjamini–Hochberg: the largest k whose k-th smallest p is within k / m of the share. Everything up to it is clear.
  const ps = stats.flatMap((s) => (s ? [s.p] : [])).sort((x, y) => x - y);
  const found = ps.reduce((last, p, i) => (p <= ((i + 1) / ps.length) * FALSE_SHARE ? i + 1 : last), 0);
  const level = (Math.max(1, found) / ps.length) * FALSE_SHARE;
  return stats.map((s) => {
    if (!s) return null;
    const { se, df, p, ...rest } = s;
    const half = se * tCritical(level, df);
    return { ...rest, ciLow: rest.delta - half, ciHigh: rest.delta + half, clear: p <= level };
  });
}

const sampleVar = (xs: readonly number[], m: number) => xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);

/** How alike days 1 … LAGS apart are; 0 where too few pairs are known. */
function autocorrelations(xs: readonly (number | null)[]): number[] {
  const known = xs.filter((x): x is number => x !== null);
  const m = mean(known) ?? 0;
  const c0 = known.reduce((a, x) => a + (x - m) ** 2, 0) / known.length;
  return Array.from({ length: LAGS }, (_, lag) => {
    let sum = 0;
    let n = 0;
    for (let i = lag + 1; i < xs.length; i++) {
      const [a, b] = [xs[i], xs[i - lag - 1]];
      if (a === null || b === null) continue;
      sum += (a - m) * (b - m);
      n++;
    }
    return n < MIN_PAIRS || !c0 ? 0 : sum / n / c0;
  });
}

/** Two-sided p-value of a t statistic: Wallace's normal approximation, within 0.002 of the exact value from 4 degrees of freedom. */
export function tPValue(t: number, df: number): number {
  const z = ((8 * df + 1) / (8 * df + 3)) * Math.sqrt(df * Math.log(1 + (t * t) / df));
  // 2 · (1 − Φ(z)), Abramowitz & Stegun 7.1.26.
  const x = z / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * x);
  return ((((1.061405429 * k - 1.453152027) * k + 1.421413741) * k - 0.284496736) * k + 0.254829592) * k * Math.exp(-x * x);
}

/** The t a two-sided p of `level` sits at: tPValue read backwards. */
function tCritical(level: number, df: number): number {
  let [lo, hi] = [0, 1000];
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (tPValue(mid, df) > level) lo = mid;
    else hi = mid;
  }
  return hi;
}
```

### 4.2 `src/pipeline/engine.ts` `engineJournalImpact`

```ts
/** Days of check-ins looked at, ending the day before. */
const JOURNAL_DAYS = 90;

/**
 * Journal insights as of a day: every behaviour answered over JOURNAL_DAYS, against each score of the morning after, on the
 * engine's one rule (core/engine/compare.ts); clear effects are counted per score, as the screen shows one at a time. On
 * halo's TagImpact shape; by the size of the Recovery effect.
 */
export function engineJournalImpact(entries: JournalDay[], outcomes: OutcomeDay[], asOf: string): TagImpact[] {
  const days = Array.from({ length: JOURNAL_DAYS }, (_, i) => addDays(asOf, i - JOURNAL_DAYS));
  const answersOn = new Map(entries.map((e) => [e.day, e.tags]));
  const scoresOn = new Map(outcomes.map((o) => [o.day, o]));
  const tags = [...new Set(days.flatMap((d) => Object.keys(answersOn.get(d) ?? {})))].sort();
  const answers = tags.map((tag) =>
    days.map((d) => {
      const v = answersOn.get(d)?.[tag];
      return v === undefined ? null : Number(v) > 0;
    }),
  );
  const result: TagImpact[] = tags.map((tag, i) => {
    const nYes = answers[i].filter((v) => v === true).length;
    const nNo = answers[i].filter((v) => v === false).length;
    return { tag, status: nYes >= MIN_DAYS && nNo >= MIN_DAYS ? "ok" : "not_enough_data", nYes, nNo, effects: {} as TagImpact["effects"] };
  });
  for (const m of IMPACT_METRICS) {
    const dp = m === "hrvZ" ? 2 : 0;
    const score = days.map((d) => scoresOn.get(addDays(d, 1))?.[m] ?? null);
    compareAll(answers.map((yes) => ({ yes, score }))).forEach((c, i) => {
      const n = (answer: boolean) => score.filter((v, k) => v !== null && answers[i][k] === answer).length;
      const delta = c && roundHalfAway(c.delta, dp);
      result[i].effects[m] = {
        nYes: n(true),
        nNo: n(false),
        delta,
        ciLow: c && roundHalfAway(c.ciLow, dp + 1),
        ciHigh: c && roundHalfAway(c.ciHigh, dp + 1),
        label: !c ? "not_enough_data" : !c.clear || delta === 0 ? "no_clear_effect" : delta! > 0 ? "positive" : "negative",
      };
    });
  }
  const rank = (t: TagImpact) => (t.status !== "ok" ? -2 : t.effects.recovery.delta == null ? -1 : Math.abs(t.effects.recovery.delta));
  return result.sort((a, b) => rank(b) - rank(a) || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
}
```

ใน `src/pipeline/stage2.ts` เปลี่ยนคำนำหน้าของ key ให้แถวเดิมถูกคำนวณใหม่:

```ts
    // "compare": the rule the row was made by, so one memoised under an earlier rule is redone.
    const key = sha(JSON.stringify(["compare", inWindow, outWindow]));
```

รูปของ `TagImpact` ไม่เปลี่ยน จึงไม่ต้องแก้ `queries/journal.ts`, `queries/reports.ts` และ `coach/tools.ts`

### 4.3 `src/core/algorithms/drivers.ts`

```ts
/**
 * Every factor seen in the window (asOf − 89 … asOf), all judged together. Sorted: clear effects by |Δ| descending, then no
 * clear effect, then not enough data; ties by factor.
 */
export function driverEffects(days: DriverDay[], asOf: string): DriverEffect[] {
  const on = new Map(days.filter((d) => Number.isFinite(d.value)).map((d) => [d.day, d]));
  const window = Array.from({ length: driversConfig.windowDays }, (_, i) => on.get(addDays(asOf, i + 1 - driversConfig.windowDays)));
  const score = window.map((d) => d?.value ?? null);
  const factors = [...new Set(window.flatMap((d) => Object.entries(d?.factors ?? {}).flatMap(([f, v]) => (v == null ? [] : [f]))))].sort();
  const tests = factors.map((f) => ({ yes: window.map((d) => d?.factors[f] ?? null), score }));
  const out = compareAll(tests).map((c, i): DriverEffect => {
    const n = (answer: boolean) => tests[i].yes.filter((v) => v === answer).length;
    if (!c) return { factor: factors[i], nYes: n(true), nNo: n(false), meanYes: null, meanNo: null, delta: null, ciLow: null, ciHigh: null, label: "not_enough_data" };
    const { clear, ...effect } = c;
    return { factor: factors[i], ...effect, label: !clear || c.delta === 0 ? "no_clear_effect" : c.delta > 0 ? "higher" : "lower" };
  });
  const rank = (e: DriverEffect) => (e.label === "not_enough_data" ? -2 : e.label === "no_clear_effect" ? -1 : Math.abs(e.delta ?? 0));
  return out.sort((a, b) => rank(b) - rank(a) || a.factor.localeCompare(b.factor));
}
```

ลบ `bootstrapCI`, `effect`, ค่า `minDays`/`resamples`/`ciLevel` และพารามิเตอร์ `key` (ผู้เรียก: `src/queries/drivers.ts`, `glucose.ts:109`, `homeBp.ts:60`)

### 4.4 ป้ายพฤติกรรมในหน้า Recovery

`src/queries/mobileExtras.ts`: เอา `sleep86` ออกจาก `BehaviorKey` และ `holds` แล้วแทนการเรียก `journalImpact()` ด้วย:

```ts
  const keys = ["strain7", "earlyWorkout", "consistentWake"] as const satisfies readonly BehaviorKey[];
  const score = days.map((x) => rows.get(addDays(x.day, 1))?.recovery?.value ?? null);
  const effects = compareAll(keys.map((k) => ({ yes: days.map((x) => x.holds[k] ?? null), score })));
  return keys.flatMap((key, i) => {
    const e = effects[i];
    return yesterday.holds[key] ? [{ key, label: i18n.t(`health:behavior.${key}`), effect: !e?.clear ? "neutral" : e.delta > 0 ? "up" : "down" }] : [];
  });
```

### 4.5 Activity Cost

`ActivityCostItem` เพิ่ม `clear: boolean`:

```ts
/** Each kind's mornings after against the baseline's mornings (without rest days: every morning after a day without it). */
function clearCosts<K extends string>(kinds: K[], daysByKind: Map<K, Set<string>>, recovery: Map<string, number>, affected: Set<string> | null): (Compared | null)[] {
  const known = [...recovery.keys()].sort();
  const mornings: string[] = [];
  for (let d = known[0]; d && d <= known.at(-1)!; d = addDays(d, 1)) mornings.push(d);
  const score = mornings.map((d) => recovery.get(d) ?? null);
  return compareAll(
    kinds.map((k) => ({ score, yes: mornings.map((d) => (daysByKind.get(k)!.has(addDays(d, -1)) ? true : affected?.has(d) ? null : false)) })),
  );
}
```

```ts
      clear: against[i]?.clear ?? false,
```

`change`, `nextMorning`, `daysToBaseline` และวันพักที่ใช้เทียบไม่เปลี่ยน

`src/queries/activityCost.ts`: ไม่ชัดให้เป็นสีเทาและบอกตรงๆ

```ts
export const costTone = (e: ActivityCostEntry): "cost" | "lift" | "flat" =>
  e.reason !== null || !e.clear || barelyMoves(e.change) ? "flat" : e.change < 0 ? "cost" : "lift";
```

```ts
// bounceText: after the "not enough" line
  if (!e.clear) return i18n.t("strain:bounce.unclear");
// costSentence: before the barelyMoves line
  if (!e.clear) return i18n.t("strain:costSentence.unclear", { activity, pts: Math.round(Math.abs(e.change)), way: i18n.t(e.change < 0 ? "strain:costSentence.wayBelow" : "strain:costSentence.wayAbove"), against: base });
```

แถวเก่าที่ยังไม่มี `clear` ถือว่าไม่ชัดจนกว่า pipeline จะรันครั้งถัดไป

### 4.6 ข้อความในหน้า Journal เมื่อข้อมูลพอแต่ไม่มีอะไรชัด

`src/queries/journal.ts:186–195` วันนี้มีสองสถานะ ถ้าไม่มีผลที่ชัดเจนจะบอกว่า "Insights appear after 5 days with and 5 without a behaviour." แม้ข้อมูลครบแล้ว เกณฑ์ใหม่ทำให้กรณีนี้พบบ่อยขึ้นมาก ต้องแยกออก:

```ts
    : { ready: false, text: i18n.t(impact?.impacts.some((t) => t.status === "ok") ? "journal:teaser.noneClear" : "journal:teaser.notReady") };
```

## 5. ขั้นตอนทำ

1. เพิ่ม `compare.ts` พร้อมเทสต์ รันให้ผ่านก่อนแตะส่วนอื่น
2. เปลี่ยน `engineJournalImpact` และ key ใน `stage2.ts` เพิ่ม `SCORING_VERSION` แล้วลบ `journal.ts`
3. เปลี่ยน `drivers.ts`, `mobileExtras.ts`, `activityCost.ts` และผู้เรียก
4. แก้ข้อความ 9 ภาษา รวมถึงตัวอย่างในหน้าอธิบาย
5. แก้ hash ตามภาคผนวก B เขียน ADR และ `docs/algorithms/drivers.md`
6. เปิดดู: Journal insights ทั้งสามคะแนน, Recovery (ป้ายพฤติกรรม), หน้ากิจกรรม (Recovery cost), หน้าน้ำตาลและความดัน

## 6. เทสต์

### 6.1 เทสต์ใหม่

`src/core/engine/compare.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { compareAll, type Comparison, tPValue } from "./compare";

/** Seeded uniforms and normals (mulberry32, Box–Muller): the same people every run. */
function rng(seed: number) {
  let s = seed;
  const u = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

/** 90 days of ten habits and a score of 60 ± 19. `stay`: the chance a habit repeats yesterday; `slow`: how much the score does. */
function person(seed: number, effects: number[], stay = 0, slow = 0): Comparison[] {
  const { u, n } = rng(seed);
  const habits = effects.map(() => {
    const share = 0.2 + 0.4 * u();
    const days: boolean[] = [];
    for (let i = 0; i < 90; i++) days.push(i && u() < stay ? days[i - 1] : u() < share);
    return days;
  });
  let x = n();
  const score = Array.from({ length: 90 }, (_, i) => {
    x = slow * x + Math.sqrt(1 - slow ** 2) * n();
    return 60 + 19 * x + effects.reduce((a, e, k) => a + (habits[k][i] ? e : 0), 0);
  });
  return habits.map((yes) => ({ yes, score }));
}
const NONE = Array.from({ length: 10 }, () => 0);
/** Of 300 people, the share told that a habit without an effect has a clear one. */
const misled = (effects: number[], stay = 0, slow = 0) => {
  let hits = 0;
  for (let p = 0; p < 300; p++) if (compareAll(person(p, effects, stay, slow)).some((r, k) => effects[k] === 0 && r?.clear)) hits++;
  return hits / 300;
};

describe("compareAll", () => {
  const two = (a: number[], b: number[]): Comparison => ({ yes: [...a.map(() => true), ...b.map(() => false)], score: [...a, ...b] });

  it("needs five days of each answer, and skips days without an answer or a score", () => {
    expect(compareAll([two([60, 61, 62, 63], [50, 51, 52, 53, 54])])).toEqual([null]);
    const [r] = compareAll([{ yes: [true, null, true, true, true, true, false, false, false, false, false], score: [60, 999, 62, 58, 61, 59, 50, 52, 48, 51, 49] }]);
    expect(r).toMatchObject({ nYes: 5, nNo: 5, meanYes: 60, meanNo: 50, delta: 10, clear: true });
    expect(compareAll([{ yes: [true, true, true, true, true, false, false, false, false, false], score: [60, 61, 62, null, 63, 50, 51, 52, 53, 54] }])).toEqual([null]);
  });

  it("golden: Welch's t with the interval at the level the effect was judged at", () => {
    const [r] = compareAll([two([60, 62, 58, 61, 59], [50, 52, 48, 51, 49])]);
    // Means 60 and 50, SE 1, 8 df: t 10 against 1.860, the two-sided 10 % point.
    expect(r!.ciLow).toBeCloseTo(8.14, 1);
    expect(r!.ciHigh).toBeCloseTo(11.86, 1);
  });

  it("the interval leaves out zero exactly when the effect is clear", () => {
    for (let p = 0; p < 100; p++)
      for (const r of compareAll(person(p, [15, 10, -12, 0, 0, 0, 0, 0, 0, 0]))) if (r) expect(r.ciLow > 0 || r.ciHigh < 0).toBe(r.clear);
  });

  it("ten habits without an effect mislead about one person in ten, not nearly everyone", () => {
    expect(misled(NONE)).toBeLessThan(0.15);
    expect(misled(NONE, 0, 0.5)).toBeLessThan(0.15);
  });

  it("counts a run of like days in a slow stretch as few days", () => {
    expect(misled(NONE, 0.8, 0.85)).toBeLessThan(0.22);
  });

  it("finds a real 15-point effect among nine habits without one", () => {
    let found = 0;
    for (let p = 0; p < 300; p++) if (compareAll(person(p, [15, ...NONE.slice(1)]))[0]?.clear) found++;
    expect(found / 300).toBeGreaterThan(0.65);
  });
});

describe("tPValue", () => {
  it("matches the t table within 0.002", () => {
    for (const [t, df, p] of [[2.776, 4, 0.05], [2.262, 9, 0.05], [2.045, 29, 0.05], [3.169, 10, 0.01], [1.812, 10, 0.1]]) expect(Math.abs(tPValue(t, df) - p), `t ${t} df ${df}`).toBeLessThan(0.002);
  });
});
```

`src/core/algorithms/activityCost.test.ts`:

```ts
  it("calls a cost clear only when the mornings after stand out from the days' own ups and downs", () => {
    // Recovery swings ±20 around 60 whatever was done: the five mornings after average 4 points lower by chance.
    const swing = [80, 40, 70, 50, 60];
    const runs = [30, 40, 51, 60, 70].map(day);
    const after = new Set(runs.map((d) => addDays(d, 1)));
    const rec = series(100, 60, (i) => (after.has(day(i)) ? [44, 72, 52, 60, 52][runs.findIndex((d) => addDays(d, 1) === day(i))] : swing[i % 5]));
    const [run] = activityCost(new Map([["run", new Set(runs)]]), rec).items;
    expect(run).toMatchObject({ change: -3.7, clear: false });
  });
```

### 6.2 เทสต์เดิมที่ต้องแก้

- `src/core/engine/journal.test.ts` ลบ (สิ่งที่มันตรวจอยู่ใน `compare.test.ts` และ `journal.test.ts` ของ queries แล้ว)
- `src/core/algorithms/drivers.test.ts`: เอา argument `"bp"` และ `"glucose"` ออก ตัวเลขที่คาดหวังไม่เปลี่ยน
- `src/core/algorithms/activityCost.test.ts`: ผลที่คาดหวังเพิ่ม `clear: true`
- `src/queries/activityCost.test.ts`: ตัวช่วย `run()` รับ `clear = true` และเพิ่มกรณี `clear: false` ที่ต้องได้ `"flat"`

### 6.3 ผลที่ได้ตอนลอง

เทสต์ผ่าน ยกเว้นสองอย่างที่คาดไว้: `src/i18n/i18n.test.ts` (ข้อความ Strain ของ phase 06 ยังไม่ได้แปลในสำเนาที่ลอง) และ golden fingerprint ซึ่งต้องแก้ hash สองรายการ (เมื่อทำต่อจาก phase 10):

| คอลัมน์ | hash ใหม่ |
|---|---|
| `reports` | `b54260041dcec787` |
| `daily_scores.scoring_version` | `374dc6e7f655cda0` |

สามจุดที่ต้องมีข้อความใหม่ (`bounceText`, `costSentence` ในข้อ 4.5 และ teaser ในข้อ 4.6) ยังไม่ได้ลอง เพราะตอนลองไม่ได้แก้ข้อความ

`journal_impact` ไม่อยู่ในรายการ golden ข้อมูลตัวอย่าง: จำนวนผลที่ชัดเจนต่อวัน (ทุกพฤติกรรม สามคะแนน) 6.7 → 2.1

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

### 7.1 ADR

`docs/adr/0010-clear-effects-allow-for-every-habit-compared.md`:

```md
# A clear effect allows for every habit compared

The Pulse engine follows a reference study, which tests each logged habit on its own at 70%. The explainer called that loose on purpose: three in ten habits with no effect look clear by chance. People log about ten habits, so nearly everyone was shown at least one effect that was not there, and a habit kept for a stretch of good days was worse. We leave the study here. The days after a yes and after a no are compared with Welch's t, days that move together count as fewer days, and Benjamini–Hochberg looks at all the habits of one score together, so about one in ten of the effects called clear is chance. The journal, Recovery's behaviour chips, the drivers of blood pressure and glucose, and Activity Cost all use this rule.

## Considered options

- **Keep 70% and explain it.** The explainer did. A chip that says "Clear effect" is read before the explainer is.
- **90% for each habit on its own.** Better, but ten habits still mislead most people.
- **halo's bootstrap.** The same 90% per habit, a thousand resamples each, and it too takes a run of like days for as many observations.
- **One model with every habit in it.** It would separate habits that come together, and needs far more days than people log.

## Consequences

- Far fewer clear effects: about two of three real ones among ten habits after 90 days, and few after 30. The differences and the day counts still show.
- The interval is as wide as the rule needs, so it leaves out zero exactly when the effect is clear.
- Recovery's "86%+ Sleep Performance" chip goes: sleep is part of Recovery, so it could only say yes.
```

### 7.2 ข้อความ (อังกฤษต้นฉบับ ต้องแปลอีก 8 ภาษา)

| key | ข้อความใหม่ |
|---|---|
| `howItWorks:journalImpact.s1P0` | For each behaviour, Pulse compares the days you answered yes with the days you answered no: the difference in average next-day score. HRV shows as the change in standard deviations from your baseline. A t-test says how likely that difference is by chance. Days in a row that are alike count as fewer days, and the more behaviours you log, the stronger each one’s evidence has to be. |
| `howItWorks:journalImpact.s2R0Detail` | The difference stands out from chance, even with all your behaviours compared: a clear effect. |
| `howItWorks:journalImpact.s2R1Detail` | It could be chance. More days may settle it. |
| `howItWorks:journalImpact.s3P2` | That difference alone could be luck, so Pulse tests it. From how much Recovery varies within the yes days and within the no days, a t-test puts a range around the difference. For this data the whole range sits below zero. |
| `howItWorks:journalImpact.s3P3` | So the label is Negative, a clear effect. Had the range run from, say, minus 14 to plus 3, the label would be No clear effect. Had there been only 4 yes days, Pulse would say Needs more data, because it needs at least 5 yes and 5 no days. It shows an association, not proof of cause. |
| `howItWorks:journalImpact.s4P0` | This is an association, not proof of cause. It does not adjust for other behaviours or training, so a tag you tend to log on hard days can look harmful. Of the effects called clear, about one in ten is still chance. Days without an answer are left out. |
| `journal:teaser.noneClear` (ใหม่) | No behaviour has a clear effect yet. More days of answers will tell. |
| `strain:bounce.unclear` (ใหม่) | No clear change yet |
| `strain:costSentence.unclear` (ใหม่) | `After {{activity}}, your Recovery the next morning averages {{pts}}% {{way}} {{against}}, which is within its usual ups and downs. No clear cost so far.` |
| `strain:costSentence.wayBelow` / `wayAbove` (ใหม่) | below / above |
| `drivers:range` | `Likely range of the difference: {{low}} to {{high}}` |
| `health:behavior.sleep86` | ลบ |

ตัวเลขตัวอย่างใน `s3P0`–`s3P3` (−11.6 จุด จาก 8 yes และ 21 no) มาจากข้อมูลที่ไม่ได้อยู่ใน repo ให้สร้างข้อมูล 29 วันใหม่ รัน `compareAll` แล้วใช้ตัวเลขที่ได้

### 7.3 เอกสาร

- `docs/algorithms/drivers.md` หัวข้อ Effect: แทนย่อหน้า bootstrap ด้วยกฎใน `compare.ts`
- `docs/engine.md` หัวข้อ Journal insights: กฎใหม่ และเพิ่มใน Fixes ว่า journal impact ออกจาก study ตาม ADR 0010
- `CONTEXT.md`: เพิ่ม **Clear effect** พร้อม "_Avoid_: significant, proven"
- `src/coach/texts.ts:71`: คำอธิบาย `get_journal_impacts` ระบุว่า `effect: none` แปลว่ายังแยกจากโชคไม่ได้ ห้ามเล่าเป็นผล

## 8. เสร็จเมื่อ

- [ ] ข้อมูลตัวอย่าง: Journal insights ของ Recovery แสดง Alcohol ชัดเจน และ Late caffeine เป็น Unclear
- [ ] ช่วงใน coach ไม่คร่อมศูนย์เฉพาะแถวที่ชัดเจน
- [ ] หน้ากิจกรรมที่มี 4–7 ครั้งแสดง "No clear change yet" เมื่อความต่างอยู่ในความแปรปรวน
- [ ] หน้า Journal ที่มีคำตอบครบแต่ไม่มีผลชัด บอกว่ายังไม่มีผลที่ชัดเจน ไม่ใช่ให้ตอบเพิ่มอีก 5 วัน
- [ ] ป้ายพฤติกรรมในหน้า Recovery ไม่มี "86%+ Sleep Performance"
- [ ] `rg "sleep86|bootstrapCI" src/queries src/core/algorithms/drivers.ts src/core/engine` ไม่เจออะไร
- [ ] `pnpm typecheck && pnpm lint && pnpm test` ผ่าน รวมถึง hash ใหม่และการแปลครบ 9 ภาษา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **ผู้ใช้จะเห็นผลที่ชัดเจนหายไปหลังอัปเดต** ควรบอกใน changelog ว่าเกณฑ์เข้มขึ้น ไม่ใช่ข้อมูลหาย
- **สัดส่วนผลปลอม 10%** (`FALSE_SHARE`): 0.05 เหลือผลปลอมครึ่งหนึ่งแต่พบผลจริงน้อยลง 0.20 พบผลจริงมากขึ้น ถ้าอยากให้หน้าจอมีอะไรให้ดูในเดือนแรก แนะนำเพิ่มสถานะ "ดูเหมือนมีผล ต้องการข้อมูลอีก" แทนการลดเกณฑ์
- **ป้าย `sleep86`** ถ้าอยากเก็บไว้ ให้เทียบกับ `hrvZ` แทน Recovery เพราะ HRV ไม่มี Sleep Performance อยู่ข้างใน
- **`consistentWake`** ยังมีส่วนวัดตัวเองเล็กน้อย (Sleep Consistency เป็นส่วนหนึ่งของ Sleep Performance) แต่ไม่เกินหนึ่งหรือสองจุดของ Recovery
- **ความเร็ว** ต่อวันที่คำนวณใหม่ใช้ autocorrelation 14 ค่า × (พฤติกรรม + 3) × 90 วัน เร็วกว่า bootstrap 1,000 รอบที่ถูกแทนในหน้า Recovery มาก และ `key` ยังข้ามวันที่ข้อมูลไม่เปลี่ยน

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

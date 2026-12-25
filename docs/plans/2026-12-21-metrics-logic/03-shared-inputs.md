# Phase 03: ค่าตั้งต้นที่หลายสูตรใช้ร่วมกัน (max HR, ชีพจรขณะพัก, อุณหภูมิผิวหนัง)

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-23 ใน [pahnkcn/pulse-mobile#10](https://github.com/pahnkcn/pulse-mobile/pull/10) (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูง สูตรของ phase 04, 06, 07 และ 12 ยืนบนค่าสามตัวนี้ |
| ต้องทำ phase ไหนก่อน | ไม่มี แต่ทำต่อจาก 02 จะสะดวกที่สุด |
| phase ที่รอไฟล์นี้ | 04, 06, 07, 12 |
| SCORING_VERSION | เพิ่มหนึ่ง (39 → 40 ถ้าลงต่อจาก 02) |
| ADR | ต้องเพิ่ม `docs/adr/0002-one-max-heart-rate-as-of-the-day.md` เพราะเลิกใช้ 220 − อายุ ตาม study |
| ไฟล์หลัก | `src/core/engine/maxHr.ts` (ใหม่), `src/pipeline/maxHr.ts` (ใหม่), `src/pipeline/index.ts`, `stage1.ts`, `restingHr.ts`, `scores.ts`, `engine.ts`, `src/queries/common.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A และ B ท้ายไฟล์ก่อน

## 1. สรุป

สามค่าที่สูตรส่วนใหญ่ใช้เป็นฐานมีปัญหาคนละแบบ

1. **อัตราเต้นหัวใจสูงสุด (max HR) มีสองค่าในแอปเดียวกัน** โซนของ Pulse engine ใช้ 220 − อายุ ส่วนของ halo ใช้ 208 − 0.7 × อายุ แล้วยกขึ้นตามค่าที่เรียนรู้จากการออกกำลังกาย หน้า Settings จึงแสดงสองค่าในหน้าเดียว และทั้งสองค่าคิดจากอายุ "วันนี้" ทุกวันเกิดจึงเปลี่ยนคะแนนย้อนหลังทั้งหมด
2. **ชีพจรขณะพักผสมสองสเกล** วันที่ Fitbit ยังไม่ส่งค่ามา แอปใช้ค่าที่ประเมินเองจากตอนนอนแทน ซึ่งต่ำกว่าของ Fitbit หลายครั้งต่อนาที Recovery ของเช้าวันนั้นจึงสูงเกินจริง
3. **อุณหภูมิผิวหนังที่ไม่มีค่าฐาน** ถูกคิดเป็น "สูงกว่าปกติ 34 องศา" และหัก Recovery เต็ม 30 คะแนน

แผนนี้ให้มี max HR ค่าเดียวตามวันที่ของข้อมูล ชีพจรขณะพักสเกลเดียว และไม่มีค่าอุณหภูมิเมื่อไม่มีค่าฐาน

## 2. ปัญหาและหลักฐาน

### 2.1 max HR สองค่า

| ผู้ใช้ค่า | สูตรวันนี้ | ที่อยู่ |
|---|---|---|
| โซนของ Pulse engine, Day Strain, Strain ของการออกกำลังกาย, Training Load, นาทีในโซนของ Pulse Age | ค่าที่ตั้งเอง ไม่อย่างนั้น 220 − อายุ | `engineMaxHr`, `src/pipeline/index.ts:32` |
| ส่วนของ halo: Training Effect, Recovery Time, Fitness Age, Active Zone Minutes ตอนนำเข้า | ค่าที่ตั้งเอง ไม่อย่างนั้นค่าที่มากกว่าระหว่าง 208 − 0.7 × อายุ กับค่าที่เรียนรู้ | `resolveMaxHr`, `src/pipeline/index.ts:28` |
| หน้าจอที่ไม่มีแถวคะแนน และหน้าบันทึกการออกกำลังกายสด | 220 − อายุ | `maxHrOf`, `src/queries/common.ts:41` |

| อายุ | 220 − อายุ | 208 − 0.7 × อายุ |
|---|---|---|
| 20 | 200 | 194 |
| 40 | 180 | 180 |
| 60 | 160 | 166 |
| 70 | 150 | 159 |

ผลที่ผู้ใช้เห็น:

- วิ่ง 45 นาทีที่ 150 bpm ได้ Strain 57.0 ถ้า max HR เป็น 180 แต่ได้ 49.2 ถ้าเป็น 188
- คนที่ออกกำลังกายจนหัวใจถึง 196 แอปเรียนรู้ค่านี้แล้ว แต่โซนและ Strain ยังคิดจาก 220 − อายุ
- หน้า Settings แสดง max HR ที่เรียนรู้ในการ์ดโปรไฟล์ (`ProfileCard.tsx:33`) แต่ตารางโซนข้างใต้ (`HeartRateZones.tsx:73`) สร้างจาก 220 − อายุ

### 2.2 วันเกิดเปลี่ยนประวัติ

`pipelineOptions` คิดทั้งสองค่าจากอายุ ณ `today` แล้วส่งให้ทุกวัน และค่านี้อยู่ใน `stage1Key` ผลคือวันเกิดหรือค่าที่เรียนรู้ใหม่ทำให้คะแนนย้อนหลังทุกวันถูกคิดใหม่ด้วยค่าของวันนี้ ขัดกับกฎ Causality ใน AGENTS.md

### 2.3 ชีพจรขณะพักสองสเกล

`dayRestingHr` (`src/pipeline/restingHr.ts:85`) คือ `daily ?? session ?? null` ค่าแรกมาจาก Fitbit ค่าที่สองคือช่วง 5 นาทีที่ต่ำที่สุดของคืนที่ Pulse หาเอง คอมเมนต์ใน `src/queries/watchSignals.ts:57–61` บอกไว้แล้วว่าค่าที่สองต่ำกว่าหลาย bpm และหน้านั้นจึงไม่เอามาปนกัน แต่ Recovery กับ Health Monitor เอามาปน

ตัวอย่าง: baseline 58 ± 2.5 bpm วันที่ Fitbit ส่งค่าช้า แอปใช้ค่าประเมิน 52 ส่วนของชีพจรขณะพักจึงได้เต็ม และ Recovery สูงขึ้น 15 คะแนน พอค่าจริงมาถึง คะแนนก็ตกลง

### 2.4 อุณหภูมิผิวหนังไม่มีค่าฐาน

`tempDelta` (`src/pipeline/engine.ts:237`) ใช้ `nightlyTempC − (tempBaselineC ?? 0)` ถ้าไม่มีค่าฐาน ค่าที่ได้คืออุณหภูมิจริง เช่น 34.3 องศา แล้วถูกอ่านเป็น "ร้อนกว่าปกติ 34.3 องศา"

ในข้อมูลตัวอย่างมี 6 วันจาก 180 วันที่เป็นแบบนี้ (2026-04-03 ถึง 05 และ 2026-07-09 ถึง 11) วันที่ 2026-07-09 เสีย 30 คะแนนเต็มเพดาน แล้วค่าเหล่านี้ยังเข้าไปใน baseline ของอุณหภูมิต่อ ช่วงปกติของ Health Monitor จึงกว้างเป็น −6.31 ถึง 10.78 องศา

การนำเข้าจริงจาก Health Connect เขียนค่าฐานเป็น 0 เมื่อต้นทางไม่ให้มา (`src/health/import.ts:1006`) ผู้ใช้จริงจึงโดนน้อยกว่าข้อมูลตัวอย่าง แต่สูตรก็ยังผิด

## 3. ความรู้ที่ต้องใช้

- **208 − 0.7 × อายุ** มาจาก [Tanaka และคณะ 2001 (JACC)](https://pubmed.ncbi.nlm.nih.gov/11153730/) ซึ่งรวม 351 งาน พบว่า 220 − อายุ ประเมินต่ำไปในคนสูงอายุ ความคลาดเคลื่อนรายคนราว 10 bpm ค่าที่เรียนรู้จากการออกกำลังกายจริงจึงมีประโยชน์
- **ค่าที่เรียนรู้** คือเปอร์เซ็นไทล์ 99.5 ของชีพจรระหว่างออกกำลังกายใน 365 วัน ตรวจสัปดาห์ละครั้ง ขึ้นได้อย่างเดียวและต้องขึ้นอย่างน้อย 2 bpm เก็บใน `daily_values` ที่ day `"latest"` key `learned_max_hr`
- **ความหนักของแต่ละโซน** แนวทาง ACSM ([สรุปใน Fahey 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC8581515/)) จัด 57–63% ของ max HR เป็นเบา, 64–76% ปานกลาง, 77–95% หนัก โซน 1 ของแอป (50–60%) จึงเป็นเบา ทุกหน้าจอใช้โซนแบบ % ของ max HR ส่วน % ของช่วงชีพจรสำรอง (HRR) เหลือไว้เฉพาะ Active Zone Minutes และส่วนของ halo
- **import วนกันไม่ได้** `src/queries/common.ts` import `@/pipeline` ไม่ได้ เพราะ `stage2.ts` import จาก `queries/common` อยู่ โค้ดเรียนรู้ max HR จึงต้องแยกเป็น `src/pipeline/maxHr.ts`
- **golden test ไม่เห็นข้อ 2.1** เพราะโปรไฟล์ในเทสต์ตั้ง `maxHr: 183` ไว้เอง ต้องดูผลจาก `strainInputs.test.ts`

## 4. โค้ดที่จะแก้

### 4.1 ไฟล์ใหม่ `src/core/engine/maxHr.ts`

```ts
// The one max heart rate: the engine's zones and Strain, halo's extras, the derived minutes, a live workout and every
// screen read it from here, as of the day they are about.
import { wholeYears } from "@/lib/time";

/** A max heart rate learned from workouts, from the day it was learned ("" for the first, which counts for every day). */
export type LearnedMaxHr = { day: string; bpm: number };

export type MaxHrProfile = { birthDate: string; maxHr: number | null; learnedMaxHr?: readonly LearnedMaxHr[] };

/** The age formula, on the person's age that day (Tanaka 2001: 208 − 0.7 × age, 351 studies; about ±10 bpm for one person). */
export const estimatedMaxHr = (birthDate: string, day: string): number => Math.round(208 - 0.7 * wholeYears(birthDate, day));

/**
 * The max heart rate that counts on `day`: the person's own; else the age formula, raised to the highest heart rate their
 * workouts had shown by that day. A later rise counts from its own day on, so it never rewrites earlier days.
 */
export function maxHrOn(p: MaxHrProfile, day: string): number {
  if (p.maxHr != null) return p.maxHr;
  const learned = p.learnedMaxHr?.findLast((x) => x.day <= day)?.bpm ?? 0;
  return Math.max(estimatedMaxHr(p.birthDate, day), learned);
}
```

ค่าแรกที่เรียนรู้นับย้อนไปทุกวัน (`day: ""`) เพราะตอนติดตั้งใหม่ แอปได้ข้อมูลย้อนหลังมาพร้อมกันทั้งก้อน ค่าถัด ๆ ไปนับจากวันที่พบเท่านั้น

### 4.2 ไฟล์ใหม่ `src/pipeline/maxHr.ts`

ย้าย `learnedMaxHr` กับค่าคงที่ `LEARNED_*` จาก `src/pipeline/index.ts` มาที่นี่ แล้วเปลี่ยนจาก "เก็บค่าเดียว" เป็น "เก็บทุกครั้งที่ขึ้น" แถวเดิมในเครื่องผู้ใช้กลายเป็นค่าแรกเอง ไม่ต้องย้ายข้อมูล และไม่ต้องแก้ `Store`

```ts
/**
 * daily_values keys (on day "latest"): the first learned max HR, each later rise on `learned_max_hr:<day it was learned>`,
 * and the day it was last checked (epoch days).
 */
export const LEARNED_MAX_HR_KEY = "learned_max_hr";
export const LEARNED_MAX_HR_CHECKED_KEY = "learned_max_hr_checked";

export async function learnMaxHr(store: Store, profile: Profile, today: string): Promise<LearnedMaxHr[]> {
  if (profile.maxHr != null) return [];
  const latest = await store.dailyValues({ from: "latest", to: "latest" });
  const learned = learnedSteps(latest);
  const checked = latest.find((v) => v.key === LEARNED_MAX_HR_CHECKED_KEY)?.value ?? null;
  const todayN = daysBetween("1970-01-01", today);
  if (checked != null && todayN - checked >= 0 && todayN - checked < LEARNED_MAX_HR_EVERY_DAYS) return learned;
  // …read the last LEARNED_MAX_HR_DAYS of workout heart rate into `bpm`, exactly as learnedMaxHr does today…
  const est = estimateHRmax(bpm, null);
  const observed = est.source === "observed" ? Math.round(est.hrmax) : null;
  const top = learned.at(-1);
  const rise: LearnedMaxHr | null =
    observed == null ? null : !top ? { day: "", bpm: observed } : observed >= top.bpm + LEARNED_MAX_HR_STEP ? { day: today, bpm: observed } : null;
  await store.upsertDailyValues([
    ...(rise ? [{ day: "latest", key: rise.day ? `${LEARNED_MAX_HR_KEY}:${rise.day}` : LEARNED_MAX_HR_KEY, value: rise.bpm }] : []),
    { day: "latest", key: LEARNED_MAX_HR_CHECKED_KEY, value: todayN },
  ]);
  return rise ? [...learned, rise] : learned;
}

/** The learned max HRs among the "latest" values, oldest first. */
const learnedSteps = (latest: readonly DailyValue[]): LearnedMaxHr[] =>
  latest
    .flatMap((v) =>
      v.key === LEARNED_MAX_HR_KEY
        ? [{ day: "", bpm: v.value }]
        : v.key.startsWith(`${LEARNED_MAX_HR_KEY}:`)
          ? [{ day: v.key.slice(LEARNED_MAX_HR_KEY.length + 1), bpm: v.value }]
          : [],
    )
    .sort((a, b) => (a.day < b.day ? -1 : 1));

/** The learned max HRs as stored, for the screens. */
export const learnedMaxHrs = async (store: Store) => learnedSteps(await store.dailyValues({ from: "latest", to: "latest" }));
```

### 4.3 pipeline อ่านค่าของแต่ละวัน

`PipelineOptions.profile` (`src/pipeline/types.ts`):

```ts
// before
maxHr: number;
engineMaxHr?: number;

// after
/** The person's own max HR, or null; a day's max HR is maxHrOn(profile, day), for both engines (docs/adr/0002). */
maxHr: number | null;
/** Max HRs learned from workouts, each from the day it was learned. */
learnedMaxHr?: readonly LearnedMaxHr[];
```

| ที่ | ก่อน | หลัง |
|---|---|---|
| `pipelineOptions` (`index.ts:76`) | `maxHr: resolveMaxHr(…)`, `engineMaxHr: engineMaxHr(…)` | `maxHr: profile.maxHr`, `learnedMaxHr: await learnMaxHr(store, profile, today)` |
| `stage1Key` (`stage1.ts:77`) | `opts.profile.maxHr` และ `opts.profile.engineMaxHr` | `maxHrOn(opts.profile, day)` ตัวเดียว วันเก่าจึงมี key เดิมเมื่อค่าใหม่มีผลเฉพาะวันหลัง |
| `stage1Day` (`stage1.ts:390`) | `const maxHr = opts.profile.maxHr` | `const maxHr = maxHrOn(opts.profile, day)` |
| `engineDay` (`stage1.ts:290`) | `opts.profile.engineMaxHr ?? opts.profile.maxHr` | `const { maxHr } = s1` |
| `scoreHealthspan` (`scores.ts:630`) | `maxHr: opts.profile.maxHr` | `maxHr: maxHrOn(opts.profile, d.day)` |
| `src/data/seed.ts:804`, `src/health/sync.ts:357` | `resolveMaxHr(profile, today)` | `maxHrOn(profile, today)` (ค่ารายวันของการนำเข้าเป็นงานของ phase 12) |

### 4.4 หน้าจออ่านค่าเดียวกัน

`src/queries/common.ts`:

```ts
/** A day's max HR as the pipeline resolves it (engine/maxHr.ts), for a day that has no scored row to read it from. */
export const maxHrOf = async (ctx: QueryCtx, day = ctx.today) => maxHrOn({ ...ctx.profile, learnedMaxHr: await learnedMaxHrs(ctx.store) }, day);
```

`maxHrOf` กลายเป็น async ที่เรียกจึงต้องแก้ตาม:

- `strain.ts`, `activity.ts`, `health.ts`: `const maxHr = row?.s1?.maxHr ?? (await maxHrOf(ctx, day));` แล้วส่งตัวเลขให้ `zoneNote(row, maxHr)` กับ `dayZoneNote(row, maxHr)` แทนการส่ง `ctx`
- `src/live/workoutStart.ts`: await ครั้งเดียวต้นฟังก์ชัน แล้วใช้ทั้งใน `workoutSetup` และ `maxHr`
- `settings.ts`: `const maxHr = await maxHrOf(ctx)` และ `maxHrSource: p.maxHr ? "set" : maxHr > estimatedMaxHr(p.birthDate, today) ? "learned" : "estimated"`
- `HeartRateZones.tsx`: รับ `maxHr` เป็น prop จาก `SettingsScreen.tsx` (`data.profile.maxHr`) แทนการคำนวณเอง
- `src/coach/tools.ts:510`: `get_profile` คืน `maxHr` ที่ใช้จริงจาก `maxHrOf(ctx)` แทน `p.maxHr` ที่มักเป็น null

### 4.5 ชีพจรขณะพักสเกลเดียว: `src/pipeline/restingHr.ts`

```ts
// before
export const dayRestingHr = (daily: number | null | undefined, session: number | null | undefined): number | null => daily ?? session ?? null;

// after
/** Days back the usual gap between Fitbit's value and Pulse's estimate is read from, and how many of them it needs. */
export const RHR_GAP_DAYS = 60;
export const RHR_GAP_MIN = 5;

/**
 * The day's own resting heart rate, the one every score and screen uses: Fitbit's daily value, else Pulse's estimate from
 * the night's sleep (the lowest steady 5 minutes), moved onto Fitbit's scale by the usual gap between the two. `gaps`:
 * Fitbit's value minus the estimate on the earlier days that have both. Someone without a single such day keeps the plain
 * estimate, as their baseline is on it too; with too few of them to know the gap, the day has no value.
 */
export function dayRestingHr(daily: number | null | undefined, session: number | null | undefined, gaps: readonly number[]): number | null {
  if (daily != null) return daily;
  if (session == null) return null;
  if (!gaps.length) return session;
  if (gaps.length < RHR_GAP_MIN) return null;
  const s = [...gaps].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return Math.round(session + (s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2));
}
```

ส่วนที่ส่งค่าให้:

```ts
// engine.ts, newEngineFold
/** Fitbit's resting HR minus Pulse's estimate on the last days with both (restingHr.ts dayRestingHr). */
rhrGaps: [] as number[],

// engine.ts, foldEngineDay (after the day is scored, so a day never judges itself)
if (d.dm?.rhrBpm != null && d.cache.sessionRhr != null) push(e.rhrGaps, d.dm.rhrBpm - d.cache.sessionRhr, RHR_GAP_DAYS);

// stage2.ts
const d = dayOf(data, inputs, day, opts, f.engine.rhrGaps);

// scores.ts, dayOf
rhr: dayRestingHr(data.metrics.get(day)?.rhrBpm, cache.sessionRhr, rhrGaps),

// queries/common.ts, loadDays: the gap lives in the fold, so the screens read the value the pipeline used
rhr: metrics.get(d)?.rhrBpm ?? r?.recovery?.inputs?.rhr ?? null,
```

ลำดับ "ค่าที่ยกมา / ค่าประมาณ" ใน `resolveRestingHr` ของ stage 1 ไม่แตะ เพราะใช้แค่วางโซนของ halo ไม่ได้แสดงเป็นค่าของวัน

### 4.6 อุณหภูมิผิวหนัง: `src/pipeline/engine.ts:237`

```ts
// before
const tempDelta = (d: Day) => (d.dm?.nightlyTempC == null ? null : d.dm.nightlyTempC - (d.dm.tempBaselineC ?? 0));

// after: no baseline, no deviation
const tempDelta = (d: Day) => (d.dm?.nightlyTempC == null || d.dm.tempBaselineC == null ? null : d.dm.nightlyTempC - d.dm.tempBaselineC);
```

หน้าจอแสดงสถานะ "calibrating" ให้เองเมื่อมี `nightlyTempC` แต่ไม่มีค่าเบี่ยงเบน (`src/queries/recovery.ts:158`, `health.ts:405`)

## 5. ขั้นตอนทำ

1. สร้าง `src/core/engine/maxHr.ts` กับเทสต์ แล้วสร้าง `src/pipeline/maxHr.ts`
2. เปลี่ยน `PipelineOptions` แล้วไล่แก้ตาม error ของ typecheck (ตารางใน 4.3)
3. แก้ฝั่ง queries, Settings, live workout และโค้ช (4.4)
4. แก้ `dayRestingHr` กับ Fold (4.5) แล้วแก้ `tempDelta` (4.6)
5. แก้เทสต์เดิมตามหัวข้อ 6 เพิ่มเทสต์ใหม่
6. ทำตามภาคผนวก B คอลัมน์ที่ควรขยับ: `recovery`, `health_monitor`, `strain_target`, `training_load`, `scoring_version`, `reports` (ทั้งหมดมาจากข้อ 4.6)
7. เขียน ADR และแก้ข้อความตามหัวข้อ 7

## 6. เทสต์

เทสต์เดิมที่ต้องแก้ เพราะผูกกับ API เก่า:

| ไฟล์ | สิ่งที่ต้องแก้ |
|---|---|
| `src/pipeline/strainInputs.test.ts:27–99` | ใช้ `learnMaxHr` ที่คืน array, `learnedMaxHrs`, `maxHrOn` |
| `src/pipeline/pipeline.test.ts:17, 138, 557` | `resolveMaxHr` → `maxHrOn` และ `rhr` ที่คาดไว้อ่านจาก `recovery.inputs.rhr` เมื่อไม่มีค่าของ Fitbit |
| `src/pipeline/pipeline.test.ts:595` | วันที่ 101 ของข้อมูลตัวอย่างไม่มีค่าฐาน จึงต้องเป็น `toBeNull()` ย้ายการตรวจว่าเป็นตัวเลขไปวันที่ 110 |
| `src/queries/strain.test.ts:76–81` | `dayZoneNote` รับตัวเลข |

เทสต์ใหม่ `src/core/engine/maxHr.test.ts`:

```ts
const P = { birthDate: "1966-03-10", maxHr: null };

it("is the person's own when they set one, whatever was learned", () => {
  expect(maxHrOn({ ...P, maxHr: 171, learnedMaxHr: [{ day: "", bpm: 190 }] }, "2026-10-07")).toBe(171);
});

it("follows the age on the day, so a birthday moves only the days from it on", () => {
  expect(estimatedMaxHr(P.birthDate, "2026-03-09")).toBe(167); // 59: 208 − 41.3
  expect(estimatedMaxHr(P.birthDate, "2026-03-10")).toBe(166); // 60: 208 − 42
});

it("takes the learned one from the day it was learned; the first also covers the days before it", () => {
  const p = { ...P, learnedMaxHr: [{ day: "", bpm: 172 }, { day: "2026-09-01", bpm: 178 }] };
  expect(maxHrOn(p, "2026-05-01")).toBe(172);
  expect(maxHrOn(p, "2026-08-31")).toBe(172);
  expect(maxHrOn(p, "2026-09-01")).toBe(178);
});
```

เพิ่มใน `strainInputs.test.ts` (ข้อสำคัญที่สุดของ phase นี้ พิสูจน์ว่าประวัติไม่ถูกแก้):

```ts
it("scores the engine's zones, and a later rise never rescores an earlier day", async () => {
  const store = new MemoryStore();
  await workout(store, TODAY, 196);
  await runPipeline(store, PROFILE, { today: TODAY });
  expect(((await store.getScores(TODAY))!.strain as Stage1Day).engine!.strain!.maxHr).toBe(196);
  const later = addDays(TODAY, 7);
  await store.deleteExercises([`w-${TODAY}`]);
  await workout(store, later, 201);
  await runPipeline(store, PROFILE, { today: later });
  expect(((await store.getScores(later))!.strain as Stage1Day).engine!.strain!.maxHr).toBe(201);
  expect(((await store.getScores(TODAY))!.strain as Stage1Day).engine!.strain!.maxHr).toBe(196);
});
```

เพิ่มใน `restingHr.test.ts`:

```ts
it("moves the estimate onto Fitbit's scale by the usual gap, so a late value doesn't lift Recovery", () => {
  expect(dayRestingHr(null, 52, [5, 6, 6, 7, 30])).toBe(58);
});
it("keeps the plain estimate for someone whose days never carry Fitbit's, and none while the gap is unknown", () => {
  expect(dayRestingHr(null, 52, [])).toBe(52);
  expect(dayRestingHr(null, 52, [6, 6])).toBeNull();
});
```

ผลตอนลองในสำเนา repo: typecheck ผ่าน เทสต์ทั้งชุดเหลือไม่ผ่านแค่ golden fingerprint

| ค่าบนข้อมูลตัวอย่าง | ผล |
|---|---|
| max HR ของ engine | 184 → 183 (อายุ 36) |
| Recovery | เปลี่ยนเฉลี่ย 1.4 คะแนน มากสุด 27.5 ในวันที่ 2026-07-09 (วันที่เคยโดนหักเพราะอุณหภูมิ) |
| Day Strain | เปลี่ยนเฉลี่ย 0.35 มากสุด 1.64 |
| วันที่มีค่าอุณหภูมิเบี่ยงเบน | 160 → 154 วัน (6 วันที่ผิดหายไป) |

hash ใหม่เมื่อทำต่อจาก phase 02: `recovery` `5e2194ddf43e7c01`, `health_monitor` `05e14a73eb8e6e14`, `strain_target` `18f1f59fc6beda10`, `training_load` `10b8928d1cd2147a`, `scoring_version` `0d1e2513d7836db3`, `reports` `6eb8eaa705058ad1`

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

ADR ใหม่ `docs/adr/0002-one-max-heart-rate-as-of-the-day.md` (เอกสารใน `docs/adr` เป็นภาษาอังกฤษ):

```markdown
# One max heart rate, as of the day

The Pulse engine took its max heart rate from the reference study, 220 − age, while halo's extras used Tanaka's
208 − 0.7 × age raised to the highest heart rate the person's workouts had shown. One person had two sets of zones, and
because both were read as of today, every birthday rescored the whole history. We leave the study here on purpose: there
is one max heart rate, the person's own, else Tanaka's for their age on that day, raised to what their workouts had
shown by that day.

## Considered options

- **Keep 220 − age for the engine.** It reads low past 40 (150 against 159 at 70), so older people sit in higher zones
  than they work in, and the learned max never reaches the scores people look at.
- **One value for the whole history, as of today.** Simple, but it breaks the rule that a later day never changes an
  earlier one.

## Consequences

- People over 40 without their own max heart rate see lower Strain; people under 40 see it a little higher.
- The first learned max counts for every day, since a new install reads its history at once; later rises count from the
  day they were seen.
```

| key | ข้อความอังกฤษที่เสนอ |
|---|---|
| `howItWorks.strain.s0R3Detail` | The value in Settings; else 208 − 0.7 × your age that day, or the highest heart rate your workouts have shown when that is higher. Zone 1 starts at 50% of it, then 60, 70, 80 and 90%. |
| `howItWorks.hrRecovery.s3P0` | เปลี่ยนตัวอย่างเป็นอายุ 36: 208 − 0.7 × 36 = 183 bpm โซน 4 เริ่มที่ 147 bpm (phase 06 เขียนตัวอย่างนี้ใหม่ทั้งย่อหน้า) |

- `docs/engine.md` หัวข้อ What every score shares และ `CONTEXT.md` เพิ่มคำว่า "Max heart rate"
- คอมเมนต์ที่ยังพูดถึง 220 − age: `src/queries/common.ts:40–46`, `src/pipeline/types.ts`, `src/data/types.ts` (ค้นด้วย `grep -rn "220" src --include=*.ts`)

## 8. เสร็จเมื่อ

- `grep -rn "engineMaxHr\|resolveMaxHr" src` ไม่เจออะไร
- หน้า Settings แสดง max HR กับขอบโซนที่ตรงกัน
- เปลี่ยน `today` ข้ามวันเกิดแล้ว stage 1 คิดใหม่เฉพาะวันตั้งแต่วันเกิดเป็นต้นไป (`result.stage1Reran`)
- เทสต์ทั้งหมดผ่าน

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **คะแนนย้อนหลังเปลี่ยนหนึ่งครั้ง** คนอายุเกิน 40 ที่ไม่ได้ตั้ง max HR จะเห็น Strain ต่ำลง คนอายุน้อยกว่าเห็นสูงขึ้นเล็กน้อย
- **ค่าที่เรียนรู้เจือจางเมื่อซ้อมเบาเยอะ** เปอร์เซ็นไทล์ 99.5 รวมทุกค่าจากทุกครั้งที่ออกกำลังกาย จำลองคนที่ทำอินเทอร์วัลถึง 190 bpm สัปดาห์ละครั้งได้ 192 แต่ถ้าทำเดือนละครั้งและวิ่งเบาสัปดาห์ละ 4 ครั้งได้ 184 ถ้าจะแก้ให้ใช้ "อันดับสามของค่าเฉลี่ย 30 วินาทีสูงสุดในแต่ละครั้ง" ซึ่งได้ 190 ทั้งสองกรณี แผนนี้ยังไม่รวม เพราะค่าที่ขึ้นได้อย่างเดียวช่วยไว้ส่วนหนึ่ง
- **วันที่มีค่าประเมินแต่ยังรู้ส่วนต่างไม่พอ** (มีวันคู่กัน 1–4 วัน) จะไม่มีชีพจรขณะพักและไม่มี Recovery จนกว่าค่าของ Fitbit จะมา เจ้าของเลือกให้แสดงแบบ Provisional แทนได้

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

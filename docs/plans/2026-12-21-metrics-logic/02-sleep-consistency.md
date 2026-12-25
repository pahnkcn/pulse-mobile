# Phase 02: Sleep Consistency ต้องเห็นเวลาเข้านอนก่อนเที่ยงคืน

วันที่: 2026-12-21 สถานะ: ลงโค้ดแล้ว 2026-12-23 ใน [pahnkcn/pulse-mobile#8](https://github.com/pahnkcn/pulse-mobile/pull/8) (โค้ดในไฟล์นี้คือแผนตั้งต้นจาก commit `9675776` ถ้าต่างจากใน repo ให้ยึดใน repo)

| หัวข้อ | รายละเอียด |
|---|---|
| ความสำคัญ | สูงสุดของชุดนี้ เป็นบั๊กที่ทำให้ตัวเลขผิดจริง |
| ต้องทำ phase ไหนก่อน | ไม่มี |
| phase ที่รอไฟล์นี้ | 09 (Pulse Age ใช้ค่า consistency) |
| SCORING_VERSION | เพิ่มหนึ่ง (38 → 39 ถ้าลงเป็นตัวแรก) |
| ไฟล์หลัก | `src/pipeline/engine.ts`, `src/pipeline/stage2.ts`, `src/core/engine/sleep.ts` |

ถ้าเพิ่งเปิด session ใหม่ ให้อ่านภาคผนวก A (บริบทโปรเจกต์) และ B (ขั้นตอนเปลี่ยน version) ท้ายไฟล์ก่อน

## 1. สรุป

Sleep Consistency วันนี้ตัดทุกนาทีที่นอนก่อนเที่ยงคืนทิ้ง คนที่เข้านอน 19:00 สลับกับ 23:59 โดยตื่น 07:00 ทุกวันจึงได้ 100% ทั้งที่เวลาเข้านอนต่างกันเกือบ 5 ชั่วโมง และต่อให้แก้บั๊กนี้แล้ว สเกลก็ยังไม่ตรงกับเกณฑ์ 80/70 บนจอและค่าอ้างอิง 70 ใน Pulse Age เพราะทั้งสองคิดมาสำหรับ Sleep Regularity Index (SRI) ไม่ใช่ "เปอร์เซ็นต์นาทีที่ตรงกัน"

ทางแก้คือเลิกใช้สูตรนี้ แล้วใช้ SRI ที่ pipeline คำนวณอยู่แล้วทุกวันแต่ไม่ได้แสดง (`SleepRow.sri`)

## 2. ปัญหาและหลักฐาน

### 2.1 นาทีก่อนเที่ยงคืนหายไป

`scoreEngineSleep` (`src/pipeline/engine.ts:129–144`) วาดช่วงที่หลับของแต่ละวันลงบนนาฬิกา 1,440 นาที แล้วเทียบว่าแต่ละนาทีตรงกันกี่คู่วัน แต่ละวัน `n` ถูกวาดจากสองช่วง คือคืนของวันนั้นเอง (`n.spans`) กับคืนของวันก่อนหน้า (`from.spans`) แล้วตัดให้อยู่ในเที่ยงคืนถึงเที่ยงคืนของวัน `n`

แอปนับคืนเป็นของวันที่ตื่น ผลจึงเป็นแบบนี้:

- คืนของวัน `n` เริ่ม 23:00 ของเมื่อวาน ส่วน 23:00–24:00 อยู่นอกวัน `n` จึงถูกตัด
- คืนก่อนหน้าจบไปตั้งแต่เช้าเมื่อวาน อยู่นอกวัน `n` ทั้งคืน จึงไม่เติมอะไรเลย

ช่วงค่ำของทุกวันจึงว่างเสมอ ไม่ว่าจะเข้านอนกี่โมงก่อนเที่ยงคืน

| รูปแบบ 10 คืน (สลับคืนเว้นคืน) | ค่าที่แอปแสดง | SRI จริง |
|---|---|---|
| เข้านอน 19:00 / 23:59 ตื่น 07:00 | 100 | 58.5 |
| เข้านอน 21:00 / 23:45 ตื่น 07:00 | 100 | 77.1 |
| เข้านอน 23:59 / 03:00 ตื่น 07:00 | 92.9 | 74.9 |
| เข้านอน 23:00 ตื่น 05:00 / 08:00 | 92.9 | 75.0 |
| เข้านอน 00:30 ตื่น 07:00 / 09:00 | 95.2 | 83.3 |

### 2.2 สเกลไม่ตรงกับเกณฑ์ที่ใช้ตัดสิน

ต่อให้วาดช่วงค่ำถูกต้อง สูตรเดิมก็ให้ "เปอร์เซ็นต์นาทีที่ตรงกัน" ซึ่งสูงเสมอเพราะคนตื่นอยู่ราว 16 ชั่วโมงเหมือนกันทุกวัน เวลานอนที่แกว่งมากจึงยังได้เกิน 80

| เวลาเข้านอนและตื่นแกว่ง | % นาทีที่ตรงกัน | SRI |
|---|---|---|
| ±30 นาที | 97.6 | 90.6 |
| ±60 นาที | 94.6 | 81.3 |
| ±120 นาที | 87.8 | 62.8 |
| ±180 นาที | 81.9 | 46.7 |
| สุ่มเวลานอน 8 ชั่วโมงทุกวัน | 60.9 | 21.1 |

### 2.3 ใครได้รับผลบ้าง

- หน้า Sleep, การ์ดบน Home, Trends, รายงาน และข้อความของโค้ช แสดงค่านี้
- Weekly Plan ใช้เป้า 80 (`PLAN_DEFAULTS.consistency` ใน `src/core/algorithms/weeklyPlan.ts`) เกือบทุกคนจึงผ่านเสมอ
- Pulse Age (`foldPulseAgeDay`, `src/pipeline/engine.ts:619–644`) เอาค่านี้ไปเข้าสูตรความเสี่ยงที่ค่าอ้างอิง 70 เป็น SRI ทุกคนจึงได้ส่วนลดอายุเกินจริง บนข้อมูลตัวอย่างเฉลี่ย −1.74 ปี แทนที่จะเป็น −1.44 ปี

## 3. ความรู้ที่ต้องใช้

**SRI คืออะไร** สำหรับทุกนาที ถามว่าตอนนี้กับอีก 24 ชั่วโมงถัดไปอยู่ในสถานะเดียวกันไหม (หลับทั้งคู่หรือตื่นทั้งคู่)

`SRI = −100 + 200 × สัดส่วนนาทีที่ตรงกัน`

100 คือเวลานอนเหมือนเดิมทุกวัน 0 คือสุ่ม ค่าติดลบเป็นไปได้ในทางทฤษฎีและแอปแสดงเป็น 0 (`sriDisplay`)

**แอปมีของพร้อมใช้แล้ว** `sleepRegularity` ใน `src/pipeline/scores.ts:243–265` คำนวณ SRI ทุกวันจาก 7 ช่วงเที่ยงวันถึงเที่ยงวัน (ช่วงค่ำจึงไม่ถูกตัด) นับงีบด้วย และข้ามคู่วันที่ใส่นาฬิกาไม่ถึง 720 นาทีหรือไม่มีการนอนเลย ผลอยู่ใน `SleepRow.sri` ส่วนคู่ล่าสุด (เมื่อคืนเทียบกับคืนก่อน) อยู่ใน `f.sriPair`

**ทำไมเกณฑ์ 80/70 เดิมยังใช้ได้กับ SRI** [Windred และคณะ 2024 (Sleep)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501/) วัด SRI จากเครื่องวัดการเคลื่อนไหวของคน 60,977 คน ค่ากลางคือ 81.0 (ครึ่งกลางอยู่ที่ 73.8–86.3) กลุ่มที่สม่ำเสมอน้อยสุดหนึ่งในห้าอยู่ต่ำกว่า 71.65 เกณฑ์บนจอจึงแปลว่า 80 ขึ้นไปคือครึ่งบนของประชากร และต่ำกว่า 70 คือกลุ่มที่สม่ำเสมอน้อยสุด

**สูตรความเสี่ยงใน Pulse Age ก็อยู่บนสเกลนี้** เทียบกับค่ากลางของกลุ่มที่สม่ำเสมอน้อยสุด สูตรในแอปให้อัตราเสี่ยง 0.89/0.86/0.84/0.81 สำหรับกลุ่มที่ 2–5 ส่วนงานวิจัย (ปรับตัวแปรครบ) ให้ 0.80/0.75/0.72/0.70 คือทิศทางและสเกลตรงกัน แต่แอปประเมินผลไว้เบากว่า ไม่ต้องแก้ในรอบนี้

**อย่าเอางานอื่นมาเทียบตรง ๆ** [Cribb และคณะ 2023 (eLife)](https://elifesciences.org/articles/88359) คำนวณ SRI อีกแบบ ค่ากลางอยู่แถว 60 ใช้เกณฑ์ข้างบนไม่ได้

**ใน Pulse Age ต้องใช้คู่ล่าสุดของแต่ละวัน** ถ้าใส่ SRI 7 คืนของทุกวันแล้วเฉลี่ย 28 วัน แต่ละคู่คืนจะถูกนับซ้ำถึง 6 ครั้ง ใส่เฉพาะคู่ล่าสุดแล้วเฉลี่ย แต่ละคู่จะถูกนับครั้งเดียว ทุกคู่มี 1,440 นาทีเท่ากัน ค่าเฉลี่ยของ SRI รายคู่จึงเท่ากับ SRI ที่รวมทุกคู่ โค้ดรุ่น 14 เคยทำแบบนี้มาแล้ว

## 4. โค้ดที่จะแก้

### 4.1 `src/pipeline/engine.ts`: เลิกวาดนาฬิกา

ก่อน (`scoreEngineSleep`):

```ts
// Consistency: the up-to-7 most recent days (D included) with a primary sleep, each painted with its own night and
// the night of the included day before it, as local clock minutes.
const spans: [number, number][] | null = d.mainSession ? segs.filter((g) => g.stage !== "awake").map((g) => [g.startTs, g.endTs]) : null;
const nights = [...e.nights, { dayStart: d.start, dayEnd: d.end, spans }].slice(-8);
const withSleep = nights.slice(1).filter((n) => n.spans);
const anchor = nights[0].spans ? nights[0] : null;
const paint = (n: (typeof nights)[number], from: (typeof nights)[number] | null): [number, number][] =>
  [...(from?.spans ?? []), ...n.spans!].flatMap(([s, t]): [number, number][] => {
    const a = Math.max(s, n.dayStart); // the part of the night before midnight is cut off here
    const b = Math.min(t, n.dayEnd);
    if (!(a < b)) return []; // and the night before ended yesterday morning, so it never gets past this line
    const m0 = localMinutes(a - (a % 60), tz);
    const m1 = b === n.dayEnd ? 1440 : localMinutes(b - (b % 60), tz);
    return m1 > m0 ? [[m0, m1]] : [];
  });
const consistency = sleepConsistency(withSleep.map((n, i) => paint(n, i === 0 ? anchor : withSleep[i - 1])));
```

หลัง: ลบทั้งก้อน พร้อมสิ่งที่มีไว้ให้มันอย่างเดียว ได้แก่ `consistency` และ `spans` ใน type `EngineSleep`, field `nights` ใน `newEngineFold`, บรรทัด `push(e.nights, …)` ใน `foldEngineDay`, พารามิเตอร์ `tz` ของ `scoreEngineSleep` (และที่เรียกใน `src/pipeline/stage2.ts:102`), import `sleepConsistency` กับ `localMinutes`

แล้วให้ `engineSleepRow` ใช้ SRI ที่ halo คำนวณไว้ในแถวเดียวกัน:

```ts
import { sriDisplay, sriOf } from "@/core/algorithms/sleepRegularity";

/**
 * The Sleep row with the engine's values in place of halo's: score, need and bank (as debt). Sleep Consistency is the Sleep
 * Regularity Index over the 7 nights ending on D (scores.ts sleepRegularity), shown on 0-100.
 */
export function engineSleepRow(row: SleepRow, s: EngineSleep): SleepRow {
  const r2 = (x: number | null) => (x == null ? null : roundHalfAway(x, 2));
  return {
    ...row,
    // …the other fields stay as they are…
    consistency: row.sri == null ? null : roundHalfAway(sriDisplay(row.sri), 1),
  };
}
```

### 4.2 `src/pipeline/engine.ts`: ค่าที่ส่งเข้า Pulse Age

```ts
// foldPulseAgeDay, before
sri: s.consistency,

// after
// Last night against the night before: averaged over the window, each pair of nights counts once.
sri: f.sriPair == null ? null : sriOf(f.sriPair.same, f.sriPair.pairs),
```

`f.sriPair` ถูกตั้งโดย `scoreSleep` ของวันเดียวกันก่อนถึงจุดนี้เสมอ (`stage2.ts` เรียก `scoreSleep` ก่อน `scoreEnginePulseAge`)

### 4.3 `src/core/engine/sleep.ts`: ลบสูตรที่ไม่มีใครใช้

ลบ `sleepConsistency` (บรรทัด 189–207) และบล็อกเทสต์ `describe("Sleep Consistency", …)` ใน `sleep.test.ts` (บรรทัด 112–118)

ค่า `consistency` ที่ `sleepRegularity` ใน `scores.ts` คำนวณอีกแบบ (`whoopConsistency` เทียบ 4 วันก่อนหน้า) ถูก `engineSleepRow` เขียนทับอยู่แล้ว เป็นโค้ดที่คัดลอกจาก halo ปล่อยไว้ได้

## 5. ขั้นตอนทำ

1. เขียนเทสต์ในหัวข้อ 6 ก่อน แล้วรันให้เห็นว่าสองในสามข้อไม่ผ่านบนโค้ดปัจจุบัน
2. แก้ `engine.ts`, `stage2.ts`, `sleep.ts`, `sleep.test.ts` ตามหัวข้อ 4
3. ทำตามภาคผนวก B คอลัมน์ที่ควรขยับมีแค่ `sleep`, `healthspan`, `scoring_version` และ `reports`
4. แก้ข้อความตามหัวข้อ 7 ให้ครบ 8 ภาษา
5. รัน `pnpm typecheck && pnpm lint && pnpm test`

## 6. เทสต์

ไฟล์ใหม่ `src/pipeline/consistency.test.ts`:

```ts
// Sleep Consistency through the pipeline: it must see bedtimes before midnight as well as after it.
import { describe, expect, it } from "vitest";
import { MemoryStore } from "@/data/memory";
import { emptyMetrics, type Profile } from "@/data/types";
import { addDays, localMidnight } from "@/lib/time";
import { runPipeline, type SleepRow } from "@/pipeline";

const TZ = "UTC";
const TODAY = "2026-10-07";
const PROFILE: Profile = { birthDate: "1986-06-01", sex: "male", maxHr: null, heightCm: 178, timeZone: TZ };

/** Ten nights; `night(i)` gives bed and wake in hours after the wake day's midnight (a bed before midnight is negative). */
async function sleepRow(night: (i: number) => { bed: number; wake: number }): Promise<SleepRow> {
  const store = new MemoryStore();
  await store.setProfile(PROFILE);
  for (let i = 0; i < 10; i++) {
    const day = addDays(TODAY, i - 9);
    const midnight = localMidnight(day, TZ);
    const { bed, wake } = night(i);
    const [startTs, endTs] = [midnight + bed * 3600, midnight + wake * 3600];
    const id = `night-${i}`;
    await store.putHr(Array.from({ length: 1440 }, (_, m) => ({ ts: midnight + m * 60, bpm: m < 420 ? 55 : 75 })));
    await store.upsertMetrics([{ ...emptyMetrics(day), steps: 6000, rhrBpm: 58, hrvMs: 45 }]);
    await store.upsertSessions(
      [{ id, day, startTs, endTs, isMain: true, processed: true, stagesStatus: "SUCCEEDED", asleepMin: (endTs - startTs) / 60, awakeMin: 0, deepMin: 60, lightMin: (endTs - startTs) / 60 - 160, remMin: 100 }],
      [
        { sessionId: id, startTs, endTs: startTs + 3600, stage: "deep" },
        { sessionId: id, startTs: startTs + 3600, endTs: startTs + 9600, stage: "rem" },
        { sessionId: id, startTs: startTs + 9600, endTs, stage: "light" },
      ],
    );
  }
  await runPipeline(store, PROFILE, { today: TODAY });
  return (await store.getScores(TODAY))!.sleep as SleepRow;
}

describe("Sleep Consistency", () => {
  it("reads 100 for the same bed and wake time every night", async () => {
    expect((await sleepRow(() => ({ bed: -1, wake: 7 }))).consistency).toBe(100);
  });

  it("falls when the bedtime swings before midnight and the wake time does not", async () => {
    // 19:00 one night, 23:59 the next: nearly five hours apart.
    const swings = await sleepRow((i) => ({ bed: i % 2 ? -5 : -1 / 60, wake: 7 }));
    expect(swings.consistency).toBeLessThan(70);
  });

  it("is the Sleep Regularity Index, on 0-100", async () => {
    const s = await sleepRow((i) => ({ bed: i % 2 ? -3 : -0.25, wake: 7 }));
    expect(s.consistency).toBeCloseTo(s.sri!, 0);
  });
});
```

ผลที่ได้ตอนลองในสำเนา repo:

- บนโค้ดปัจจุบันไม่ผ่าน 2 จาก 3 ข้อ (`expected 100 to be less than 70`, `expected 100 to be close to 77.08`) หลังแก้ผ่านครบ
- typecheck ผ่าน เทสต์ใน `src/pipeline`, `src/core/engine`, `src/queries`, `src/coach`, `src/screens`, `src/background` ผ่าน 654 จาก 655 ข้อ ข้อเดียวที่เหลือคือ golden fingerprint ซึ่งต้องแก้ hash ตามภาคผนวก B
- hash ที่ขยับ: `daily_scores.sleep` `0660cf732863bab1` → `f03e69c823796f1c`, `daily_scores.healthspan` `31b7b4465c200a6e` → `11771e3933deea57`, `daily_scores.scoring_version` `db3ece13631b6d6f` → `a8f7af4505b2c6c5`, `reports` `facfc0bf15200663` → `f841c5793896ef41`

ผลบนข้อมูลตัวอย่าง 180 วัน:

| ค่า | ก่อน | หลัง |
|---|---|---|
| Consistency เฉลี่ย (ต่ำสุด–สูงสุด) | 94.6 (92.1–98.9) | 90.3 (83.2–96.8) |
| ผลของ consistency ต่อ Pulse Age เฉลี่ย | −1.74 ปี | −1.44 ปี |
| Pulse Age ห่างจากอายุจริงเฉลี่ย | −4.95 ปี | −4.66 ปี |

## 7. ข้อความและเอกสารที่ต้องแก้ตาม

| key | ข้อความอังกฤษที่เสนอ |
|---|---|
| `howItWorks.sleepConsistency.s0R0Detail` | Main sleeps and naps, minute by minute, over the last 7 nights. |
| `howItWorks.sleepConsistency.s1P0` | Pulse compares each minute with the same minute 24 hours later: asleep at both, awake at both, or different. The result is the Sleep Regularity Index: 100 means the same sleep times every day, 0 means no pattern. Below 0 shows as 0. |
| `howItWorks.sleepConsistency.s2P0` (ใหม่) | In a study of about 61,000 adults, half scored above 81 and the least regular fifth scored below 72 (Windred 2024). |
| `howItWorks.sleepConsistency.s3P0` | It needs two nights in a row, with the band worn for at least half the day around each; otherwise there is no value. It rewards timing, not duration: two nights two hours late lower it even with the same total sleep. |

- key ใหม่ `s2P0` ต้องเพิ่มใน `src/screens/more/howItWorksContent.ts` ด้วย
- `health.hsText.sri`, `ui.infoCards.sleepDebt` และ `goals.planHint.consistency` ยังถูกต้อง ไม่ต้องแก้
- `docs/algorithms/sleep-regularity.md`: เพิ่มว่าค่านี้คือ Sleep Consistency บนจอแล้ว
- `src/coach/texts.ts`: ตรวจว่าคำอธิบาย consistency ไม่ขัดกับสูตรใหม่
- `docs/engine.md` หัวข้อ Sleep Performance: เติมหมายเหตุว่า Sleep Consistency เปลี่ยนเป็น SRI แล้ว

## 8. เสร็จเมื่อ

- เทสต์ใหม่ทั้งสามข้อผ่าน และเทสต์เดิมทั้งชุดผ่านหลังแก้ golden hash
- `grep -rn "sleepConsistency(" src/core/engine src/pipeline` ไม่เจออะไร (ฟังก์ชันชื่อเดียวกันใน `src/core/scoring/sleep.ts` เป็นของ halo คนละสูตร และไม่มีใครเรียก)
- คอลัมน์ที่ขยับมีแค่สี่ตัวในหัวข้อ 5
- คำอธิบายในแอปตรงกับสูตรทั้ง 8 ภาษา

## 9. ความเสี่ยงและเรื่องที่เจ้าของต้องตัดสิน

- **ค่าของทุกคนจะลดลง** ประวัติทั้งหมดถูกคิดใหม่ คนที่เห็น 95% มาตลอดอาจเห็น 85% ควรเขียนใน release note ว่าเปลี่ยนวิธีวัด
- **คนที่ข้อมูลชีพจรห่างมาก** `sleepRegularity` ต้องการนาทีที่มีชีพจรอย่างน้อย 720 นาทีต่อช่วง ถ้านาฬิกาส่งค่าทุก 5–15 นาที ค่าจะหายไปจากเดิมที่เคยมี ถ้าเจอกรณีนี้ให้เปลี่ยนเงื่อนไขเป็น "มีชีพจรอย่างน้อย 12 ชั่วโมงจาก 24" ใน phase นี้เลย
- **เกณฑ์ 80/70 และเป้า 80 ใน Weekly Plan** แผนนี้เสนอให้คงไว้ เพราะใกล้ค่ากลางและขอบล่างของงานวิจัย เจ้าของเลือกตัวเลขอื่นได้โดยแก้ `src/queries/sleep.ts` กับ `PLAN_DEFAULTS`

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

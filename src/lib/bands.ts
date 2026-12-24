// Band and tone logic for data colour (spec §2.3, §5.0). Colour is a data channel: every helper
// here returns a meaning first, and the token for it second.
import { PACE_NOISE } from "@/core/engine/pulseAge";
import { i18n } from "@/i18n/config";

/** Data tokens. `bg`/`text` are literal class names so Tailwind sees them; `css` is for Recharts props. */
export const DATA_COLORS = {
  "recovery-green": { bg: "bg-recovery-green", text: "text-recovery-green", css: "var(--recovery-green)" },
  "recovery-yellow": { bg: "bg-recovery-yellow", text: "text-recovery-yellow", css: "var(--recovery-yellow)" },
  // Red fills use --recovery-red; red text uses the lifted --recovery-red-text (contrast, spec §2.3 ◆).
  "recovery-red": { bg: "bg-recovery-red", text: "text-recovery-red-text", css: "var(--recovery-red)" },
  strain: { bg: "bg-strain", text: "text-strain-text", css: "var(--strain)" },
  sleep: { bg: "bg-sleep", text: "text-sleep", css: "var(--sleep)" },
  optimal: { bg: "bg-optimal", text: "text-optimal-text", css: "var(--optimal)" },
  warning: { bg: "bg-warning", text: "text-warning-text", css: "var(--warning)" },
  "stress-low": { bg: "bg-stress-low", text: "text-stress-low-text", css: "var(--stress-low)" },
  "stress-medium": { bg: "bg-stress-medium", text: "text-stress-medium-text", css: "var(--stress-medium)" },
  "stress-high": { bg: "bg-stress-high", text: "text-stress-high-text", css: "var(--stress-high)" },
  "stage-awake": { bg: "bg-stage-awake", text: "text-stage-awake", css: "var(--stage-awake)" },
  "stage-rem": { bg: "bg-stage-rem", text: "text-stage-rem", css: "var(--stage-rem)" },
  "stage-light": { bg: "bg-stage-light", text: "text-stage-light", css: "var(--stage-light)" },
  "stage-deep": { bg: "bg-stage-deep", text: "text-stage-deep", css: "var(--stage-deep)" },
  "energy-active": { bg: "bg-energy-active", text: "text-energy-active", css: "var(--energy-active)" },
  "energy-resting": { bg: "bg-energy-resting", text: "text-energy-resting", css: "var(--energy-resting)" },
  "chart-5": { bg: "bg-chart-5", text: "text-chart-5", css: "var(--chart-5)" },
  "bp-systolic": { bg: "bg-bp-systolic", text: "text-bp-systolic", css: "var(--bp-systolic)" },
  "bp-diastolic": { bg: "bg-bp-diastolic", text: "text-bp-diastolic", css: "var(--bp-diastolic)" },
  muted: { bg: "bg-muted-foreground", text: "text-muted-foreground", css: "var(--muted-foreground)" },
} as const;
export type DataColor = keyof typeof DATA_COLORS;

/** Each zone's fill, cool to hot as WHOOP colours them: grey-blue, blue, green, orange, red. */
export const ZONE_COLOR: Record<number, DataColor> = { 1: "sleep", 2: "strain", 3: "optimal", 4: "warning", 5: "recovery-red" };

/**
 * The colour of a Trend View part or breakdown band by its key (stack series, day bands, zones). Unknown keys, such
 * as strength activity types, take strain blue.
 */
export function partColor(key: string): string {
  const zone = /^z([1-5])$/.exec(key);
  if (zone) return DATA_COLORS[ZONE_COLOR[Number(zone[1])]].css;
  const strainBand = ["all_out", "strenuous", "moderate", "light"].indexOf(key);
  if (strainBand >= 0) return `var(--strain-band-${strainBand + 1})`;
  const named: Record<string, DataColor> = {
    optimal: "optimal",
    sufficient: "muted",
    poor: "warning",
    green: "recovery-green",
    yellow: "recovery-yellow",
    red: "recovery-red",
    rem: "stage-rem",
    asleep: "sleep",
    need: "optimal",
    deep: "stage-deep",
    low: "stress-low",
    medium: "stress-medium",
    high: "stress-high",
    // Calories and distance on Metric detail: the resting or everyday part under the active or workout part.
    resting: "energy-resting",
    everyday: "energy-resting",
    active: "energy-active",
    workouts: "energy-active",
    // Blood pressure on Metric detail, as Health Monitor's card draws it.
    systolic: "bp-systolic",
    diastolic: "bp-diastolic",
  };
  return DATA_COLORS[named[key] ?? "strain"].css;
}

// --- Recovery (and Energy Bank, which bands exactly like Recovery) ---

export type RecoveryBand = "green" | "yellow" | "red";

/** ≥ 67 green, 34-66 yellow, below 34 red, on the whole number the screen shows: 66.5 reads 67% and is green. */
export function recoveryBand(value: number): RecoveryBand {
  const shown = Math.round(value);
  if (shown >= 67) return "green";
  if (shown >= 34) return "yellow";
  return "red";
}

// Getters: the word resolves when it is read (common namespace).
export const BAND_WORD: Record<RecoveryBand, string> = {
  get green() {
    return i18n.t("common:band.green");
  },
  get yellow() {
    return i18n.t("common:band.yellow");
  },
  get red() {
    return i18n.t("common:band.red");
  },
};
export const BAND_COLOR: Record<RecoveryBand, DataColor> = {
  green: "recovery-green",
  yellow: "recovery-yellow",
  red: "recovery-red",
};
export const recoveryColor = (value: number): DataColor => BAND_COLOR[recoveryBand(value)];

/** Dial fill: Recovery by band; Strain and Sleep have one hue each, whatever the value. */
export function dialColor(variant: "recovery" | "strain" | "sleep", value: number): DataColor {
  if (variant === "recovery") return recoveryColor(value);
  return variant;
}

// --- Stress 0-100 (the engine's levels: high from 60, medium from 30) ---

export type StressLevel = "low" | "medium" | "high";
/** On the whole number the screen shows, like Recovery's bands. */
export function stressLevel(value: number): StressLevel {
  const shown = Math.round(value);
  if (shown >= 60) return "high";
  if (shown >= 30) return "medium";
  return "low";
}
export const STRESS_WORD: Record<StressLevel, string> = {
  get low() {
    return i18n.t("common:stressLevel.low");
  },
  get medium() {
    return i18n.t("common:stressLevel.medium");
  },
  get high() {
    return i18n.t("common:stressLevel.high");
  },
};
export const STRESS_COLOR: Record<StressLevel, DataColor> = {
  low: "stress-low",
  medium: "stress-medium",
  high: "stress-high",
};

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
/** On the whole number the screen shows, like Recovery's bands. */
export function sleepStatus(key: keyof typeof SLEEP_MARKS, value: number): SleepStatus {
  const shown = Math.round(value);
  const [optimal, sufficient] = SLEEP_MARKS[key];
  return shown >= optimal ? "optimal" : shown >= sufficient ? "sufficient" : "poor";
}

// --- Pace of Aging ---

/** Pace of Aging in words' keys (health:pace.*): within PACE_NOISE of 1.0x is the normal rate. */
export const paceBand = (pace: number): "younger" | "normal" | "older" => (Math.abs(pace - 1) < PACE_NOISE ? "normal" : pace < 1 ? "younger" : "older");

// --- Direction-aware deltas (KeyStatRow, ContributorRow, TrendChart) ---

/** Which way is good. `neutral` still shows the arrow direction, never a good/bad tone. */
export type GoodDirection = "up" | "down" | "neutral" | "toward_zero";
export type Tone = "good" | "bad" | "neutral";
export type DeltaDir = "up" | "down" | "flat";

/** Good directions per metric (spec §5.0). U10 and U13 pick from here rather than restating them. */
export const GOOD_DIRECTION = {
  hrv: "up",
  resting_hr: "down",
  respiratory_rate: "down",
  sleep_performance: "up",
  hours: "up",
  consistency: "up",
  efficiency: "up",
  calories: "neutral",
  steps: "up",
  spo2: "up",
  skin_temp: "toward_zero",
  strain: "neutral",
  vo2max: "up",
  stress: "down",
  energy: "up",
  weight: "neutral",
  // Less isn't better for everyone: someone lean already loses more than fat.
  body_fat: "neutral",
  lean_mass: "up",
} as const satisfies Record<string, GoodDirection>;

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
  if (direction === "neutral") return { dir, tone: "neutral" };
  if (direction === "toward_zero") return { dir, tone: Math.abs(value) < Math.abs(average) ? "good" : "bad" };
  return { dir, tone: (direction === "up") === (dir === "up") ? "good" : "bad" };
}

// --- Status chips (spec §5.0) ---

export type ChipTone = "optimal" | "warning" | "alert" | "neutral";
export const CHIP_TONE_CLASS: Record<ChipTone, string> = {
  optimal: "bg-optimal/15 text-optimal-text",
  warning: "bg-warning/15 text-warning-text",
  alert: "bg-recovery-red/15 text-recovery-red-text",
  neutral: "bg-secondary text-foreground-secondary",
};

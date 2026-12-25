/** The mean, 0 for an empty list (the engine's own, core/engine/math.ts, is null there). */
export const mean = (values: number[]): number => (values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length);

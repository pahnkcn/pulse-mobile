// Thai on the explorer's canvas. Barlow and Figtree have no Thai glyphs, and a Skia font draws characters one by one, so
// even with a Thai typeface the tone marks would land on the vowels. The Thai parts of a label are shaped once as Skia
// paragraphs in the phone's own font; the numbers and Latin words beside them stay in the chart's fonts. A label without
// Thai is drawn as before.
import { Skia, type SkCanvas, type SkFont, type SkPaint, type SkParagraph } from "@shopify/react-native-skia";
import type { FaceWeight } from "./fonts";
import { labelRuns } from "./labelRuns";

/** The shaped Thai parts of a set of labels, by their text; null when the labels have none. */
export type ThaiInk = Record<string, { p: SkParagraph; w: number; base: number }> | null;

function shape(text: string, size: number, weight: FaceWeight, color: string) {
  const p = Skia.ParagraphBuilder.Make({ maxLines: 1 })
    .pushStyle({ color: Skia.Color(color), fontSize: size, fontStyle: { weight: weight as number }, locale: "th" })
    .addText(text)
    .build();
  p.layout(1000);
  return { p, w: p.getLongestLine(), base: p.getLineMetrics()[0]?.baseline ?? size };
}

/** Shapes each different Thai part of `texts` once. Few are different (12 months, 7 weekdays, a handful of notes), however many points there are. */
export function thaiInk(texts: readonly string[], size: number, weight: FaceWeight, color: string): ThaiInk {
  let ink: ThaiInk = null;
  for (const text of texts)
    labelRuns(text).forEach((run, i) => {
      if (i % 2 && !ink?.[run]) (ink ??= {})[run] = shape(run, size, weight, color);
    });
  return ink;
}

/** Width of a label, its Thai parts in `ink` and the rest in `font`. */
export function labelWidth(text: string, font: SkFont, ink: ThaiInk): number {
  "worklet";
  if (!text) return 0;
  if (!ink) return font.getTextWidth(text);
  return labelRuns(text).reduce((w, run, i) => w + (!run ? 0 : i % 2 && ink[run] ? ink[run].w : font.getTextWidth(run)), 0);
}

/** Draws a label with its baseline at `y`. */
export function drawLabel(canvas: SkCanvas, text: string, x: number, y: number, paint: SkPaint, font: SkFont, ink: ThaiInk): void {
  "worklet";
  if (!ink) {
    canvas.drawText(text, x, y, paint, font);
    return;
  }
  let at = x;
  labelRuns(text).forEach((run, i) => {
    if (!run) return;
    const thai = i % 2 ? ink[run] : undefined;
    if (thai) thai.p.paint(canvas, at, y - thai.base);
    else canvas.drawText(run, at, y, paint, font);
    at += thai ? thai.w : font.getTextWidth(run);
  });
}

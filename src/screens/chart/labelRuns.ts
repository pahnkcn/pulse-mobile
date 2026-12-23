/** A label split where Thai starts and ends: the odd entries are Thai ("จ. 28 ก.ย." → "", "จ.", " 28 ", "ก.ย.", ""), so a label without any has one entry. */
export function labelRuns(text: string): string[] {
  "worklet";
  return text.split(/([\u0e00-\u0e7f]+(?:[ .]+[\u0e00-\u0e7f]+)*\.?)/);
}

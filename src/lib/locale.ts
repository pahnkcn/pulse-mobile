// The one locale every Intl formatter uses (src/lib/format.ts, src/queries/_lib.ts). It follows the app language plus the
// phone's region when the two agree (`de-AT`, `pt-BR`), set by src/state/app.ts on boot and on a language switch.
let locale = "en-US";
const listeners = new Set<() => void>();

export const getLocale = () => locale;

export function setLocale(tag: string): void {
  if (tag === locale) return;
  locale = tag;
  listeners.forEach((f) => f());
}

/** Formatters that cache an Intl instance call this to drop it when the locale changes. */
export const onLocaleChange = (f: () => void) => void listeners.add(f);

/** A Gregorian year as the locale writes it: Thai counts in the Buddhist era (2026 is 2569), and so does Intl in Node. */
export const shownYear = (year: number) => (locale.startsWith("th") ? year + 543 : year);
/** A date as formatted for `day`, its year as `shownYear` writes it: Hermes prints the Gregorian year in Thai, Node the Buddhist one. */
export const yearShown = (text: string, day: string) => {
  const year = day.slice(0, 4);
  return text.replace(year, String(shownYear(Number(year))));
};

let decimal: string | null = null;
listeners.add(() => (decimal = null));
/** The locale's decimal mark ("." in English, "," in German and Russian). */
export const decimalMark = () => (decimal ??= new Intl.NumberFormat(locale).formatToParts(1.1).find((p) => p.type === "decimal")?.value ?? ".");

/** `v.toFixed(d)` with the locale's decimal mark: "5,8" in German and Russian. For numbers shown to the person. */
export const localeFixed = (v: number, d: number) => v.toFixed(d).replace(".", decimalMark());

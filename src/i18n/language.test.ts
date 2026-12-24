import { afterEach, describe, expect, it, vi } from "vitest";
import { DAY, dayPhrase, formatDay } from "@/lib/format";
import { setLocale } from "@/lib/locale";
import { i18n } from "./config";
import { localeFor } from "./language";

const phone = vi.hoisted(() => ({ locales: [] as { languageCode: string; regionCode: string | null }[] }));
vi.mock("expo-localization", () => ({ getLocales: () => phone.locales }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

describe("localeFor", () => {
  afterEach(() => vi.restoreAllMocks());

  it("adds the phone's region when the phone speaks the language", () => {
    phone.locales = [{ languageCode: "en", regionCode: "US" }, { languageCode: "de", regionCode: "AT" }];
    expect(localeFor("de")).toBe("de-AT");
    expect(localeFor("th")).toBe("th");
    expect(localeFor("pt-BR")).toBe("pt-BR");
  });

  it("leaves out a region the phone's Intl does not know, which Hermes would answer in the phone's language", () => {
    // As Hermes on Android does; Node takes any region.
    vi.spyOn(Intl.DateTimeFormat, "supportedLocalesOf").mockImplementation((tags) => [tags].flat().map(String).filter((t) => t === "th-TH"));
    phone.locales = [{ languageCode: "th", regionCode: "MI" }];
    expect(localeFor("th")).toBe("th");
    phone.locales = [{ languageCode: "th", regionCode: "TH" }];
    expect(localeFor("th")).toBe("th-TH");
  });
});

describe("Thai dates", () => {
  afterEach(async () => {
    setLocale("en-US");
    await i18n.changeLanguage("en");
  });

  it("prints the weekday, month and year in Thai", async () => {
    await i18n.changeLanguage("th");
    setLocale("th");
    expect(formatDay("2026-01-16", DAY.monthDay)).toBe("16 ม.ค.");
    expect(formatDay("2026-01-14", DAY.long)).toBe("วันพุธที่ 14 มกราคม");
    expect(formatDay("2026-01", DAY.monthYear)).toBe("มกราคม 2569");
    expect(i18n.t("health:hub.vsTypical", { weekday: formatDay("2026-01-14", { weekday: "short" }) })).toBe("เทียบกับวันพุธ ถึงเวลานี้");
    expect(dayPhrase("2026-01-14", "2026-01-20")).toBe("เมื่อวันพุธ 14 ม.ค.");
  });
});

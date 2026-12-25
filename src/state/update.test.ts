// The daily update check (update.ts): what counts as an answer, how often it asks, and whose answer it may use. No phone
// and no network: storage, GitHub and the native modules are fakes.
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ storage: new Map<string, string>(), github: vi.fn<() => Promise<Response>>(), report: vi.fn() }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async (k: string) => fake.storage.get(k) ?? null, setItem: async (k: string, v: string) => void fake.storage.set(k, v) },
}));
vi.mock("expo-device", () => ({ supportedCpuArchitectures: ["arm64-v8a"] }));
vi.mock("expo-file-system", () => ({}));
vi.mock("expo-intent-launcher", () => ({}));
vi.mock("@/lib/telemetry", () => ({ report: fake.report }));
vi.mock("@/queries/settings", () => ({ APP_VERSION: "1.0.0" }));
vi.stubGlobal("fetch", fake.github);

const DAY = 24 * 60 * 60_000;
const apk = "pulse-mobile-1.1.0-arm64.apk";
const PUBLISHED = { tag_name: "v1.1.0", html_url: "https://github.com/x/releases/tag/v1.1.0", assets: [{ name: apk, browser_download_url: `https://github.com/x/${apk}` }] };
const answers = (status: number, body: unknown = {}) => async () => new Response(JSON.stringify(body), { status });
const offline = async () => Promise.reject(new TypeError("Network request failed"));

/** Opens the app: a new runtime and the check boot makes. The version the card offers, or null without a card. */
async function open(): Promise<string | null> {
  vi.resetModules();
  const m = await import("./update");
  await m.checkForUpdate();
  return m.getUpdate().available?.version ?? null;
}

describe("the daily update check", () => {
  beforeEach(() => {
    fake.storage.clear();
    fake.github.mockReset();
    fake.report.mockReset();
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 25), toFake: ["Date"] });
  });
  afterAll(() => vi.useRealTimers());

  it("takes a repository without a release as no update: nothing reported, and asked once a day", async () => {
    fake.github.mockImplementation(answers(404));
    expect(await open()).toBeNull();
    vi.setSystemTime(Date.now() + DAY - 1);
    expect(await open()).toBeNull();
    expect(fake.github).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    expect(await open()).toBeNull();
    expect(fake.github).toHaveBeenCalledTimes(2);
    expect(fake.report).not.toHaveBeenCalled();
  });

  it("never offers what another repository answered, even with GitHub out of reach", async () => {
    const theirs = { checkedAt: Date.now(), release: { version: "1.1.0", page: "https://github.com/adityaongit/pulse-mobile/releases/tag/v1.1.0", apks: { arm64: `https://github.com/adityaongit/${apk}` } } };
    // As builds that asked the original project stored it, without an address; and with one, should Pulse move again.
    for (const stored of [theirs, { ...theirs, url: "https://api.github.com/repos/adityaongit/pulse-mobile/releases/latest" }]) {
      fake.storage.set("pulse.update", JSON.stringify(stored));
      fake.github.mockImplementationOnce(offline);
      expect(await open()).toBeNull();
      fake.github.mockImplementationOnce(answers(404));
      expect(await open()).toBeNull();
    }
    expect(fake.github).toHaveBeenCalledTimes(4);
  });

  it("offers this repository's newer release, through a day offline, until it is withdrawn", async () => {
    fake.github.mockImplementationOnce(answers(200, PUBLISHED));
    expect(await open()).toBe("1.1.0");
    expect(await open()).toBe("1.1.0");
    expect(fake.github).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + DAY);
    fake.github.mockImplementationOnce(offline);
    expect(await open()).toBe("1.1.0");
    fake.github.mockImplementationOnce(answers(404));
    expect(await open()).toBeNull();
  });

  it("reports GitHub refusing, and asks again at the next start", async () => {
    fake.github.mockImplementation(answers(403));
    expect(await open()).toBeNull();
    expect(fake.report).toHaveBeenCalledWith("update.check_failed", { status: 403 });
    await open();
    expect(fake.github).toHaveBeenCalledTimes(2);
  });

  it("asks the repository that scripts/github-release.sh publishes to", async () => {
    const repo = /^REPO=(\S+)/m.exec(readFileSync("scripts/github-release.sh", "utf8"))?.[1];
    expect((await import("./update")).RELEASES_URL).toBe(`https://api.github.com/repos/${repo}/releases/latest`);
  });
});

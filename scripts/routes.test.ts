// Every screen but onboarding needs a profile. Expo Router keeps a deep link out of a route only when app/_layout.tsx
// lists that route under `Stack.Protected guard={onboarded}`: a route file that is not listed opens before onboarding.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const app = path.resolve(__dirname, "../app");

/** Outside the guard on purpose: onboarding itself, and a link that only redirects to guarded screens. */
const OPEN = ["onboarding", "workout-live"];

/** The root stack's screens: one per route file, and one for a folder with its own layout. */
const routes = (dir = ""): string[] =>
  readdirSync(path.join(app, dir), { withFileTypes: true }).flatMap((e) => {
    const name = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) return existsSync(path.join(app, name, "_layout.tsx")) ? [name] : routes(name);
    return /^[^_+].*\.tsx?$/.test(e.name) ? [name.replace(/\.tsx?$/, "")] : [];
  });

it("guards every route until onboarding is done", () => {
  const guarded = readFileSync(path.join(app, "_layout.tsx"), "utf8").match(/<Stack\.Protected guard=\{onboarded\}>([^]*?)<\/Stack\.Protected>/)![1];
  const listed = [...guarded.matchAll(/<Stack\.Screen name="([^"]+)"/g)].map((m) => m[1]);
  expect([...listed, ...OPEN].sort()).toEqual(routes().sort());
});

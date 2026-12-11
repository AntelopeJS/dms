import { rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BUNDLERS,
  color,
  design,
  dirs,
  useDesignProjects,
  watchEmail,
  writeJson,
} from "./helpers/dms-design-server";

const SOURCE =
  'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n';

const DEFAULT_BG = "#ffffff";

const REBUILD = { timeout: 15_000, interval: 1_000 };

const paint = (hex: string) => () => design({ ui: { bg: color(hex) } });
const removeDesign = () =>
  rmSync(join(dirs.project, "design"), { recursive: true, force: true });

const paintSystem = (hex: string) => () =>
  design({ ui: { bg: color(hex) } }, {}, "design-systems/ocre");
const platform = () =>
  writeJson("design-systems/platform.json", { platform: "ocre" });
const removePlatform = () =>
  rmSync(join(dirs.project, "design-systems/platform.json"), { force: true });

const background = (email: { code(): string | undefined }) =>
  /"--ui-bg":\s*"(#[0-9a-f]{6})"/u.exec(email.code() ?? "")?.[1];

useDesignProjects();

describe.each(BUNDLERS)("a watching e-mail build on %s", (bundler) => {
  it("rebuilds when design/ is created after it started; a plugin that leaves a design/ missing at its first build unwatched fails it", async () => {
    const email = await watchEmail(SOURCE, undefined, bundler);
    await vi.waitFor(() => expect(background(email)).toBe(DEFAULT_BG), REBUILD);
    await vi.waitFor(() => {
      paint("#654321")();
      expect(background(email)).toBe("#654321");
    }, REBUILD);
  }, 45_000);

  it("rebuilds each time a design/ that did not exist at its first build is deleted and created again; a plugin that stops watching with the first folder it saw fails it", async () => {
    const email = await watchEmail(SOURCE, undefined, bundler);
    await vi.waitFor(() => expect(background(email)).toBe(DEFAULT_BG), REBUILD);
    await vi.waitFor(() => {
      paint("#654321")();
      expect(background(email)).toBe("#654321");
    }, REBUILD);
    await vi.waitFor(() => {
      removeDesign();
      expect(background(email)).toBe(DEFAULT_BG);
    }, REBUILD);
    await vi.waitFor(() => {
      paint("#abcdef")();
      expect(background(email)).toBe("#abcdef");
    }, REBUILD);
  }, 60_000);

  it("rebuilds each time a design/ that existed at its first build is deleted and created again; a plugin that stops watching with the folder it watched fails it", async () => {
    paint("#123456")();
    const email = await watchEmail(SOURCE, undefined, bundler);
    await vi.waitFor(() => expect(background(email)).toBe("#123456"), REBUILD);
    await vi.waitFor(() => {
      removeDesign();
      expect(background(email)).toBe(DEFAULT_BG);
    }, REBUILD);
    await vi.waitFor(() => {
      paint("#abcdef")();
      expect(background(email)).toBe("#abcdef");
    }, REBUILD);
    await vi.waitFor(() => {
      paint("#fedcba")();
      expect(background(email)).toBe("#fedcba");
    }, REBUILD);
  }, 60_000);

  it("rebuilds an edit of a design/ that came back although the bundler watches none of its files; a plugin that leaves the folder that came back to the bundler's own watch fails it", async () => {
    paint("#123456")();
    const email = await watchEmail(SOURCE, undefined, bundler, [
      "**/design/**",
    ]);
    await vi.waitFor(() => expect(background(email)).toBe("#123456"), REBUILD);
    await vi.waitFor(() => {
      removeDesign();
      expect(background(email)).toBe(DEFAULT_BG);
    }, REBUILD);
    await vi.waitFor(() => {
      paint("#abcdef")();
      expect(background(email)).toBe("#abcdef");
    }, REBUILD);
    await vi.waitFor(() => {
      paint("#fedcba")();
      expect(background(email)).toBe("#fedcba");
    }, REBUILD);
  }, 60_000);

  it("follows the ★ system: rebuilds when platform.json moves it to a system created after the build started, when a file of that folder changes, and when it moves back; a plugin that watches design/ only fails it", async () => {
    paint("#123456")();
    const email = await watchEmail(SOURCE, undefined, bundler);
    await vi.waitFor(() => expect(background(email)).toBe("#123456"), REBUILD);
    await vi.waitFor(() => {
      paintSystem("#654321")();
      platform();
      expect(background(email)).toBe("#654321");
    }, REBUILD);
    await vi.waitFor(() => {
      paintSystem("#abcdef")();
      expect(background(email)).toBe("#abcdef");
    }, REBUILD);
    await vi.waitFor(() => {
      removePlatform();
      expect(background(email)).toBe("#123456");
    }, REBUILD);
    await vi.waitFor(() => {
      paint("#fedcba")();
      expect(background(email)).toBe("#fedcba");
    }, REBUILD);
  }, 90_000);
});

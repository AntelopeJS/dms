import { mkdirSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  color,
  design,
  dirs,
  hmrMessages,
  loadDesign,
  loadResolved,
  serve,
  stylesheet,
  useDesignProjects,
  write,
  writeJson,
} from "./helpers/dms-design-server";

const WAIT = { timeout: 10_000, interval: 500 };

const paint = (hex: string, folder = "design") =>
  design({ ui: { bg: color(hex) } }, {}, folder);
const platform = (name: string) =>
  writeJson("design-systems/platform.json", { platform: name });
const background = (hex: string) => `--ui-bg: ${hex};`;

useDesignProjects();

/** Waits until the dev server's watcher reports a write, since it reports no change made before it finished scanning. */
async function watched(server: Awaited<ReturnType<typeof serve>>) {
  let seen = 0;
  server.watcher.on("change", () => {
    seen += 1;
  });
  await vi.waitFor(() => {
    write("design-systems/probe.txt", String(Date.now()));
    expect(seen).toBeGreaterThan(0);
  }, WAIT);
}

describe("the dashboard's design comes from the platform system", () => {
  it("compiles the system platform.json names, over the DMS default, in the stylesheet and in virtual:dms-design; a plugin that compiles design/ whatever the file says fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/ocre");
    writeJson("design-systems/ocre/theme.json", {
      resolver: "tokens/design.resolver.json",
      brand: { name: "Maison Ocre" },
    });
    platform("ocre");
    const server = await serve();
    const css = await stylesheet(server);
    expect(css).toContain(background("#222222"));
    expect(css).not.toContain(background("#111111"));
    expect((await loadResolved(server)).light["--ui-bg"]).toBe("#222222");
    expect((await loadDesign(server)).brand.name).toBe("Maison Ocre");
  });

  it.each([
    ["is absent", undefined],
    ["is not JSON", "{"],
    ["names no valid system name", '{"platform":"Not A Name"}'],
    ["names a system the project does not list", '{"platform":"ghost"}'],
    ["holds a key besides platform", '{"platform":"ocre","other":1}'],
    ["names default", '{"platform":"default"}'],
  ])(
    "compiles design/ when platform.json %s; a plugin that fails or compiles a blank design instead fails it",
    async (_case, content) => {
      paint("#111111");
      paint("#222222", "design-systems/ocre");
      if (content !== undefined) write("design-systems/platform.json", content);
      expect(await stylesheet(await serve())).toContain(background("#111111"));
    },
  );

  it("compiles design/ when the platform system's folder is a link; a plugin that follows the link fails it", async () => {
    paint("#111111");
    paint("#222222", "elsewhere/ocre");
    mkdirSync(join(dirs.project, "design-systems"), { recursive: true });
    symlinkSync(
      join(dirs.project, "elsewhere/ocre"),
      join(dirs.project, "design-systems/ocre"),
    );
    platform("ocre");
    expect(await stylesheet(await serve())).toContain(background("#111111"));
  });

  it("compiles design/ when platform.json is a link, as the backend reads it; a plugin that follows the link to the file fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/ocre");
    writeJson("elsewhere/platform.json", { platform: "ocre" });
    symlinkSync(
      join(dirs.project, "elsewhere/platform.json"),
      join(dirs.project, "design-systems/platform.json"),
    );
    expect(await stylesheet(await serve())).toContain(background("#111111"));
  });
});

describe("the dashboard follows the platform system as it moves", () => {
  it("recompiles and sends dms:design-changed with platform.json when the ★ moves, although both systems compile the same; a plugin that sends only when the outputs changed fails it", async () => {
    paint("#222222", "design-systems/ocre");
    paint("#222222", "design-systems/sable");
    platform("ocre");
    const server = await serve();
    await stylesheet(server);
    const sent = await hmrMessages(server);
    await vi.waitFor(() => {
      platform("sable");
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-changed",
        data: { file: "platform.json" },
      });
    }, WAIT);
    expect(await stylesheet(server)).toContain(background("#222222"));
  });

  it("draws the new ★'s values once platform.json moves it; a plugin that keeps the folder it compiled first fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/ocre");
    paint("#333333", "design-systems/sable");
    platform("ocre");
    const server = await serve();
    expect(await stylesheet(server)).toContain(background("#222222"));
    await vi.waitFor(async () => {
      platform("sable");
      expect(await stylesheet(server)).toContain(background("#333333"));
    }, WAIT);
    await vi.waitFor(async () => {
      rmSync(join(dirs.project, "design-systems/platform.json"), {
        force: true,
      });
      expect(await stylesheet(server)).toContain(background("#111111"));
    }, WAIT);
  });

  it("follows a ★ whose folder is created after the server started, with design-systems/ itself; a plugin that watches only the folders it found at its start fails it", async () => {
    paint("#111111");
    const server = await serve();
    expect(await stylesheet(server)).toContain(background("#111111"));
    await vi.waitFor(async () => {
      paint("#222222", "design-systems/ocre");
      platform("ocre");
      expect(await stylesheet(server)).toContain(background("#222222"));
    }, WAIT);
  });

  it("falls back to design/ when the ★'s folder is deleted, and takes it back when it is created again; a plugin that compiles the folder it first found fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/ocre");
    platform("ocre");
    const server = await serve();
    expect(await stylesheet(server)).toContain(background("#222222"));
    await watched(server);
    rmSync(join(dirs.project, "design-systems/ocre"), { recursive: true });
    await vi.waitFor(
      async () =>
        expect(await stylesheet(server)).toContain(background("#111111")),
      WAIT,
    );
    await vi.waitFor(async () => {
      paint("#444444", "design-systems/ocre");
      expect(await stylesheet(server)).toContain(background("#444444"));
    }, WAIT);
  });

  it("takes a ★ whose folder appears as a renamed one; a plugin that waits for a write inside the folder fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/staging");
    platform("ocre");
    const server = await serve();
    expect(await stylesheet(server)).toContain(background("#111111"));
    await watched(server);
    renameSync(
      join(dirs.project, "design-systems/staging"),
      join(dirs.project, "design-systems/ocre"),
    );
    await vi.waitFor(
      async () =>
        expect(await stylesheet(server)).toContain(background("#222222")),
      WAIT,
    );
  });
});

describe("a design/ that appears with its files", () => {
  it("recompiles the outputs and sends dms:design-changed when design/ is created after the server started with its token file already in it; a plugin that watches the folder only for writes made after it adds it fails it", async () => {
    const server = await serve();
    expect(await stylesheet(server)).toContain(background("#ffffff"));
    const sent = await hmrMessages(server);
    paint("#123456", "staging");
    renameSync(join(dirs.project, "staging"), join(dirs.project, "design"));
    await vi.waitFor(() => {
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-changed",
        data: { file: "theme.json" },
      });
    }, WAIT);
    expect(await stylesheet(server)).toContain(background("#123456"));
  });
});

describe("a design/ that appears empty", () => {
  it("recompiles the outputs and sends dms:design-changed once its token file is written right after the folder is created; a plugin that ignores a file written between its folder's creation and the watcher's first scan fails it", async () => {
    const server = await serve();
    expect(await stylesheet(server)).toContain(background("#ffffff"));
    const sent = await hmrMessages(server);
    mkdirSync(join(dirs.project, "design"));
    paint("#123456");
    await vi.waitFor(() => {
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-changed",
        data: { file: "tokens/light.tokens.json" },
      });
    }, WAIT);
    expect(await stylesheet(server)).toContain(background("#123456"));
  });
});

describe("the events of a design system's files", () => {
  it("updates the outputs and sends dms:design-changed with the file, and dms:design-system-changed with the system, when a file of the ★ folder changes; a plugin that watches design/ only fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/ocre");
    platform("ocre");
    const server = await serve();
    await stylesheet(server);
    const sent = await hmrMessages(server);
    await vi.waitFor(() => {
      paint("#abcdef", "design-systems/ocre");
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-changed",
        data: { file: "tokens/light.tokens.json" },
      });
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-system-changed",
        data: { system: "ocre" },
      });
    }, WAIT);
    await vi.waitFor(async () =>
      expect(await stylesheet(server)).toContain(background("#abcdef")),
    );
  });

  it("sends only dms:design-system-changed with its name when a file of a system that is not the ★ changes, and leaves the outputs alone; a plugin that recompiles for any system's file fails it", async () => {
    paint("#111111");
    paint("#222222", "design-systems/ocre");
    paint("#333333", "design-systems/sable");
    platform("ocre");
    const server = await serve();
    await stylesheet(server);
    const sent = await hmrMessages(server);
    await vi.waitFor(() => {
      paint("#abcdef", "design-systems/sable");
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-system-changed",
        data: { system: "sable" },
      });
    }, WAIT);
    await vi.waitFor(() => {
      paint("#fedcba");
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-system-changed",
        data: { system: "default" },
      });
    }, WAIT);
    expect(sent).not.toContainEqual(
      expect.objectContaining({ event: "dms:design-changed" }),
    );
    const css = await stylesheet(server);
    expect(css).toContain(background("#222222"));
    expect(css).not.toContain(background("#abcdef"));
  });

  it("names design/ default in dms:design-system-changed when it is the ★; a plugin that names the folder fails it", async () => {
    paint("#111111");
    const server = await serve();
    await stylesheet(server);
    const sent = await hmrMessages(server);
    await vi.waitFor(() => {
      paint("#abcdef");
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-system-changed",
        data: { system: "default" },
      });
    }, WAIT);
  });
});

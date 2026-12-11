import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { HOSTED_FONTS } from "@antelopejs/dms-design";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { folderAnswer } from "../build/dms-design-folders";
import { systemFolders } from "../build/dms-design-systems";
import {
  color,
  design,
  dirs,
  fsUrl,
  origin,
  serve,
  stylesheet,
  useDesignProjects,
  write,
  writeJson,
} from "./helpers/dms-design-server";

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>';
const FONT = HOSTED_FONTS[0];
const FACE = `${FONT?.packageName}-${FONT?.version}-latin-wght-normal.woff2`;
const WAIT = { timeout: 10_000, interval: 500 };

describe("the files of a design system the development server serves", () => {
  let root = "";

  function systemFile(system: string, path: string, content: string): void {
    const file = join(
      root,
      system === "default" ? "design" : `design-systems/${system}`,
      path,
    );
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  function serveSystem(url: string) {
    const answer = folderAnswer([systemFolders(root)], url, "/");
    return {
      passed: answer === undefined,
      status: answer?.status,
      type: answer?.status === 200 ? answer.type : undefined,
      body: answer?.status === 200 ? answer.body.toString() : "",
    };
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "dms-design-systems-"));
    for (const system of ["ocre", "default"]) {
      systemFile(system, "theme.json", "{}\n");
      systemFile(system, "brand/logo.svg", LOGO);
      systemFile(system, `fonts/${FACE}`, "wOF2");
    }
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.each(["ocre", "default"])(
    "serves the logo and the @font-face rules and font of %s at its own URLs, default being design/; a server that knows the drafts only fails it",
    (system) => {
      const logo = serveSystem(`/@dms-design/systems/${system}/brand/logo.svg`);
      expect(logo).toMatchObject({ status: 200, type: "image/svg+xml" });
      expect(logo.body).toBe(LOGO);
      const faces = serveSystem(`/@dms-design/systems/${system}/faces.css`);
      expect(faces).toMatchObject({ status: 200, type: "text/css" });
      expect(faces.body).toContain(
        `url("/@dms-design/systems/${system}/fonts/${FACE}")`,
      );
      expect(
        serveSystem(`/@dms-design/systems/${system}/fonts/${FACE}`),
      ).toMatchObject({ status: 200, type: "font/woff2" });
    },
  );

  it("answers 404 for a system the project does not hold, and lets other URLs through; a server that answers a blank faces.css for any name fails it", () => {
    expect(serveSystem("/@dms-design/systems/ghost/faces.css").status).toBe(
      404,
    );
    expect(
      serveSystem("/@dms-design/systems/ghost/brand/logo.svg").status,
    ).toBe(404);
    expect(serveSystem("/@dms-design/drafts/ocre/faces.css").passed).toBe(true);
    expect(serveSystem("/src/main.ts").passed).toBe(true);
  });

  it("refuses a layout file of a system, another type than a logo or a font, and a path that climbs out; a server that serves the folder fails it", () => {
    systemFile("ocre", "brand/notes.html", "<script>1</script>");
    writeFileSync(join(root, "secret.svg"), "secret");
    expect(serveSystem("/@dms-design/systems/ocre/theme.json").status).toBe(
      404,
    );
    expect(
      serveSystem("/@dms-design/systems/ocre/tokens/light.tokens.json").status,
    ).toBe(404);
    expect(
      serveSystem("/@dms-design/systems/ocre/brand/notes.html").status,
    ).toBe(403);
    expect(
      serveSystem("/@dms-design/systems/ocre/brand/..%2F..%2Fsecret.svg")
        .status,
    ).toBe(404);
    expect(
      serveSystem("/@dms-design/systems/..%2Focre/brand/logo.svg").status,
    ).toBe(404);
  });

  it("serves no file that is a link, and nothing of a system whose folder, or design-systems/ itself, is a link; a server that follows links fails it", () => {
    writeFileSync(join(root, "secret.svg"), "secret");
    symlinkSync(
      join(root, "secret.svg"),
      join(root, "design-systems/ocre/brand/link.svg"),
    );
    expect(serveSystem("/@dms-design/systems/ocre/brand/link.svg").status).toBe(
      404,
    );

    const elsewhere = mkdtempSync(join(tmpdir(), "dms-design-elsewhere-"));
    mkdirSync(join(elsewhere, "brand"));
    writeFileSync(join(elsewhere, "brand", "logo.svg"), LOGO);
    symlinkSync(elsewhere, join(root, "design-systems/away"));
    expect(serveSystem("/@dms-design/systems/away/brand/logo.svg").status).toBe(
      404,
    );
    rmSync(elsewhere, { recursive: true, force: true });

    const moved = join(root, "moved-systems");
    mkdirSync(moved);
    symlinkSync(join(root, "design-systems/ocre"), join(moved, "ocre"));
    rmSync(join(root, "design-systems"), { recursive: true });
    symlinkSync(moved, join(root, "design-systems"));
    expect(serveSystem("/@dms-design/systems/ocre/brand/logo.svg").status).toBe(
      404,
    );
  });
});

describe("the platform system's fonts and logos through the dev server's file serving", () => {
  useDesignProjects();

  const fontUrl = (css: string) =>
    [...css.matchAll(/url\("([^"]*\.woff2)"\)/gu)]
      .map(([, url]) => url)
      .find((url) => url?.includes("/design-systems/"));

  it("serves the ★ system's font to the dashboard's stylesheet, for a system created after the server started; a server that allows only the folders it found at its start fails it", async () => {
    const server = await serve();
    expect(fontUrl(await stylesheet(server))).toBeUndefined();
    await vi.waitFor(async () => {
      design({ ui: { bg: color("#222222") } }, {}, "design-systems/ocre");
      write(`design-systems/ocre/fonts/${FACE}`, "wOF2");
      writeJson("design-systems/platform.json", { platform: "ocre" });
      const url = fontUrl(await stylesheet(server));
      expect(url).toContain("/design-systems/ocre/fonts/");
      const answer = await fetch(new URL(url ?? "", origin(server)));
      expect(answer.status).toBe(200);
      expect(await answer.text()).toBe("wOF2");
    }, WAIT);
  });

  it("refuses every file of a system but its brand/ and fonts/ files that stay in their folder, platform.json included; a server that allows design-systems/ whole fails it", async () => {
    write("design-systems/ocre/brand/logo.svg", LOGO);
    write("design-systems/ocre/secret.txt", "not a logo");
    design({}, {}, "design-systems/ocre");
    writeJson("design-systems/platform.json", { platform: "ocre" });
    const outside = join(dirs.base, "outside.txt");
    writeFileSync(outside, "outside");
    const brand = join(realpathSync(dirs.project), "design-systems/ocre/brand");
    symlinkSync(outside, join(brand, "link.svg"));
    const server = await serve();
    const systems = fsUrl(join(realpathSync(dirs.project), "design-systems"));
    const status = async (path: string) =>
      (await fetch(new URL(path, origin(server)))).status;
    expect(await status(`${systems}/ocre/brand/logo.svg`)).toBe(200);
    for (const path of [
      "platform.json",
      "ocre/theme.json",
      "ocre/secret.txt",
      "ocre/tokens/light.tokens.json",
      "ocre/brand/link.svg",
      "ocre/brand/%2e%2e/secret.txt",
    ]) {
      expect(await status(`${systems}/${path}`), path).toBe(403);
    }
    expect(await status(`${systems}/ocre/brand/link.svg?raw`)).toBe(403);
    expect(await status(`${systems}/ocre/brand/..%2fsecret.txt`)).not.toBe(200);
  });

  it("answers the system URLs of the editor through the running server; a plugin that leaves them to Vite fails it", async () => {
    write("design-systems/ocre/brand/logo.svg", LOGO);
    const server = await serve();
    const answer = await fetch(
      new URL("/@dms-design/systems/ocre/brand/logo.svg", origin(server)),
    );
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    expect(await answer.text()).toBe(LOGO);
  });
});

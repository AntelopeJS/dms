import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { requestOwner } from "@antelopejs/dms-frontend/templates/vue/server/request-routing.mjs";
import { HOSTED_FONTS } from "@antelopejs/dms-design";
import { createServer, type ViteDevServer } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dmsDesign } from "../build/dms-design.ts";
import { systemFileUrl } from "../layers/dms-ui/app/entries/utils/designSystem";

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg"><rect width="8" height="8"/></svg>';
const FONT = HOSTED_FONTS[0];
const FACE = `${FONT?.packageName}-${FONT?.version}-latin-wght-normal.woff2`;
const NO_MODULES = { routes: [], proxies: [] };

let base = "";
let server: ViteDevServer | undefined;

function systemFile(path: string, content: string): void {
  const file = join(base, "design-systems", "shop", path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

async function listen(): Promise<URL> {
  server = await createServer({
    root: base,
    logLevel: "silent",
    configFile: false,
    plugins: [dmsDesign(base)],
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  const [local] = server.resolvedUrls?.local ?? [];
  if (local === undefined) throw new Error("the server listens on no URL");
  return new URL(local);
}

/** What the renderer does with `path`: hands it to Vite, or to a module, a proxy or the pages. */
function ownerOf(path: string): string {
  return requestOwner(
    "GET",
    new URL(path, "http://x").pathname,
    NO_MODULES,
    () => false,
  ).kind;
}

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "dms-design-route-")));
  systemFile("theme.json", "{}\n");
  systemFile("brand/logo.svg", LOGO);
  systemFile(`fonts/${FACE}`, "wOF2");
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  rmSync(base, { recursive: true, force: true });
});

describe("a design system's files through the renderer's routing and Vite", () => {
  it("hands the system URLs the editor builds to Vite, which answers the logo, the faces and the font files (fails when the renderer sends them to the pages, or a Vite handler takes them first)", async () => {
    const origin = await listen();
    const logo = systemFileUrl("/", "shop", "brand/logo.svg");
    const faces = systemFileUrl("/", "shop", "faces.css");
    const font = systemFileUrl("/", "shop", `fonts/${FACE}`);

    for (const url of [logo, faces, font]) {
      expect(ownerOf(url), url).toBe("renderer");
    }
    const logoAnswer = await fetch(new URL(logo, origin));
    expect(logoAnswer.status).toBe(200);
    expect(logoAnswer.headers.get("content-type")).toBe("image/svg+xml");
    expect(await logoAnswer.text()).toBe(LOGO);

    const facesAnswer = await fetch(new URL(`${faces}?v=1`, origin));
    expect(facesAnswer.status).toBe(200);
    expect(facesAnswer.headers.get("content-type")).toBe("text/css");
    const css = await facesAnswer.text();
    expect(css).toContain("@font-face");
    expect(css).toContain(`url("${font}")`);

    const fontAnswer = await fetch(new URL(font, origin));
    expect(fontAnswer.status).toBe(200);
    expect(fontAnswer.headers.get("content-type")).toBe("font/woff2");
  });
});

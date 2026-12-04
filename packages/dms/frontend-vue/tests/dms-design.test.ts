import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  build,
  createServer,
  normalizePath,
  type Rollup,
  type ViteDevServer,
} from "vite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import ui from "@nuxt/ui/vite";
import { dmsDesign } from "../build/dms-design.ts";

type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };
type JsonObject = { readonly [key: string]: Json };

const LAYER = fileURLToPath(new URL("..", import.meta.url));
const STYLESHEET = normalizePath(
  realpathSync(
    fileURLToPath(
      new URL("../layers/dms-layout/app/assets/css/main.css", import.meta.url),
    ),
  ),
);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const MANROPE_FACES = `@font-face {
  font-family: "Manrope";
  font-style: normal;
  font-weight: 200 800;
  font-display: swap;
  src: url("/branding/fonts/manrope-5.3.0-latin-ext-wght-normal.woff2") format("woff2");
  unicode-range: U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;
}

@font-face {
  font-family: "Manrope";
  font-style: normal;
  font-weight: 200 800;
  font-display: swap;
  src: url("/branding/fonts/manrope-5.3.0-latin-wght-normal.woff2") format("woff2");
  unicode-range: U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;
}
`;

let base: string;
let project: string;
let root: string;
const servers: ViteDevServer[] = [];
const sockets: WebSocket[] = [];
const watchers: Rollup.RollupWatcher[] = [];

const logo = z.strictObject({ light: z.string(), dark: z.string().optional() });
const designModule = z.object({
  default: z.strictObject({
    uiColors: z.record(z.string(), z.string()),
    inputRoles: z.record(z.string(), z.string()),
    brand: z.strictObject({
      name: z.string().optional(),
      logo: z
        .strictObject({
          alt: z.string().optional(),
          default: logo.optional(),
          collapsed: logo.optional(),
          favicon: logo.optional(),
          email: logo.optional(),
        })
        .optional(),
    }),
    preview: z.boolean(),
  }),
});
const resolvedModule = z.object({
  default: z.strictObject({
    light: z.record(z.string(), z.string()),
    dark: z.record(z.string(), z.string()),
  }),
});
const hmrMessage = z.object({
  type: z.string(),
  event: z.string().optional(),
  data: z.object({ file: z.string() }).optional(),
  updates: z.array(z.object({ path: z.string() })).optional(),
});
type HmrMessage = z.infer<typeof hmrMessage>;

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "dms-design-")));
  project = join(base, "project");
  root = join(base, "root");
  mkdirSync(project, { recursive: true });
  mkdirSync(root, { recursive: true });
});
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await Promise.all(watchers.splice(0).map((watcher) => watcher.close()));
  await Promise.all(servers.splice(0).map((server) => server.close()));
  rmSync(base, { recursive: true, force: true });
});

function write(path: string, content: string | Buffer): void {
  const file = join(project, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function writeJson(path: string, value: Json): void {
  write(path, JSON.stringify(value));
}

function color(hex: string): Json {
  return {
    $type: "color",
    $value: {
      colorSpace: "srgb",
      components: [1, 3, 5].map(
        (index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255,
      ),
      hex,
    },
  };
}

function design(light: JsonObject, theme: JsonObject = {}): void {
  writeJson("design/theme.json", {
    resolver: "tokens/design.resolver.json",
    ...theme,
  });
  writeJson("design/tokens/design.resolver.json", {
    version: "2025.10",
    modifiers: {
      theme: {
        default: "light",
        contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
      },
    },
    resolutionOrder: [{ $ref: "#/modifiers/theme" }],
  });
  writeJson("design/tokens/light.tokens.json", light);
}

async function serve(): Promise<ViteDevServer> {
  const server = await createServer({
    root,
    logLevel: "silent",
    configFile: false,
    plugins: [
      ui({
        router: "inertia",
        dts: false,
        autoImport: false,
        components: false,
      }),
      dmsDesign(project),
    ],
    server: { host: "127.0.0.1", port: 0, fs: { allow: [root, LAYER] } },
  });
  servers.push(server);
  await server.listen();
  return server;
}

function origin(server: ViteDevServer): URL {
  const [local] = server.resolvedUrls?.local ?? [];
  if (local === undefined) throw new Error("the server listens on no URL");
  return new URL(local);
}

async function stylesheet(server: ViteDevServer): Promise<string> {
  const result = await server.environments.client.transformRequest(
    `/@fs${STYLESHEET}?direct`,
  );
  return result?.code ?? "";
}

async function loadDesign(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule("virtual:dms-design");
  return designModule.parse(module).default;
}

async function loadResolved(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule(
    "virtual:dms-design/resolved",
  );
  return resolvedModule.parse(module).default;
}

/**
 * A watching SSR build of `email.ts`, as the dashboard builds its e-mail
 * bundle in development: `next()` waits for the next build to end and returns
 * the code it wrote.
 */
async function watchEmail(source: string, plugin = dmsDesign(project)) {
  writeFileSync(join(root, "email.ts"), source);
  const outDir = join(base, "out");
  const watcher = await build({
    root,
    logLevel: "silent",
    configFile: false,
    plugins: [plugin],
    build: {
      outDir,
      emptyOutDir: true,
      ssr: join(root, "email.ts"),
      ssrEmitAssets: true,
      watch: {},
    },
  });
  if (!("on" in watcher)) throw new Error("the build started no watcher");
  watchers.push(watcher);
  let ended = 0;
  let failure: unknown;
  const waiting: (() => void)[] = [];
  watcher.on("event", (event) => {
    if (event.code === "BUNDLE_END") void event.result.close();
    if (event.code === "ERROR") failure = event.error;
    if (event.code !== "END") return;
    ended += 1;
    for (const resolve of waiting.splice(0)) resolve();
  });
  let read = 0;
  return {
    close: () => watcher.close(),
    /** Waits for the next build; `nudge` runs again each second until it ends, as the watcher may start after it first ran. */
    async next(nudge?: () => void): Promise<string> {
      read += 1;
      const deadline = Date.now() + 20_000;
      while (ended < read) {
        if (failure !== undefined) throw failure;
        if (Date.now() > deadline)
          throw new Error(`build ${read} did not end within 20 s`);
        nudge?.();
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          setTimeout(resolve, 1_000);
        });
      }
      const chunk = readdirSync(outDir).find((file) => /\.m?js$/u.test(file));
      if (chunk === undefined) throw new Error("the build wrote no chunk");
      return readFileSync(join(outDir, chunk), "utf8");
    },
  };
}

/** A production SSR build of `email.ts`, written nowhere: the code of its chunk. */
async function buildEmail(source: string, plugin = dmsDesign(project)) {
  writeFileSync(join(root, "email.ts"), source);
  const result = await build({
    root,
    logLevel: "silent",
    configFile: false,
    plugins: [plugin],
    build: { write: false, ssr: join(root, "email.ts") },
  });
  if (!("output" in result)) throw new Error("the build wrote no output");
  const chunk = result.output.find((output) => output.type === "chunk");
  return chunk?.type === "chunk" ? chunk.code : "";
}

async function hmrMessages(server: ViteDevServer): Promise<HmrMessage[]> {
  const url = origin(server);
  url.protocol = "ws:";
  url.searchParams.set("token", server.config.webSocketToken);
  const socket = new WebSocket(url, "vite-hmr");
  sockets.push(socket);
  const messages: HmrMessage[] = [];
  socket.addEventListener("message", (event) => {
    const message: unknown = JSON.parse(String(event.data));
    messages.push(hmrMessage.parse(message));
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  return messages;
}

it("puts the token a project sets in design/ into the layout's stylesheet, over the DMS default; a plugin that leaves main.css as written fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const css = await stylesheet(await serve());
  expect(css).toContain("--ui-bg: #123456;");
  expect(css.lastIndexOf("--ui-bg: #123456;")).toBeGreaterThan(
    css.lastIndexOf("--ui-bg: #ffffff;"),
  );
});

it("lets Tailwind, which runs before it in the dashboard, compile the design's palettes into classes; a plugin that fills main.css after Tailwind read it fails it", async () => {
  design({ color: { terracotta: { 500: color("#d96233") } } });
  writeFileSync(join(root, "page.html"), '<p class="bg-terracotta-500"></p>');
  const css = await stylesheet(
    await serve([
      ui({
        router: "inertia",
        dts: false,
        autoImport: false,
        components: false,
      }),
    ]),
  );
  expect(css).toMatch(
    /\.bg-terracotta-500 \{\s*background-color: var\(--color-terracotta-500, #d96233\);/u,
  );
  expect(css).not.toContain("@theme");
});

it("gives a project without design/ the DMS default design system; a plugin that needs design/ fails it", async () => {
  const server = await serve();
  expect(await stylesheet(server)).toContain("--ui-bg: #ffffff;");
  expect(await loadDesign(server)).toEqual({
    uiColors: {
      primary: "dms",
      secondary: "violet",
      success: "emerald",
      info: "cyan",
      warning: "amber",
      error: "red",
      neutral: "neutral",
    },
    inputRoles: { assistant: "secondary" },
    brand: {},
    preview: true,
  });
});

it("exports the resolved light and dark values with the project's tokens; a plugin that exports the DMS default only fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const resolved = await loadResolved(await serve());
  expect(resolved.light["--ui-bg"]).toBe("#123456");
  expect(resolved.dark["--ui-bg"]).toBe("#10151a");
});

it("serves each logo of design/brand/ at the URL the brand gives, and leaves dark out where theme.json does; a plugin that names files it does not serve fails it", async () => {
  write("design/brand/logo.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>');
  design(
    {},
    {
      brand: {
        name: "Maison Ocre",
        logo: { alt: "Maison Ocre", default: { light: "brand/logo.svg" } },
      },
    },
  );
  const server = await serve();
  const { brand } = await loadDesign(server);
  expect(brand.name).toBe("Maison Ocre");
  expect(brand.logo?.alt).toBe("Maison Ocre");
  expect(brand.logo?.default?.dark).toBeUndefined();
  const answer = await fetch(
    new URL(brand.logo?.default?.light ?? "", origin(server)),
  );
  expect(answer.status).toBe(200);
  expect(await answer.text()).toBe('<svg xmlns="http://www.w3.org/2000/svg"/>');
});

it("serves no file of design/ outside brand/ and fonts/, encoded traversal and NUL included; a plugin that opens design/ fails it", async () => {
  write("design/brand/logo.svg", "<svg/>");
  design({});
  const server = await serve();
  const brand = join(realpathSync(project), "design/brand");
  const status = async (path: string) =>
    (await fetch(new URL(`/@fs${path}`, origin(server)))).status;
  expect(await status(`${brand}/logo.svg`)).toBe(200);
  expect(await status(join(realpathSync(project), "design/theme.json"))).toBe(
    403,
  );
  expect(await status(`${brand}/%2e%2e/theme.json`)).toBe(403);
  expect(await status(`${brand}/..%2ftheme.json`)).not.toBe(200);
  expect(await status(`${brand}/logo.svg%00.png`)).not.toBe(200);
});

it("refuses a logo whose real path leaves design/brand/; a plugin that follows the link fails it", async () => {
  write("design/secret.txt", "not a logo");
  mkdirSync(join(project, "design/brand"), { recursive: true });
  symlinkSync(
    join(project, "design/secret.txt"),
    join(project, "design/brand/logo.svg"),
  );
  design({}, { brand: { logo: { default: { light: "brand/logo.svg" } } } });
  await expect(loadDesign(await serve())).rejects.toThrow(
    "theme.json brand.logo.default.light: leads out of brand/ through a link",
  );
});

it("emits the e-mail logo as a file of the e-mail build, never as a data: URL; a plugin that lets Vite inline it fails it", async () => {
  write("design/brand/logo-email.png", PNG);
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  writeFileSync(
    join(root, "email.ts"),
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\n',
  );
  const result = await build({
    root,
    logLevel: "silent",
    configFile: false,
    plugins: [dmsDesign(project)],
    build: { write: false, ssr: join(root, "email.ts"), ssrEmitAssets: true },
  });
  if (!("output" in result)) throw new Error("the build wrote no output");
  const asset = result.output.find(
    (output): output is Rollup.OutputAsset =>
      output.type === "asset" && Buffer.from(output.source).equals(PNG),
  );
  const chunk = result.output.find((output) => output.type === "chunk");
  expect(asset?.fileName).toMatch(/\.png$/u);
  expect(chunk?.type === "chunk" && chunk.code).toContain(
    `/${asset?.fileName}`,
  );
  expect(chunk?.type === "chunk" && chunk.code).not.toContain("data:");
});

it("calls a production build no preview, so its e-mails keep the public-only logo rule; a plugin that flags every build a preview fails it", async () => {
  design({});
  writeFileSync(
    join(root, "email.ts"),
    'import design from "virtual:dms-design";\nexport const preview = design.preview;\n',
  );
  const result = await build({
    root,
    logLevel: "silent",
    configFile: false,
    plugins: [dmsDesign(project)],
    build: { write: false, ssr: join(root, "email.ts") },
  });
  if (!("output" in result)) throw new Error("the build wrote no output");
  const chunk = result.output.find((output) => output.type === "chunk");
  expect(chunk?.type === "chunk" && chunk.code).toMatch(/preview\W+false/u);
});

it("rebuilds a watching e-mail build when a file of design/ changes; a plugin that compiles design/ once per process fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const email = await watchEmail(
    'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
  );
  expect(await email.next()).toContain("#123456");
  expect(
    await email.next(() => design({ ui: { bg: color("#654321") } })),
  ).toContain("#654321");
}, 45_000);

it("inlines the logos of a watching build, whose files the development dashboard does not serve, and calls it a preview; a plugin that names an unserved /assets/ file fails it", async () => {
  write("design/brand/logo-email.png", PNG);
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  const email = await watchEmail(
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\nexport const preview = design.preview;\n',
  );
  const code = await email.next();
  expect(code).toContain(`data:image/png;base64,${PNG.toString("base64")}`);
  expect(code).not.toContain("/assets/");
  expect(code).toMatch(/preview\W+true/u);
}, 30_000);

it("compiles the design again for each build, so a plugin a watching build used gives a later production build no preview and no inlined logo; a plugin that keeps the compiled design across builds fails it", async () => {
  write("design/brand/logo-email.png", PNG);
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  const source =
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\nexport const preview = design.preview;\n';
  const plugin = dmsDesign(project);
  const email = await watchEmail(source, plugin);
  expect(await email.next()).toContain("data:image/png");
  await email.close();
  const code = await buildEmail(source, plugin);
  expect(code).toMatch(/preview\W+false/u);
  expect(code).not.toContain("data:");
}, 30_000);

it("reads no file of design/ to watch in a production build, so a linked folder it cannot read does not fail it; a plugin that walks design/ in every build fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const outside = join(base, "shared");
  mkdirSync(join(outside, "locked"), { recursive: true });
  chmodSync(join(outside, "locked"), 0o000);
  symlinkSync(outside, join(project, "design/shared"));
  try {
    expect(
      await buildEmail(
        'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
      ),
    ).toContain("#123456");
  } finally {
    chmodSync(join(outside, "locked"), 0o755);
  }
});

it("walks no linked folder of design/ in a watching build; a plugin that follows the link into a folder it cannot read fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const outside = join(base, "shared");
  mkdirSync(join(outside, "locked"), { recursive: true });
  chmodSync(join(outside, "locked"), 0o000);
  symlinkSync(outside, join(project, "design/shared"));
  try {
    const email = await watchEmail(
      'import resolved from "virtual:dms-design/resolved";\nexport const bg = resolved.light["--ui-bg"];\n',
    );
    expect(await email.next()).toContain("#123456");
  } finally {
    chmodSync(join(outside, "locked"), 0o755);
  }
}, 30_000);

it("leaves out, with a warning, a logo too large to inline in a watching build; a plugin that inlines any size fails it", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  write("design/brand/logo-email.png", Buffer.alloc(600 * 1024, 1));
  design({}, { brand: { logo: { email: { light: "brand/logo-email.png" } } } });
  const email = await watchEmail(
    'import design from "virtual:dms-design";\nexport const logo = design.brand.logo?.email?.light;\n',
  );
  const code = await email.next();
  expect(code).not.toContain("data:");
  expect(code).not.toContain("/assets/");
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("logo-email.png"));
  warn.mockRestore();
}, 30_000);

it("writes the @font-face rules of the hosted fonts in design/fonts/ as the builder wrote them, for the files present only; a plugin that declares a font without its file fails it", async () => {
  for (const name of [
    "manrope-5.3.0-latin-ext-wght-normal.woff2",
    "manrope-5.3.0-latin-wght-normal.woff2",
    "manrope-5.3.0-OFL.txt",
    "unknown-1.0.0-latin-wght-normal.woff2",
  ]) {
    write(`design/fonts/${name}`, "wOF2".padEnd(8192, "\0"));
  }
  const fonts = join(realpathSync(project), "design/fonts");
  const css = await stylesheet(await serve());
  const faces = [...css.matchAll(/@font-face \{\n[^}]*\}/gu)]
    .map(([rule]) => rule)
    .filter((rule) => !rule.includes('font-family: "Geist'));
  expect(`${faces.join("\n\n")}\n`).toBe(
    MANROPE_FACES.replaceAll("/branding/fonts/", `/@fs${fonts}/`),
  );
});

it("escapes < in the compiled CSS, so a font name cannot close a <style> holding it; a plugin that copies the name as written fails it", async () => {
  design({
    font: {
      sans: {
        $type: "fontFamily",
        $value: ["Evil</style><script>alert(1)</script>", "sans-serif"],
      },
    },
  });
  const css = await stylesheet(await serve());
  expect(css).toContain('"Evil\\3c /style>\\3c script>alert(1)\\3c /script>"');
  expect(css).not.toMatch(/<\/style/iu);
});

it("picks up a design/ created after the server started; a plugin that only watches a folder that exists at startup fails it", async () => {
  const server = await serve();
  expect(await stylesheet(server)).toContain("--ui-bg: #ffffff;");
  await vi.waitFor(
    async () => {
      design({ ui: { bg: color("#123456") } });
      expect(await stylesheet(server)).toContain("--ui-bg: #123456;");
    },
    { timeout: 10_000, interval: 500 },
  );
});

it("fails the stylesheet with every problem of design/, under its path; a plugin that falls back to the default in silence fails it", async () => {
  writeJson("design/theme.json", { roles: { primary: "Not A Palette" } });
  await expect(stylesheet(await serve())).rejects.toThrow(
    `${join(project, "design")} holds a design system the DMS cannot read:\ntheme.json roles.primary:`,
  );
});

it("hot-updates the stylesheet and sends dms:design-changed when a token changes; a plugin that waits for a reload fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const server = await serve();
  await stylesheet(server);
  const sent = await hmrMessages(server);
  await vi.waitFor(
    () => {
      design({ ui: { bg: color("#abcdef") } });
      expect(sent).toContainEqual({
        type: "custom",
        event: "dms:design-changed",
        data: { file: "tokens/light.tokens.json" },
      });
    },
    { timeout: 10_000, interval: 500 },
  );
  await vi.waitFor(() =>
    expect(
      sent.flatMap((message) =>
        (message.updates ?? []).map((update) => update.path),
      ),
    ).toContain(`/@fs${STYLESHEET}?direct`),
  );
  expect(await stylesheet(server)).toContain("--ui-bg: #abcdef;");
});

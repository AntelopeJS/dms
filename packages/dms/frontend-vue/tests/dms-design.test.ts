import {
  existsSync,
  mkdirSync,
  mkdtempSync,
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
import { FONT_SUBSETS } from "@antelopejs/dms-design";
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

const logo = z.strictObject({ light: z.string(), dark: z.string().optional() });
const designModule = z.object({
  default: z.strictObject({
    uiColors: z.record(z.string(), z.string()),
    inputRoles: z.record(z.string(), z.string()),
    ui: z.record(z.string(), z.unknown()),
    atoms: z.record(z.string(), z.object({ ui: z.string() })),
    settingSteps: z.record(z.string(), z.array(z.string())),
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
  }),
});
const resolvedModule = z.object({
  default: z.strictObject({
    light: z.record(z.string(), z.string()),
    dark: z.record(z.string(), z.string()),
  }),
});
const publicVocabulary = z.strictObject({
  variables: z.array(z.string()),
  aliases: z.record(z.string(), z.string()),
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

function color(hex: string, extensions?: JsonObject): Json {
  return {
    ...(extensions && { $extensions: extensions }),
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

async function loadPublic(server: ViteDevServer) {
  const result = await server.environments.client.transformRequest(
    "virtual:dms-design/public",
  );
  const code = result?.code ?? "";
  const exported: unknown = JSON.parse(
    code.slice(code.indexOf("{"), code.lastIndexOf("}") + 1),
  );
  return publicVocabulary.parse(exported);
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
  const { atoms, settingSteps, ...loaded } = await loadDesign(server);
  expect(Object.keys(atoms)).toEqual(["button", "badge", "input", "card"]);
  expect(settingSteps.radius).toContain("full");
  expect(loaded).toEqual({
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
    ui: {},
    brand: {},
  });
});

it("styles the atoms a project tunes in design/theme.json, through the ui it exports and the rules of the stylesheet; a plugin that drops components fails it", async () => {
  design({}, { components: { button: { primary: { radius: "full" } } } });
  const server = await serve();
  expect((await loadDesign(server)).ui).toEqual({
    button: {
      compoundVariants: [
        { color: "primary", class: { base: "dms-tune-button--primary" } },
      ],
    },
  });
  expect(await stylesheet(server)).toMatch(
    /\[data-dms-design-surface\] \.dms-tune-button--primary\.dms-tune-button--primary \{\s*border-radius: calc\(infinity \* 1px\);/u,
  );
});

it("keeps the editor chrome on the DMS default radius while the project's design squares its corners; a plugin that lets the project's radius reach the chrome fails it", async () => {
  design({
    ui: { radius: { $type: "dimension", $value: { value: 0, unit: "rem" } } },
  });
  const css = await stylesheet(await serve());
  expect(css).toContain("--ui-radius: 0rem;");
  const chrome = /\[data-dms-chrome\] \{([^}]*)\}/u.exec(css)?.[1] ?? "";
  expect(chrome).toContain("--ui-radius: calc(0.5rem / 1.5);");
  for (const step of ["xs", "sm", "md", "lg", "xl"])
    expect(chrome).toMatch(new RegExp(`--radius-${step}: calc\\(`, "u"));
  expect(chrome).not.toContain("var(--ui-radius)");
});

it("exports the resolved light and dark values with the project's tokens; a plugin that exports the DMS default only fails it", async () => {
  design({ ui: { bg: color("#123456") } });
  const resolved = await loadResolved(await serve());
  expect(resolved.light["--ui-bg"]).toBe("#123456");
  expect(resolved.dark["--ui-bg"]).toBe("#10151a");
});

it("exports the public variables and the --sketch-* aliases for sketches, a token the project flags public included, and follows an edit; a list taken from the Tailwind theme or the resolved values fails it", async () => {
  const flagged = (hex: string): Json =>
    color(hex, { "com.antelopejs.dms": { public: true } });
  design({ color: { brand: { 500: flagged("#d96233") } } });
  const server = await serve();
  const vocabulary = await loadPublic(server);
  expect(vocabulary.variables).toContain("--ui-primary");
  expect(vocabulary.variables).toContain("--color-brand-500");
  expect(vocabulary.variables).not.toContain("--color-dms-500");
  expect(vocabulary.variables).not.toContain("--ui-color-primary-500");
  expect(vocabulary.aliases["--sketch-accent"]).toBe("--ui-primary");
  await vi.waitFor(
    async () => {
      design({ color: { brand: { 600: flagged("#b8481f") } } });
      expect((await loadPublic(server)).variables).toContain(
        "--color-brand-600",
      );
    },
    { timeout: 10_000, interval: 500 },
  );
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

it("refuses any file of design/brand/ or design/fonts/ whose real path leaves its folder, served, raw or as a URL; a plugin that lets Vite follow the link fails it", async () => {
  write("design/secret.txt", "not a logo");
  write("design/brand/logo.svg", "<svg/>");
  const designDir = join(realpathSync(project), "design");
  mkdirSync(join(designDir, "fonts"), { recursive: true });
  for (const link of ["brand/link.svg", "fonts/link.woff2"]) {
    symlinkSync(join(designDir, "secret.txt"), join(designDir, link));
  }
  symlinkSync(
    join(designDir, "brand/logo.svg"),
    join(designDir, "brand/alias.svg"),
  );
  design({});
  const server = await serve();
  const status = async (path: string) =>
    (await fetch(new URL(path, origin(server)))).status;
  for (const link of ["brand/link.svg", "fonts/link.woff2"]) {
    expect(await status(`/@fs${designDir}/${link}`)).toBe(403);
    expect(await status(`/@fs${designDir}/${link}?raw`)).toBe(403);
    expect(await status(`/@fs${designDir}/${link}?url`)).toBe(403);
  }
  expect(await status(`/@fs${designDir}/brand/alias.svg`)).toBe(200);
  expect(await status(`/@fs${designDir}/brand/logo.svg`)).toBe(200);
});

it("refuses a link out of design/brand/ asked for through another case of a folder name, and serves the logo so on a disk that ignores case; a plugin that compares names case by case fails it", async () => {
  write("design/secret.txt", "not a logo");
  write("design/brand/logo.svg", "<svg/>");
  const projectDir = realpathSync(project);
  const designDir = join(projectDir, "design");
  symlinkSync(join(designDir, "secret.txt"), join(designDir, "brand/link.svg"));
  design({});
  const server = await serve();
  const status = async (path: string) =>
    (await fetch(new URL(path, origin(server)))).status;
  for (const path of [
    `/@fs${designDir}/BRAND/link.svg`,
    `/@fs${designDir}/Brand/link.svg?raw`,
    `/@fs${projectDir}/DESIGN/brand/link.svg`,
  ]) {
    expect(await status(path), path).not.toBe(200);
  }
  const ignoresCase = existsSync(join(designDir, "BRAND"));
  expect(await status(`/@fs${designDir}/BRAND/logo.svg`)).toBe(
    ignoresCase ? 200 : 404,
  );
});

it("refuses a link out of design/brand/ asked for with a trailing or doubled slash, which Vite drops before it reads the file; a plugin that checks the path as written fails it", async () => {
  write("design/secret.txt", "not a logo");
  write("design/brand/logo.svg", "<svg/>");
  const designDir = join(realpathSync(project), "design");
  symlinkSync(join(designDir, "secret.txt"), join(designDir, "brand/link.svg"));
  design({});
  const server = await serve();
  const status = async (path: string) =>
    (await fetch(new URL(path, origin(server)))).status;
  for (const path of [
    `/@fs${designDir}/brand/link.svg/`,
    `/@fs${designDir}/brand/link.svg/?raw`,
    `/@fs${designDir}/brand/link.svg//`,
    `/@fs${designDir}//brand//link.svg/`,
  ]) {
    expect(await status(path), path).not.toBe(200);
  }
  expect(await status(`/@fs${designDir}/brand/logo.svg`)).toBe(200);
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

it("writes the @font-face rules of a Google Fonts family the builder fetched for a token that names it first, over the weights each file covers; a plugin that declares a fetched family no token names, or one weight for a variable file, fails it", async () => {
  const heading = ["Fraunces", "Georgia", "serif"];
  design({ font: { heading: { $type: "fontFamily", $value: heading } } });
  for (const name of [
    "fraunces-latin-400-700-normal.woff2",
    "fraunces-latin-ext-400-normal.woff2",
    "fraunces-OFL.txt",
    "lora-latin-400-700-normal.woff2",
  ]) {
    write(`design/fonts/${name}`, "wOF2".padEnd(8192, "\0"));
  }
  const css = await stylesheet(await serve());
  const faces = css.matchAll(
    /font-family: "Fraunces";[^}]*?font-weight: ([\d ]+);[^}]*?\/([\w-]+\.woff2)"\) format\("woff2"\);\n {2}unicode-range: ([^;]+);/gu,
  );
  expect(
    [...faces].map(([, weight, file, range]) => [weight, file, range]),
  ).toEqual([
    ["400 700", "fraunces-latin-400-700-normal.woff2", FONT_SUBSETS.latin],
    ["400", "fraunces-latin-ext-400-normal.woff2", FONT_SUBSETS["latin-ext"]],
  ]);
  expect(css).not.toContain("lora-");
  expect(css).toContain('--font-heading: "Fraunces", "Georgia", serif;');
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

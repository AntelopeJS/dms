import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  build,
  createServer,
  type InlineConfig,
  normalizePath,
  type ViteDevServer,
} from "vite";
import { build as buildOnRolldown } from "vite-rolldown";
import { afterEach, beforeEach } from "vitest";
import { z } from "zod";
import ui from "@nuxt/ui/vite";
import { dmsDesign } from "../../build/dms-design.ts";

type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };
type JsonObject = { readonly [key: string]: Json };

const LAYER = fileURLToPath(new URL("../..", import.meta.url));
export const STYLESHEET = normalizePath(
  realpathSync(
    fileURLToPath(
      new URL(
        "../../layers/dms-layout/app/assets/css/main.css",
        import.meta.url,
      ),
    ),
  ),
);
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
export const MANROPE_FACES = `@font-face {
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

export const dirs = { base: "", project: "", root: "" };
const servers: ViteDevServer[] = [];
const sockets: WebSocket[] = [];

/** What the helpers read of an event of the watcher of either bundler. */
interface BuildWatcherEvent {
  readonly code: string;
  readonly result?: { close(): Promise<void> } | null;
  readonly error?: unknown;
}

/** What the helpers use of the watcher of either bundler. */
interface BuildWatcher {
  on(event: "event", listener: (event: BuildWatcherEvent) => void): void;
  close(): Promise<void>;
}

const watchers: BuildWatcher[] = [];

const logo = z.strictObject({ light: z.string(), dark: z.string().optional() });
const designModule = z.object({
  default: z.strictObject({
    uiColors: z.record(z.string(), z.string()),
    colorModes: z.array(z.enum(["light", "dark"])),
    inputRoles: z.record(z.string(), z.string()),
    ui: z.record(z.string(), z.unknown()),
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
const settingsModule = z.object({
  default: z.strictObject({
    atoms: z.record(z.string(), z.object({ ui: z.string() })),
    settingSteps: z.record(z.string(), z.array(z.string())),
    settingChoices: z.record(z.string(), z.array(z.string())),
    presets: z.array(z.string()),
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
  data: z
    .object({
      file: z.string().optional(),
      mockup: z.string().optional(),
      system: z.string().optional(),
    })
    .optional(),
  updates: z.array(z.object({ path: z.string() })).optional(),
});
type HmrMessage = z.infer<typeof hmrMessage>;

export function write(path: string, content: string | Buffer): void {
  const file = join(dirs.project, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

export function writeJson(path: string, value: Json): void {
  write(path, JSON.stringify(value));
}

export function color(hex: string, extensions?: JsonObject): Json {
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

/** Writes the design system in the project's `folder`: `design`, the default, or `design-systems/<name>`. */
export function design(
  light: JsonObject,
  theme: JsonObject = {},
  folder = "design",
): void {
  writeJson(`${folder}/theme.json`, {
    resolver: "tokens/design.resolver.json",
    ...theme,
  });
  writeJson(`${folder}/tokens/design.resolver.json`, {
    version: "2025.10",
    modifiers: {
      theme: {
        default: "light",
        contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
      },
    },
    resolutionOrder: [{ $ref: "#/modifiers/theme" }],
  });
  writeJson(`${folder}/tokens/light.tokens.json`, light);
}

/**
 * Vite's own cache folder of the test's root. Left to its default, it is the
 * `node_modules/.vite` of the nearest ancestor that holds a `node_modules`,
 * which the temp folder's parent may: the plugin writes the design tokens
 * there, and every worker would overwrite the others' file.
 */
function cacheDir(): string {
  return join(dirs.base, ".vite");
}

export async function serve(): Promise<ViteDevServer> {
  const server = await createServer({
    root: dirs.root,
    cacheDir: cacheDir(),
    logLevel: "silent",
    configFile: false,
    resolve: {
      alias: ["dms-core", "dms-ui"].map((layer) => ({
        find: `#${layer}`,
        replacement: join(LAYER, "layers", layer),
      })),
    },
    plugins: [
      ui({
        router: "inertia",
        dts: false,
        autoImport: false,
        components: false,
      }),
      dmsDesign(dirs.project),
    ],
    server: { host: "127.0.0.1", port: 0, fs: { allow: [dirs.root, LAYER] } },
  });
  servers.push(server);
  await server.listen();
  return server;
}

export function origin(server: ViteDevServer): URL {
  const [local] = server.resolvedUrls?.local ?? [];
  if (local === undefined) throw new Error("the server listens on no URL");
  return new URL(local);
}

export async function loadIntoClientGraph(
  server: ViteDevServer,
  layerFiles: readonly string[],
): Promise<void> {
  const page = join(dirs.root, "page.ts");
  writeFileSync(
    page,
    layerFiles
      .map((file) => `import ${JSON.stringify(fsUrl(join(LAYER, file)))};`)
      .join("\n"),
  );
  const { client } = server.environments;
  await client.transformRequest(fsUrl(page));
  await client.waitForRequestsIdle();
}

/** The `/@fs/` URL under which Vite serves the file or folder at the absolute `path`. */
export function fsUrl(path: string): string {
  return `/@fs/${normalizePath(path).replace(/^\//u, "")}`;
}

export async function stylesheet(server: ViteDevServer): Promise<string> {
  const result = await server.environments.client.transformRequest(
    `${fsUrl(STYLESHEET)}?direct`,
  );
  return result?.code ?? "";
}

export async function loadDesign(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule("virtual:dms-design");
  return designModule.parse(module).default;
}

export async function loadSettings(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule(
    "virtual:dms-design/settings",
  );
  return settingsModule.parse(module).default;
}

export async function loadResolved(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule(
    "virtual:dms-design/resolved",
  );
  return resolvedModule.parse(module).default;
}

export async function loadPublic(server: ViteDevServer) {
  const result = await server.environments.client.transformRequest(
    "virtual:dms-design/public",
  );
  const code = result?.code ?? "";
  const exported: unknown = JSON.parse(
    code.slice(code.indexOf("{"), code.lastIndexOf("}") + 1),
  );
  return publicVocabulary.parse(exported);
}

/** The bundlers a watching build runs on: Rollup under this workspace's Vite 7, and rolldown under the Vite 8 the dashboard's e-mail builder runs. */
export const BUNDLERS = ["rollup", "rolldown"] as const;
export type Bundler = (typeof BUNDLERS)[number];

/**
 * A watching SSR build of `email.ts`, as the dashboard builds its e-mail
 * bundle in development, on `bundler`, which watches none of the files that
 * match one of the `unwatched` globs: `next()` waits for the next build to end
 * and returns the code it wrote.
 */
export async function watchEmail(
  source: string,
  plugin = dmsDesign(dirs.project),
  bundler: Bundler = "rollup",
  unwatched: readonly string[] = [],
) {
  writeFileSync(join(dirs.root, "email.ts"), source);
  const outDir = join(dirs.base, "out");
  const config = {
    root: dirs.root,
    cacheDir: cacheDir(),
    logLevel: "silent",
    configFile: false,
    plugins: [plugin],
    build: {
      outDir,
      emptyOutDir: true,
      ssr: join(dirs.root, "email.ts"),
      ssrEmitAssets: true,
      watch: { exclude: [...unwatched] },
    },
  } satisfies InlineConfig;
  const watcher = await (bundler === "rolldown"
    ? buildOnRolldown(config)
    : build(config));
  if (!("on" in watcher)) throw new Error("the build started no watcher");
  watchers.push(watcher);
  let ended = 0;
  let failure: unknown;
  const waiting: (() => void)[] = [];
  watcher.on("event", (event) => {
    if (event.code === "BUNDLE_END") {
      event.result?.close().then(undefined, (error: unknown) => {
        failure = error;
      });
    }
    if (event.code === "ERROR") failure = event.error;
    if (event.code !== "END") return;
    ended += 1;
    for (const resolve of waiting.splice(0)) resolve();
  });
  let read = 0;
  const written = (): string | undefined => {
    try {
      const chunk = readdirSync(outDir).find((file) => /\.m?js$/u.test(file));
      return chunk === undefined
        ? undefined
        : readFileSync(join(outDir, chunk), "utf8");
    } catch {
      return undefined;
    }
  };
  const pause = () =>
    new Promise<void>((resolve) => {
      waiting.push(resolve);
      setTimeout(resolve, 1_000);
    });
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
        await pause();
      }
      const code = written();
      if (code === undefined) throw new Error("the build wrote no chunk");
      return code;
    },
    /** The code the builds wrote last, or undefined while a build has not written it. */
    code: written,
  };
}

/** A production SSR build of `email.ts`, written nowhere: the code of its chunk. */
export async function buildEmail(
  source: string,
  plugin = dmsDesign(dirs.project),
) {
  writeFileSync(join(dirs.root, "email.ts"), source);
  const result = await build({
    root: dirs.root,
    cacheDir: cacheDir(),
    logLevel: "silent",
    configFile: false,
    plugins: [plugin],
    build: { write: false, ssr: join(dirs.root, "email.ts") },
  });
  if (!("output" in result)) throw new Error("the build wrote no output");
  const chunk = result.output.find((output) => output.type === "chunk");
  return chunk?.type === "chunk" ? chunk.code : "";
}

export async function hmrMessages(
  server: ViteDevServer,
): Promise<HmrMessage[]> {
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

/**
 * Gives each test a fresh project and root folder, and closes what it opened.
 * They live in `RUNNER_TEMP` when it is set, on the checkout's drive: on
 * Windows, Vite serves a `/@fs/` URL from the drive of its working directory.
 */
export function useDesignProjects(): void {
  beforeEach(() => {
    dirs.base = realpathSync.native(
      mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), "dms-design-")),
    );
    dirs.project = join(dirs.base, "project");
    dirs.root = join(dirs.base, "root");
    mkdirSync(dirs.project, { recursive: true });
    mkdirSync(dirs.root, { recursive: true });
  });
  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.close();
    await Promise.all(watchers.splice(0).map((watcher) => watcher.close()));
    await Promise.all(servers.splice(0).map((server) => server.close()));
    rmSync(dirs.base, { recursive: true, force: true });
  });
}

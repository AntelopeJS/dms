import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, normalizePath, type ViteDevServer } from "vite";
import { afterEach, beforeEach } from "vitest";
import { z } from "zod";
import ui from "@nuxt/ui/vite";
import { dmsDesign } from "../../build/dms-design.ts";

export type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };
export type JsonObject = { readonly [key: string]: Json };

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

/** The folders of the running test: a project with its `design/`, and the root a server serves. */
export const dirs = { base: "", project: "", root: "" };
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

const hmrMessage = z.object({
  type: z.string(),
  event: z.string().optional(),
  data: z.object({ file: z.string() }).optional(),
  updates: z.array(z.object({ path: z.string() })).optional(),
});

type HmrMessage = z.infer<typeof hmrMessage>;

/** Gives each test of the file that calls it a project and a root folder of its own, and closes its servers and sockets after it. */
export function useDesignProjects(): void {
  beforeEach(() => {
    dirs.base = realpathSync.native(mkdtempSync(join(tmpdir(), "dms-design-")));
    dirs.project = join(dirs.base, "project");
    dirs.root = join(dirs.base, "root");
    mkdirSync(dirs.project, { recursive: true });
    mkdirSync(dirs.root, { recursive: true });
  });
  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.close();
    await Promise.all(servers.splice(0).map((server) => server.close()));
    rmSync(dirs.base, { recursive: true, force: true });
  });
}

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

export function design(light: JsonObject, theme: JsonObject = {}): void {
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

export async function serve(): Promise<ViteDevServer> {
  const server = await createServer({
    root: dirs.root,
    logLevel: "silent",
    configFile: false,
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

export async function stylesheet(server: ViteDevServer): Promise<string> {
  const result = await server.environments.client.transformRequest(
    `/@fs${STYLESHEET}?direct`,
  );
  return result?.code ?? "";
}

export async function loadDesign(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule("virtual:dms-design");
  return designModule.parse(module).default;
}

export async function loadResolved(server: ViteDevServer) {
  const module: unknown = await server.ssrLoadModule(
    "virtual:dms-design/resolved",
  );
  return resolvedModule.parse(module).default;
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

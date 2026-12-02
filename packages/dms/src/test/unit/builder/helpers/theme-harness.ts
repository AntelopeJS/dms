import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { LogoUpload, ThemeDraft } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { setBuilderConfig } from "../../../../config";
import { createFixture, type Fixture } from "../harness";

/** The layer the theme suites write to, relative to the fixture's root. */
export const LAYER = "frontend-vue";
export const OP_TIMEOUT = 30_000;

export const ENTRY_SOURCE = `import type { DmsFrontendModule } from "#dms/frontend-module";

const projectFrontend: DmsFrontendModule = {
  setup(sdk) {
    sdk.registerComponent("Hello", {});
  },
};

export default projectFrontend;
`;

export const APP_CONFIG_SOURCE = `export default defineDmsAppConfig({
  ui: {
    colors: { primary: "violet" },
    button: { slots: { base: "font-bold" } },
  },
});
`;

export const SVG_LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>';
export const PNG_LOGO = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
]);
export const JPEG_LOGO = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46,
]);

let root = "";

/**
 * Point the engine at an empty app, as `createFixture` does, and — unless
 * told not to — give it the layer the theme is configured to live in, with
 * an entry and `appConfig` as its app config. The app loads `@types/node`:
 * the frontend module a layer registers reads `node:path` and `__dirname`.
 */
export function createThemeFixture(
  options: { withLayer?: boolean; appConfig?: string } = {},
): Fixture {
  const app = createFixture({ compilerOptions: { types: ["node"] } });
  root = app.root;
  writeProjectManifest({ main: "dist/index.js" });
  if (options.withLayer !== false) {
    setBuilderConfig({ projectRoot: app.root, theme: { layerPath: LAYER } });
    writeLayerFile("dms.frontend.ts", ENTRY_SOURCE);
    writeLayerFile("app/app.config.ts", options.appConfig ?? APP_CONFIG_SOURCE);
  }
  return app;
}

const projectManifestSchema = z.object({
  name: z.string(),
  version: z.string(),
  private: z.boolean(),
  main: z.string().optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  dmsFrontend: z.string().optional(),
});

type ProjectManifest = z.infer<typeof projectManifestSchema>;

/** The fixture project's own `package.json`, which names its compiled entry and declares its frontend module. */
export function writeProjectManifest(
  manifest: Partial<ProjectManifest> = {},
): void {
  fs.writeFileSync(
    path.join(root, "package.json"),
    `${JSON.stringify({ name: "shop", version: "0.0.1", private: true, ...manifest }, null, 2)}\n`,
  );
}

/** The text of the fixture project's `package.json`. */
export function readProjectManifestText(): string {
  return fs.readFileSync(path.join(root, "package.json"), "utf8");
}

export function readProjectManifest(): ProjectManifest {
  return projectManifestSchema.parse(JSON.parse(readProjectManifestText()));
}

/** A path inside the layer of the fixture last created. */
export function layerPath(relative: string): string {
  return path.join(root, LAYER, relative);
}

export function writeLayerFile(relative: string, content: string): void {
  fs.mkdirSync(path.dirname(layerPath(relative)), { recursive: true });
  fs.writeFileSync(layerPath(relative), content);
}

export function readLayerFile(relative: string): string {
  return fs.readFileSync(layerPath(relative), "utf8");
}

/** A path inside the design directory of the fixture last created. */
export function designPath(relative: string): string {
  return path.join(root, "design", relative);
}

export function writeDesignFile(relative: string, content: string): void {
  fs.mkdirSync(path.dirname(designPath(relative)), { recursive: true });
  fs.writeFileSync(designPath(relative), content);
}

/** The fixture's `design/theme.json`, parsed. */
export function readDesignTheme(): z.infer<ReturnType<typeof z.json>> {
  const text = fs.readFileSync(designPath("theme.json"), "utf8");
  const parsed: unknown = JSON.parse(text);
  return z.json().parse(parsed);
}

/** The files of the design directory's `brand/`, or none when it is absent. */
export function designBrandFiles(): string[] {
  return fs.existsSync(designPath("brand"))
    ? fs.readdirSync(designPath("brand")).sort()
    : [];
}

/** The public path an earlier builder gave a logo it wrote into the layer's `public/branding`. */
export function legacyLogoPath(
  slot: LogoUpload["slot"],
  mode: LogoUpload["mode"],
  bytes: Buffer,
  extension = "png",
): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  return `/branding/${slot}-${mode}-${hash}.${extension}`;
}

/**
 * Writes a logo into the layer's `public/branding` as an earlier builder
 * named it, and returns its public path, for the app config to point at.
 */
export function seedLegacyLogo(
  slot: LogoUpload["slot"] = "default",
  mode: LogoUpload["mode"] = "light",
  bytes: Buffer = PNG_LOGO,
): string {
  const publicPath = legacyLogoPath(slot, mode, bytes);
  fs.mkdirSync(layerPath("public/branding"), { recursive: true });
  fs.writeFileSync(layerPath(`public${publicPath}`), bytes);
  return publicPath;
}

/** The files of the layer's `public/branding`, or none when it is absent. */
export function brandingFiles(relative = "public/branding"): string[] {
  return fs.existsSync(layerPath(relative))
    ? fs.readdirSync(layerPath(relative)).sort()
    : [];
}

export function upload(
  slot: LogoUpload["slot"],
  mode: LogoUpload["mode"],
  content: string | Buffer,
  contentType: string,
): LogoUpload {
  return {
    slot,
    mode,
    contentType,
    base64Content: Buffer.from(content).toString("base64"),
  };
}

export function draft(overrides: Partial<ThemeDraft> = {}): ThemeDraft {
  return {
    variables: {
      shared: {},
      light: { "--ui-bg": "#fafafa" },
      dark: { "--ui-bg": "#111111" },
    },
    colors: { primary: "violet" },
    logos: {},
    ...overrides,
  };
}

/** A draft with no variables: a save of it writes the app config alone. */
export function configDraft(overrides: Partial<ThemeDraft> = {}): ThemeDraft {
  return draft({
    variables: { shared: {}, light: {}, dark: {} },
    ...overrides,
  });
}

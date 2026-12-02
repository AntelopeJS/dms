import fs from "node:fs";
import path from "node:path";
import { AddFrontendModule } from "@antelopejs/interface-dms/page";
import { z } from "zod";
import { type JsonObject, JsonObjectSchema } from "../../../../mcp/json";
import { removeFrontendModulesUnder } from "../../../../store/internal/frontend/frontend-modules";
import { createFixture, destroyFixture, type Fixture } from "../harness";

/** The layer the frontend-layer suites write to, relative to the fixture's root. */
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

let root = "";

/**
 * Point the engine at an empty app, as `createFixture` does, whose
 * `package.json` names its compiled entry. The app loads `@types/node`: the
 * frontend module a layer registers reads `node:path` and `__dirname`.
 */
export function createDesignFixture(): Fixture {
  const app = createFixture({ compilerOptions: { types: ["node"] } });
  root = app.root;
  writeProjectManifest({ main: "dist/index.js" });
  return app;
}

/** Registers the fixture's layer as the project's `start()` does at run time. */
export async function registerProjectLayer(): Promise<void> {
  await AddFrontendModule({
    name: "shop-frontend",
    sourcePath: path.join(root, LAYER),
    renderer: { name: "vue", version: "3" },
    priority: 1,
  });
}

/** Drops the fixture, and the layer a test registered from it. */
export function destroyDesignFixture(): void {
  removeFrontendModulesUnder(root);
  destroyFixture();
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

/** The names in the layer's folder, sorted. */
export function layerFileNames(): string[] {
  return fs.readdirSync(layerPath("")).sort();
}

/** A path inside the fixture's `design/`. */
export function designPath(relative: string): string {
  return path.join(root, "design", relative);
}

export function writeDesignFile(relative: string, content: string): void {
  fs.mkdirSync(path.dirname(designPath(relative)), { recursive: true });
  fs.writeFileSync(designPath(relative), content);
}

export function readDesignFile(relative: string): string {
  return fs.readFileSync(designPath(relative), "utf8");
}

/** Makes a file of `design/` a link to `target`, relative to the link. */
export function linkDesignFile(relative: string, target: string): void {
  fs.mkdirSync(path.dirname(designPath(relative)), { recursive: true });
  fs.symlinkSync(target, designPath(relative));
}

/** Whether a file of `design/` is still a link. */
export function isDesignLink(relative: string): boolean {
  return fs.lstatSync(designPath(relative)).isSymbolicLink();
}

/** The JSON object a design file holds. */
export function readDesignJson(relative: string): JsonObject {
  return JsonObjectSchema.parse(JSON.parse(readDesignFile(relative)));
}

/** The names in a folder of `design/`, sorted, or none when it is absent. */
export function designFileNames(relative = ""): string[] {
  return fs.existsSync(designPath(relative))
    ? fs.readdirSync(designPath(relative)).sort()
    : [];
}

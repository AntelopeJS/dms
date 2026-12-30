import fs from "node:fs";
import path from "node:path";
import type { DesignUpdate } from "@antelopejs/interface-dms-builder";
import { AddFrontendModule } from "@antelopejs/interface-dms/page";
import { z } from "zod";
import { removeFrontendModulesUnder } from "../../../../store/frontend";
import { createFixture, destroyFixture, type Fixture } from "../harness";

export const LAYER = "frontend-vue";
export const OP_TIMEOUT = 30_000;

export const INTER_FILES = [
  "inter-5.3.0-OFL.txt",
  "inter-5.3.0-latin-ext-wght-italic.woff2",
  "inter-5.3.0-latin-ext-wght-normal.woff2",
  "inter-5.3.0-latin-wght-italic.woff2",
  "inter-5.3.0-latin-wght-normal.woff2",
];

export function designUpdate(
  change: Omit<DesignUpdate, "action">,
): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

export function useDesignFixture(suite?: Mocha.Suite): void {
  suite?.timeout(OP_TIMEOUT);
  beforeEach(() => {
    createDesignFixture();
  });
  afterEach(destroyDesignFixture);
}

export const ENTRY_SOURCE = `import type { DmsFrontendModule } from "#dms/frontend-module";

const projectFrontend: DmsFrontendModule = {
  setup(sdk) {
    sdk.registerComponent("Hello", {});
  },
};

export default projectFrontend;
`;

let root = "";

export function createDesignFixture(): Fixture {
  const app = createFixture({ compilerOptions: { types: ["node"] } });
  root = app.root;
  writeProjectManifest({ main: "dist/index.js" });
  return app;
}

export async function registerProjectLayer(): Promise<void> {
  await AddFrontendModule({
    name: "shop-frontend",
    sourcePath: path.join(root, LAYER),
    renderer: { name: "vue", version: "3" },
    priority: 1,
  });
}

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

export function writeProjectManifest(
  manifest: Partial<ProjectManifest> = {},
): void {
  fs.writeFileSync(
    path.join(root, "package.json"),
    `${JSON.stringify({ name: "shop", version: "0.0.1", private: true, ...manifest }, null, 2)}\n`,
  );
}

export function readProjectManifestText(): string {
  return fs.readFileSync(path.join(root, "package.json"), "utf8");
}

export function readProjectManifest(): ProjectManifest {
  return projectManifestSchema.parse(JSON.parse(readProjectManifestText()));
}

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

export function layerFileNames(): string[] {
  return fs.readdirSync(layerPath("")).sort();
}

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

export function linkDesignFile(relative: string, target: string): void {
  fs.mkdirSync(path.dirname(designPath(relative)), { recursive: true });
  fs.symlinkSync(target, designPath(relative));
}

export function isDesignLink(relative: string): boolean {
  return fs.lstatSync(designPath(relative)).isSymbolicLink();
}

const DesignFileSchema = z.record(z.string(), z.json());

export function readDesignJson(
  relative: string,
): z.infer<typeof DesignFileSchema> {
  return DesignFileSchema.parse(JSON.parse(readDesignFile(relative)));
}

export function designFileNames(relative = ""): string[] {
  return fs.existsSync(designPath(relative))
    ? fs.readdirSync(designPath(relative)).sort()
    : [];
}

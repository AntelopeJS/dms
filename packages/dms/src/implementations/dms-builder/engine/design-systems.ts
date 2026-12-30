import fs from "node:fs";
import path from "node:path";
import type { OpResult } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { resolveProjectPath } from "../../../config";
import type { FileBatch } from "./file-batch";

/** The project folder of the design system `default`. */
export const DESIGN_DIRECTORY = "design";

/** The project folder that holds every design system but `default`, one folder each, laid out like `design/`. */
export const DESIGN_SYSTEMS_DIRECTORY = "design-systems";

/** The project folder that holds the mockups, one folder each, with its `spec.json`. */
export const MOCKUPS_DIRECTORY = "mockups";

const SPEC_FILE = "spec.json";

/** The file of `design-systems/` that names the platform system. */
export const PLATFORM_FILE = "platform.json";

const MAX_NAME_LENGTH = 64;

/** The name of a design system: the slug of a mockup name, so it is a safe folder name. */
export const designSystemNameSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,63}$/u)
  .brand("DesignSystem");

export type DesignSystemName = z.infer<typeof designSystemNameSchema>;

/** The design system the `design/` folder is. A folder named so under `design-systems/` is never listed or written. */
export const DEFAULT_DESIGN_SYSTEM = designSystemNameSchema.parse("default");

export interface DesignSystem {
  name: DesignSystemName;
  /** Absolute: `design/` for `default`, `design-systems/<name>/` otherwise. */
  directory: string;
  /** Whether the live dashboard is built from it. */
  platform: boolean;
}

const platformFileSchema = z.strictObject({ platform: designSystemNameSchema });

function systemsDirectory(root: string): string {
  return path.join(root, DESIGN_SYSTEMS_DIRECTORY);
}

/** Where the files of the design system `name` live in the project at `root`, the current project by default. */
export function designSystemDirectory(
  name: DesignSystemName,
  root: string = resolveProjectPath(),
): string {
  return name === DEFAULT_DESIGN_SYSTEM
    ? path.join(root, DESIGN_DIRECTORY)
    : path.join(systemsDirectory(root), name);
}

/** The project-relative folder of the design system in `directory`: `design`, or `design-systems/<name>` for a named one. */
export function systemFolder(directory: string | undefined): string {
  if (
    directory === undefined ||
    directory === designSystemDirectory(DEFAULT_DESIGN_SYSTEM) ||
    path.basename(path.dirname(directory)) !== DESIGN_SYSTEMS_DIRECTORY
  ) {
    return DESIGN_DIRECTORY;
  }
  return `${DESIGN_SYSTEMS_DIRECTORY}/${path.basename(directory)}`;
}

/** Where the project at `root` names its platform system: `design-systems/platform.json`. */
export function platformFilePath(root: string): string {
  return path.join(systemsDirectory(root), PLATFORM_FILE);
}

/** The name `platform.json` holds, or undefined when the file is absent, is not a regular file, or does not hold a valid name. */
function namedPlatform(root: string): DesignSystemName | undefined {
  const file = platformFilePath(root);
  try {
    if (!fs.lstatSync(file).isFile()) return undefined;
    const parsed = platformFileSchema.safeParse(
      JSON.parse(fs.readFileSync(file, "utf8")),
    );
    return parsed.success ? parsed.data.platform : undefined;
  } catch {
    return undefined;
  }
}

function isRealFolder(directory: string): boolean {
  try {
    return fs.lstatSync(directory).isDirectory();
  } catch {
    return false;
  }
}

function designSystems(root: string) {
  const directory = systemsDirectory(root);
  const named = isRealFolder(directory)
    ? fs
        .readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => {
          const parsed = designSystemNameSchema.safeParse(entry.name);
          return parsed.success && parsed.data !== DEFAULT_DESIGN_SYSTEM
            ? [parsed.data]
            : [];
        })
        .sort()
    : [];
  const names = [DEFAULT_DESIGN_SYSTEM, ...named];
  const wanted = namedPlatform(root);
  const platformName =
    wanted !== undefined && names.includes(wanted)
      ? wanted
      : DEFAULT_DESIGN_SYSTEM;
  const platform: DesignSystem = {
    name: platformName,
    directory: designSystemDirectory(platformName, root),
    platform: true,
  };
  const systems = names.map((name) =>
    name === platformName
      ? platform
      : {
          name,
          directory: designSystemDirectory(name, root),
          platform: false,
        },
  );
  return { systems, platform };
}

/**
 * The design systems of the project: `default` first, whether or not
 * `design/` exists (it then compiles to the DMS default), then each folder of
 * `design-systems/` whose name is valid, by name. A file or a link there is
 * not a system, and a `design-systems/` reached through a link holds none. The platform system is the one `design-systems/platform.json`
 * names when it lists it, else `default`. Reads the project at `root`, the
 * current project by default.
 */
export function listDesignSystems(
  root: string = resolveProjectPath(),
): DesignSystem[] {
  return designSystems(root).systems;
}

/** The name of the platform system of the project at `root`, the current project by default: the one the live dashboard is built from. */
export function platformDesignSystem(
  root: string = resolveProjectPath(),
): DesignSystemName {
  return designSystems(root).platform.name;
}

/**
 * The design system a mockup draws with: the one its spec's `design` names
 * when the project at `root` lists it, else the platform system.
 */
export function mockupDesignSystem(
  root: string,
  spec: { readonly design?: unknown },
): DesignSystemName {
  const named = designSystemNameSchema.safeParse(spec.design);
  const { systems, platform } = designSystems(root);
  const found = named.success
    ? systems.find((system) => system.name === named.data)
    : undefined;
  return found?.name ?? platform.name;
}

const specSchema = z.looseObject({ design: z.unknown().optional() });

/** Whether a mockup has the name, which is the case when its `spec.json` is there. */
export function hasMockup(
  mockup: string,
  root: string = resolveProjectPath(),
): boolean {
  return (
    designSystemNameSchema.safeParse(mockup).success &&
    fs.existsSync(path.join(root, MOCKUPS_DIRECTORY, mockup, SPEC_FILE))
  );
}

function readSpec(root: string, mockup: string) {
  try {
    const parsed = specSchema.safeParse(
      JSON.parse(
        fs.readFileSync(
          path.join(root, MOCKUPS_DIRECTORY, mockup, SPEC_FILE),
          "utf8",
        ),
      ),
    );
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/**
 * The mockups of the project at `root`, the current project by default, whose
 * `spec.json` names the design system `name`, by name, one whose folder is a
 * link included. A mockup whose spec cannot be read or is not an object names
 * none.
 */
export function designSystemUsers(
  name: DesignSystemName,
  root: string = resolveProjectPath(),
): string[] {
  const directory = path.join(root, MOCKUPS_DIRECTORY);
  let mockups: string[];
  try {
    mockups = fs.readdirSync(directory);
  } catch {
    return [];
  }
  return mockups
    .filter((mockup) => readSpec(root, mockup).design === name)
    .sort();
}

/**
 * The design system a read or a write stands on, in the project at `root`,
 * the current project by default: the one the spec of `mockup` names when the
 * project lists it, else the platform system, which is also what no mockup
 * reads. Undefined when a mockup is named and none has that name.
 */
export function resolveDesignSystem(
  mockup: string | undefined,
  root: string = resolveProjectPath(),
): DesignSystem | undefined {
  const { systems, platform } = designSystems(root);
  if (mockup === undefined) return platform;
  if (!hasMockup(mockup, root)) return undefined;
  const name = mockupDesignSystem(root, readSpec(root, mockup));
  return systems.find((system) => system.name === name);
}

/** The refusal of an operation that names a mockup none has the name of. */
export function mockupNotFound(mockup: string | undefined): OpResult<never> {
  return {
    ok: false,
    error: { code: "not_found", ref: `${MOCKUPS_DIRECTORY}/${mockup}` },
  };
}

/** How the backend log names the design system `name`. */
export function designSystemLabel(name: DesignSystemName): string {
  return name === DEFAULT_DESIGN_SYSTEM ? "design/" : `design system "${name}"`;
}

function isTaken(name: string): boolean {
  if (name === DEFAULT_DESIGN_SYSTEM) return true;
  try {
    fs.lstatSync(path.join(systemsDirectory(resolveProjectPath()), name));
    return true;
  } catch {
    return false;
  }
}

/**
 * `wanted` when no system holds it, else `wanted-2`, `wanted-3` and so on.
 * Anything at `design-systems/<name>`, a dangling link included, holds it, and
 * `default` is always held. A long name is cut so the result stays a valid
 * name.
 */
export function freeDesignSystemName(
  wanted: DesignSystemName,
): DesignSystemName {
  if (!isTaken(wanted)) return wanted;
  for (let suffix = 2; ; suffix += 1) {
    const ending = `-${suffix}`;
    const base = wanted
      .slice(0, MAX_NAME_LENGTH - ending.length)
      .replace(/-+$/u, "");
    const candidate = designSystemNameSchema.parse(`${base}${ending}`);
    if (!isTaken(candidate)) return candidate;
  }
}

/**
 * Stages `files`, by path relative to the system's folder, into the design
 * system `name`. `default` is `design/`, which this never writes.
 */
export function stageDesignSystem(
  batch: FileBatch,
  name: DesignSystemName,
  files: ReadonlyMap<string, Buffer>,
): void {
  if (name === DEFAULT_DESIGN_SYSTEM) {
    throw new Error(
      `"${DEFAULT_DESIGN_SYSTEM}" is the design/ folder: a design system is never written there`,
    );
  }
  const directory = designSystemDirectory(name);
  for (const [file, bytes] of files) {
    batch.stageWrite(path.join(directory, file), bytes);
  }
}

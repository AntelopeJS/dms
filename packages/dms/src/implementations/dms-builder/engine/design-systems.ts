import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { resolveProjectPath } from "../../../config";
import { FileBatch } from "./file-batch";

/** The project folder of the design system `default`. */
export const DESIGN_DIRECTORY = "design";

/** The project folder that holds every design system but `default`, one folder each, laid out like `design/`. */
export const DESIGN_SYSTEMS_DIRECTORY = "design-systems";

/** The file of `design-systems/` that names the platform system. A name with a dot is no system's, so it never lists as one. */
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

/** Strict, as the dev server build reads it, so the backend and the dashboard build never disagree on which system is the platform one. */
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

function platformFilePath(root: string): string {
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

/**
 * The design systems of the project: `default` first, whether or not
 * `design/` exists (it then compiles to the DMS default), then each folder of
 * `design-systems/` whose name is valid, by name. A file or a link there is
 * not a system. The platform system is the one `design-systems/platform.json`
 * names when it lists it, else `default`. Reads the project at `root`, the
 * current project by default.
 */
export function listDesignSystems(
  root: string = resolveProjectPath(),
): DesignSystem[] {
  const directory = systemsDirectory(root);
  const named = fs.existsSync(directory)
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
  const platform =
    wanted !== undefined && names.includes(wanted)
      ? wanted
      : DEFAULT_DESIGN_SYSTEM;
  return names.map((name) => ({
    name,
    directory: designSystemDirectory(name, root),
    platform: name === platform,
  }));
}

/** The name of the platform system of the project at `root`, the current project by default: the one the live dashboard is built from. */
export function platformDesignSystem(
  root: string = resolveProjectPath(),
): DesignSystemName {
  return (
    listDesignSystems(root).find((system) => system.platform)?.name ??
    DEFAULT_DESIGN_SYSTEM
  );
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
  const systems = listDesignSystems(root);
  const found = named.success
    ? systems.find((system) => system.name === named.data)
    : undefined;
  return (
    (found ?? systems.find((system) => system.platform))?.name ??
    DEFAULT_DESIGN_SYSTEM
  );
}

/**
 * Makes `name`, a system the project lists, the platform system, by writing
 * `design-systems/platform.json` whole in one atomic write.
 */
export function setPlatformDesignSystem(
  name: DesignSystemName,
  root: string = resolveProjectPath(),
): void {
  const batch = new FileBatch();
  batch.stageWrite(
    platformFilePath(root),
    `${JSON.stringify({ platform: name })}\n`,
  );
  batch.flush();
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

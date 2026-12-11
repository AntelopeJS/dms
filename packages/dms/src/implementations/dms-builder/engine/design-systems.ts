import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { designDirectory } from "./design-layout";
import type { FileBatch } from "./file-batch";
import { resolveProjectPath } from "./project";

/** The project folder that holds every design system but `default`, one folder each, laid out like `design/`. */
export const DESIGN_SYSTEMS_DIRECTORY = "design-systems";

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

function systemsDirectory(): string {
  return path.join(resolveProjectPath(), DESIGN_SYSTEMS_DIRECTORY);
}

/** Where the files of the design system `name` live. */
export function designSystemDirectory(name: DesignSystemName): string {
  return name === DEFAULT_DESIGN_SYSTEM
    ? designDirectory()
    : path.join(systemsDirectory(), name);
}

/**
 * The design systems of the project: `default` first, whether or not
 * `design/` exists (it then compiles to the DMS default), then each folder of
 * `design-systems/` whose name is valid, by name. A file or a link there is
 * not a system.
 */
export function listDesignSystems(): DesignSystem[] {
  const directory = systemsDirectory();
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
  return [DEFAULT_DESIGN_SYSTEM, ...named].map((name) => ({
    name,
    directory: designSystemDirectory(name),
    platform: name === DEFAULT_DESIGN_SYSTEM,
  }));
}

function isTaken(name: string): boolean {
  if (name === DEFAULT_DESIGN_SYSTEM) return true;
  try {
    fs.lstatSync(path.join(systemsDirectory(), name));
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

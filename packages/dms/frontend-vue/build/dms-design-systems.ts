import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { normalizePath } from "vite";
import { z } from "zod";
import { isLink, type ServedFolders } from "./dms-design-folders.ts";

/** The project folder of the design system `default`. */
export const DESIGN_DIRECTORY = "design";

/** The project folder that holds every design system but `default`, one folder each. */
export const SYSTEMS_DIRECTORY = "design-systems";

/** The file of `design-systems/` that names the platform (★) system. */
export const PLATFORM_FILE = "platform.json";

/** The name of the design system that is the `design/` folder. */
const DEFAULT_SYSTEM = "default";

/** Where the development server serves the files of every design system. */
const SYSTEMS_PATH = "@dms-design/systems/";

const SYSTEM_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const PLATFORM_SCHEMA = z.strictObject({
  platform: z.string().regex(SYSTEM_NAME),
});
const SYSTEM_FILE = /^design-systems\/([a-z0-9][a-z0-9-]{0,63})\/./u;

/** The design system the dashboard is built from, and its folder. */
export interface PlatformFolder {
  readonly name: string;
  readonly directory: string;
}

/** The folder `name` of `parent`, when it is a folder of its own, reached through no link. */
function realFolder(parent: string, name: string): string | undefined {
  const folder = join(parent, name);
  if (!existsSync(folder)) return undefined;
  const expected = join(realpathSync(parent), name);
  return realpathSync(folder) === expected && !isLink(folder)
    ? folder
    : undefined;
}

/**
 * The folder of the design system `name` in the project at `projectRoot`:
 * `design/` for `default`, `design-systems/<name>/` otherwise, which has to be
 * a folder of its own reached through no link. Undefined for any other case.
 */
export function systemFolder(
  projectRoot: string,
  name: string,
): string | undefined {
  if (name === DEFAULT_SYSTEM) return realFolder(projectRoot, DESIGN_DIRECTORY);
  if (!SYSTEM_NAME.test(name)) return undefined;
  const systems = join(projectRoot, SYSTEMS_DIRECTORY);
  return isLink(systems) ? undefined : realFolder(systems, name);
}

/** The name `design-systems/platform.json` holds, or undefined when the file is absent, is not a regular file, is unreadable or is not `{ "platform": "<name>" }`. */
function namedPlatform(projectRoot: string): string | undefined {
  try {
    const file = join(projectRoot, SYSTEMS_DIRECTORY, PLATFORM_FILE);
    if (!lstatSync(file).isFile()) return undefined;
    const parsed = PLATFORM_SCHEMA.safeParse(
      JSON.parse(readFileSync(file, "utf8")),
    );
    return parsed.success ? parsed.data.platform : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The platform (★) system of the project at `projectRoot`, the one the
 * dashboard is built from: the system `design-systems/platform.json` names
 * when its folder is a folder of its own reached through no link, else
 * `default`, the `design/` folder, which may be missing.
 */
export function platformFolder(projectRoot: string): PlatformFolder {
  const name = namedPlatform(projectRoot);
  const directory =
    name === undefined || name === DEFAULT_SYSTEM
      ? undefined
      : systemFolder(projectRoot, name);
  return name !== undefined && directory !== undefined
    ? { name, directory }
    : { name: DEFAULT_SYSTEM, directory: join(projectRoot, DESIGN_DIRECTORY) };
}

/** The design systems of the project, served under `<base>@dms-design/systems/<name>/`, `default` being `design/`. */
export function systemFolders(projectRoot: string): ServedFolders {
  return {
    path: SYSTEMS_PATH,
    folderOf: (name) => systemFolder(projectRoot, name),
  };
}

function relativeToProject(
  projectRoot: string,
  file: string,
): string | undefined {
  const projectPath = normalizePath(projectRoot);
  const path = normalizePath(file);
  return path.startsWith(`${projectPath}/`)
    ? path.slice(projectPath.length + 1)
    : undefined;
}

/** Whether `file` is the `design-systems/platform.json` of the project. */
export function isPlatformFile(projectRoot: string, file: string): boolean {
  return (
    relativeToProject(projectRoot, file) ===
    `${SYSTEMS_DIRECTORY}/${PLATFORM_FILE}`
  );
}

/**
 * The design system a file belongs to: `default` for a file of `design/`, the
 * folder's name for a file of `design-systems/<name>/`, undefined for any
 * other file.
 */
export function systemOfFile(
  projectRoot: string,
  file: string,
): string | undefined {
  const path = relativeToProject(projectRoot, file);
  if (path === undefined) return undefined;
  if (path.startsWith(`${DESIGN_DIRECTORY}/`)) return DEFAULT_SYSTEM;
  const name = SYSTEM_FILE.exec(path)?.[1];
  return name === DEFAULT_SYSTEM ? undefined : name;
}

const SYSTEM_CHANGED = "dms:design-system-changed";

/** The part of a Vite environment that {@link reportSystemChange} sends through. */
interface SystemEnvironment {
  readonly name: string;
  readonly hot: {
    send(message: {
      type: "custom";
      event: string;
      data: { system: string };
    }): void;
  };
}

/**
 * Sends `dms:design-system-changed` with the system's name to the dashboard
 * when `file` is a file of a design system's folder, written by any process.
 */
export function reportSystemChange(
  environment: SystemEnvironment,
  projectRoot: string,
  file: string,
): void {
  const system = systemOfFile(projectRoot, file);
  if (system === undefined || environment.name !== "client") return;
  environment.hot.send({
    type: "custom",
    event: SYSTEM_CHANGED,
    data: { system },
  });
}

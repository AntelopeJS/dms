import path from "node:path";
import {
  type FrontendModuleMetadata,
  GetFrontendModules,
} from "@antelopejs/interface-dms/page";
import type { FrontendLayer } from "@antelopejs/interface-dms-builder";
import { resolveProjectRoot } from "./project";

const DEPENDENCY_DIRECTORY = "node_modules";
/**
 * Hidden directories hold tooling output, not project code: AntelopeJS
 * installs packaged modules, the DMS included, under `.antelope/cache` inside
 * the project root.
 */
const HIDDEN_DIRECTORY = /^\./;

export const SCAFFOLD_LAYER_DIRECTORY = "frontend-vue";

export function proposedLayerPath(): string {
  return path.join(resolveProjectRoot(), SCAFFOLD_LAYER_DIRECTORY);
}

function isProjectSource(projectRoot: string, directory: string): boolean {
  const relative = path.relative(projectRoot, directory);
  if (
    relative === "" ||
    relative.startsWith("..") ||
    path.isAbsolute(relative)
  ) {
    return false;
  }
  return !relative
    .split(path.sep)
    .some(
      (segment) =>
        segment === DEPENDENCY_DIRECTORY || HIDDEN_DIRECTORY.test(segment),
    );
}

type RegisteredModule = Pick<
  FrontendModuleMetadata,
  "name" | "sourcePath" | "priority"
>;

function byPriority(left: RegisteredModule, right: RegisteredModule): number {
  return right.priority - left.priority;
}

export function projectLayer(
  projectRoot: string,
  modules: RegisteredModule[],
): FrontendLayer | undefined {
  const own = modules
    .filter((module) => isProjectSource(projectRoot, module.sourcePath))
    .sort(byPriority)[0];
  return own ? { name: own.name, sourcePath: own.sourcePath } : undefined;
}

export async function resolveProjectLayer(): Promise<
  FrontendLayer | undefined
> {
  return projectLayer(resolveProjectRoot(), await GetFrontendModules());
}

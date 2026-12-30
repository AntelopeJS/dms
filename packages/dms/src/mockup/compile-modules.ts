import {
  type CompositionDefinitions,
  NO_DEFINITIONS,
} from "../utils/named-compositions";
import { resolveProjectPath } from "../config";
import { listDesignSystems } from "../implementations/dms-builder/engine/design-systems";
import { type CompiledSpec, compileSpec } from "./compile";
import { targetModule } from "./extensions";
import type {
  MockupIssue,
  MockupName,
  MockupSpec,
  MockupSpecPage,
  MockupWarning,
} from "./model";
import { type ModuleLoader, loadModuleContext } from "./module-context";
import { compileModules } from "./module-states";
import { userText } from "./warning-text";

/** The full ids of the pages the spec's pages extend, each once, in the spec's order. */
function extensionTargets(
  pages: readonly Pick<MockupSpecPage, "extends">[],
): string[] {
  return [
    ...new Set(
      pages.flatMap((page) =>
        page.extends === undefined ? [] : [page.extends],
      ),
    ),
  ];
}

const EXTENDS_WARNING_PATH = /^\/pages\/(\d+)\/extends$/;

/**
 * `warnings` without the one that says no running module registers the page a
 * spec page extends, when that page belongs to a catalog module the spec lists
 * and the project does not run: the module's own warning, at its index in
 * `modules`, already says so and names the install.
 */
function withoutCoveredTargets(
  warnings: readonly MockupWarning[],
  spec: MockupSpec,
  missing: ReadonlySet<string>,
): MockupWarning[] {
  return warnings.filter((warning) => {
    const index = EXTENDS_WARNING_PATH.exec(warning.path)?.[1];
    const target =
      index === undefined ? undefined : spec.pages[Number(index)]?.extends;
    return target === undefined || !missing.has(targetModule(target));
  });
}

/** What a compile reads beyond the spec: the clock for `$generate` fixtures, the module loader, the project's named compositions, and the root of the project. */
export interface CompileProject {
  /** Anchors the dates a `$generate` fixture makes up. Defaults to now. */
  now?: number;
  /** Reads the catalog, the runtime and the registries once; by default leaves real settings and installed module pages unread ({@link loadForViewer}). */
  load?: ModuleLoader;
  definitions?: CompositionDefinitions;
  root?: string;
}

/** An issue when the spec's `design` names a design system the project at `projectRoot` does not list: the mockup draws with the platform system until it names a listed one. */
function designIssues(
  { design }: MockupSpec,
  projectRoot: string,
): MockupIssue[] {
  if (design === undefined) return [];
  const systems: string[] = listDesignSystems(projectRoot).map(
    ({ name }) => name,
  );
  if (systems.includes(design)) return [];
  return [
    {
      path: "/design",
      message: `no design system is named "${design}": the design systems are ${systems.join(", ")}, and the mockup draws with the platform system`,
      ...userText(
        `No design system is named "${design}"`,
        "Name a design system of the project",
      ),
    },
  ];
}

/** The loader of a compile whose state a viewer draws: the dashboard's real settings, the pages of the installed modules and the custom components of the project's modules are read along with the rest. */
export const loadForViewer: ModuleLoader = (modules, targets) =>
  loadModuleContext(modules, {
    targets,
    withSettings: true,
    withModulePages: true,
  });

/**
 * {@link compileSpec} with the spec's `modules` read against what the project
 * holds: their states, an issue for an id the catalog lacks, and a warning for
 * each catalog module the project does not run. A `design` the project lists
 * no system of is an issue too. The pages the spec extends are
 * read from the registries as the real dashboard serves them. `load` reads the
 * catalog, the runtime and the registries once, where the spec is read; by
 * default it leaves the real settings and the pages of the installed modules
 * unread, which only a viewer's state carries ({@link loadForViewer}).
 * `project` holds the named compositions its Composition blocks may use, and
 * the root of the project whose design systems the spec's `design` is read
 * against.
 */
export async function compileSpecWithModules(
  name: MockupName,
  spec: MockupSpec,
  {
    now = Date.now(),
    load = (modules, targets) => loadModuleContext(modules, { targets }),
    definitions = NO_DEFINITIONS,
    root = resolveProjectPath(),
  }: CompileProject = {},
): Promise<CompiledSpec> {
  const listed = spec.modules ?? [];
  const context = await load(listed, extensionTargets(spec.pages));
  const { modules, issues, warnings } = compileModules(listed, context);
  const installed = modules.flatMap((module) =>
    module.kind === "catalog" && module.installed ? [module.id] : [],
  );
  const compiled = compileSpec(name, spec, {
    now,
    live: context.live,
    definitions,
    installed,
  });
  const modulePages = [...(context.modulePages?.values() ?? [])];
  const moduleComponents = [...(context.moduleComponents ?? [])];
  const mockupModules = new Set(modules.map((module) => module.id));
  const absentModules = context.catalog
    .map((entry) => entry.id)
    .filter((id) => !mockupModules.has(id));
  const missing = new Set(
    modules.flatMap((module) =>
      module.kind === "catalog" && !module.installed ? [module.id] : [],
    ),
  );
  return {
    ...compiled,
    ...(modules.length > 0 && { modules }),
    ...(context.settings && { settings: context.settings }),
    ...(modulePages.length > 0 && { modulePages }),
    ...(moduleComponents.length > 0 && { moduleComponents }),
    ...(absentModules.length > 0 && { absentModules }),
    issues: [...compiled.issues, ...issues, ...designIssues(spec, root)],
    warnings: [
      ...withoutCoveredTargets(compiled.warnings, spec, missing),
      ...warnings,
    ],
  };
}

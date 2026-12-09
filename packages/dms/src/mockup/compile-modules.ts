import {
  type CompositionDefinitions,
  NO_DEFINITIONS,
} from "../utils/named-compositions";
import { type CompiledSpec, compileSpec } from "./compile";
import { targetModule } from "./extensions";
import type {
  MockupName,
  MockupSpec,
  MockupSpecPage,
  MockupWarning,
} from "./model";
import { type ModuleLoader, loadModuleContext } from "./module-context";
import { compileModules } from "./module-states";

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
 * each catalog module the project does not run. The pages the spec extends are
 * read from the registries as the real dashboard serves them. `load` reads the
 * catalog, the runtime and the registries once, where the spec is read; by
 * default it leaves the real settings and the pages of the installed modules
 * unread, which only a viewer's state carries ({@link loadForViewer}).
 * `definitions` holds the named compositions its Composition blocks may use.
 */
export async function compileSpecWithModules(
  name: MockupName,
  spec: MockupSpec,
  now: number = Date.now(),
  load: ModuleLoader = (modules, targets) =>
    loadModuleContext(modules, { targets }),
  definitions: CompositionDefinitions = NO_DEFINITIONS,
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
    issues: [...compiled.issues, ...issues],
    warnings: [
      ...withoutCoveredTargets(compiled.warnings, spec, missing),
      ...warnings,
    ],
  };
}

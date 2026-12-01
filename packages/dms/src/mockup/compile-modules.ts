import { type CompiledSpec, compileSpec } from "./compile";
import type { MockupName, MockupSpec } from "./model";
import { type ModuleLoader, loadModuleContext } from "./module-context";
import { compileModules } from "./module-states";

/**
 * {@link compileSpec} with the spec's `modules` read against what the project
 * holds: their states, an issue for an id the catalog lacks, and a warning for
 * each catalog module the project does not run. `load` reads the catalog, the
 * runtime and the registries once, where the spec is read.
 */
export async function compileSpecWithModules(
  name: MockupName,
  spec: MockupSpec,
  now: number = Date.now(),
  load: ModuleLoader = (modules) => loadModuleContext(modules),
): Promise<CompiledSpec> {
  const compiled = compileSpec(name, spec, now);
  const listed = spec.modules ?? [];
  const { modules, issues, warnings } = compileModules(
    listed,
    await load(listed),
  );
  return {
    ...compiled,
    ...(modules.length > 0 && { modules }),
    issues: [...compiled.issues, ...issues],
    warnings: [...compiled.warnings, ...warnings],
  };
}

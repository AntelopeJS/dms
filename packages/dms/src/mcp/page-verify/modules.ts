import {
  defaultMockupsDir,
  type ListedCatalogModule,
  listedCatalogModules,
  mockupNameSchema,
  parseSpecObject,
  readSpecText,
} from "../../mockup";
import {
  bundledCatalog,
  isLive,
  listCatalogDeclarations,
  listRuntimeModules,
  type RuntimeModule,
  type StoreDeclaration,
} from "../../store";

/** What the project has of the catalog modules. */
export interface InstalledModules {
  /** The entries of antelope.config.ts that install a catalog module from npm, by catalog id. */
  declarations: ReadonlyMap<string, StoreDeclaration>;
  /** The modules the runtime holds, working copies among them. */
  runtime: readonly RuntimeModule[];
}

/**
 * One line per module the project does not run, naming how to add, enable or
 * start it. A module runs when the runtime holds a live module of its
 * package, from npm or from a working copy.
 */
export function uninstalledModuleFailures(
  modules: readonly ListedCatalogModule[],
  installed: InstalledModules,
): string[] {
  return modules.flatMap(({ id, package: name }) => {
    const runs = installed.runtime.some(
      (module) => module.packageName === name && isLive(module),
    );
    if (runs) return [];
    const declaration = installed.declarations.get(id);
    const installs = `modules: the mockup installs ${id} (${name})`;
    if (declaration === undefined)
      return [
        `${installs}, which the project does not have: run \`ajs project modules add ${name}\` in the project, then restart the backend`,
      ];
    if (declaration.disabled)
      return [
        `${installs}, which antelope.config.ts disables: enable it from the Modules page or in antelope.config.ts, then restart the backend`,
      ];
    return [
      `${installs}, which antelope.config.ts declares but the backend does not run: read the backend log for why it did not start`,
    ];
  });
}

/** The catalog modules mockup `name` lists; none when it has no readable spec. */
async function mockupCatalogModules(
  name: string,
): Promise<ListedCatalogModule[]> {
  const mockup = mockupNameSchema.safeParse(name);
  if (!mockup.success) return [];
  const text = await readSpecText(defaultMockupsDir(), mockup.data);
  return text === undefined
    ? []
    : listedCatalogModules(parseSpecObject(text)?.modules);
}

/**
 * One line per catalog module mockup `name` installs that the project does
 * not run: a page built from the mockup needs each of them.
 */
export async function mockupModuleFailures(name: string): Promise<string[]> {
  const modules = await mockupCatalogModules(name);
  if (modules.length === 0) return [];
  const [declarations, runtime] = await Promise.all([
    listCatalogDeclarations(bundledCatalog()).catch(
      () => new Map<string, StoreDeclaration>(),
    ),
    listRuntimeModules(),
  ]);
  return uninstalledModuleFailures(modules, {
    declarations,
    runtime: [...runtime.values()],
  });
}

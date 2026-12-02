import {
  defaultMockupsDir,
  type ListedCatalogModule,
  listedCatalogModules,
  mockupNameSchema,
  parseSpecObject,
  readInstalledModules,
  readSpecText,
  uninstalledModuleFailures,
} from "../../mockup";
import { loadStoreCatalog, type StoreCatalogEntry } from "../../store";

/** The catalog modules mockup `name` lists; none when it has no readable spec. */
async function mockupCatalogModules(
  name: string,
  catalog: readonly StoreCatalogEntry[],
): Promise<ListedCatalogModule[]> {
  const mockup = mockupNameSchema.safeParse(name);
  if (!mockup.success) return [];
  const text = await readSpecText(defaultMockupsDir(), mockup.data);
  return text === undefined
    ? []
    : listedCatalogModules(parseSpecObject(text)?.modules, catalog);
}

/**
 * One line per catalog module mockup `name` installs that the project does
 * not run: a page built from the mockup needs each of them.
 */
export async function mockupModuleFailures(name: string): Promise<string[]> {
  const catalog = await loadStoreCatalog();
  const modules = await mockupCatalogModules(name, catalog);
  if (modules.length === 0) return [];
  return uninstalledModuleFailures(
    modules,
    await readInstalledModules(catalog),
  );
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { createLookupCache, type Freshness } from "./cache";
import { ownValue } from "../utils/own-value";
import { npmPackageSchema } from "../validation";
import { npmView } from "./registry";
import type {
  InterfaceImplementation,
  MissingInterface,
  ModuleDependents,
  PackageRelease,
  RuntimeModule,
} from "./types";

/**
 * The registry `ajs project modules install` reads to find the modules that
 * implement an interface: a root manifest maps each interface package to a
 * folder, whose own manifest lists its implementations.
 */
const INTERFACES_REGISTRY_URL =
  "https://raw.githubusercontent.com/AntelopeJS/interfaces/main";
const MANIFEST_FILE = "manifest.json";
/** The core implements this one itself: no module ever lists it. */
const CORE_INTERFACE = "@antelopejs/interface-core";
const PACKAGE_SOURCE_TYPE = "package";
const PACKAGE_JSON = "package.json";
const FETCH_TIMEOUT_MS = 10_000;
const HOUR_MS = 60 * 60 * 1000;
const FAILED_LOOKUP_MS = 5 * 60 * 1000;
const LIFETIMES = { found: HOUR_MS, failed: FAILED_LOOKUP_MS };
/** Interface packages carry `interface-` in their name by convention. */
const INTERFACE_NAME_PATTERN = /(^|\/)interface-/;

const TextSchema = z.string().optional().catch(undefined);

const RegistryManifestSchema = z.object({
  interfaces: z
    .record(z.string(), z.string().catch(""))
    .optional()
    .catch(undefined),
});

const RegistryModuleSchema = z.object({
  name: TextSchema,
  source: z
    .object({ type: TextSchema, package: TextSchema })
    .optional()
    .catch(undefined),
});

type RegistryModule = z.infer<typeof RegistryModuleSchema>;

const InterfaceManifestSchema = z.object({
  modules: z.array(RegistryModuleSchema).optional().catch(undefined),
});

const AntelopeManifestSchema = z.object({
  implements: z.unknown().optional(),
  standalone: z.unknown().optional(),
});

/** What `npm view` answers of a range: one manifest, or one per release, the newest last. */
const NewestManifestSchema = z
  .array(z.unknown())
  .transform((releases) => releases.at(-1))
  .pipe(AntelopeManifestSchema)
  .or(AntelopeManifestSchema);

type AntelopeManifest = z.infer<typeof AntelopeManifestSchema>;

const ModulePackageSchema = z.object({
  dependencies: z
    .record(z.string(), z.string().catch(""))
    .optional()
    .catch(undefined),
  antelopeJs: AntelopeManifestSchema.optional().catch(undefined),
});

const registryDocuments = createLookupCache<unknown>(LIFETIMES);
const interfaceKinds = createLookupCache<InterfaceKind>(LIFETIMES);

/**
 * How the core treats an unresolved dependency: `required` blocks loading,
 * `standalone` runs without an implementation, `library` is no interface.
 */
type InterfaceKind = "required" | "standalone" | "library";

async function fetchRegistryDocument<Document>(
  file: string,
  schema: z.ZodType<Document, unknown>,
  freshness: Freshness,
): Promise<Document | undefined> {
  const document = await registryDocuments.get(
    file,
    async () => {
      const response = await fetch(`${INTERFACES_REGISTRY_URL}/${file}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) return undefined;
      const body: unknown = await response.json();
      return body;
    },
    { freshness },
  );
  const parsed = schema.safeParse(document);
  return parsed.success ? parsed.data : undefined;
}

async function registryFolders(
  freshness: Freshness,
): Promise<Record<string, string>> {
  const manifest = await fetchRegistryDocument(
    MANIFEST_FILE,
    RegistryManifestSchema,
    freshness,
  );
  return manifest?.interfaces ?? {};
}

function asImplementation(
  module: RegistryModule,
): InterfaceImplementation | undefined {
  const { name, source } = module;
  if (source?.type !== PACKAGE_SOURCE_TYPE || !source.package) return undefined;
  return { name: name ?? source.package, package: source.package };
}

/**
 * Modules the interfaces registry lists for `interfacePackage`, npm packages
 * only: the store never installs from git or a local folder. A module list
 * holding anything but module objects lists none: one bad entry is not skipped.
 */
export async function findImplementations(
  interfacePackage: string,
  freshness: Freshness,
): Promise<InterfaceImplementation[]> {
  const folder = ownValue(await registryFolders(freshness), interfacePackage);
  if (!folder) return [];
  const manifest = await fetchRegistryDocument(
    `interfaces/${folder}/${MANIFEST_FILE}`,
    InterfaceManifestSchema,
    freshness,
  );
  return (manifest?.modules ?? []).flatMap((module) => {
    const implementation = asImplementation(module);
    return implementation ? [implementation] : [];
  });
}

function kindOf(
  packageName: string,
  antelopeJs: AntelopeManifest,
): InterfaceKind {
  const implemented = Array.isArray(antelopeJs.implements)
    ? antelopeJs.implements
    : [];
  const isModule = implemented.some((name) => name !== packageName);
  if (isModule) return "library";
  return antelopeJs.standalone === true ? "standalone" : "required";
}

/**
 * Tells an interface package from a plain library as the core does: by its
 * `antelopeJs` manifest key, read from the registry. Only packages that look
 * like interfaces, under a name the registry can hold, are looked up.
 */
async function interfaceKind(
  dependency: string,
  range: string,
  projectPath: string,
  freshness: Freshness,
): Promise<InterfaceKind> {
  const looksLikeInterface =
    INTERFACE_NAME_PATTERN.test(dependency) ||
    Object.hasOwn(await registryFolders(freshness), dependency);
  if (!looksLikeInterface || !npmPackageSchema.safeParse(dependency).success) {
    return "library";
  }
  const kind = await interfaceKinds.get(
    `${dependency}@${range}`,
    async () => {
      const antelopeJs = await npmView(
        `${dependency}@${range}`,
        ["antelopeJs"],
        projectPath,
        NewestManifestSchema,
      );
      return antelopeJs ? kindOf(dependency, antelopeJs) : undefined;
    },
    { freshness },
  );
  return kind ?? "library";
}

async function readModulePackage(
  localPath: string,
): Promise<z.infer<typeof ModulePackageSchema> | undefined> {
  try {
    return ModulePackageSchema.parse(
      JSON.parse(await readFile(path.join(localPath, PACKAGE_JSON), "utf-8")),
    );
  } catch {
    return undefined;
  }
}

/** The interfaces a module's package.json says it implements, but those its config entry turns off. */
export async function implementedBy(
  module: Pick<RuntimeModule, "localPath" | "disabledExports">,
): Promise<string[]> {
  const implemented = (await readModulePackage(module.localPath))?.antelopeJs
    ?.implements;
  if (!Array.isArray(implemented)) return [];
  return implemented
    .map(String)
    .filter((name) => !module.disabledExports?.includes(name));
}

/** Every interface a running module implements, the core's own included. */
export async function implementedInterfaces(
  modules: readonly RuntimeModule[],
): Promise<Set<string>> {
  const lists = await Promise.all(
    modules.map((module) => implementedBy(module)),
  );
  return new Set([CORE_INTERFACE, ...lists.flat()]);
}

/**
 * The interfaces `release` depends on that neither a running module nor the
 * release itself implements and the core would refuse to load without, each
 * with the registry modules that implement it.
 */
export async function findMissingInterfaces(
  release: PackageRelease,
  implemented: ReadonlySet<string>,
  projectPath: string,
  freshness: Freshness,
): Promise<MissingInterface[]> {
  const ownInterfaces = new Set(release.implements ?? []);
  const unresolved = Object.entries(release.dependencies ?? {}).filter(
    ([name]) => !implemented.has(name) && !ownInterfaces.has(name),
  );
  const kinds = await Promise.all(
    unresolved.map(([name, range]) =>
      interfaceKind(name, range, projectPath, freshness),
    ),
  );
  const missing = unresolved
    .filter((_, index) => kinds[index] === "required")
    .map(([name]) => name);
  return Promise.all(
    missing.map(async (interfacePackage) => ({
      interfacePackage,
      candidates: await findImplementations(interfacePackage, freshness).catch(
        () => [],
      ),
    })),
  );
}

/**
 * Whether `module` is the project itself, the module antelope.config.ts
 * loads from the project's own folder: no store action can remove it.
 */
export function isProjectModule(
  module: RuntimeModule,
  projectPath: string,
): boolean {
  return (
    path.relative(path.resolve(projectPath), path.resolve(module.localPath)) ===
    ""
  );
}

/**
 * The running modules that need an interface `module` implements and no
 * other running module does: taking `module` down would leave them waiting.
 * The project is told apart from the modules: they can be removed first,
 * the project only changes in its code.
 */
export async function findDependents(
  module: RuntimeModule,
  running: readonly RuntimeModule[],
  projectPath: string,
): Promise<ModuleDependents> {
  const none: ModuleDependents = { modules: [], usedByProject: false };
  const provided = await implementedBy(module);
  if (provided.length === 0) return none;
  const others = running.filter((other) => other.id !== module.id);
  const stillImplemented = await implementedInterfaces(others);
  const orphaned = provided.filter((name) => !stillImplemented.has(name));
  if (orphaned.length === 0) return none;
  const packages = await Promise.all(
    others.map((other) => readModulePackage(other.localPath)),
  );
  const dependents = others.filter((_, index) =>
    orphaned.some((name) => packages[index]?.dependencies?.[name]),
  );
  return {
    modules: dependents
      .filter((other) => !isProjectModule(other, projectPath))
      .map((other) => other.packageName ?? other.id),
    usedByProject: dependents.some((other) =>
      isProjectModule(other, projectPath),
    ),
  };
}

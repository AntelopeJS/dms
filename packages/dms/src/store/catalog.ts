import { readFileSync } from "node:fs";
import path from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { getStoreConfig } from "../config";
import { npmPackageSchema } from "../validation";
import { createLookupCache, type Freshness } from "./cache";
import { packageDescription } from "./registry";
import type { DescribedCatalogEntry, StoreCatalogEntry } from "./types";

const BUNDLED_CATALOG_PATH = path.join(
  __dirname,
  "../../data/module-store/catalog.json",
);
/** The prefix of the i18n keys the dashboard names a catalog module with: `<prefix>.<id>.title`, `<prefix>.<id>.description`. */
export const CATALOG_I18N_PREFIX = "$modules.store.catalog";
const CATALOG_LIFETIMES = { found: 60 * 60 * 1000, failed: 5 * 60 * 1000 };
const CATALOG_FETCH_TIMEOUT_MS = 10_000;
const SUPPORTED_CATALOG_VERSION = 1;

const CatalogEntrySchema = z
  .object({
    id: z.string(),
    package: npmPackageSchema,
    icon: z.string(),
    category: z.string(),
  })
  .passthrough();

const CatalogDocumentSchema = z.object({
  version: z.unknown().optional(),
  modules: z.array(z.unknown()).nullish(),
});

type CatalogDocument = z.infer<typeof CatalogDocumentSchema>;

const remoteCatalogs =
  createLookupCache<StoreCatalogEntry[]>(CATALOG_LIFETIMES);
/** The last copy read of each remote catalog, by URL. */
const lastCopies = new Map<string, StoreCatalogEntry[]>();
let bundled: StoreCatalogEntry[] | undefined;

/**
 * The entries of a catalog document. A document of another version, or an
 * entry missing a field or naming something other than an npm package (a
 * path, a URL, a git source or a name with arguments in it), is dropped
 * rather than half-read: the store must never install a package the catalog
 * did not name in full.
 */
export function readCatalogDocument(
  catalog: CatalogDocument | null,
): StoreCatalogEntry[] {
  if (catalog?.version !== SUPPORTED_CATALOG_VERSION) {
    throw new Error(
      `Unsupported module catalog version: ${String(catalog?.version)}`,
    );
  }
  return (catalog.modules ?? []).flatMap((entry) => {
    const parsed = CatalogEntrySchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The official modules the package ships with, read once and the same on every call. */
export function bundledCatalog(): StoreCatalogEntry[] {
  bundled ??= readCatalogDocument(
    CatalogDocumentSchema.parse(
      JSON.parse(readFileSync(BUNDLED_CATALOG_PATH, "utf-8")),
    ),
  );
  return bundled;
}

async function fetchRemoteCatalog(url: string): Promise<StoreCatalogEntry[]> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const modules = readCatalogDocument(
    CatalogDocumentSchema.parse(await response.json()),
  );
  lastCopies.set(url, modules);
  return modules;
}

/**
 * The official modules the store offers: the remote catalog when one is
 * configured and readable, cached for an hour. While it cannot be read, its
 * last copy or the bundled one, and it is asked again after five minutes.
 */
export async function loadStoreCatalog(): Promise<StoreCatalogEntry[]> {
  const url = getStoreConfig().catalogUrl;
  if (!url) {
    return bundledCatalog();
  }
  const modules = await remoteCatalogs.get(url, () =>
    fetchRemoteCatalog(url).catch((error: unknown) => {
      Logging.Warn(
        `[DMS] Module catalog ${url} could not be read, using ${lastCopies.has(url) ? "its last copy" : "the bundled one"}: ${String(error)}`,
      );
      return undefined;
    }),
  );
  return modules ?? lastCopies.get(url) ?? bundledCatalog();
}

/** The catalog entry of `id`, or undefined when the catalog does not offer it. */
export async function findCatalogEntry(
  id: string,
): Promise<StoreCatalogEntry | undefined> {
  return (await loadStoreCatalog()).find((entry) => entry.id === id);
}

/**
 * `entries` with the npm `description` of each package, read in parallel and
 * cached. An entry whose package npm cannot describe is returned as it is.
 */
export async function describeCatalog(
  entries: readonly StoreCatalogEntry[],
  projectPath: string,
  freshness: Freshness = "cached",
  lookup: typeof packageDescription = packageDescription,
): Promise<DescribedCatalogEntry[]> {
  return Promise.all(
    entries.map(async (entry) => {
      const description = await lookup(entry.package, projectPath, freshness);
      return description === undefined ? entry : { ...entry, description };
    }),
  );
}

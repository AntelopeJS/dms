import { type FixtureBatchAnswer, withBatchRoutes } from "./fixture-batch";
import type {
  JsonObject,
  MockupCategory,
  MockupEntityState,
  MockupModule,
  MockupIssue,
  MockupWarning,
  MockupName,
  MockupPageState,
  MockupSettings,
  MockupState,
  MockupTenant,
} from "./model";
import type { TenantFixtures } from "./tenancy";

/** The last read of a spec: what was good, and what is wrong now. */
export interface Entry {
  revision: number;
  /** Why the spec does not read, for an entry made of the last good one. */
  unreadable?: string;
  /** The digest of the spec's text this entry was read from: the same text is the same entry, on the same day. */
  textHash: string;
  /** The start of the UTC day this entry was compiled on: a `$generate` fixture dates its rows back from it, so another day is another entry. */
  day: number;
  /** The state this entry makes, built once. */
  state?: MockupState;
  /**
   * The `modulesVersion` the entry was compiled at, set on every entry: the
   * real settings and the pages a spec extends, as well as what a catalog
   * module registers, are read from the runtime, so the entry is stale once
   * the version moves.
   */
  registryVersion?: number;
  firstPageDrawing?: string;
  title?: string;
  categories?: MockupCategory[];
  sidebar?: MockupState["sidebar"];
  modules?: MockupModule[];
  entities?: MockupEntityState[];
  tenants?: MockupTenant[];
  connection?: string;
  settings?: MockupSettings;
  pages: MockupPageState[];
  fixtures: Map<string, JsonObject>;
  tenantFixtures: TenantFixtures;
  issues: MockupIssue[];
  warnings: MockupWarning[];
  /** The named compositions its spec uses. */
  uses: readonly string[];
  /** The fixture batches answered so far, by tenant and page: each is built once for this read of the spec. */
  batches: Map<string, FixtureBatchAnswer>;
}

/** `entry` with the route of its fixture batch on each page that reads a fixture. */
export function withFixtureRoutes(name: MockupName, entry: Entry): Entry {
  return { ...entry, pages: withBatchRoutes({ name }, entry, entry.pages) };
}

/** The last good pages of `previous`, listing what is wrong now. */
export function lastGood(
  previous: Entry | undefined,
  revision: number,
  issues: MockupIssue[],
  textHash: string,
  day: number,
): Entry {
  return {
    revision,
    textHash,
    day,
    firstPageDrawing: previous?.firstPageDrawing,
    title: previous?.title,
    categories: previous?.categories,
    sidebar: previous?.sidebar,
    modules: previous?.modules,
    entities: previous?.entities,
    tenants: previous?.tenants,
    connection: previous?.connection,
    settings: previous?.settings,
    pages: previous?.pages ?? [],
    fixtures: previous?.fixtures ?? new Map<string, JsonObject>(),
    tenantFixtures: previous?.tenantFixtures ?? new Map(),
    issues,
    warnings: [],
    uses: previous?.uses ?? [],
    batches: new Map(),
  };
}

import { SPEC_FILE } from "./files";
import { type FixtureBatchAnswer, withBatchRoutes } from "./fixture-batch";
import type {
  JsonObject,
  MockupIssue,
  MockupWarning,
  MockupName,
  MockupPageState,
  MockupState,
  MockupStateParts,
} from "./model";
import { stateParts } from "./model";
import { digestOf, unreadableIssue } from "./source";
import type { TenantFixtures } from "./tenancy";
import { userText } from "./warning-text";

/** The last read of a spec: what was good, and what is wrong now. */
export interface Entry extends MockupStateParts {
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
   * The `modulesVersion` the entry was compiled at, set on every parsed entry
   * (absent on last-good fallback entries): the real settings and the pages a
   * spec extends, as well as what a catalog module registers, are read from
   * the runtime, so the entry is stale once the version moves.
   */
  registryVersion?: number;
  /** The digest of the project files the compile read: the named compositions and the list of design systems. Absent on an entry that compiled nothing. */
  projectDigest?: string;
  firstPageDrawing?: string;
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
    ...stateParts(previous ?? {}),
    pages: previous?.pages ?? [],
    fixtures: previous?.fixtures ?? new Map<string, JsonObject>(),
    tenantFixtures: previous?.tenantFixtures ?? new Map(),
    issues,
    warnings: [],
    uses: previous?.uses ?? [],
    batches: new Map(),
  };
}

/** The last good pages of `held`, listing why the spec does not read as the issue of the whole file, which the editor shows in place of a page. */
export function unreadableEntry(
  held: Entry | undefined,
  revision: number,
  reason: string,
  day: number,
): Entry {
  return {
    ...lastGood(
      held,
      revision,
      [unreadableIssue(reason)],
      digestOf(reason),
      day,
    ),
    unreadable: reason,
  };
}

/** The state `entry` makes, built once however many times it is asked for. */
export function stateOfEntry(name: MockupName, entry: Entry): MockupState {
  entry.state ??= {
    name,
    revision: entry.revision,
    pages: entry.pages,
    issues: entry.issues,
    ...stateParts(entry),
    warnings: entry.warnings,
  };
  if (entry.firstPageDrawing !== undefined) {
    entry.state.firstPageDrawing = entry.firstPageDrawing;
  }
  if (entry.unreadable !== undefined) {
    entry.state.specUnreadable = entry.unreadable;
  }
  return entry.state;
}

/** The `textHash` of an entry whose spec is gone, which is the digest of no text. */
export const NO_SPEC = "";

/** The issue of a mockup whose `spec.json` is gone. */
export const MISSING_SPEC: MockupIssue = {
  path: "",
  message: `${SPEC_FILE} is missing`,
  ...userText("The spec file is missing", "Write the spec"),
};

/** The last good pages of `previous`, whose spec is gone, listing {@link MISSING_SPEC}. */
export function missingEntry(previous: Entry | undefined, day: number): Entry {
  return lastGood(
    previous,
    previous?.revision ?? 0,
    [MISSING_SPEC],
    NO_SPEC,
    day,
  );
}

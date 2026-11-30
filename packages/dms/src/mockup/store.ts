import { type FSWatcher, watch } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { listAnnotations, type MockupAnnotation } from "./annotations";
import {
  BuilderReads,
  type BuiltPageSync,
  builtPageSync,
  type PageReader,
} from "./built-sync";
import { captureUpdatedAt } from "./capture";
import { compileSpec } from "./compile";
import {
  CreatedWatcher,
  type MockupCreated,
  type MockupCreatedListener,
} from "./created-watch";
import {
  answerOf,
  batchKeyOf,
  type FixtureBatch,
  type FixtureBatchAnswer,
  fixtureRefsOf,
} from "./fixture-batch";
import { parseSpec } from "./parse-spec";
import type { Clock } from "./generate";
import { keepingHistory, recordDiskText } from "./history";
import {
  ANNOTATIONS_FILE,
  MISSING_FILE,
  parseFsError,
  mockupDirectory,
  SPEC_FILE,
} from "./files";
import type {
  Json,
  JsonObject,
  MockupCategory,
  MockupEntityState,
  MockupModule,
  MockupIssue,
  MockupName,
  MockupPageState,
  MockupSource,
  MockupState,
  MockupTenant,
} from "./model";
import { fixtureForTenant, parseMockupName, stateParts } from "./model";
import type { PresenceSnapshot } from "./presence";
import type { TenantFixtures } from "./tenancy";
import { readSpecText, withSpecLock } from "./source";
import { readSummaryFields } from "./summary-fields";

/** How long a burst of writes to one file is waited out before it is read. */
const WATCH_DEBOUNCE_MS = 40;

/** What a subscriber to one mockup receives. */
export type MockupEvent =
  | { event: "state"; data: MockupState }
  | { event: "annotations"; data: { annotations: MockupAnnotation[] } }
  | { event: "presence"; data: PresenceSnapshot };

export type MockupListener = (event: MockupEvent) => void;

export type { MockupCreated, MockupCreatedListener };

type EventReader = (name: MockupName) => Promise<MockupEvent>;

/** What `GET /api/mockup` lists of every mockup, drafts and built ones alike. */
interface MockupSummaryBase {
  name: MockupName;
  title?: string;
  pages: number;
  /** The annotations still open. */
  openComments: number;
  source?: MockupSource;
  /** When `spec.json` last changed, ISO 8601. */
  updatedAt: string;
  /** When the image of the first page was last written, ISO 8601; absent when the mockup has none. */
  capturedAt?: string;
}

/** One mockup as `GET /api/mockup` lists it. */
export type MockupSummary = MockupSummaryBase &
  (
    | { status: "draft" }
    | {
        status: "built";
        builtAt: string;
        /**
         * Each page's dashboard path, titled by the path when it has no
         * title, the spec page linked to it, and whether it changed since.
         */
        builtPages: Array<{ path: string; title: string } & BuiltPageSync>;
      }
  );

/** The last read of a spec: what was good, and what is wrong now. */
interface Entry {
  revision: number;
  title?: string;
  categories?: MockupCategory[];
  sidebar?: MockupState["sidebar"];
  modules?: MockupModule[];
  entities?: MockupEntityState[];
  tenants?: MockupTenant[];
  connection?: string;
  pages: MockupPageState[];
  fixtures: Map<string, JsonObject>;
  tenantFixtures: TenantFixtures;
  issues: MockupIssue[];
  warnings: MockupIssue[];
  /** The fixture batches answered so far, by tenant and page: each is built once for this read of the spec. */
  batches: Map<string, FixtureBatchAnswer>;
}

/** A watched mockup: its subscribers, its directory's watcher, and its reads waiting out a burst. */
interface Watch {
  listeners: Set<MockupListener>;
  timers: Map<string, NodeJS.Timeout>;
  watcher?: FSWatcher;
}

const MISSING_SPEC: MockupIssue = {
  path: "",
  message: `${SPEC_FILE} is missing`,
};

/** The last good pages of `previous`, listing what is wrong now. */
function lastGood(
  previous: Entry | undefined,
  revision: number,
  issues: MockupIssue[],
): Entry {
  return {
    revision,
    title: previous?.title,
    categories: previous?.categories,
    sidebar: previous?.sidebar,
    modules: previous?.modules,
    entities: previous?.entities,
    tenants: previous?.tenants,
    connection: previous?.connection,
    pages: previous?.pages ?? [],
    fixtures: previous?.fixtures ?? new Map<string, JsonObject>(),
    tenantFixtures: previous?.tenantFixtures ?? new Map(),
    issues,
    warnings: [],
    batches: new Map(),
  };
}

/** The fixture `key` of page `pageId` in `entry`, or undefined when it holds none; as `tenant` sees it when one is given. */
function fixtureOf(
  entry: Entry,
  pageId: string,
  key: string,
  tenant?: string,
): Json | undefined {
  const fixtures = entry.fixtures.get(pageId);
  if (!fixtures || !Object.hasOwn(fixtures, key)) return undefined;
  const scoped = entry.tenantFixtures.get(pageId)?.has(key) === true;
  return fixtureForTenant(fixtures[key], scoped, tenant);
}

/**
 * The mockups of `mockupsDir`, compiled on read. A mockup someone subscribes
 * to is watched: a change of its spec or annotations reaches every
 * subscriber once the writes settle. While anyone subscribes, `mockupsDir`'s
 * own entries are watched too, so a mockup directory deleted and made again
 * is watched again; a sibling directory is never read.
 */
export class MockupStore {
  private readonly entries = new Map<MockupName, Entry>();
  private readonly watches = new Map<MockupName, Watch>();
  private watcher: FSWatcher | undefined;
  private readonly created: CreatedWatcher;

  /**
   * Without `livePages`, as when the builder is off, no built page reads as
   * changed. `clock` anchors the dates a `$generate` fixture makes up.
   */
  constructor(
    readonly mockupsDir: string,
    private readonly livePages?: PageReader,
    private readonly clock: Clock = Date.now,
  ) {
    this.created = new CreatedWatcher(mockupsDir, (name) =>
      this.readSpec(name),
    );
  }

  /**
   * Every mockup whose directory holds a spec, the one changed last first
   * and by name among those changed at the same time.
   */
  async list(): Promise<MockupSummary[]> {
    let names: string[];
    try {
      names = await readdir(this.mockupsDir);
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) return [];
      throw error;
    }
    const reads = this.livePages && new BuilderReads(this.livePages);
    const summaries = await Promise.all(
      names.map(async (raw) => {
        const name = parseMockupName(raw);
        return name ? this.summary(name, reads) : undefined;
      }),
    );
    return summaries
      .flatMap((summary) => summary ?? [])
      .sort(
        (left, right) =>
          right.updatedAt.localeCompare(left.updatedAt) ||
          left.name.localeCompare(right.name),
      );
  }

  /**
   * The summary of a mockup, read as much as it reads cleanly: a spec that is
   * not JSON, or a `source` or `built` that is invalid, lists with what is left.
   */
  private async summary(
    name: MockupName,
    reads: BuilderReads | undefined,
  ): Promise<MockupSummary | undefined> {
    const file = await this.specFile(name);
    if (!file) return undefined;
    const { title, pages, source, built } = readSummaryFields(file.text);
    const base: MockupSummaryBase = {
      name,
      pages: pages.length,
      openComments: await this.openComments(name),
      updatedAt: file.updatedAt,
    };
    const capturedAt = await captureUpdatedAt(this.mockupsDir, name);
    if (capturedAt) base.capturedAt = capturedAt.toISOString();
    if (title !== undefined) base.title = title;
    if (source !== undefined) base.source = source;
    if (!built) return { ...base, status: "draft" };
    return {
      ...base,
      status: "built",
      builtAt: built.at,
      builtPages: await Promise.all(
        built.pages.map(async (page) => ({
          path: page.path,
          title: page.title?.trim() || page.path,
          ...(await builtPageSync(page.path, pages, reads)),
        })),
      ),
    };
  }

  /** The annotations of `name` that are open; a file that cannot be read counts none. */
  private async openComments(name: MockupName): Promise<number> {
    try {
      const annotations = await listAnnotations(name, this.mockupsDir);
      return (
        annotations?.filter((annotation) => annotation.status === "open")
          .length ?? 0
      );
    } catch (error) {
      Logging.Warn(`[DMS] mockup "${name}": annotations cannot be read`, error);
      return 0;
    }
  }

  /** The text of a spec and when it changed, or undefined when the spec does not exist. */
  private async specFile(
    name: MockupName,
  ): Promise<{ text: string; updatedAt: string } | undefined> {
    const text = await this.readSpec(name);
    if (text === undefined) return undefined;
    try {
      const { mtime } = await stat(
        join(mockupDirectory(this.mockupsDir, name), SPEC_FILE),
      );
      return { text, updatedAt: mtime.toISOString() };
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) return undefined;
      throw error;
    }
  }

  /** The mockup now, or undefined when its spec does not exist. */
  async state(name: MockupName): Promise<MockupState | undefined> {
    const entry = await this.current(name);
    return entry && this.toState(name, entry);
  }

  /**
   * A fixture of one page, or undefined when there is none. Under `tenant`, a
   * fixture of a tenant-scoped entity answers that tenant's rows alone.
   */
  async fixture(
    name: MockupName,
    pageId: string,
    key: string,
    tenant?: string,
  ): Promise<Json | undefined> {
    const entry = await this.current(name);
    return entry && fixtureOf(entry, pageId, key, tenant);
  }

  /**
   * Every fixture the compiled tree of page `pageId` names, with the ETag of
   * its JSON text, or undefined when the mockup or the page does not exist.
   * Under `tenant`, a fixture of a tenant-scoped entity holds that tenant's
   * rows alone. Built once per page and tenant for each read of the spec.
   */
  async fixtureBatch(
    name: MockupName,
    pageId: string,
    tenant?: string,
  ): Promise<FixtureBatchAnswer | undefined> {
    const entry = await this.current(name);
    const page = entry?.pages.find((candidate) => candidate.id === pageId);
    if (!entry || !page) return undefined;
    const cacheKey = JSON.stringify([tenant, pageId]);
    const cached = entry.batches.get(cacheKey);
    if (cached) return cached;
    const batch: FixtureBatch = {};
    const trees = page.realTree ? [page.tree, page.realTree] : [page.tree];
    for (const ref of fixtureRefsOf(name, trees)) {
      const fixture = fixtureOf(entry, ref.pageId, ref.key, tenant);
      if (fixture === undefined) continue;
      batch[batchKeyOf(name, ref.pageId, ref.key, tenant)] = fixture;
    }
    const answer = answerOf(batch);
    entry.batches.set(cacheKey, answer);
    return answer;
  }

  /**
   * Sends `listener` the current state, then every change, until the
   * returned function is called. Undefined when the spec does not exist.
   */
  async subscribe(
    name: MockupName,
    listener: MockupListener,
  ): Promise<(() => void) | undefined> {
    const entry = await this.current(name);
    if (!entry) return undefined;
    const watched = this.watches.get(name) ?? this.startWatch(name);
    watched.listeners.add(listener);
    listener({ event: "state", data: this.toState(name, entry) });
    return () => {
      watched.listeners.delete(listener);
      if (!watched.listeners.size) this.stopWatch(name);
    };
  }

  /**
   * Sends `listener` each mockup whose spec did not exist before, until the
   * returned function is called: see {@link CreatedWatcher}.
   */
  subscribeCreated(listener: MockupCreatedListener): Promise<() => void> {
    return this.created.subscribe(listener);
  }

  /** Whether a watcher runs: true while anyone is subscribed. */
  isWatching(): boolean {
    return this.watcher !== undefined;
  }

  /** Stops every watcher and pending read. Subscribing again restarts one. */
  close(): void {
    for (const name of this.watches.keys()) this.stopWatch(name);
    this.created.close();
  }

  private async current(name: MockupName): Promise<Entry | undefined> {
    const cached = this.entries.get(name);
    if (cached && this.watches.has(name)) return cached;
    return this.load(name);
  }

  private async readSpec(name: MockupName): Promise<string | undefined> {
    try {
      return await readFile(
        join(mockupDirectory(this.mockupsDir, name), SPEC_FILE),
        "utf8",
      );
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) return undefined;
      throw error;
    }
  }

  /**
   * Records a valid spec that differs from the mockup's newest version as a
   * version by `disk`: a change made in an editor, or with git. It reads the
   * file in the write queue, so a write in flight is recorded as its own.
   */
  private observeDisk(name: MockupName): Promise<void> {
    return keepingHistory(name, () =>
      withSpecLock(this.mockupsDir, name, async () => {
        const text = await readSpecText(this.mockupsDir, name);
        if (text !== undefined) {
          await recordDiskText(this.mockupsDir, name, text);
        }
      }),
    );
  }

  /**
   * Reads and compiles the spec. Unreadable JSON or a broken envelope keeps
   * the last good pages and lists why.
   */
  private async load(name: MockupName): Promise<Entry | undefined> {
    const text = await this.readSpec(name);
    if (text === undefined) return undefined;
    await this.observeDisk(name);
    const previous = this.entries.get(name);
    const revision = (previous?.revision ?? 0) + 1;
    const read = parseSpec(text);
    const entry: Entry = read.ok
      ? {
          revision,
          ...compileSpec(name, read.spec, this.clock()),
          batches: new Map(),
        }
      : lastGood(previous, revision, read.issues);
    this.entries.set(name, entry);
    return entry;
  }

  private toState(name: MockupName, entry: Entry): MockupState {
    return {
      name,
      revision: entry.revision,
      pages: entry.pages,
      issues: entry.issues,
      ...stateParts(entry),
      warnings: entry.warnings,
    };
  }

  private async specEvent(name: MockupName): Promise<MockupEvent> {
    const entry = await this.load(name);
    if (entry) return { event: "state", data: this.toState(name, entry) };
    const previous = this.entries.get(name);
    const missing = lastGood(previous, previous?.revision ?? 0, [MISSING_SPEC]);
    return { event: "state", data: this.toState(name, missing) };
  }

  private async annotationsEvent(name: MockupName): Promise<MockupEvent> {
    const annotations = await listAnnotations(name, this.mockupsDir);
    return { event: "annotations", data: { annotations: annotations ?? [] } };
  }

  /**
   * What each watched file sends its subscribers once it changed. A spec
   * change moves where a note's block is, so it sends the annotations too.
   */
  private readonly fileEvents = new Map<string, readonly EventReader[]>([
    [
      SPEC_FILE,
      [(name) => this.specEvent(name), (name) => this.annotationsEvent(name)],
    ],
    [ANNOTATIONS_FILE, [(name) => this.annotationsEvent(name)]],
  ]);

  private startWatch(name: MockupName): Watch {
    this.watcher ??= this.watchDirectory(this.mockupsDir, (filename) =>
      this.directoryChanged(filename),
    );
    const watched: Watch = { listeners: new Set(), timers: new Map() };
    this.watches.set(name, watched);
    this.armMockup(name, watched);
    return watched;
  }

  /**
   * Watches one directory, its own entries only: a sibling mockup it cannot
   * read never stops another from being followed. Undefined when it cannot
   * be watched now; the mockups directory watch arms it again later.
   */
  private watchDirectory(
    directory: string,
    onChange: (filename: string | null) => void,
  ): FSWatcher | undefined {
    try {
      const watcher = watch(directory, (_event, filename) =>
        onChange(filename),
      );
      watcher.on("error", (error) => {
        Logging.Warn(`[DMS] ${directory} is no longer watched:`, error);
        watcher.close();
      });
      return watcher;
    } catch (error) {
      Logging.Warn(`[DMS] ${directory} cannot be watched:`, error);
      return undefined;
    }
  }

  /** Watches a mockup's own directory again: after it was deleted and made anew. */
  private armMockup(name: MockupName, watched: Watch): void {
    watched.watcher?.close();
    watched.watcher = this.watchDirectory(
      mockupDirectory(this.mockupsDir, name),
      (filename) => this.changed(name, filename),
    );
  }

  /** An entry of the mockups directory changed: a mockup directory came or went. */
  private directoryChanged(filename: string | null): void {
    const name = filename === null ? undefined : parseMockupName(filename);
    const names = name
      ? [name]
      : filename === null
        ? [...this.watches.keys()]
        : [];
    for (const changed of names) {
      const watched = this.watches.get(changed);
      if (!watched) continue;
      this.armMockup(changed, watched);
      this.changed(changed, null);
    }
  }

  private changed(name: MockupName, filename: string | null): void {
    const watched = this.watches.get(name);
    if (!watched) return;
    const files = filename === null ? [...this.fileEvents.keys()] : [filename];
    for (const file of files) {
      const reads = this.fileEvents.get(file);
      if (!reads) continue;
      clearTimeout(watched.timers.get(file));
      watched.timers.set(
        file,
        setTimeout(() => void this.flush(name, file, reads), WATCH_DEBOUNCE_MS),
      );
    }
  }

  private async flush(
    name: MockupName,
    file: string,
    reads: readonly EventReader[],
  ): Promise<void> {
    this.watches.get(name)?.timers.delete(file);
    for (const read of reads) {
      try {
        const event = await read(name);
        for (const listener of this.watches.get(name)?.listeners ?? []) {
          listener(event);
        }
      } catch (error) {
        Logging.Warn(
          `[DMS] mockup "${name}": ${file} could not be read`,
          error,
        );
      }
    }
  }

  private stopWatch(name: MockupName): void {
    const watched = this.watches.get(name);
    if (!watched) return;
    this.watches.delete(name);
    for (const timer of watched.timers.values()) clearTimeout(timer);
    watched.watcher?.close();
    if (this.watches.size) return;
    this.watcher?.close();
    this.watcher = undefined;
  }
}

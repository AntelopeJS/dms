import type { FSWatcher } from "node:fs";
import type { RegularFileRead } from "../utils";
import { Logging } from "@antelopejs/interface-core/logging";
import { modulesVersion, onModulesChanged } from "../store";
import { listAnnotations, type MockupAnnotation } from "./annotations";
import {
  BuilderReads,
  builtRelations,
  type PageReader,
} from "./built-relation";
import { firstPageDrawing } from "./capture-drawing";
import { compileSpecWithModules } from "./compile-modules";
import {
  CreatedWatcher,
  type MockupCreated,
  type MockupCreatedListener,
} from "./created-watch";
import { DefinitionsWatch } from "./definitions-watch";
import { DesignSystemsWatch } from "./design-systems-watch";
import { DirectoryWatch } from "./directory-watch";
import { detach } from "./detach";
import { batchOf, type FixtureBatchAnswer, fixtureOf } from "./fixture-batch";
import { parseSpec } from "./parse-spec";
import { type Clock, startOfDay } from "./generate";
import { keepingHistory } from "./history";
import { type MockupBuildRun, readBuildRun } from "./build-run";
import {
  ANNOTATIONS_FILE,
  BUILD_FILE,
  mockupDirectory,
  projectRootOf,
  SPEC_FILE,
} from "./files";
import type { Json, MockupIssue, MockupName, MockupState } from "./model";
import { parseMockupName } from "./model";
import {
  describeWithinBudget,
  type ModuleLoader,
  loadModuleContext,
} from "./module-context";
import type { PresenceSnapshot } from "./presence";
import {
  digestOf,
  projectCompile,
  projectDigestOf,
  readSpecFile,
  recordDiskText,
  withSpecLock,
} from "./source";
import {
  diffState,
  stateDigestOf,
  type MockupStateDigest,
  type MockupStatePatch,
} from "./state-patch";
import {
  type DesignFingerprint,
  listMockups,
  type MockupListing,
  type MockupSummary,
} from "./store-list";
import {
  type Entry,
  lastGood,
  missingEntry,
  stateOfEntry,
  unreadableEntry,
  withFixtureRoutes,
} from "./store-entry";
import { userText } from "./warning-text";
import { watchDirectory } from "./watch-directory";

/** How long a burst of writes to one file is waited out before it is read. */
const WATCH_DEBOUNCE_MS = 40;

/** What a subscriber to one mockup receives. */
export type MockupEvent =
  | { event: "state"; data: MockupState }
  | { event: "patch"; data: MockupStatePatch }
  | { event: "annotations"; data: { annotations: MockupAnnotation[] } }
  | { event: "build"; data: { run: MockupBuildRun | null } }
  | { event: "presence"; data: PresenceSnapshot };

export type MockupListener = (event: MockupEvent) => void;

export type { MockupCreated, MockupCreatedListener };

type EventReader = (name: MockupName) => Promise<MockupEvent>;

export type { MockupSummary };

/** Who listens to a mockup, and the state it was last sent: a change reaches it as the patch from there. */
interface Subscriber {
  listener: MockupListener;
  sent: MockupStateDigest;
}

/** A watched mockup: its subscribers, its directory's watcher, and its reads waiting out a burst. */
interface Watch {
  subscribers: Set<Subscriber>;
  timers: Map<string, NodeJS.Timeout>;
  watcher?: FSWatcher;
}

/** The issue of a mockup whose `spec.json` is gone. */
export const MISSING_SPEC: MockupIssue = {
  path: "",
  message: `${SPEC_FILE} is missing`,
  ...userText("The spec file is missing", "Write the spec"),
};

/**
 * The mockups of `mockupsDir`, compiled on read. A mockup someone subscribes
 * to is watched: a change of its spec or annotations reaches every
 * subscriber once the writes settle. While anyone subscribes, `mockupsDir`'s
 * own entries are watched too, so a mockup directory deleted and made again
 * is watched again; a sibling directory is never read.
 */
export class MockupStore {
  private readonly entries = new Map<MockupName, Entry>();
  /** The highest revision each mockup's loads were given: a load takes the next one when it starts. */
  private readonly issued = new Map<MockupName, number>();
  private readonly watches = new Map<MockupName, Watch>();
  private directory: DirectoryWatch | undefined;
  private readonly created: CreatedWatcher;
  private readonly definitions: DefinitionsWatch;
  private readonly designSystems: DesignSystemsWatch;
  private stopModules: (() => void) | undefined;

  /**
   * Without `livePages`, as when the builder is off, every page related to a
   * built page reads as `builder_off`. `clock` anchors the dates a
   * `$generate` fixture makes up.
   */
  constructor(
    readonly mockupsDir: string,
    private readonly livePages?: PageReader,
    private readonly clock: Clock = Date.now,
    private readonly loadModules: ModuleLoader = (modules, targets) =>
      loadModuleContext(modules, {
        describe: describeWithinBudget,
        targets,
        withSettings: true,
        withModulePages: true,
      }),
  ) {
    this.definitions = new DefinitionsWatch(projectRootOf(mockupsDir), (name) =>
      detach(this.rereadUsers(name)),
    );
    this.designSystems = new DesignSystemsWatch(projectRootOf(mockupsDir), () =>
      this.designSystemsChanged(),
    );
    this.created = new CreatedWatcher(mockupsDir, async (name) => {
      const read = await this.readSpec(name);
      return read.kind === "text" ? read.text : undefined;
    });
  }

  /**
   * Every mockup whose directory holds a spec, the one changed last first
   * and by name among those changed at the same time, each image judged
   * against `fingerprint` and `dmsVersion`.
   */
  list(
    fingerprint: DesignFingerprint,
    dmsVersion: string,
  ): Promise<MockupSummary[]> {
    return listMockups({ ...this.listing(), fingerprint, dmsVersion });
  }

  /** Whether the mockups are read against the built pages, as they are while the builder is on. */
  get readsBuild(): boolean {
    return this.livePages !== undefined;
  }

  /** What the mockups read of the built pages; undefined while the builder is off. */
  get buildReader(): PageReader | undefined {
    return this.livePages;
  }

  private listing(): MockupListing {
    return {
      mockupsDir: this.mockupsDir,
      livePages: this.livePages,
      readSpec: (name) => this.readSpec(name),
    };
  }

  /** The mockup now, or undefined when its spec does not exist. */
  async state(name: MockupName): Promise<MockupState | undefined> {
    const entry = await this.current(name);
    return entry && stateOfEntry(name, entry);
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
    return entry && page && batchOf({ name }, entry, page, tenant);
  }

  /**
   * Sends `listener` the current state, then each change as the patch from
   * the state it was sent last, until the returned function is called.
   * Undefined when the spec does not exist.
   */
  async subscribe(
    name: MockupName,
    listener: MockupListener,
  ): Promise<(() => void) | undefined> {
    const entry = await this.current(name);
    if (!entry) return undefined;
    const watched = this.watches.get(name) ?? this.startWatch(name, entry);
    const state = stateOfEntry(name, entry);
    const subscriber: Subscriber = { listener, sent: stateDigestOf(state) };
    watched.subscribers.add(subscriber);
    listener({ event: "state", data: state });
    return () => {
      watched.subscribers.delete(subscriber);
      if (!watched.subscribers.size) this.stopWatch(name);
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
    return this.directory !== undefined;
  }

  /** Stops every watcher and pending read. Subscribing again restarts one. */
  close(): void {
    for (const name of this.watches.keys()) this.stopWatch(name);
    this.created.close();
  }

  /**
   * The entry of the spec as it is now: the one read last while the spec's
   * text and the project files it was compiled against are the same and the
   * clock reads the day it was compiled on, so a request compiles a spec once
   * and not once more each time, watched or not, and a server that runs for
   * days dates its `$generate` rows back from today.
   */
  private async current(name: MockupName): Promise<Entry | undefined> {
    const today = startOfDay(this.clock());
    const cached = this.entries.get(name);
    const kept =
      cached?.day === today && !this.isStale(cached) ? cached : undefined;
    if (kept && this.watches.has(name)) return kept;
    const read = await this.readSpec(name);
    if (read.kind === "missing") return undefined;
    if (read.kind === "refused") return this.unreadable(name, read.reason);
    return kept && (await this.isUnchanged(kept, read.text))
      ? kept
      : this.load(name, read.text);
  }

  /** Whether `entry` was read from `text` and from the project files as they are now. */
  private async isUnchanged(entry: Entry, text: string): Promise<boolean> {
    if (entry.textHash !== digestOf(text)) return false;
    return (
      entry.projectDigest === undefined ||
      entry.projectDigest ===
        projectDigestOf(await projectCompile(this.mockupsDir))
    );
  }

  private readSpec(name: MockupName): Promise<RegularFileRead> {
    return readSpecFile(this.mockupsDir, name);
  }

  /**
   * The entry of a spec that does not read: the last good pages, and why as
   * the issue of the whole file, which the editor shows in place of a page.
   */
  private unreadable(name: MockupName, reason: string): Entry {
    const held = this.entries.get(name);
    if (held?.textHash === digestOf(reason)) return held;
    return this.keep(
      name,
      unreadableEntry(
        held,
        this.nextRevision(name),
        reason,
        startOfDay(this.clock()),
      ),
    );
  }

  /**
   * Records a valid spec that differs from the mockup's newest version as a
   * version by `disk`: a change made in an editor, or with git. It reads the
   * file in the write queue, so a write in flight is recorded as its own.
   */
  private observeDisk(name: MockupName): Promise<void> {
    return keepingHistory(name, () =>
      withSpecLock(this.mockupsDir, name, async () => {
        const read = await readSpecFile(this.mockupsDir, name);
        if (read.kind === "text") {
          await recordDiskText(this.mockupsDir, name, read.text);
        }
      }),
    );
  }

  /**
   * Reads and compiles the spec. Unreadable JSON or a broken envelope keeps
   * the last good pages and lists why.
   */
  private async load(
    name: MockupName,
    text: string,
  ): Promise<Entry | undefined> {
    const revision = this.nextRevision(name);
    await this.observeDisk(name);
    if (this.watches.size) {
      this.definitions.arm();
      this.designSystems.arm();
    }
    const previous = this.entries.get(name);
    const textHash = digestOf(text);
    const read = parseSpec(text);
    const now = this.clock();
    const day = startOfDay(now);
    const version = modulesVersion();
    if (!read.ok) {
      return this.keep(
        name,
        lastGood(previous, revision, read.issues, textHash, day),
      );
    }
    const project = await projectCompile(this.mockupsDir);
    const projectDigest = projectDigestOf(project);
    const compiled = await compileSpecWithModules(
      name,
      read.spec,
      now,
      this.loadModules,
      project,
    );
    const relations = await builtRelations(
      name,
      read.spec,
      this.livePages && new BuilderReads(this.livePages, this.mockupsDir),
    );
    return this.keep(
      name,
      withFixtureRoutes(name, {
        revision,
        textHash,
        day,
        registryVersion: version,
        projectDigest,
        firstPageDrawing: firstPageDrawing(text)?.drawing,
        ...compiled,
        pages: compiled.pages.map((page) => {
          const built = relations.get(page.id);
          return built ? { ...page, built } : page;
        }),
        batches: new Map(),
      }),
    );
  }

  /** The revision for a load that starts now: above every revision the mockup was read at, so loads that overlap never share one. */
  private nextRevision(name: MockupName): number {
    const revision =
      Math.max(
        this.issued.get(name) ?? 0,
        this.entries.get(name)?.revision ?? 0,
      ) + 1;
    this.issued.set(name, revision);
    return revision;
  }

  /**
   * Keeps `entry` as the mockup's read, unless a load that started after it
   * already kept its own: a read that compiles slowly, as one that waits for
   * npm does, then ends last and must not put its older spec back. Answers
   * the entry the store holds.
   */
  private keep(name: MockupName, entry: Entry): Entry {
    const held = this.entries.get(name);
    if (held && held.revision > entry.revision) return held;
    this.entries.set(name, entry);
    return entry;
  }

  /** Whether `entry` read modules as they were before a change. */
  private isStale(entry: Entry): boolean {
    return (
      entry.registryVersion !== undefined &&
      entry.registryVersion !== modulesVersion()
    );
  }

  /** `design-systems/` changed: watched mockups read again. */
  private designSystemsChanged(): void {
    for (const name of this.watches.keys()) this.changed(name, SPEC_FILE);
  }

  /** What modules register or run changed: a watched mockup that lists a catalog module reads its spec again. */
  private modulesChanged(): void {
    for (const name of this.watches.keys()) {
      if (this.entries.get(name)?.registryVersion !== undefined) {
        this.changed(name, SPEC_FILE);
      }
    }
  }

  private async specEvent(name: MockupName): Promise<MockupEvent> {
    const read = await this.readSpec(name);
    const entry =
      read.kind === "text"
        ? await this.load(name, read.text)
        : read.kind === "refused"
          ? this.unreadable(name, read.reason)
          : undefined;
    if (entry) return { event: "state", data: stateOfEntry(name, entry) };
    const missing = missingEntry(
      this.entries.get(name),
      MISSING_SPEC,
      startOfDay(this.clock()),
    );
    return {
      event: "state",
      data: { ...stateOfEntry(name, missing), specMissing: true },
    };
  }

  /**
   * Sends each subscriber of `name` what `event` says. A new state reaches a
   * subscriber as the patch from the state it was sent last.
   */
  private deliver(name: MockupName, event: MockupEvent): void {
    const subscribers = this.watches.get(name)?.subscribers ?? [];
    if (event.event !== "state") {
      for (const { listener } of subscribers) listener(event);
      return;
    }
    const next = stateDigestOf(event.data);
    for (const subscriber of subscribers) {
      const data = diffState(subscriber.sent, next);
      subscriber.sent = next;
      subscriber.listener({ event: "patch", data });
    }
  }

  private async annotationsEvent(name: MockupName): Promise<MockupEvent> {
    const annotations = await listAnnotations(name, this.mockupsDir);
    return { event: "annotations", data: { annotations: annotations ?? [] } };
  }

  /** The `build` event of `name`: its run, `null` when there is none. */
  async buildEvent(name: MockupName): Promise<MockupEvent> {
    const run = await readBuildRun(this.mockupsDir, name);
    return { event: "build", data: { run: run ?? null } };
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
    [BUILD_FILE, [(name) => this.buildEvent(name)]],
  ]);

  /** Watches `name`, which was last read as `entry`, and reads it again when it changed since. */
  private startWatch(name: MockupName, entry: Entry): Watch {
    this.directory ??= new DirectoryWatch(this.mockupsDir, (filename) =>
      this.directoryChanged(filename),
    );
    this.directory.arm();
    const watched: Watch = { subscribers: new Set(), timers: new Map() };
    this.stopModules ??= onModulesChanged(() => this.modulesChanged());
    this.watches.set(name, watched);
    this.armMockup(name, watched);
    this.definitions.arm();
    this.designSystems.arm();
    detach(this.catchUp(name, entry));
    return watched;
  }

  /** Reads `name` again when a save landed after the read of `entry` and before its watch: no event tells of it. */
  private async catchUp(name: MockupName, entry: Entry): Promise<void> {
    const isUnchanged = async () => {
      const read = await this.readSpec(name);
      if (read.kind === "missing") return false;
      return read.kind === "refused"
        ? entry.textHash === digestOf(read.reason)
        : this.isUnchanged(entry, read.text);
    };
    if (!(await isUnchanged().catch(() => false))) {
      this.changed(name, SPEC_FILE);
    }
  }

  /** Watches a mockup's own directory again: after it was deleted and made anew. */
  private armMockup(name: MockupName, watched: Watch): void {
    watched.watcher?.close();
    watched.watcher = watchDirectory(
      mockupDirectory(this.mockupsDir, name),
      (filename) => this.changed(name, filename),
    );
  }

  /**
   * Reads again every watched mockup that uses the named composition
   * `name`, or that uses any when `name` is undefined.
   */
  private async rereadUsers(name: string | undefined): Promise<void> {
    const reads = this.fileEvents.get(SPEC_FILE) ?? [];
    for (const [mockup] of this.watches) {
      const uses = this.entries.get(mockup)?.uses ?? [];
      if (name === undefined ? uses.length > 0 : uses.includes(name)) {
        await this.flush(mockup, SPEC_FILE, reads);
      }
    }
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
        setTimeout(
          () => detach(this.flush(name, file, reads)),
          WATCH_DEBOUNCE_MS,
        ),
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
        this.deliver(name, await read(name));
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
    this.stopModules?.();
    this.stopModules = undefined;
    this.directory?.close();
    this.directory = undefined;
    this.definitions.close();
    this.designSystems.close();
  }
}

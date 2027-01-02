import {
  Context,
  Controller,
  Delete,
  Get,
  type HTTPResult,
  Parameter,
  Post,
  RawBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import { z } from "zod";
import {
  countAnnotationsByVersion,
  listVersionAnnotations,
  type MockupAnnotation,
} from "./annotations";
import { compileSpecWithModules, loadForViewer } from "./compile-modules";
import { definitionsOfVersion } from "./composition-history";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  designUseReader,
  type MockupDesignState,
  restoreDesignVersion,
} from "./design-history";
import {
  designSystemNameSchema,
  listDesignSystems,
} from "../implementations/dms-builder/engine/design-systems";
import { registerCompositionRoutes } from "./composition-routes";
import type { CompositionDefinitions } from "../utils/named-compositions";
import {
  type BatchSource,
  batchOf,
  batchPageOf,
  withBatchRoutes,
} from "./fixture-batch";
import { batchResponse } from "./fixture-routes";
import { MOCKUP_API } from "./fixtures";
import { parseSpec } from "./parse-spec";
import { BACKEND_PHRASES } from "./summary-phrases";
import type { DesignUse, MockupVersion, MockupVersionSummary } from "./history";
import { type MockupVersionSending, readSentImage } from "./history-sent";
import {
  deleteVersion,
  listVersions,
  readVersion,
  versionStamp,
} from "./history-store";
import type {
  Json,
  JsonObject,
  MockupIssue,
  MockupName,
  MockupNode,
  MockupPageState,
  MockupState,
} from "./model";
import {
  fixtureKeySchema,
  jsonObjectSchema,
  pageIdSchema,
  stateParts,
} from "./model";
import { modulesVersion } from "../store";
import { MockupOwnerController } from "./owner-controller";
import { projectRootOf } from "./files";
import { checkParam, nameOf, notFound, seqOf } from "./refusals";
import { userText } from "./warning-text";
import { viewOf } from "./anchor";
import type { PresenceBoard } from "./presence-board";
import {
  checkSpec,
  projectDefinitions,
  readSpecSource,
  readSpecFile,
  type SpecWriteResult,
  withSpecLock,
} from "./source";

/** A version as the list answers it: with how many notes were pinned on it, resolved ones included. */
export interface MockupVersionListEntry extends Omit<
  MockupVersionSummary,
  "design"
> {
  comments: number;
  /** The design version it was made with, and whether that is still the newest of its system. */
  design?: MockupDesignState;
  /** Each time it was sent to a customer, oldest first, with the image of each page sent, which `GET /api/mockup/:name/history/images/:digest` answers. */
  sent?: MockupVersionSending[];
}

/** What `GET /api/mockup/:name/history` answers. */
export interface MockupVersionList {
  versions: MockupVersionListEntry[];
}

/** What `DELETE /api/mockup/:name/history/:seq` answers: it is gone, or it is the current version, which stays. */
export type MockupVersionDeletion =
  | { ok: true }
  | { ok: false; reason: "current" };

/** What `GET /api/mockup/:name/history/:seq` answers: the version, and how it draws. */
export interface MockupVersionAnswer extends Omit<
  MockupVersionSummary,
  "design" | "parent"
> {
  /** The design version it was made with, and whether that is still the newest of its system. */
  design?: MockupDesignState;
  spec: JsonObject;
  /**
   * The spec compiled as the viewer draws it. Its fixture URLs read this
   * version's fixtures, not the ones the mockup has now.
   */
  state: MockupState;
  /**
   * The notes pinned on this version, resolved ones included, each placed
   * where its block or page is in this version's spec.
   */
  annotations: MockupAnnotation[];
}

/**
 * The pages of a compiled spec with every fixture URL read from the version
 * `seq` instead of from the mockup as it is now. The URLs sit in the options
 * of the nodes of `tree`, the only place the prefix appears.
 */
function readingVersion(
  pages: MockupPageState[],
  name: MockupName,
  seq: number,
): MockupPageState[] {
  const live = `${MOCKUP_API}/${name}/pages/`;
  const own = `${MOCKUP_API}/${name}/history/${seq}/pages/`;
  const value = (entry: Json): Json => {
    if (Array.isArray(entry)) return entry.map(value);
    const object = jsonObjectSchema.safeParse(entry);
    if (object.success) return fields(object.data);
    const text = z.string().safeParse(entry);
    return text.success ? text.data.replaceAll(live, own) : entry;
  };
  const fields = (object: JsonObject): JsonObject =>
    Object.fromEntries(
      Object.entries(object).map(([key, entry]) => [key, value(entry)]),
    );
  const node = (entry: MockupNode): MockupNode => ({
    ...entry,
    ...(entry.options && { options: fields(entry.options) }),
    ...(entry.children && { children: entry.children.map(node) }),
  });
  return pages.map((page) => ({
    ...page,
    tree: page.tree.map(node),
  }));
}

/** How many compiled versions the routes keep, the least recently read dropped first. */
const COMPILED_VERSIONS = 8;

/** A version, compiled once for its answer and for every fixture its blocks read. */
interface CompiledVersion extends BatchSource {
  version: MockupVersion;
  /** The mockup the version was recorded for, as the viewer draws it. */
  state: MockupState;
}

/** A compiled version, and the stamp of the file it was compiled from. */
interface CachedVersion {
  stamp: string;
  compiled: Promise<CompiledVersion | undefined>;
}

async function compileVersion(
  name: MockupName,
  version: MockupVersion,
  definitions: CompositionDefinitions,
): Promise<CompiledVersion> {
  const read = parseSpec(JSON.stringify(version.spec));
  if (!read.ok) {
    return {
      version,
      state: {
        name,
        revision: 0,
        pages: [],
        issues: read.issues,
        warnings: [],
      },
      fixtures: new Map(),
      tenantFixtures: new Map(),
      batches: new Map(),
    };
  }
  const compiled = await compileSpecWithModules(name, read.spec, {
    load: loadForViewer,
    definitions: definitionsOfVersion(version, definitions),
  });
  const source: BatchSource = {
    fixtures: compiled.fixtures,
    tenantFixtures: compiled.tenantFixtures,
    batches: new Map(),
  };
  const pages = readingVersion(compiled.pages, name, version.seq);
  const state: MockupState = {
    name,
    revision: 0,
    pages: withBatchRoutes({ name, seq: version.seq }, source, pages),
    issues: compiled.issues,
    ...stateParts(compiled),
    warnings: compiled.warnings,
  };
  return { version, state, ...source };
}

/**
 * Reads a version of a mockup compiled, compiling it once while its file
 * and what modules register stay the same: a stored version does not change,
 * but a write folded into the newest one replaces its file, a deleted mockup
 * takes its files along, and a reloaded module changes the project pages,
 * settings and components the version is drawn with. It keeps the
 * {@link COMPILED_VERSIONS} versions read last.
 */
function compiledVersions(mockupsDir: string) {
  const cache = new Map<string, CachedVersion>();

  async function readCompiled(
    name: MockupName,
    seq: number,
  ): Promise<CompiledVersion | undefined> {
    const version = await readVersion(mockupsDir, name, seq);
    return (
      version &&
      compileVersion(name, version, await projectDefinitions(mockupsDir))
    );
  }

  async function compiledOf(
    rawName: string,
    rawSeq: string,
  ): Promise<CompiledVersion> {
    const name = nameOf(rawName);
    const seq = seqOf(rawSeq);
    const key = `${name}/${seq}`;
    const file = await versionStamp(mockupsDir, name, seq);
    const cached = cache.get(key);
    cache.delete(key);
    if (file === undefined) throw notFound("version");
    const stamp = `${file}|${modulesVersion()}`;
    const entry =
      cached?.stamp === stamp
        ? cached
        : { stamp, compiled: readCompiled(name, seq) };
    cache.set(key, entry);
    for (const old of [...cache.keys()].slice(0, -COMPILED_VERSIONS)) {
      cache.delete(old);
    }
    const compiled = await entry.compiled.catch((error: unknown) => {
      if (cache.get(key) === entry) cache.delete(key);
      throw error;
    });
    if (!compiled) throw notFound("version");
    return compiled;
  }
  return compiledOf;
}

const restoreInput = z.object({ design: z.boolean().optional() });

/** Whether a restore's body asks for the design system to come back too: only `{ "design": true }` does. */
function restoresDesign(body: Buffer): boolean {
  try {
    const parsed = restoreInput.safeParse(JSON.parse(body.toString("utf8")));
    return parsed.success && parsed.data.design === true;
  } catch {
    return false;
  }
}

/** The refusal of a restore whose design system cannot be taken back: nothing is written. */
function designRefusal(
  use: DesignUse,
  reason: "gone" | "version" | "compile",
): MockupIssue {
  const message = {
    gone: `The design system "${use.system}" no longer exists, so its version ${use.seq} cannot be restored`,
    version: `Version ${use.seq} of the design system "${use.system}" is no longer kept, so it cannot be restored`,
    compile: `Version ${use.seq} of the design system "${use.system}" no longer compiles, so it cannot be restored`,
  }[reason];
  return {
    path: "design",
    message,
    ...userText(
      "The design system cannot be restored",
      "Restore the pages alone, or fix the design",
    ),
  };
}

/**
 * Takes the design system version `use` back as a new version of its system,
 * unless its files are the system's as they are: a refusal, or undefined
 * when the restore may go on.
 */
async function restoredDesign(
  projectRoot: string,
  use: DesignUse,
): Promise<MockupIssue | undefined> {
  const system = designSystemNameSchema.safeParse(use.system);
  if (
    !system.success ||
    !listDesignSystems(projectRoot).some(({ name }) => name === system.data)
  ) {
    return designRefusal(use, "gone");
  }
  const restored = await restoreDesignVersion(
    projectRoot,
    system.data,
    use.seq,
  );
  if (restored.ok) return undefined;
  return designRefusal(
    use,
    restored.error.code === "not_found" ? "version" : "compile",
  );
}

/**
 * Writes `version` as the spec of `name`, refused like a write naming no
 * viewer while another viewer holds a block it changes. With `withDesign`,
 * the design system version the version recorded comes back first, as a new
 * version of its system. A refusal, of the design or of the spec, writes
 * neither.
 */
function restoreVersion(
  mockupsDir: string,
  presence: PresenceBoard,
  name: MockupName,
  version: { seq: number; spec: JsonObject; design?: DesignUse },
  withDesign: boolean,
): Promise<SpecWriteResult> {
  return withSpecLock(mockupsDir, name, async (write) => {
    const current = await readSpecSource(mockupsDir, name);
    if (!current) throw notFound("mockup");
    const errors = current.spec
      ? presence.refusals(name, undefined, current.spec, version.spec)
      : [];
    if (errors.length) return { ok: false, errors, warnings: [] };
    if (withDesign && version.design) {
      const checked = await checkSpec(mockupsDir, name, version.spec);
      if (!checked.ok) return checked;
      const refused = await restoredDesign(
        projectRootOf(mockupsDir),
        version.design,
      );
      if (refused) return { ok: false, errors: [refused], warnings: [] };
    }
    const written = await write(version.spec, {
      by: "you",
      ...BACKEND_PHRASES.restored(version.seq),
      sealed: true,
      parent: version.seq,
    });
    if (written.ok) presence.settle(name, viewOf(version.spec));
    return written;
  });
}

/** Deletes version `seq` of `name`: a 404 for none, a refusal for the current one. */
async function removeVersion(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<MockupVersionDeletion> {
  const outcome = await withSpecLock(mockupsDir, name, () =>
    deleteVersion(mockupsDir, name, seq),
  );
  if (outcome === "missing") throw notFound("version");
  return outcome === "deleted" ? { ok: true } : { ok: false, reason: outcome };
}

/** What `read` reads of the notes of `name`, or `none` when its annotations file does not read: the versions are shown all the same. */
async function notesOr<Notes>(
  name: MockupName,
  read: Promise<Notes>,
  none: Notes,
): Promise<Notes> {
  try {
    return await read;
  } catch (error) {
    Logging.Warn(`[DMS] mockup "${name}": annotations cannot be read`, error);
    return none;
  }
}

/** The notes pinned on version `seq`, each placed in `spec`, the spec of that version. */
async function notesOf(
  mockupsDir: string,
  name: MockupName,
  seq: number,
  spec: JsonObject,
): Promise<MockupAnnotation[]> {
  const read = listVersionAnnotations(name, seq, spec, mockupsDir);
  return (await notesOr(name, read, [])) ?? [];
}

/** The versions of `name` as the list answers them: each with its notes and its design version. */
async function listedVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupVersionListEntry[]> {
  const counts = await notesOr(
    name,
    countAnnotationsByVersion(name, mockupsDir),
    new Map(),
  );
  const designOf = designUseReader(projectRootOf(mockupsDir));
  return Promise.all(
    (await listVersions(mockupsDir, name)).map(
      async ({ design, ...entry }) => ({
        ...entry,
        comments: counts.get(entry.seq) ?? 0,
        ...(design && { design: await designOf(design) }),
      }),
    ),
  );
}

/**
 * The routes of a mockup's version history: the versions listed without their
 * specs, one version with the spec and how it draws, the fixtures that
 * version's blocks read, a restore and a deletion; and those of the
 * histories of the named compositions the mockups use. Development only, and
 * platform owners only, like the rest of the mockup API.
 */
export function registerHistoryRoutes(
  mockupsDir: string,
  presence: PresenceBoard,
) {
  registerCompositionRoutes(mockupsDir);
  const compiledOf = compiledVersions(mockupsDir);

  class MockupHistoryController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get(":name/history")
    async versions(
      @Parameter("name") rawName: string,
    ): Promise<MockupVersionList> {
      await this.assertOwner();
      const name = nameOf(rawName);
      if ((await readSpecFile(mockupsDir, name)).kind === "missing") {
        throw notFound("mockup");
      }
      return { versions: await listedVersions(mockupsDir, name) };
    }

    /** The image of a page a version was sent with, its PNG or the thumbnail of its picture, named by the digest of its bytes, which never changes. */
    @Get(":name/history/images/:digest")
    async sentImage(
      @Parameter("name") rawName: string,
      @Parameter("digest") digest: string,
    ): Promise<void> {
      await this.assertOwner();
      const image = await readSentImage(mockupsDir, nameOf(rawName), digest);
      if (image === undefined) throw notFound("capture");
      const { response } = this.requestContext;
      response.addHeader("Content-Length", String(image.bytes.length));
      response.addHeader(
        "Cache-Control",
        "private, max-age=31536000, immutable",
      );
      response.getWriteStream(image.type).end(image.bytes);
    }

    @Get(":name/history/:seq")
    async version(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<MockupVersionAnswer> {
      await this.assertOwner();
      const { version, state } = await compiledOf(rawName, rawSeq);
      const { seq, at, by, summary, phrases, pages, spec, design } = version;
      return {
        seq,
        at,
        by,
        summary,
        ...(phrases && { phrases }),
        ...(pages && { pages }),
        ...(design && {
          design: await designUseReader(projectRootOf(mockupsDir))(design),
        }),
        spec,
        state,
        annotations: await notesOf(mockupsDir, state.name, seq, spec),
      };
    }

    @Post(":name/history/:seq/restore")
    async restore(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
      @RawBody() body: Buffer,
    ): Promise<SpecWriteResult> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const version = await readVersion(mockupsDir, name, seqOf(rawSeq));
      if (!version) throw notFound("version");
      return restoreVersion(
        mockupsDir,
        presence,
        name,
        version,
        restoresDesign(body),
      );
    }

    @Delete(":name/history/:seq")
    async remove(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<MockupVersionDeletion> {
      await this.assertOwner();
      return removeVersion(mockupsDir, nameOf(rawName), seqOf(rawSeq));
    }

    @Get(":name/history/:seq/pages/:page/fixtures/:key")
    async fixture(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
    ): Promise<Json> {
      await this.assertOwner();
      const compiled = await compiledOf(rawName, rawSeq);
      const page = checkParam(pageIdSchema, rawPage, "page");
      const key = checkParam(fixtureKeySchema, rawKey, "fixture");
      const fixtures = compiled.fixtures.get(page);
      if (!fixtures || !Object.hasOwn(fixtures, key)) throw notFound("fixture");
      return fixtures[key];
    }

    /** Every fixture the page of that version reads, as the batch of a page of the mockup as it is now. */
    @Get(":name/history/:seq/pages/:page/fixtures")
    async batch(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
      @Parameter("page") rawPage: string,
      @Context() context: RequestContext,
    ): Promise<HTTPResult> {
      await this.assertOwner();
      const compiled = await compiledOf(rawName, rawSeq);
      const page = batchPageOf(compiled.state.pages, rawPage);
      if (!page) throw notFound("page");
      const route = { name: compiled.state.name, seq: compiled.version.seq };
      return batchResponse(context, batchOf(route, compiled, page));
    }
  }
  return MockupHistoryController;
}

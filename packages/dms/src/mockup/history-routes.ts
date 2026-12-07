import {
  Context,
  Controller,
  Delete,
  Get,
  type HTTPResult,
  Parameter,
  Post,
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
import { registerCompositionRoutes } from "./composition-routes";
import type { CompositionDefinitions } from "../utils/named-compositions";
import { type BatchSource, batchOf, withBatchRoutes } from "./fixture-batch";
import { batchResponse } from "./fixture-routes";
import { MOCKUP_API } from "./fixtures";
import { parseSpec } from "./parse-spec";
import {
  deleteVersion,
  listVersions,
  type MockupVersion,
  type MockupVersionSummary,
  readVersion,
  versionStamp,
} from "./history";
import type {
  Json,
  JsonObject,
  MockupName,
  MockupNode,
  MockupPageState,
  MockupState,
} from "./model";
import {
  fixtureKeySchema,
  jsonObjectSchema,
  pageIdSchema,
  parseMockupName,
  stateParts,
} from "./model";
import { MockupOwnerController } from "./owner-controller";
import { type MockupSubject, notFound } from "./refusals";
import { viewOf } from "./anchor";
import type { PresenceBoard } from "./presence-board";
import {
  projectDefinitions,
  readSpecSource,
  readSpecText,
  type SpecWriteResult,
  withSpecLock,
} from "./source";

const SEQ_PATTERN = /^[1-9]\d{0,8}$/;

/** A version as the list answers it: with how many notes were pinned on it, resolved ones included. */
export interface MockupVersionListEntry extends MockupVersionSummary {
  comments: number;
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
export interface MockupVersionAnswer extends MockupVersionSummary {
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

function nameOf(raw: string): MockupName {
  const name = parseMockupName(raw);
  if (!name) throw notFound("mockup");
  return name;
}

function seqOf(raw: string): number {
  if (!SEQ_PATTERN.test(raw)) throw notFound("version");
  return Number(raw);
}

function checkParam(
  schema: z.ZodType<string>,
  raw: string,
  what: MockupSubject,
): string {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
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
  /** Each page's fixtures, keyed by page id. */
  fixtures: Map<string, JsonObject>;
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
  const compiled = await compileSpecWithModules(
    name,
    read.spec,
    undefined,
    loadForViewer,
    definitionsOfVersion(version, definitions),
  );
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
  return { version, state, ...source, fixtures: compiled.fixtures };
}

/**
 * Reads a version of a mockup compiled, compiling it once while its file
 * stays the same: a stored version does not change, but a write folded into
 * the newest one replaces its file, and a deleted mockup takes its files
 * along. It keeps the {@link COMPILED_VERSIONS} versions read last.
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
    const stamp = await versionStamp(mockupsDir, name, seq);
    const cached = cache.get(key);
    cache.delete(key);
    if (stamp === undefined) throw notFound("version");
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

/**
 * Writes `version` as the spec of `name`, refused like a write naming no
 * viewer while another viewer holds a block it changes.
 */
function restoreVersion(
  mockupsDir: string,
  presence: PresenceBoard,
  name: MockupName,
  version: { seq: number; spec: JsonObject },
): Promise<SpecWriteResult> {
  return withSpecLock(mockupsDir, name, async (write) => {
    const current = await readSpecSource(mockupsDir, name);
    if (!current) throw notFound("mockup");
    const errors = current.spec
      ? presence.refusals(name, undefined, current.spec, version.spec)
      : [];
    if (errors.length) return { ok: false, errors, warnings: [] };
    const written = await write(version.spec, {
      by: "you",
      summary: `Restored version ${version.seq}`,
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

  async function versionOf(rawName: string, rawSeq: string) {
    const name = nameOf(rawName);
    const version = await readVersion(mockupsDir, name, seqOf(rawSeq));
    if (!version) throw notFound("version");
    return { name, version };
  }

  async function fixtureOf(
    rawName: string,
    rawSeq: string,
    rawPage: string,
    rawKey: string,
  ): Promise<Json> {
    const compiled = await compiledOf(rawName, rawSeq);
    const page = checkParam(pageIdSchema, rawPage, "page");
    const key = checkParam(fixtureKeySchema, rawKey, "fixture");
    const fixtures = compiled.fixtures.get(page);
    if (!fixtures || !Object.hasOwn(fixtures, key)) throw notFound("fixture");
    return fixtures[key];
  }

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
      if ((await readSpecText(mockupsDir, name)) === undefined) {
        throw notFound("mockup");
      }
      const counts = await countAnnotationsByVersion(name, mockupsDir);
      const versions = await listVersions(mockupsDir, name);
      return {
        versions: versions.map((entry) => ({
          ...entry,
          comments: counts.get(entry.seq) ?? 0,
        })),
      };
    }

    @Get(":name/history/:seq")
    async version(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<MockupVersionAnswer> {
      await this.assertOwner();
      const { version, state } = await compiledOf(rawName, rawSeq);
      const { seq, at, by, summary, pages, spec } = version;
      return {
        seq,
        at,
        by,
        summary,
        ...(pages && { pages }),
        spec,
        state,
        annotations:
          (await listVersionAnnotations(state.name, seq, spec, mockupsDir)) ??
          [],
      };
    }

    @Post(":name/history/:seq/restore")
    async restore(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<SpecWriteResult> {
      await this.assertOwner();
      const { name, version } = await versionOf(rawName, rawSeq);
      return restoreVersion(mockupsDir, presence, name, version);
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
      return fixtureOf(rawName, rawSeq, rawPage, rawKey);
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
      const id = checkParam(pageIdSchema, rawPage, "page");
      const page = compiled.state.pages.find(
        (candidate) => candidate.id === id,
      );
      if (!page) throw notFound("page");
      const route = { name: compiled.state.name, seq: compiled.version.seq };
      return batchResponse(context, batchOf(route, compiled, page));
    }
  }
  return MockupHistoryController;
}

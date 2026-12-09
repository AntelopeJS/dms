import {
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
} from "@antelopejs/interface-api";
import {
  compositionNameSchema,
  expandComposition,
} from "@antelopejs/interface-dms/base/composition";
import {
  atomsOf,
  type DefinitionRead,
  readDefinitions,
} from "../utils/named-compositions";
import {
  listDefinitionVersions,
  readDefinitionVersion,
  restoreDefinition,
} from "./composition-history";
import {
  type ConvertAnswer,
  type ConvertRefusal,
  convertSection,
} from "./convert-component";
import { compositionUses, type MockupUses } from "./composition-uses";
import { MOCKUP_API } from "./fixtures";
import { projectRootOf } from "./files";
import type { MockupVersionSummary } from "./history";
import type { Json, JsonObject } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { notFound } from "./refusals";

/** Where the history of a project's named compositions is served. */
export const COMPOSITION_API = `${MOCKUP_API}-components`;

const SEQ_PATTERN = /^[1-9]\d{0,8}$/;

/** What `GET /api/mockup-components/:name/history` answers. */
export interface DefinitionVersionList {
  versions: MockupVersionSummary[];
}

/** What `GET /api/mockup-components/:name/history/:seq` answers. */
export interface DefinitionVersionAnswer extends MockupVersionSummary {
  definition: JsonObject;
}

/** A named composition of the project as the editor lists it: its tree drawn with every prop at its default, or why its file does not read. */
export interface ProjectComposition {
  name: string;
  description?: string;
  props: JsonObject;
  /** The registry atoms its tree draws, each once. */
  atoms: string[];
  tree?: Json;
  invalid?: string;
  /** Set when no file defines it yet: a mockup uses the name, such as a sketch converted into it, and it waits to be composed. */
  pending?: true;
  /** The mockups whose Compositions or linked sketches use it, by mockup name. */
  usedIn: MockupUses[];
}

/** What `GET /api/mockup-components` answers: the project's named compositions, and the names the mockups use that no file defines yet, by name. */
export interface ProjectCompositionList {
  compositions: ProjectComposition[];
}

function listed(
  [name, read]: [string, DefinitionRead],
  usedIn: MockupUses[] = [],
): ProjectComposition {
  if (!read.ok) {
    return { name, props: {}, atoms: [], invalid: read.reason, usedIn };
  }
  const { description, props = {} } = read.definition;
  return {
    name,
    ...(description !== undefined && { description }),
    props,
    atoms: atomsOf(read.definition),
    tree: expandComposition(read.definition),
    usedIn,
  };
}

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;

function refusalOf(refusal: ConvertRefusal): HTTPResult {
  if (refusal.refused === "invalid") {
    return new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.mockup.convert_invalid",
      params: { reason: refusal.reason },
    });
  }
  return new HTTPResult(
    refusal.refused === "component_exists" ? HTTP_CONFLICT : HTTP_BAD_REQUEST,
    { message: `$dms.refusals.mockup.${refusal.refused}` },
  );
}

function nameOf(raw: string): string {
  const name = compositionNameSchema.safeParse(raw);
  if (!name.success) throw notFound("composition");
  return name.data;
}

function seqOf(raw: string): number {
  if (!SEQ_PATTERN.test(raw)) throw notFound("version");
  return Number(raw);
}

/**
 * The routes of the named compositions: their list, the conversion of a
 * custom section into one (see {@link convertSection}), and a composition's own history,
 * apart from any mockup's: its versions, one version, and a restore that
 * writes it back to `design/components/<name>.json`, which undoes or redoes
 * a change for every mockup that uses it. Development only, and platform
 * owners only, like the rest of the mockup API.
 */
export function registerCompositionRoutes(mockupsDir: string) {
  const projectRoot = projectRootOf(mockupsDir);

  class CompositionHistoryController extends Controller(
    COMPOSITION_API,
    MockupOwnerController,
  ) {
    @Get("/")
    async list(): Promise<ProjectCompositionList> {
      await this.assertOwner();
      const [reads, uses] = await Promise.all([
        readDefinitions(projectRoot),
        compositionUses(mockupsDir),
      ]);
      const pending = [...uses].flatMap(([name, usedIn]) =>
        reads.has(name)
          ? []
          : [{ name, props: {}, atoms: [], pending: true as const, usedIn }],
      );
      return {
        compositions: [
          ...[...reads].map((entry) => listed(entry, uses.get(entry[0]))),
          ...pending,
        ].sort((a, b) => a.name.localeCompare(b.name)),
      };
    }

    @Post("/")
    async convert(@JSONBody() body: unknown): Promise<ConvertAnswer> {
      await this.assertOwner();
      const outcome = await convertSection(projectRoot, body);
      if (outcome.ok) return { node: outcome.node, file: outcome.file };
      throw refusalOf(outcome);
    }

    @Get(":name/history")
    async versions(
      @Parameter("name") rawName: string,
    ): Promise<DefinitionVersionList> {
      await this.assertOwner();
      const versions = await listDefinitionVersions(
        projectRoot,
        nameOf(rawName),
      );
      if (!versions.length) throw notFound("composition");
      return { versions };
    }

    @Get(":name/history/:seq")
    async version(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<DefinitionVersionAnswer> {
      await this.assertOwner();
      const version = await readDefinitionVersion(
        projectRoot,
        nameOf(rawName),
        seqOf(rawSeq),
      );
      if (!version) throw notFound("version");
      const { seq, at, by, summary, spec } = version;
      return { seq, at, by, summary, definition: spec };
    }

    @Post(":name/history/:seq/restore")
    async restore(
      @Parameter("name") rawName: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<MockupVersionSummary> {
      await this.assertOwner();
      const restored = await restoreDefinition(
        projectRoot,
        nameOf(rawName),
        seqOf(rawSeq),
      );
      if (!restored) throw notFound("version");
      const { seq, at, by, summary } = restored;
      return { seq, at, by, summary };
    }
  }
  return CompositionHistoryController;
}

import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  type BlockTypeDescriptor,
  ListBlockTypes,
} from "@antelopejs/interface-dms/base/block-types";
import { z } from "zod";
import type { PageReader } from "./built-relation";
import { withExtensionBaselines } from "./built-sync";
import { type SampleEntry, sampleEntries } from "./component-samples";
import { etagMatches } from "./etag";
import { MOCKUP_API } from "./fixtures";
import { jsonObjectSchema, type JsonObject, parseMockupName } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { notFound } from "./refusals";
import { viewOf } from "./anchor";
import type { PresenceBoard } from "./presence-board";
import { viewerIdSchema } from "./presence";
import {
  digestOf,
  MAX_SPEC_BYTES,
  parseSpecObject,
  readSpecSource,
  readSpecFile,
  type SpecDigest,
  type SpecWriteResult,
  withSpecLock,
} from "./source";

const HTTP_OK = 200;
const HTTP_NOT_MODIFIED = 304;
const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

/**
 * The most a write body may weigh: a spec at {@link MAX_SPEC_BYTES} as the
 * editor sends it, compact, plus 1 MiB for the digest and the viewer, so a
 * spec past the cap is refused with its size. `@antelopejs/interface-api`
 * reads 1 MiB without it.
 */
const MAX_WRITE_BODY_BYTES = MAX_SPEC_BYTES + 1024 * 1024;

const writeBodySchema = z
  .object({
    spec: jsonObjectSchema,
    /** The digest the editor read: refused when the file changed or was deleted since. */
    digest: z.string().optional(),
    /** The viewer writing, whose own lock does not refuse the write; one with no event stream open writes as none, but the file is still said to be its user's. */
    viewer: viewerIdSchema.optional(),
  })
  .strict();

/** What `GET /api/mockup/schema/blocks` answers: every registered block type. */
export interface BlockCatalogAnswer {
  blocks: BlockTypeDescriptor[];
}

/** What `GET /api/mockup/schema/samples` answers: the tabs of the card of every block type that draws on a sample, a type's tabs together and in the order of its card, then the tab of the card of every reusable custom component of the modules. */
export interface ComponentSamplesAnswer {
  samples: SampleEntry[];
}

/** What `GET /api/mockup/:name/spec` answers. */
export type SpecSourceAnswer = {
  spec: JsonObject;
  digest: SpecDigest;
  /** The editor whose write made this very file, when the last write was an editor's: by name, as a viewer id is that viewer's alone. */
  writtenBy?: { name: string };
};

/** The answer to a read of the spec `text`, or the refusal of a file that holds no object. */
function specAnswer(
  text: string,
  digest: SpecDigest,
  writtenBy: SpecSourceAnswer["writtenBy"],
): SpecSourceAnswer {
  const spec = parseSpecObject(text);
  if (!spec) {
    throw new HTTPResult(HTTP_CONFLICT, {
      message: "$dms.refusals.mockup.spec_not_object",
    });
  }
  return { spec, digest, ...(writtenBy && { writtenBy }) };
}

/**
 * The routes the `/studio` editor writes through: the spec as written, a
 * whole-spec write checked exactly as `mockup_write_spec` checks it, and the
 * block catalog its inspector reads. Development only, and platform owners
 * only, like the rest of the mockup API.
 */
export function registerSpecRoutes(
  mockupsDir: string,
  presence: PresenceBoard,
  buildReader?: PageReader,
) {
  function nameOf(raw: string) {
    const name = parseMockupName(raw);
    if (!name) throw notFound("mockup");
    return name;
  }

  class MockupSourceController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get("schema/blocks")
    async blocks(): Promise<BlockCatalogAnswer> {
      await this.assertOwner();
      return { blocks: ListBlockTypes() };
    }

    /**
     * What the Components tab draws each card from: for every block type
     * whose `sample` is not `null`, one entry per tab of its card, its own
     * sample and then each variant, compiled as a mockup page compiles it, with
     * the fixtures its tree reads; then one entry per reusable custom component
     * of the modules, its sample's options over its defaults. An entry's `kind`
     * tells a block type's from a component's.
     */
    @Get("schema/samples")
    async samples(): Promise<ComponentSamplesAnswer> {
      await this.assertOwner();
      return { samples: await sampleEntries() };
    }

    /**
     * The spec as written. It sends a strong `ETag`, its digest and who wrote
     * it, and answers `304` with no body to an `If-None-Match` that lists
     * it: a browser asks again by itself, so an editor that checks the file
     * after each change of the mockup pays for the file once.
     */
    @Get(":name/spec")
    async source(
      @Parameter("name") rawName: string,
      @Context() context: RequestContext,
    ): Promise<HTTPResult> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const read = await readSpecFile(mockupsDir, name);
      if (read.kind === "missing") throw notFound("mockup");
      if (read.kind === "refused") {
        throw new HTTPResult(HTTP_UNPROCESSABLE, { message: read.reason });
      }
      const text = read.text;
      const digest = digestOf(text);
      const writtenBy = presence.writtenBy(name, digest);
      const etag = `"${digest}${writtenBy ? `:${encodeURIComponent(writtenBy.name)}` : ""}"`;
      const result = etagMatches(
        context.rawRequest.headers["if-none-match"],
        etag,
      )
        ? new HTTPResult(HTTP_NOT_MODIFIED)
        : new HTTPResult(HTTP_OK, specAnswer(text, digest, writtenBy));
      result.addHeader("ETag", etag);
      result.addHeader("Cache-Control", "private, no-cache");
      return result;
    }

    @Put(":name/spec")
    async write(
      @Parameter("name") rawName: string,
      @JSONBody(MAX_WRITE_BODY_BYTES) body: unknown,
    ): Promise<SpecWriteResult> {
      const owner = await this.owner();
      const name = nameOf(rawName);
      const parsed = writeBodySchema.safeParse(body);
      if (!parsed.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: parsed.error.message,
        });
      }
      const { spec, digest } = parsed.data;
      const viewer =
        parsed.data.viewer &&
        presence.viewerOf(name, parsed.data.viewer, owner.userId)
          ? parsed.data.viewer
          : undefined;
      return withSpecLock(mockupsDir, name, async (write) => {
        const current = await readSpecSource(mockupsDir, name);
        if (digest !== undefined && !current) throw notFound("mockup");
        if (digest !== undefined && current && current.digest !== digest) {
          throw new HTTPResult(HTTP_CONFLICT, {
            message: "$dms.refusals.mockup.spec_changed",
            digest: current.digest,
          });
        }
        const errors = current?.spec
          ? presence.refusals(name, viewer, current.spec, spec)
          : [];
        if (errors.length) return { ok: false, errors, warnings: [] };
        const written = await write(
          await withExtensionBaselines(spec, buildReader),
          { by: "you" },
        );
        if (written.ok) {
          presence.noteWrite(
            name,
            written.digest,
            parsed.data.viewer === undefined ? undefined : owner.name,
          );
          presence.settle(name, viewOf(spec));
        }
        return written;
      });
    }
  }
  return MockupSourceController;
}

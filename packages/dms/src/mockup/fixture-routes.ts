import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Post,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import { etagMatches } from "./etag";
import type { FixtureBatchAnswer } from "./fixture-batch";
import { findRow, MOCKUP_API, parseRows } from "./fixtures";
import type { Json, JsonObject } from "./model";
import { fixtureKeySchema, jsonObjectSchema, pageIdSchema } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { checkParam, nameOf, notFound } from "./refusals";
import type { MockupStore } from "./store";

const HTTP_OK = 200;
const HTTP_NOT_MODIFIED = 304;
const HTTP_BAD_REQUEST = 400;

/** The bulk routes a table in archive mode sends its rows to. */
const ARCHIVE_CHANGES: ReadonlySet<string> = new Set(["archive", "restore"]);

/**
 * Where the fixture routes stand under `/api/mockup`: `:name/pages/...` for
 * the mockup as written, and `:name/tenants/:tenant/pages/...` for the same
 * routes as one tenant sees them in SaaS mode.
 */
const PREFIXES = [":name/", ":name/tenants/:tenant/"] as const;

/** The row of `rows` that `?id=` names, read at `?key=` when the query gives one. */
function rowOf(
  rows: readonly JsonObject[],
  query: URLSearchParams,
): JsonObject | undefined {
  const id = query.get("id");
  return id === null
    ? undefined
    : findRow(rows, id, query.get("key") ?? undefined);
}

/** The tenant the route of `context` names, which the router leaves as the URL encodes it; undefined on a route that names none. */
function tenantOf(context: RequestContext): string | undefined {
  const raw = context.routeParameters.tenant;
  if (raw === undefined) return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    throw notFound("route");
  }
}

/** The fixture the route of `context` names, as the tenant it names sees it, or a 404 naming what is missing. */
async function readFixture(
  store: MockupStore,
  context: RequestContext,
): Promise<Json> {
  const { name, page, key } = context.routeParameters;
  const fixture = await store.fixture(
    nameOf(name ?? ""),
    checkParam(pageIdSchema, page ?? "", "page"),
    checkParam(fixtureKeySchema, key ?? "", "fixture"),
    tenantOf(context),
  );
  if (fixture === undefined) throw notFound("fixture");
  return fixture;
}

/** The rows of the fixture the route of `context` names, or a 404 when it is not an array of row objects. */
async function readRows(
  store: MockupStore,
  context: RequestContext,
): Promise<JsonObject[]> {
  const rows = parseRows(await readFixture(store, context));
  if (!rows) throw notFound("rows");
  return rows;
}

/**
 * The answer to a request for a fixture batch: the batch with its strong
 * `ETag`, or, when the request's `If-None-Match` lists that tag, `304` and no
 * body. The batch is the viewer's own: a browser keeps it and asks again.
 */
export function batchResponse(
  context: RequestContext,
  answer: FixtureBatchAnswer,
): HTTPResult {
  const isCurrent = etagMatches(
    context.rawRequest.headers["if-none-match"],
    answer.etag,
  );
  const result = isCurrent
    ? new HTTPResult(HTTP_NOT_MODIFIED)
    : new HTTPResult(HTTP_OK, answer.body, "application/json");
  result.addHeader("ETag", answer.etag);
  result.addHeader("Cache-Control", "private, no-cache");
  return result;
}

/**
 * The routes that answer the fixtures of a page, under `prefix`: every
 * fixture its tree reads as one batch, one fixture, the saves of a table's
 * add and edit forms, which answer the row and keep nothing, and the archive
 * and restore of a table in archive mode. The viewer's frame answers the
 * rows, a record and the list of a fixture itself, from the batch. Under a
 * tenant, a fixture of a tenant-scoped entity holds that tenant's rows alone.
 */
function fixtureController(store: MockupStore, prefix: string) {
  const fixtures = `${prefix}pages/:page/fixtures/:key`;
  class MockupFixtureController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    /**
     * Every fixture the compiled tree of the page names, as one
     * {@link FixtureBatch}: what the viewer posts to the preview frame with
     * the page, so the frame answers its blocks' reads without a request
     * each. The owner is checked once for the whole batch. A strong `ETag`
     * is sent, and an `If-None-Match` that lists it is answered `304`.
     */
    @Get(`${prefix}pages/:page/fixtures`)
    async batch(@Context() context: RequestContext): Promise<HTTPResult> {
      await this.assertOwner();
      const { name, page } = context.routeParameters;
      const answer = await store.fixtureBatch(
        nameOf(name ?? ""),
        checkParam(pageIdSchema, page ?? "", "page"),
        tenantOf(context),
      );
      if (!answer) throw notFound("page");
      return batchResponse(context, answer);
    }

    @Get(fixtures)
    async fixture(@Context() context: RequestContext): Promise<Json> {
      await this.assertOwner();
      return readFixture(store, context);
    }

    /** The first row of the fixture's rows, or an empty record while it holds none: what a form over an entity fixture reads. */
    @Get(`${fixtures}/first`)
    async first(@Context() context: RequestContext): Promise<JsonObject> {
      await this.assertOwner();
      return (await readRows(store, context)).at(0) ?? {};
    }

    /** Where a table's add and edit forms save over a fixture of rows, and a new ResourceForm over its record: it answers the row `?id=` names, if any, with the changes it was sent, and keeps nothing. */
    @Put(`${fixtures}/rows`)
    async save(
      @Context() context: RequestContext,
      @JSONBody() body: unknown,
    ): Promise<JsonObject> {
      await this.assertOwner();
      const fixture = await readFixture(store, context);
      const rows =
        parseRows(fixture) ??
        (jsonObjectSchema.safeParse(fixture).success ? [] : undefined);
      if (!rows) throw notFound("rows");
      const sent = jsonObjectSchema.safeParse(body);
      if (!sent.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: "$dms.refusals.mockup.row_not_object",
        });
      }
      return { ...rowOf(rows, context.url.searchParams), ...sent.data };
    }

    /** Where a mockup grid (`Matrix`) sends its changed cells, `<rows>/save`: it answers that every change was saved, and keeps nothing. */
    @Post(`${fixtures}/rows/save`)
    async saveCells(@Context() context: RequestContext): Promise<JsonObject> {
      await this.assertOwner();
      await readRows(store, context);
      return {};
    }

    /** Where a table in archive mode archives and restores rows, `<rows>/archive` and `<rows>/restore`: it answers that every row went, and keeps nothing. */
    @Put(`${fixtures}/rows/:change`)
    async archive(@Context() context: RequestContext): Promise<JsonObject> {
      await this.assertOwner();
      if (!ARCHIVE_CHANGES.has(context.routeParameters.change ?? "")) {
        throw notFound("route");
      }
      await readRows(store, context);
      return {};
    }
  }
  return MockupFixtureController;
}

/**
 * Registers the fixture routes of a mockup's pages, once as written and once
 * under each tenant of its SaaS mode, at `:name/tenants/:tenant/pages/...`.
 */
export function registerFixtureRoutes(store: MockupStore) {
  return PREFIXES.map((prefix) => fixtureController(store, prefix));
}

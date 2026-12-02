import type { PassThrough } from "node:stream";
import {
  Context,
  Controller,
  Delete,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Put,
  type RequestContext,
  Route,
  WriteStream,
} from "@antelopejs/interface-api";
import { ListBlockTypes } from "@antelopejs/interface-dms/base/block-types";
import type { z } from "zod";
import {
  annotationDraftSchema,
  annotationPatchSchema,
  createAnnotation,
  deleteAnnotation,
  listAnnotations,
  type MockupAnnotation,
  type PlacementRefusal,
  updateAnnotation,
} from "./annotations";
import {
  findRow,
  listRows,
  MOCKUP_API,
  parseRows,
  parseRowsQuery,
  type RowsPage,
} from "./fixtures";
import { startKeepalive } from "../utils/sse-keepalive";
import { readExampleSpec } from "./example";
import { buildMockupSchema } from "./json-schema";
import type { Json, JsonObject, MockupName, MockupState } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { type MockupSubject, notFound } from "./refusals";
import { parseViewerId } from "./presence";
import { PresenceBoard } from "./presence-board";
import { registerPresenceRoutes } from "./presence-routes";
import {
  annotationIdSchema,
  fixtureKeySchema,
  jsonObjectSchema,
  pageIdSchema,
  parseMockupName,
} from "./model";
import { registerFromPageRoute } from "./from-page-routes";
import { BUILDER_PAGES, type LivePages } from "./live-page";
import { registerHistoryRoutes } from "./history-routes";
import type { MockupEvent, MockupStore, MockupSummary } from "./store";
import type { MockupCreated } from "./store-created";
import { registerCaptureRoutes } from "./capture-routes";
import {
  BUILDER_DESIGN,
  type DesignOperations,
  registerDesignRoutes,
} from "./design-routes";
import { registerManageRoutes } from "./manage-routes";
import { registerSpecRoutes } from "./source-routes";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const SSE_CONTENT_TYPE = "text/event-stream";
const SSE_RECONNECT_MS = 1000;
const SSE_HELLO = `retry: ${SSE_RECONNECT_MS}\n: connected\n\n`;

/** The bulk routes a table in archive mode sends its rows to. */
const ARCHIVE_CHANGES: ReadonlySet<string> = new Set(["archive", "restore"]);

/** The mockup files, the event streams open on them, who is on each mockup, the live pages a conversion reads, and the design system the editor tunes. */
export interface MockupEngine {
  store: MockupStore;
  streams: Set<PassThrough>;
  presence: PresenceBoard;
  pages: LivePages;
  design: DesignOperations;
}

/** An engine over `store` with no stream open and nobody on any mockup. */
export function createMockupEngine(
  store: MockupStore,
  presence = new PresenceBoard(store),
  pages: LivePages = BUILDER_PAGES,
  design: DesignOperations = BUILDER_DESIGN,
): MockupEngine {
  return { store, streams: new Set(), presence, pages, design };
}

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

/** Refuses any name that is not a mockup directory name, before any path is built. */
function nameOf(raw: string): MockupName {
  const name = parseMockupName(raw);
  if (!name) throw notFound("mockup");
  return name;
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

/** The fixture `rawKey` of the page `rawPage` of the mockup `rawName`, or a 404 naming what is missing. */
async function readFixture(
  store: MockupStore,
  rawName: string,
  rawPage: string,
  rawKey: string,
): Promise<Json> {
  const name = nameOf(rawName);
  const page = checkParam(pageIdSchema, rawPage, "page");
  const key = checkParam(fixtureKeySchema, rawKey, "fixture");
  const fixture = await store.fixture(name, page, key);
  if (fixture === undefined) throw notFound("fixture");
  return fixture;
}

/** The rows of a fixture, or a 404 when it is not an array of row objects. */
async function readRows(
  store: MockupStore,
  rawName: string,
  rawPage: string,
  rawKey: string,
): Promise<JsonObject[]> {
  const rows = parseRows(await readFixture(store, rawName, rawPage, rawKey));
  if (!rows) throw notFound("rows");
  return rows;
}

function formatEvent(event: MockupEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

function formatCreated(created: MockupCreated): string {
  return `event: created\ndata: ${JSON.stringify(created)}\n\n`;
}

function write(out: PassThrough, payload: string): void {
  try {
    out.write(payload);
  } catch {
    out.destroy();
  }
}

/**
 * Registers the mockup API under `/api/mockup`. Development only, and platform
 * owners only: it serves the files of the project it runs in. The MCP mockup
 * tools read the files directly, not through these routes.
 */
export function registerMockupRoutes(engine: MockupEngine) {
  const { store } = engine;

  const fixtureOf = (rawName: string, rawPage: string, rawKey: string) =>
    readFixture(store, rawName, rawPage, rawKey);

  class MockupController extends Controller(MOCKUP_API, MockupOwnerController) {
    @Get("/")
    async list(): Promise<{ results: MockupSummary[]; total: number }> {
      await this.assertOwner();
      const results = await store.list();
      return { results, total: results.length };
    }

    @Get("schema")
    async schema(): Promise<JsonObject> {
      await this.assertOwner();
      return buildMockupSchema(ListBlockTypes());
    }

    @Get("example")
    async example(): Promise<JsonObject> {
      await this.assertOwner();
      const spec = await readExampleSpec();
      if (!spec) throw notFound("example");
      return spec;
    }

    @Get(":name")
    async state(@Parameter("name") rawName: string): Promise<MockupState> {
      await this.assertOwner();
      const state = await store.state(nameOf(rawName));
      if (!state) throw notFound("mockup");
      return state;
    }

    @Get(":name/events")
    async events(
      @Parameter("name") rawName: string,
      @WriteStream(SSE_CONTENT_TYPE) out: PassThrough,
      @Context() context: RequestContext,
    ): Promise<void> {
      const owner = await this.owner();
      const name = nameOf(rawName);
      const id = parseViewerId(context.url.searchParams.get("viewer"));
      let unsubscribe: (() => void) | undefined;
      let leave: (() => void) | undefined;
      let keepalive: NodeJS.Timeout | undefined;
      let open = !context.rawRequest.socket.destroyed;
      const drop = () => {
        if (!open) return;
        open = false;
        clearInterval(keepalive);
        engine.streams.delete(out);
        unsubscribe?.();
        leave?.();
        out.end();
      };
      context.rawRequest.once("close", drop);
      out.on("close", drop);
      out.on("error", drop);
      const exists = await store.state(name);
      if (!exists) {
        context.rawRequest.off("close", drop);
        throw notFound("mockup");
      }
      if (!open) {
        out.end();
        return;
      }
      engine.streams.add(out);
      write(out, SSE_HELLO);
      keepalive = startKeepalive(out);
      unsubscribe = await store.subscribe(name, (event) =>
        write(out, formatEvent(event)),
      );
      if (!unsubscribe) out.end();
      else if (!open) unsubscribe();
      else {
        leave = engine.presence.open(name, id && { id, ...owner }, (presence) =>
          write(out, formatEvent({ event: "presence", data: presence })),
        );
      }
    }

    @Get(":name/pages/:page/fixtures/:key")
    async fixture(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
    ): Promise<Json> {
      await this.assertOwner();
      return fixtureOf(rawName, rawPage, rawKey);
    }

    @Get(":name/pages/:page/fixtures/:key/rows")
    async rows(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
      @Context() context: RequestContext,
    ): Promise<RowsPage> {
      await this.assertOwner();
      const rows = parseRows(await fixtureOf(rawName, rawPage, rawKey));
      if (!rows) throw notFound("rows");
      return listRows(rows, parseRowsQuery(context.url.searchParams));
    }

    /** The rows where a data controller's list route stands, which a kanban board reads. */
    @Get(":name/pages/:page/fixtures/:key/rows/list")
    async rowsList(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
      @Context() context: RequestContext,
    ): Promise<RowsPage> {
      return this.rows(rawName, rawPage, rawKey, context);
    }
  }
  registerEngineRoutes(engine);
  return MockupController;
}

/** The routes of the mockup API that live beside the mockup controller, each in its own module. */
function registerEngineRoutes(engine: MockupEngine): void {
  const { store, presence } = engine;
  registerCreatedRoute(engine);
  registerAnnotationRoutes(store);
  registerRecordRoutes(store);
  registerSpecRoutes(store.mockupsDir, presence);
  registerPresenceRoutes(presence, store.mockupsDir);
  registerHistoryRoutes(store.mockupsDir, presence);
  registerManageRoutes(store.mockupsDir);
  registerDesignRoutes(engine.design);
  registerCaptureRoutes(store);
  registerFromPageRoute(store.mockupsDir, presence, engine.pages);
}

/**
 * The stream of created mockups, `GET /api/mockup/events/created`: a
 * `created` event, `{ name, title? }`, for each mockup whose spec did not
 * exist before. The mockups there already, and the changes to a mockup, send
 * nothing. Its first frame comes once the mockups there are known, so a
 * mockup made after it is always sent.
 */
function registerCreatedRoute(engine: MockupEngine) {
  const { store } = engine;
  class MockupCreatedController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get("events/created")
    async createdEvents(
      @WriteStream(SSE_CONTENT_TYPE) out: PassThrough,
      @Context() context: RequestContext,
    ): Promise<void> {
      await this.assertOwner();
      let unsubscribe: (() => void) | undefined;
      let keepalive: NodeJS.Timeout | undefined;
      let open = !context.rawRequest.socket.destroyed;
      const drop = () => {
        if (!open) return;
        open = false;
        clearInterval(keepalive);
        engine.streams.delete(out);
        unsubscribe?.();
        out.end();
      };
      context.rawRequest.once("close", drop);
      out.on("close", drop);
      out.on("error", drop);
      if (!open) {
        out.end();
        return;
      }
      engine.streams.add(out);
      unsubscribe = await store.subscribeCreated((created) =>
        write(out, formatCreated(created)),
      );
      if (!open) unsubscribe();
      else {
        write(out, SSE_HELLO);
        keepalive = startKeepalive(out);
      }
    }
  }
  return MockupCreatedController;
}

/** The refusal a creation or an update that changed no annotation answers with. */
function refusal(
  refused: PlacementRefusal | { kind: "no_mockup" } | { kind: "no_annotation" },
): HTTPResult {
  switch (refused.kind) {
    case "no_mockup":
      return notFound("mockup");
    case "no_annotation":
      return notFound("annotation");
    case "no_node":
      return notFound("pageNode");
    case "ambiguous":
      return new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.note_ambiguous_ids",
      });
    case "spec_invalid":
      return new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.note_spec_invalid",
        errors: refused.errors.map(({ path, message }) => ({ path, message })),
      });
  }
}

/**
 * The routes a sub-page and a table's forms reach a fixture's rows through:
 * one row by id, as a record and where a data controller's `get` route
 * stands, the saves of the add and edit forms, which answer the row and
 * keep nothing, and the archive and restore of a table in archive mode.
 */
function registerRecordRoutes(store: MockupStore) {
  class MockupRecordController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    /** The row of a fixture's rows whose `_id`, else `id`, is `?id=`: what a sub-page with a route shows. */
    @Get(":name/pages/:page/fixtures/:key/record")
    async record(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
      @Context() context: RequestContext,
    ): Promise<JsonObject> {
      await this.assertOwner();
      const rows = await readRows(store, rawName, rawPage, rawKey);
      const row = rowOf(rows, context.url.searchParams);
      if (!row) throw notFound("row");
      return row;
    }

    /** The row a table's details view reads, `<rows>/get?id=`, where a data controller's `get` route stands: the row the record route answers. */
    @Get(":name/pages/:page/fixtures/:key/rows/get")
    async get(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
      @Context() context: RequestContext,
    ): Promise<JsonObject> {
      return this.record(rawName, rawPage, rawKey, context);
    }

    /** Where a table's add and edit forms save: it answers the row `?id=` names, if any, with the changes it was sent, and keeps nothing. */
    @Put(":name/pages/:page/fixtures/:key/rows")
    async save(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
      @Context() context: RequestContext,
      @JSONBody() body: unknown,
    ): Promise<JsonObject> {
      await this.assertOwner();
      const rows = await readRows(store, rawName, rawPage, rawKey);
      const sent = jsonObjectSchema.safeParse(body);
      if (!sent.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: "$dms.refusals.mockup.row_not_object",
        });
      }
      return { ...rowOf(rows, context.url.searchParams), ...sent.data };
    }

    /** Where a table in archive mode archives and restores rows, `<rows>/archive` and `<rows>/restore`: it answers that every row went, and keeps nothing. */
    @Put(":name/pages/:page/fixtures/:key/rows/:change")
    async archive(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @Parameter("key") rawKey: string,
      @Parameter("change") change: string,
    ): Promise<JsonObject> {
      await this.assertOwner();
      if (!ARCHIVE_CHANGES.has(change)) throw notFound("route");
      await readRows(store, rawName, rawPage, rawKey);
      return {};
    }
  }
  return MockupRecordController;
}

/**
 * The annotation routes over the mockups of `store`.
 */
function registerAnnotationRoutes(store: MockupStore) {
  const { mockupsDir } = store;
  class MockupAnnotationController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get(":name/annotations")
    async annotations(
      @Parameter("name") rawName: string,
    ): Promise<{ annotations: MockupAnnotation[] }> {
      await this.assertOwner();
      const annotations = await listAnnotations(nameOf(rawName), mockupsDir);
      if (!annotations) throw notFound("mockup");
      return { annotations };
    }

    @Post(":name/annotations")
    async create(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<MockupAnnotation> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const draft = annotationDraftSchema.safeParse(body);
      if (!draft.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: draft.error.message,
        });
      }
      const created = await createAnnotation(name, draft.data, mockupsDir);
      if (created.kind !== "created") throw refusal(created);
      return created.annotation;
    }

    @Route("handler", "patch", ":name/annotations/:id")
    async update(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
      @JSONBody() body: unknown,
    ): Promise<MockupAnnotation> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const id = annotationIdSchema.safeParse(rawId);
      if (!id.success) throw notFound("annotation");
      const patch = annotationPatchSchema.safeParse(body);
      if (!patch.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: patch.error.message,
        });
      }
      const updated = await updateAnnotation(
        name,
        id.data,
        patch.data,
        mockupsDir,
      );
      if (updated.kind !== "updated") throw refusal(updated);
      return updated.annotation;
    }

    @Delete(":name/annotations/:id")
    async remove(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
    ): Promise<{ id: string }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const id = annotationIdSchema.safeParse(rawId);
      if (!id.success) throw notFound("annotation");
      if (!(await deleteAnnotation(name, id.data, mockupsDir))) {
        throw notFound("annotation");
      }
      return { id: id.data };
    }
  }
  return MockupAnnotationController;
}

/**
 * Ends every open event stream, and with them the viewers and the locks they
 * held; a browser's EventSource reconnects later.
 */
export function closeMockupStreams(engine: MockupEngine): void {
  const streams = [...engine.streams];
  engine.streams.clear();
  engine.presence.close();
  for (const stream of streams) stream.end();
}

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
  type RequestContext,
  Route,
  WriteStream,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { Logging } from "@antelopejs/interface-core/logging";
import { ListBlockTypes } from "@antelopejs/interface-dms/base/block-types";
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
  annotationImportSchema,
  importAnnotations,
  type ImportedAnnotations,
} from "./annotations-import";
import { registerFixtureRoutes } from "./fixture-routes";
import { MOCKUP_API } from "./fixtures";
import { startKeepalive } from "../utils/sse-keepalive";
import {
  attachSessionFeed,
  detachSessionFeed,
  feedRequestSchema,
  type FeedTarget,
  feedTargetOf,
} from "../realtime";
import { readExampleSpec } from "./example";
import { loadStoreCatalog } from "../store";
import { buildMockupSchema } from "./json-schema";
import type { JsonObject, MockupName, MockupState } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { nameOf, notFound } from "./refusals";
import { parseViewerId } from "./presence";
import { PresenceBoard, type PresenceViewer } from "./presence-board";
import { registerPresenceRoutes } from "./presence-routes";
import { annotationIdSchema } from "./model";
import { registerFromPageRoute } from "./from-page-routes";
import { BUILDER_PAGES, type LivePages } from "./live-page";
import { registerHistoryRoutes } from "./history-routes";
import type {
  MockupCreated,
  MockupEvent,
  MockupStore,
  MockupSummary,
} from "./store";
import { registerBuildRoutes } from "./build-routes";
import { registerCaptureRoutes } from "./capture-routes";
import { DMS_VERSION } from "./dms-version";
import {
  BUILDER_DESIGN,
  type DesignOperations,
  registerDesignHistoryRoutes,
  registerDesignRoutes,
} from "./design-routes";
import { registerDesignSystemRoutes } from "./design-system-routes";
import { registerPageCaptureRoutes } from "./page-capture-routes";
import { PageCaptureStore, pageCaptureCacheDir } from "./page-captures";
import { registerManageRoutes } from "./manage-routes";
import { registerSpecRoutes } from "./source-routes";
import { addBuiltPages } from "./seed-pages";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const SSE_CONTENT_TYPE = "text/event-stream";
const SSE_RECONNECT_MS = 1000;
const SSE_HELLO = `retry: ${SSE_RECONNECT_MS}\n: connected\n\n`;

/** The mockup files, the event streams open on them, who is on each mockup, the live pages a conversion reads, the built pages a save adds to a mockup, the images the Overview drew of their pages, and the design system the editor tunes. */
export interface MockupEngine {
  store: MockupStore;
  streams: Set<PassThrough>;
  presence: PresenceBoard;
  pages: LivePages;
  /** Undefined when nothing adds them: the builder is off, or the engine started with the built pages skipped. */
  builtPages: LivePages | undefined;
  captures: PageCaptureStore;
  design: DesignOperations;
  /** The running DMS version, which a card image is drawn by and stamped with. */
  dmsVersion: () => string;
}

/** What an engine reads beyond its store. */
export interface MockupEngineOptions {
  /** Leaves the built pages out of the mockups, as when nothing adds them. */
  skipBuiltPages?: boolean;
  /** The running DMS version, which the card images are stamped with and judged by. */
  dmsVersion?: () => string;
}

/**
 * An engine over `store` with no stream open, nobody on any mockup, and the
 * captures its project's dependency cache holds. It adds `pages` to the
 * mockups while `store` reads the build, unless `skipBuiltPages`.
 */
export function createMockupEngine(
  store: MockupStore,
  presence = new PresenceBoard(store),
  pages: LivePages = BUILDER_PAGES,
  design: DesignOperations = BUILDER_DESIGN,
  {
    skipBuiltPages = false,
    dmsVersion = () => DMS_VERSION,
  }: MockupEngineOptions = {},
): MockupEngine {
  return {
    store,
    streams: new Set(),
    presence,
    pages,
    builtPages: store.readsBuild && !skipBuiltPages ? pages : undefined,
    captures: new PageCaptureStore(pageCaptureCacheDir(store.mockupsDir)),
    design,
    dmsVersion,
  };
}

function formatEvent(event: MockupEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

const CREATED_EVENT = "created";

function formatCreated(created: MockupCreated): string {
  return `event: ${CREATED_EVENT}\ndata: ${JSON.stringify(created)}\n\n`;
}

/** The answer of a feed route: whether the feed is attached to the session. */
interface FeedAck {
  ok: boolean;
}

/** The body of `POST :name/events/feed`: the feed, and the viewer `?viewer=` names on the stream. */
const mockupFeedRequestSchema = feedRequestSchema.extend({
  viewer: z.string().optional(),
});

/**
 * Sends `send` the events of `name`: its state whole and its build, then its
 * patches, its annotations and each change of its build, and who is on it,
 * with `viewer` on it until the returned function is called. Undefined when
 * the mockup has no spec.
 */
async function followMockup(
  engine: MockupEngine,
  name: MockupName,
  viewer: PresenceViewer | undefined,
  send: (event: MockupEvent) => void,
): Promise<(() => void) | undefined> {
  const unsubscribe = await engine.store.subscribe(name, send);
  if (!unsubscribe) return undefined;
  send(await engine.store.buildEvent(name));
  const leave = engine.presence.open(name, viewer, (presence) =>
    send({ event: "presence", data: presence }),
  );
  return () => {
    unsubscribe();
    leave();
  };
}

/**
 * Starts adding to `name` the built pages its spec lacks, without waiting for
 * it; a failure is logged. The write is the opening viewer's own, so it is
 * noted as written by `viewerName`: the editor takes it in without the notice
 * of a file changed on disk.
 */
function startAddingBuiltPages(
  engine: MockupEngine,
  name: MockupName,
  viewerName: string,
): void {
  addBuiltPages(engine.store.mockupsDir, name, engine.builtPages, (digest) =>
    engine.presence.noteWrite(name, digest, viewerName),
  ).catch((error: unknown) =>
    Logging.Warn(
      `[DMS] mockup "${name}": the built pages were not added`,
      error,
    ),
  );
}

function write(out: PassThrough, payload: string): void {
  try {
    out.write(payload);
  } catch {
    out.destroy();
  }
}

/** Keeps the stream `out` alive, and calls `drop` once the caller of `route` loses the access it was opened with, until the returned function is called. */
function keepOpen(
  route: MockupOwnerController,
  out: PassThrough,
  drop: () => void,
): () => void {
  const keepalive = startKeepalive(out);
  const stopChecks = route.watchAccess(drop);
  return () => {
    clearInterval(keepalive);
    stopChecks();
  };
}

/** Attaches the feed that `stop` ends to its session, and ends it once the caller of `route` loses the access it was opened with. */
function attachCheckedFeed(
  route: MockupOwnerController,
  { sessionId, feed }: FeedTarget,
  stop: () => void,
): boolean {
  const stopChecks = route.watchAccess(() =>
    detachSessionFeed(sessionId, feed),
  );
  return attachSessionFeed(sessionId, feed, () => {
    stopChecks();
    stop();
  });
}

/**
 * Registers the mockup API under `/api/mockup`. Development only, and platform
 * owners only: it serves the files of the project it runs in. The MCP mockup
 * tools read the files directly, not through these routes.
 */
export function registerMockupRoutes(engine: MockupEngine) {
  const { store } = engine;

  class MockupController extends Controller(MOCKUP_API, MockupOwnerController) {
    @Get("/")
    async list(): Promise<{ results: MockupSummary[]; total: number }> {
      await this.assertOwner();
      const { design, dmsVersion } = engine;
      const results = await store.list(design.fingerprint, dmsVersion());
      return { results, total: results.length };
    }

    @Get("schema")
    async schema(): Promise<JsonObject> {
      await this.assertOwner();
      const catalog = await loadStoreCatalog();
      return buildMockupSchema(
        ListBlockTypes(),
        catalog.map((entry) => entry.id),
      );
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

    /** The mockup's changes as server-sent events. Being a read, it never writes `spec.json`. */
    @Get(":name/events")
    async events(
      @Parameter("name") rawName: string,
      @WriteStream(SSE_CONTENT_TYPE) out: PassThrough,
      @Context() context: RequestContext,
    ): Promise<void> {
      const owner = await this.owner();
      const name = nameOf(rawName);
      const id = parseViewerId(context.url.searchParams.get("viewer"));
      let stop: (() => void) | undefined;
      let stopTimers: (() => void) | undefined;
      let open = !context.rawRequest.socket.destroyed;
      const drop = () => {
        if (!open) return;
        open = false;
        engine.streams.delete(out);
        stopTimers?.();
        stop?.();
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
      stopTimers = keepOpen(this, out, drop);
      stop = await followMockup(engine, name, id && { id, ...owner }, (event) =>
        write(out, formatEvent(event)),
      );
      if (!stop) out.end();
      else if (!open) stop();
    }

    /**
     * The events `GET :name/events` streams, sent instead on a feed of the
     * caller's realtime session (`feed` in the body, the session in
     * `x-realtime-session`), which rides the connection the browser's tabs
     * share. `viewer` in the body names the viewer as `?viewer=` does.
     * Opening a mockup this way then adds the built pages its spec lacks
     * ({@link addBuiltPages}); the feed's first frames do not wait for it,
     * and what it writes reaches the feed as a patch.
     */
    @Post(":name/events/feed")
    async eventsFeed(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<FeedAck> {
      const owner = await this.owner();
      const name = nameOf(rawName);
      const request = mockupFeedRequestSchema.safeParse(body);
      const target =
        request.success &&
        feedTargetOf(this.requestContext, request.data.feed, owner.userId);
      if (!target) return { ok: false };
      const id = parseViewerId(request.data.viewer);
      const stop = await followMockup(
        engine,
        name,
        id && { id, ...owner },
        (event) => target.send(event.event, { ...event.data }),
      );
      if (!stop) throw notFound("mockup");
      const ok = attachCheckedFeed(this, target, stop);
      if (ok) startAddingBuiltPages(engine, name, owner.name);
      return { ok };
    }
  }
  registerCreatedRoute(engine);
  registerAnnotationRoutes(store);
  registerBuildRoutes(store);
  registerFixtureRoutes(store);
  registerSpecRoutes(store.mockupsDir, engine.presence, store.buildReader);
  registerPresenceRoutes(engine.presence, store.mockupsDir);
  registerHistoryRoutes(store.mockupsDir, engine.presence);
  registerManageRoutes(store.mockupsDir, engine.captures, engine.pages);
  registerDesignRoutes(engine.design);
  registerDesignHistoryRoutes(engine.design);
  registerDesignSystemRoutes(engine.design);
  registerCaptureRoutes(store, engine.design, engine.dmsVersion);
  registerPageCaptureRoutes(store, engine.captures);
  registerFromPageRoute(
    store.mockupsDir,
    engine.presence,
    engine.pages,
    store.readsBuild,
  );
  return MockupController;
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
      let stopTimers: (() => void) | undefined;
      let open = !context.rawRequest.socket.destroyed;
      const drop = () => {
        if (!open) return;
        open = false;
        engine.streams.delete(out);
        stopTimers?.();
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
        stopTimers = keepOpen(this, out, drop);
      }
    }

    /**
     * The `created` events `GET events/created` streams, sent instead on a
     * feed of the caller's realtime session, as `POST :name/events/feed`
     * does. Its answer comes once the mockups there are known.
     */
    @Post("events/created/feed")
    async createdFeed(@JSONBody() body: unknown): Promise<FeedAck> {
      const owner = await this.owner();
      const request = feedRequestSchema.safeParse(body);
      const target =
        request.success &&
        feedTargetOf(this.requestContext, request.data.feed, owner.userId);
      if (!target) return { ok: false };
      const stop = await store.subscribeCreated((created) =>
        target.send(CREATED_EVENT, { ...created }),
      );
      return { ok: attachCheckedFeed(this, target, stop) };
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

    @Post(":name/annotations/import")
    async import(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<ImportedAnnotations> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const comments = annotationImportSchema.safeParse(body);
      if (!comments.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: comments.error.message,
        });
      }
      const imported = await importAnnotations(name, comments.data, mockupsDir);
      if (!imported) throw notFound("mockup");
      return imported;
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

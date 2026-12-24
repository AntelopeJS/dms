import {
  Context,
  HTTPResult,
  MultiParameter,
  Parameter,
  RawBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  type DataControllerCallback,
  DefaultRoutes,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import {
  Parameters,
  type Validation,
} from "@antelopejs/interface-data-api/components";
import { getRequestTenantId } from "../../request-tenant";
import { AuthUser } from "../../auth";
import type { User } from "../../auth/db";
import {
  authorizeAction,
  getAuthorizedRequestUser,
  LIST_ACTION,
  SELECT_ACTION,
  VIEW_ACTION,
  withActionCheck,
  withActionCheckOptions,
  withParamsActionCheck,
} from "./internal/auth";
import {
  archiveRows,
  countWithSearch,
  deleteRows,
  downloadExport,
  getExportStatus,
  listWithSearch,
  restoreRows,
  startExport,
  summarizeWithSearch,
  type TableViewImportResult,
  type TableViewListPage,
} from "./data-functions";
import type {
  RowBulkOperationParams,
  TableViewExportRequest,
} from "./internal/data-functions";
import { withAuditedRows } from "./internal/audit";
import { withFilePromotion } from "./internal/files";
import { withColumnConditions } from "./internal/column-conditions";
import { runImport } from "./internal/import";
import {
  createGuardedConfirmRoute,
  createGuardedWriteRoute,
  guardedGetRoute,
} from "./internal/guards";
import {
  extractBulkArgIds,
  extractFromResult,
  extractImportedIds,
  extractMultiParamId,
  extractSingleParamId,
  withPresenceAcquire,
  withRealtimeMutation,
} from "./internal/realtime";
import { TableViewMeta } from "./meta";
import type { TableViewFooterSummary } from "./options";
import { createValidatedRoute } from "./internal/row-rules";

const MAX_BATCH_COUNT_QUERIES = 50;
const MAX_BATCH_COUNT_TARGET_BYTES = 8_192;
const HTTP_BAD_REQUEST = 400;
const HTTP_URI_TOO_LONG = 414;
const INVALID_COUNT_BATCH_QUERY =
  "$dms.refusals.table.invalid_count_batch_query";
const COUNT_QUERY_SEPARATOR = "?";

interface BatchCountQuery {
  id: string;
  query: URLSearchParams;
}

function decodeCountId(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    assert(false, HTTP_BAD_REQUEST, INVALID_COUNT_BATCH_QUERY);
  }
}

function parseBatchCountQueries(
  ctx: RequestContext,
  values: string[],
): BatchCountQuery[] {
  assert(
    Buffer.byteLength(ctx.url.pathname + ctx.url.search, "utf8") <=
      MAX_BATCH_COUNT_TARGET_BYTES,
    HTTP_URI_TOO_LONG,
    "$dms.refusals.table.count_batch_uri_too_long",
  );
  assert(
    values.length <= MAX_BATCH_COUNT_QUERIES,
    HTTP_BAD_REQUEST,
    "$dms.refusals.table.too_many_count_batch_queries",
  );
  return values.map((value) => {
    const separator = value.indexOf(COUNT_QUERY_SEPARATOR);
    assert(separator >= 0, HTTP_BAD_REQUEST, INVALID_COUNT_BATCH_QUERY);
    return {
      id: decodeCountId(value.slice(0, separator)),
      query: new URLSearchParams(value.slice(separator + 1)),
    };
  });
}

function buildBatchCountContext(
  ctx: RequestContext,
  query: BatchCountQuery["query"],
): RequestContext {
  const url = new URL(ctx.url);
  url.search = query.toString();
  return { ...ctx, url };
}

type BulkOperationResult =
  | ReturnType<typeof archiveRows>
  | ReturnType<typeof restoreRows>;

/** `DefaultRoutes.Delete` at the table view's row id key. */
const deleteRoute: typeof DefaultRoutes.Delete = {
  func: function (ctx: RequestContext, params: Parameters.DeleteParameters) {
    return deleteRows(this, ctx, params.id);
  },
  args: DefaultRoutes.Delete.args,
  method: DefaultRoutes.Delete.method,
};

const createBulkOperationRoute = (
  operationFunc: (...args: RowBulkOperationParams) => BulkOperationResult,
): DataControllerCallback<
  unknown,
  Awaited<BulkOperationResult>,
  [RequestContext, string[]]
> => ({
  func: function (ctx: RequestContext, ids: string[]) {
    assert(ids.length > 0, 400, "$dms.refusals.table.missing_ids");
    return operationFunc(this, ctx, ids);
  },
  args: [Context(), MultiParameter("ids", "query")],
  method: "put",
});

function createListRoute(
  actionId: string,
): DataControllerCallback<
  Parameters.ListParameters,
  TableViewListPage,
  [RequestContext, Parameters.ListParameters, User]
> {
  return {
    func: async function (
      this: globalThis.Parameters<typeof listWithSearch>[0] & {
        constructor: ConstructorParameters<typeof TableViewMeta>[0];
      },
      ctx: RequestContext,
      listParams: Parameters.ListParameters,
      user: User,
    ) {
      const permissions = await authorizeAction(
        this,
        actionId,
        user,
        getRequestTenantId(ctx),
      );
      return listWithSearch(this, ctx, listParams, user, permissions);
    },
    args: [Context(), Parameters.List(), AuthUser()],
    method: "get" as const,
  };
}

function createCountRoute(actionId: string): DataControllerCallback {
  return {
    func: async function (
      this: globalThis.Parameters<typeof listWithSearch>[0] & {
        constructor: ConstructorParameters<typeof TableViewMeta>[0];
      },
      ctx: RequestContext,
      listParams: Parameters.ListParameters,
      user: User,
    ) {
      const permissions = await authorizeAction(
        this,
        actionId,
        user,
        getRequestTenantId(ctx),
      );
      return countWithSearch(this, ctx, listParams, user, permissions);
    },
    args: [Context(), Parameters.List(), AuthUser()],
    method: "get" as const,
  };
}

/** The footer summaries a request names, refusing an id never declared. */
function requestedSummaries(
  thisObj: globalThis.Parameters<typeof listWithSearch>[0] & {
    constructor: ConstructorParameters<typeof TableViewMeta>[0];
  },
  ids: string[],
) {
  const meta = GetMetadata(thisObj.constructor, TableViewMeta);
  const summaries: Record<string, TableViewFooterSummary> = {};
  for (const id of ids) {
    const summary = meta.footerSummary(id);
    if (!summary) {
      throw new HTTPResult(HTTP_BAD_REQUEST, {
        message: "$dms.refusals.table.unknown_footer_summary",
        params: { id },
      });
    }
    summaries[id] = summary;
  }
  return summaries;
}

function createSummaryRoute(actionId: string): DataControllerCallback {
  return {
    func: async function (
      this: globalThis.Parameters<typeof listWithSearch>[0] & {
        constructor: ConstructorParameters<typeof TableViewMeta>[0];
      },
      ctx: RequestContext,
      listParams: Parameters.ListParameters,
      ids: string[],
      user: User,
    ) {
      const summaries = requestedSummaries(this, ids);
      const permissions = await authorizeAction(
        this,
        actionId,
        user,
        getRequestTenantId(ctx),
      );
      return summarizeWithSearch({
        controller: this,
        ctx,
        listParams,
        summaries,
        user,
        permissions,
      });
    },
    args: [
      Context(),
      Parameters.List(),
      MultiParameter("ids", "query"),
      AuthUser(),
    ],
    method: "get" as const,
  };
}

function createBatchCountRoute(actionId: string): DataControllerCallback {
  return {
    func: async function (
      this: globalThis.Parameters<typeof listWithSearch>[0] & {
        constructor: ConstructorParameters<typeof TableViewMeta>[0];
      },
      ctx: RequestContext,
      values: string[],
      user: User,
    ) {
      const queries = parseBatchCountQueries(ctx, values);
      const permissions = await authorizeAction(
        this,
        actionId,
        user,
        getRequestTenantId(ctx),
      );
      const meta = GetDataControllerMeta(this);
      const entries = await Promise.all(
        queries.map(async ({ id, query }) => {
          const queryContext = buildBatchCountContext(ctx, query);
          const listParams = {
            filters: Parameters.ExtractFilters(queryContext, meta),
          };
          const result = await countWithSearch(
            this,
            queryContext,
            listParams,
            user,
            permissions,
          );
          return [id, result.total] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
    args: [Context(), MultiParameter("query", "query"), AuthUser()],
    method: "get" as const,
  };
}

/** `DefaultRoutes.New` behind the columns' conditions, the guard and the file promotion. */
const createRowRoute = withColumnConditions(
  createGuardedWriteRoute(withFilePromotion(DefaultRoutes.New), "new"),
  "new",
);

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

/** The import behind its permission check, which records the user it ran for. */
const importRoute: DataControllerCallback<
  unknown,
  TableViewImportResult,
  [RequestContext, Parameters.NewParameters, Buffer]
> = {
  func: function (
    this: globalThis.Parameters<typeof listWithSearch>[0] & {
      constructor: ConstructorParameters<typeof TableViewMeta>[0];
    },
    ctx: RequestContext,
    _params: Parameters.NewParameters,
    csv: Buffer,
  ) {
    return runImport({
      controller: this,
      ctx,
      csv,
      user: getAuthorizedRequestUser(ctx),
      createRow: async (body) => createRowRoute.func.call(this, ctx, {}, body),
    });
  },
  args: [Context(), Parameters.New(), RawBody(MAX_IMPORT_BYTES)],
  method: "post",
};

function createEditRoute<O, R>(
  baseRoute: DataControllerCallback<
    O,
    R,
    [RequestContext, Parameters.EditParameters, Validation.WrittenBody]
  >,
) {
  return withRealtimeMutation(
    { eventType: "updated", extractIds: extractSingleParamId },
    withActionCheck(
      "edit",
      withColumnConditions(
        createGuardedWriteRoute(
          createValidatedRoute(withFilePromotion(baseRoute), "edit"),
          "edit",
        ),
        "edit",
      ),
    ),
  );
}

export namespace TableViewRoutes {
  export const Get = withPresenceAcquire(
    withParamsActionCheck(VIEW_ACTION, guardedGetRoute),
  );
  export const List = createListRoute(LIST_ACTION);
  export const Select = DefaultRoutes.WithOptions(
    createListRoute(SELECT_ACTION),
    {
      pluckMode: "select",
    },
  );
  /**
   * `GET <location>/count`: the row count for one filter set. It does not
   * serve the filter tab counters, which go through {@link CountBatch}.
   */
  export const Count = createCountRoute(LIST_ACTION);
  /**
   * `GET <location>/count/batch`: one count per repeated `query` value,
   * encoded as an escaped id, `?`, and its list query string. Accepts up to
   * 50 entries and 8,192 UTF-8 bytes in the encoded path plus search.
   * Filter tabs with counters require the controller to mount
   * `countBatch: TableViewRoutes.CountBatch`; a table view declaring `tabs`
   * without it gets failing counters and a registration warning.
   */
  export const CountBatch = DefaultRoutes.WithOptions(
    createBatchCountRoute(LIST_ACTION),
    {},
    "/count/batch",
  );
  /**
   * `GET <location>/summary?ids=<id>`: the footer summaries a table view
   * declared (`footer.summary`), computed over every row its filters and
   * search list. Mount it as `summary: TableViewRoutes.Summary`; a table view
   * declaring summaries without it gets a registration warning.
   */
  export const Summary = DefaultRoutes.WithOptions(
    createSummaryRoute(LIST_ACTION),
    {},
    "/summary",
  );
  export const New = withRealtimeMutation(
    { eventType: "created", extractIds: extractFromResult },
    withActionCheck("add", createRowRoute),
  );
  /**
   * `POST <location>/import`: creates the rows of a CSV file in the format
   * the table view's export writes (UTF-8, the BOM optional, one header line
   * of `@Exported` field keys). Rows only: nothing is edited or deleted. It is
   * served to whoever may add a row, mounted with `new`, and runs every row
   * through the table's validators and the `new` route's guards, so a row is
   * created as one added by hand.
   *
   * All or nothing: a file any row of which is refused stores no row, and
   * answers 400 with `refusals`, each naming its line, its column and its
   * reason. At most 1,000 rows. Answers `{ created, ids }`.
   */
  export const Import = withRealtimeMutation(
    { eventType: "created", extractIds: extractImportedIds },
    withActionCheck("add", importRoute),
  );
  /**
   * `PUT <location>/edit?id=<id>`: a partial update of the row whose
   * `rowIdKey` (`_id` by default) is `id`. Only the fields the body carries
   * change: a field left out keeps its stored value, `null` (or an empty
   * value) clears it. A mandatory field may be left out but not cleared.
   */
  export const Edit = createEditRoute(DefaultRoutes.Edit);
  /**
   * `Edit` around another write: the permission check, guard, row rules, file
   * promotion and realtime broadcast still wrap it, so it runs only once the
   * edit is allowed. `baseRoute` takes the arguments of `DefaultRoutes.Edit`,
   * with the column the table view's `rowIdKey` is stored in as `index`
   * (unset for `_id`), and typically calls it to write the row.
   */
  export const EditWith = createEditRoute;
  /**
   * `DELETE <location>/delete?id=<id>`: deletes the rows whose `rowIdKey`
   * (`_id` by default) is one of the `id`s.
   */
  export const Delete = withRealtimeMutation(
    { eventType: "deleted", extractIds: extractMultiParamId },
    withActionCheck(
      "delete",
      createGuardedConfirmRoute(
        createValidatedRoute(
          withAuditedRows(withFilePromotion(deleteRoute, "delete"), "delete"),
          "delete",
        ),
        "delete",
      ),
    ),
  );
  export const Archive = withRealtimeMutation(
    { eventType: "updated", extractIds: extractBulkArgIds },
    withActionCheck(
      "archive",
      createGuardedConfirmRoute(
        createValidatedRoute(
          withAuditedRows(createBulkOperationRoute(archiveRows), "archive"),
          "archive",
        ),
        "archive",
      ),
    ),
  );
  export const Restore = withRealtimeMutation(
    { eventType: "updated", extractIds: extractBulkArgIds },
    withActionCheck(
      "restore",
      createGuardedConfirmRoute(
        createValidatedRoute(
          withAuditedRows(createBulkOperationRoute(restoreRows), "restore"),
          "restore",
        ),
        "restore",
      ),
    ),
  );

  export const ExportRoutes = {
    exportStart: DefaultRoutes.WithOptions(
      {
        func: async function (
          this: TableViewExportRequest["controller"],
          ...routeArgs: [
            RequestContext,
            Parameters.ListParameters,
            string | undefined,
            string | undefined,
            string[],
            User,
            User,
          ]
        ) {
          const [ctx, listParams, format, delivery, ids, user, checkedUser] =
            routeArgs;
          await authorizeAction(
            this,
            "export",
            checkedUser,
            getRequestTenantId(ctx),
          );
          return startExport({
            controller: this,
            ctx,
            listParams,
            format,
            delivery,
            ids,
            user,
          });
        },
        args: [
          Context(),
          Parameters.List(),
          Parameter("format", "query"),
          Parameter("delivery", "query"),
          MultiParameter("ids", "query"),
          AuthUser(),
          AuthUser(),
        ],
        method: "get",
      },
      { pluckMode: "export" },
      "/export/start",
    ),
    exportStatus: withActionCheckOptions("export", {
      endpoint: "/export/status/:exportId",
      callback: {
        func: function (ctx: RequestContext, exportId: string, user: User) {
          return getExportStatus(this, ctx, exportId, user);
        },
        args: [Context(), Parameter("exportId", "param"), AuthUser()],
        method: "get",
      },
    }),
    exportDownload: withActionCheckOptions("export", {
      endpoint: "/export/download/:exportId",
      callback: {
        func: function (ctx: RequestContext, exportId: string, user: User) {
          return downloadExport(this, ctx, exportId, user);
        },
        args: [Context(), Parameter("exportId", "param"), AuthUser()],
        method: "get",
      },
    }),
  };

  export const All = {
    get: Get,
    list: List,
    select: Select,
    count: Count,
    countBatch: CountBatch,
    summary: Summary,
    new: New,
    import: Import,
    edit: Edit,
    delete: Delete,
    archive: Archive,
    restore: Restore,
    ...ExportRoutes,
  } as const;
}

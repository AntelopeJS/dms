import {
  getTableViewMetaFor,
  storedRowIdKey,
} from "@antelopejs/interface-dms/base/table-view/internal/meta";
import {
  ControllerMeta,
  HTTPResult,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import {
  type Parameters,
  Query,
  Validation,
} from "@antelopejs/interface-data-api/components";
import type {
  DataAPIMeta,
  StoredRow,
} from "@antelopejs/interface-data-api/metadata";
import type { Stream, ValueProxy } from "@antelopejs/interface-database";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { readExportJobContext } from "@antelopejs/interface-dms/base/internal/export-jobs";
import type { RowActionRule } from "@antelopejs/interface-dms/base/types/row-action";
import {
  DEFAULT_EXPORT_FORMAT,
  downloadExportJob,
  type ExportJobAccess,
  type ExportWriter,
  getExporter,
  getExportJobStatus,
  runExportJob,
  evaluateRowActionRule,
  ownValue,
} from "../../utils";
import {
  acquireTableViewPresence,
  publishTableViewMutation,
} from "../../realtime/table-view/index";
import {
  applyArchiveFilter,
  buildFilteredQuery,
  countWithSearch as countWithSearchFunc,
  type ListScope,
  listWithSearch as listWithSearchFunc,
  resolveListScope,
} from "./search-route";
import {
  fetchRowForGuard as fetchRowForGuardHelper,
  rowIdText,
} from "../../db";
import {
  type MinorPriceColumns,
  minorPriceColumns,
  withMinorPricesAsDecimals,
} from "./table-view-export-money";
import { isNumber } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";

const HTTP_BAD_REQUEST = 400;

/** Rows read from the database per export page. */
export const EXPORT_BATCH_SIZE = 100;

const TABLE_VIEW_EXPORT_SCOPE = "table-view";

const TableViewExportContextSchema = z.object({ controllerKey: z.string() });

type TableViewExportContext = z.infer<typeof TableViewExportContextSchema>;

/** One page of rows on its way to the export writer. */
interface ExportBatch {
  controller: DataControllerInstance;
  controllerMetadata: DataAPIMeta;
  model: ReturnType<typeof Query.GetModel>;
  pendingRecordBatch: Stream<unknown>;
  writer: ExportWriter;
  headers: string[];
  minorPrices: MinorPriceColumns;
}

async function processBatch({
  controller,
  controllerMetadata,
  model,
  pendingRecordBatch,
  writer,
  headers,
  minorPrices,
}: ExportBatch): Promise<void> {
  const dbResult = await pendingRecordBatch.run();
  const results = await Promise.all(
    dbResult.map((entry) => {
      const stored = model.constructor.fromDatabase(entry);
      assert(stored, 500, "The database answered an empty row.");
      return Query.ReadProperties(controller, controllerMetadata, stored);
    }),
  );

  Validation.ClearInternal(controllerMetadata, results);

  for (const recordData of results) {
    writer.appendRow(
      headers,
      withMinorPricesAsDecimals(recordData, minorPrices),
    );
  }
}

function getPluckFields(
  controllerMetadata: DataAPIMeta,
  listParams: Parameters.ListParameters,
) {
  const pluckFields: Set<string> | undefined =
    controllerMetadata.pluck[listParams.pluckMode ?? "list"];
  if (!(listParams.noPluck || pluckFields)) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.table.no_pluck_fields",
      params: { pluckMode: listParams.pluckMode ?? "list" },
    });
  }
  return pluckFields;
}

/** The rows an export names by id, and the archive view the user may see of them. */
interface IdsExportScope {
  model: ReturnType<typeof Query.GetModel>;
  ids: string[];
  idField: string;
  archive: { field: string; isNotEqual: boolean } | undefined;
}

async function resolveIdsExportScope(
  controller: DataControllerInstance,
  controllerMetadata: DataAPIMeta,
  ctx: RequestContext,
  ids: string[],
  user: User | undefined,
): Promise<IdsExportScope> {
  const model = Query.GetModel(controller, controllerMetadata);
  const tableViewMetadata = getTableViewMetaFor(controller);
  const idField = storedRowIdKey(controller);
  const archiveField = tableViewMetadata.archiveField;
  if (!archiveField) {
    return { model, ids, idField, archive: undefined };
  }
  const filtersWithArchive = await applyArchiveFilter(
    controller,
    ctx,
    user,
    undefined,
    undefined,
  );
  const archiveConstraint = filtersWithArchive?.[archiveField];
  return {
    model,
    ids,
    idField,
    archive: archiveConstraint
      ? { field: archiveField, isNotEqual: archiveConstraint[1] === "ne" }
      : undefined,
  };
}

function buildIdsExportQuery({ model, ids, idField, archive }: IdsExportScope) {
  let query = model.table.getAll(ids, idField);
  if (archive) {
    query = query.filter((row: ValueProxy<StoredRow>) =>
      archive.isNotEqual
        ? row.key(archive.field).ne(true)
        : row.key(archive.field).eq(true),
    );
  }
  return { query, queryTotal: query.count(), model, mergedBy: undefined };
}

/** What the export reads from. */
interface ExportQueryInput {
  controller: DataControllerInstance;
  controllerMetadata: DataAPIMeta;
  ctx: RequestContext;
  listParams: Parameters.ListParameters;
  ids: string[] | undefined;
  user: User | undefined;
}

/** What an export reads, its filters resolved: the rows its ids name, or the rows its list request selects. */
type ExportScope =
  | { kind: "ids"; scope: IdsExportScope }
  | { kind: "list"; scope: ListScope };

async function resolveExportScope({
  controller,
  controllerMetadata,
  ctx,
  listParams,
  ids,
  user,
}: ExportQueryInput): Promise<ExportScope> {
  if (ids && ids.length > 0) {
    return {
      kind: "ids",
      scope: await resolveIdsExportScope(
        controller,
        controllerMetadata,
        ctx,
        ids,
        user,
      ),
    };
  }
  return {
    kind: "list",
    scope: await resolveListScope(controller, ctx, listParams, user),
  };
}

/** The unrun queries an export pages through: its rows, their count, and the filters and sort its pages keep. */
function buildExportQuery(scope: ExportScope) {
  if (scope.kind === "ids") {
    return buildIdsExportQuery(scope.scope);
  }
  const built = buildFilteredQuery(scope.scope);
  return {
    query: built.query,
    queryTotal: built.queryTotal,
    model: built.model,
    mergedBy: { filters: built.filters, sortKey: scope.scope.params.sortKey },
  };
}

function getControllerKey(controller: DataControllerInstance): string {
  const owner = controller.constructor;
  const { location } = GetMetadata(owner, ControllerMeta);
  if (location === undefined) {
    throw new TypeError(`${owner.name} is not a Controller class`);
  }
  return location;
}

function buildTableViewAccessForController(
  controller: DataControllerInstance,
): ExportJobAccess {
  const controllerKey = getControllerKey(controller);
  return {
    scope: TABLE_VIEW_EXPORT_SCOPE,
    isOwnedBy: (record) =>
      readExportJobContext(record, TableViewExportContextSchema).data
        ?.controllerKey === controllerKey,
  };
}

/** One export run, end to end. */
export interface ExportRun {
  controller: DataControllerInstance;
  ctx: RequestContext;
  listParams: Parameters.ListParameters;
  writer: ExportWriter;
  ids: string[] | undefined;
  user: User;
  reportProgress: (progress: number) => Promise<void>;
}

/**
 * Streams every row matched by an export request into `writer`, one page of
 * {@link EXPORT_BATCH_SIZE} rows at a time.
 */
export async function generateTableViewExport({
  controller,
  ctx,
  listParams,
  writer,
  ids,
  user,
  reportProgress,
}: ExportRun): Promise<void> {
  const controllerMetadata = GetDataControllerMeta(controller);
  const selectedFields = getPluckFields(controllerMetadata, listParams);
  const headers = Array.from(selectedFields ?? []);

  writer.writeHeaders(headers);

  const { query, queryTotal, model, mergedBy } = buildExportQuery(
    await resolveExportScope({
      controller,
      controllerMetadata,
      ctx,
      listParams,
      ids,
      user,
    }),
  );
  const minorPrices = await minorPriceColumns(controller, ctx, user);

  const totalRecordsCount = await queryTotal.run();

  for (let i = 0; i < totalRecordsCount; i += EXPORT_BATCH_SIZE) {
    const pendingRecordBatch = Query.ListPage(
      model.database,
      controllerMetadata,
      query,
      {
        offset: i,
        limit: EXPORT_BATCH_SIZE,
        filters: mergedBy?.filters,
        sortKey: mergedBy?.sortKey,
        pluck: listParams.noPluck ? undefined : selectedFields,
        noForeign: true,
      },
    );

    await processBatch({
      controller,
      controllerMetadata,
      model,
      pendingRecordBatch,
      writer,
      headers,
      minorPrices,
    });

    if (totalRecordsCount > 0) {
      const processed = Math.min(i + EXPORT_BATCH_SIZE, totalRecordsCount);
      await reportProgress(Math.floor((processed / totalRecordsCount) * 100));
    }
  }

  writer.close();
}

// oxlint-disable-next-line eslint/max-params -- Export routes bind this positional implementation with controller, request, list options, format, delivery, selected ids and user.
export async function startExport(
  controller: DataControllerInstance,
  ctx: RequestContext,
  listParams: Parameters.ListParameters,
  format?: string,
  delivery?: string,
  ids?: string[],
  user?: User,
) {
  if (!user) {
    throw Object.assign(new Error("Authentication required"), { code: 401 });
  }
  const resolvedFormat = format || DEFAULT_EXPORT_FORMAT;
  const exporter = getExporter(resolvedFormat);
  const controllerMetadata = GetDataControllerMeta(controller);
  getPluckFields(controllerMetadata, listParams);

  const controllerKey = getControllerKey(controller);
  const context: TableViewExportContext = { controllerKey };

  const ticket = await runExportJob<TableViewExportContext>({
    ctx,
    user,
    scope: TABLE_VIEW_EXPORT_SCOPE,
    context,
    filename: controllerMetadata.tableName,
    extension: exporter.extension,
    contentType: exporter.contentType,
    delivery,
    generate: async ({ localPath, reportProgress }) => {
      const writer = exporter.createWriter(localPath);
      try {
        await generateTableViewExport({
          controller,
          ctx,
          listParams,
          writer,
          ids,
          user,
          reportProgress,
        });
      } finally {
        writer.close();
      }
    },
  });

  return {
    jobId: ticket.jobId,
    format: resolvedFormat,
    extension: ticket.extension,
  };
}

export async function getExportStatus(
  controller: DataControllerInstance,
  ctx: RequestContext,
  exportId: string,
  user?: User,
) {
  if (!user) {
    throw Object.assign(new Error("Authentication required"), { code: 401 });
  }
  return getExportJobStatus(
    ctx,
    user,
    exportId,
    buildTableViewAccessForController(controller),
  );
}

export async function downloadExport(
  controller: DataControllerInstance,
  ctx: RequestContext,
  exportId: string,
  user?: User,
) {
  if (!user) {
    throw Object.assign(new Error("Authentication required"), { code: 401 });
  }
  await downloadExportJob(
    ctx,
    user,
    exportId,
    buildTableViewAccessForController(controller),
  );
}

interface RuleValidationResult {
  eligibleIds: string[];
  rejectedIds: string[];
}

export async function fetchRowForGuard(
  controller: DataControllerInstance,
  id: string,
  idField: string,
): Promise<StoredRow | undefined> {
  return fetchRowForGuardHelper(controller, id, idField);
}

async function readRuleRow(
  controller: DataControllerInstance,
  controllerMetadata: DataAPIMeta,
  model: ReturnType<typeof Query.GetModel>,
  row: StoredRow,
): Promise<StoredRow> {
  try {
    const stored = model.constructor.fromDatabase(row);
    assert(stored, 500, "The database answered an empty row.");
    const read = await Query.ReadProperties(
      controller,
      controllerMetadata,
      stored,
    );
    return { ...row, ...read };
  } catch {
    return row;
  }
}

/**
 * Splits `ids` by `rule`: an id is eligible when every row stored under it at
 * `idField` passes the rule, and rejected when any of them fails it.
 */
export async function validateRowsAgainstRule(
  controller: DataControllerInstance,
  ids: string[],
  rule: RowActionRule | undefined,
  strictMode: boolean,
  idField: string,
): Promise<RuleValidationResult> {
  if (!rule || ids.length === 0) {
    return { eligibleIds: ids, rejectedIds: [] };
  }

  const controllerMetadata = GetDataControllerMeta(controller);
  const model = Query.GetModel(controller, controllerMetadata);

  const rows = await model.table.getAll(ids, idField).run();

  const allowed = new Set<string>();
  const refused = new Set<string>();

  for (const row of rows) {
    const rowData = await readRuleRow(
      controller,
      controllerMetadata,
      model,
      row,
    );
    const rowId = rowIdText(ownValue(rowData, idField));
    (evaluateRowActionRule(rule, rowData) ? allowed : refused).add(rowId);
  }

  const eligibleIds = [...allowed].filter((id) => !refused.has(id));
  const rejectedIds = [...refused];

  if (strictMode && rejectedIds.length > 0) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.table.rule_validation_failed",
      params: { count: rejectedIds.length, ids: rejectedIds.join(", ") },
    });
  }

  return { eligibleIds, rejectedIds };
}

const updatedRowCount = (updated: number, ids: string[]): number =>
  isNumber(updated) ? updated : ids.length;

export async function deleteRows(
  controller: DataControllerInstance,
  _ctx: RequestContext,
  ids: string | string[],
): Promise<number> {
  const idArray = Array.isArray(ids) ? ids : [ids];
  if (idArray.length === 0) return 0;
  const model = Query.GetModel(controller, GetDataControllerMeta(controller));
  return model.table.getAll(idArray, storedRowIdKey(controller)).delete().run();
}

/** Sets the archive flag of the rows stored at the row id key, and answers how many it set. */
async function writeArchived(
  controller: DataControllerInstance,
  ids: string | string[],
  archived: boolean,
): Promise<number> {
  const { archiveField } = getTableViewMetaFor(controller);
  if (!archiveField) {
    throw new Error(
      "Archive field not configured. Use @ArchiveField decorator on the data controller.",
    );
  }
  const idArray = Array.isArray(ids) ? ids : [ids];
  if (idArray.length === 0) return 0;
  const model = Query.GetModel(controller, GetDataControllerMeta(controller));
  const updated = await model.table
    .getAll(idArray, storedRowIdKey(controller))
    .update({ [archiveField]: archived })
    .run();
  return updatedRowCount(updated, idArray);
}

export async function archiveRows(
  controller: DataControllerInstance,
  _ctx: RequestContext,
  ids: string | string[],
) {
  const archivedCount = await writeArchived(controller, ids, true);
  return { success: true, archivedCount };
}

export async function restoreRows(
  controller: DataControllerInstance,
  _ctx: RequestContext,
  ids: string | string[],
) {
  const restoredCount = await writeArchived(controller, ids, false);
  return { success: true, restoredCount };
}

export const listWithSearch = listWithSearchFunc;

export const countWithSearch = countWithSearchFunc;

export { summarizeWithSearch } from "./footer-summary";

export { resolveBulkRowIds } from "./bulk-selection";

export { readImportRows } from "./table-view-import";

export { decodeCell, type ImportColumn } from "./table-view-import-cells";

export namespace internal {
  export const PublishMutation = publishTableViewMutation;
  export const AcquirePresence = acquireTableViewPresence;
}

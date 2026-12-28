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
import { Logging } from "@antelopejs/interface-core/logging";
import {
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import {
  type Parameters,
  Query,
  Validation,
} from "@antelopejs/interface-data-api/components";
import {
  DataAPIMeta,
  type StoredRow,
} from "@antelopejs/interface-data-api/metadata";
import type { Stream } from "@antelopejs/interface-database";
import {
  getModifiedFields,
  LocalizationModifier,
  toPlainData,
  unlock,
} from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { ruleFields } from "@antelopejs/interface-dms/base/table-view/internal/footer";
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
  minorPriceCurrencyColumns,
  minorPriceWriter,
} from "./table-view-export-money";
import {
  isNumber,
  isObject,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";

const HTTP_BAD_REQUEST = 400;

/** Rows an export writes before other requests get a turn. */
export const EXPORT_BATCH_SIZE = 250;

const TABLE_VIEW_EXPORT_SCOPE = "table-view";

const TableViewExportContextSchema = z.object({ controllerKey: z.string() });

type TableViewExportContext = z.infer<typeof TableViewExportContextSchema>;

/** One page of rows on its way to the export writer. */
interface ExportBatch {
  controller: DataControllerInstance;
  controllerMetadata: DataAPIMeta;
  model: ReturnType<typeof Query.GetModel>;
  rows: unknown[];
  writer: ExportWriter;
  headers: string[];
  writePrices: (row: StoredRow) => StoredRow;
}

async function* batchesOf(rows: Stream<unknown>): AsyncGenerator<unknown[]> {
  let batch: unknown[] = [];
  for await (const row of rows) {
    batch.push(row);
    if (batch.length < EXPORT_BATCH_SIZE) continue;
    yield batch;
    batch = [];
  }
  if (batch.length > 0) yield batch;
}

async function processBatch({
  controller,
  controllerMetadata,
  model,
  rows,
  writer,
  headers,
  writePrices,
}: ExportBatch): Promise<void> {
  const results = await Promise.all(
    rows.map((entry) => {
      const stored = model.constructor.fromDatabase(entry);
      assert(stored, 500, "The database answered an empty row.");
      Validation.Unlock(controller, controllerMetadata, stored);
      return Query.ReadProperties(controller, controllerMetadata, stored);
    }),
  );

  Validation.ClearInternal(controllerMetadata, results);

  for (const recordData of results) {
    writer.appendRow(headers, writePrices(recordData));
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

/**
 * The unrun queries an export pages through: the rows its list request
 * selects, narrowed to the ones its ids name when it names any, their count,
 * and the filters and sort its pages keep.
 */
function buildExportQuery(scope: ListScope, ids: string[] | undefined) {
  const { query, queryTotal, model, filters } = buildFilteredQuery(
    scope,
    ids && ids.length > 0
      ? { ids, field: storedRowIdKey(scope.thisObj) }
      : undefined,
  );
  const mergedBy = { filters, sortKey: scope.params.sortKey };
  return { query, queryTotal, model, mergedBy };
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
 * Streams every row matched by an export request into `writer`, read once from
 * one cursor and written {@link EXPORT_BATCH_SIZE} rows at a time.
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
    await resolveListScope(controller, ctx, listParams, user),
    ids,
  );
  const writePrices = await minorPriceWriter(controller, ctx, user);
  const readFields = new Set([
    ...headers,
    ...minorPriceCurrencyColumns(controller).values(),
  ]);

  const totalRecordsCount = await queryTotal.run();

  if (totalRecordsCount > 0) {
    const exportedRows = Query.ListPage(
      model.database,
      controllerMetadata,
      query,
      {
        offset: 0,
        limit: totalRecordsCount,
        filters: mergedBy.filters,
        sortKey: mergedBy.sortKey,
        pluck: listParams.noPluck ? undefined : readFields,
        noForeign: true,
      },
    );
    let processed = 0;
    for await (const rows of batchesOf(exportedRows)) {
      await processBatch({
        controller,
        controllerMetadata,
        model,
        rows,
        writer,
        headers,
        writePrices,
      });
      processed += rows.length;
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

/** The languages `row` holds a text in, for the localized fields `rule` reads. */
function ruleLanguages(
  rule: RowActionRule,
  { fields, tableClass }: DataAPIMeta,
  model: ReturnType<typeof Query.GetModel>,
  row: StoredRow,
): string[] {
  const stored = model.constructor.fromDatabase(row);
  if (!stored || !tableClass) return [];
  unlock(stored, LocalizationModifier, undefined, "*");
  const localized = new Set<PropertyKey>(
    getModifiedFields(tableClass.prototype, LocalizationModifier),
  );
  const languages = ruleFields(rule).flatMap((path) => {
    const [name] = path.split(".");
    const storedName = fields[name]?.dbName ?? name;
    const texts: unknown = localized.has(storedName)
      ? Object.getOwnPropertyDescriptor(toPlainData(stored), storedName)?.value
      : undefined;
    return isObject(texts) && texts !== null ? Object.keys(texts) : [];
  });
  return [...new Set(languages)];
}

/** `meta` with the computed fields `rule` reads alone, so that no other one can fail its reading. */
function ruleMeta(meta: DataAPIMeta, rule: RowActionRule): DataAPIMeta {
  const names = new Set(ruleFields(rule).map((path) => path.split(".")[0]));
  const { props, getters } = meta.readable._default;
  const readable: DataAPIMeta["readable"] = {
    _default: { props, getters: getters.filter(([name]) => names.has(name)) },
  };
  return Object.assign(new DataAPIMeta(meta.target), meta, { readable });
}

/** The row as the rule compares it, or `undefined` when a field cannot be read. */
async function readRuleRow(
  controller: DataControllerInstance,
  controllerMetadata: DataAPIMeta,
  model: ReturnType<typeof Query.GetModel>,
  row: StoredRow,
  language: string | undefined,
): Promise<StoredRow | undefined> {
  try {
    const stored = model.constructor.fromDatabase(row);
    assert(stored, 500, "The database answered an empty row.");
    Validation.Unlock(controller, controllerMetadata, stored);
    if (language !== undefined)
      unlock(stored, LocalizationModifier, undefined, language);
    const read = await Query.ReadProperties(
      controller,
      controllerMetadata,
      stored,
    );
    return { ...row, ...read };
  } catch (error) {
    Logging.Error(
      "[DMS] a row rule refuses a row, because a field of it cannot be read:",
      error,
    );
    return undefined;
  }
}

/**
 * Splits `ids` by `rule`: an id is eligible when every row stored under it at
 * `idField` passes the rule, and rejected when any of them fails it. A rule on
 * a localized field must pass in every language the row holds a text in,
 * because the caller chooses the language of the request. A row whose fields
 * cannot be read is rejected.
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
  const readMetadata = ruleMeta(controllerMetadata, rule);

  const rows = await model.table.getAll(ids, idField).run();

  const allowed = new Set<string>();
  const refused = new Set<string>();

  for (const row of rows) {
    const languages = ruleLanguages(rule, controllerMetadata, model, row);
    const readings = await Promise.all(
      (languages.length > 0 ? languages : [undefined]).map((language) =>
        readRuleRow(controller, readMetadata, model, row, language),
      ),
    );
    const rowId = rowIdText(ownValue(readings[0] ?? row, idField));
    const passes = readings.every(
      (read) => read !== undefined && evaluateRowActionRule(rule, read),
    );
    (passes ? allowed : refused).add(rowId);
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

export { moveRowBetween } from "./row-order";

export { readImportRows } from "./table-view-import";

export { decodeCell, type ImportColumn } from "./table-view-import-cells";

export namespace internal {
  export const PublishMutation = publishTableViewMutation;
  export const AcquirePresence = acquireTableViewPresence;
}

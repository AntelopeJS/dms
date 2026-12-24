import type { RequestContext } from "@antelopejs/interface-api";
import { InterfaceFunction } from "@antelopejs/interface-core";
import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import type { User } from "../../auth/db";
import type { RowActionRule } from "../types/row-action";
import type { TableViewMeta } from "./meta";
import type { TableViewFooterSummary } from "./options";
import type {
  FooterSummaryValues,
  RowBulkOperationParams,
  TableViewImportRead,
} from "./internal/data-functions";

/**
 * The page of rows a table view's list answers: the listable fields of each
 * row, read through a guard, and where the page sits among every row the
 * filters and search match.
 */
export interface TableViewListPage {
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- The listable fields of each row of whichever table the list serves, as Query.ReadProperties answers them (interface-data-api's StoredRow), published with unknown values so a module's own list wrapper may answer any row it builds.
  results: Record<string, unknown>[];
  /** Every row the filters and search match, whatever the page. */
  total: number;
  /** How many rows precede the page. Defaults to 0. */
  offset: number;
  /**
   * The most rows the page holds. Defaults to 10. The route caps the size a
   * request asks for at 100.
   */
  limit: number;
}

/**
 * The page of rows the `List` and `Select` routes answer: the request's search,
 * filters, sort and paging applied.
 *
 * @internal
 */
export const listWithSearch =
  InterfaceFunction<
    (
      thisObj: DataControllerInstance,
      ctx: RequestContext,
      listParams: Parameters.ListParameters,
      user?: User,
      permissions?: Set<string>,
    ) => Promise<TableViewListPage>
  >();

/**
 * How many rows the query of {@link listWithSearch} matches.
 *
 * @internal
 */
export const countWithSearch =
  InterfaceFunction<
    (
      thisObj: DataControllerInstance,
      ctx: RequestContext,
      listParams: Parameters.ListParameters,
      user?: User,
      permissions?: Set<string>,
    ) => Promise<{ total: number }>
  >();

/** @internal */
export const summarizeWithSearch = InterfaceFunction<
  // oxlint-disable-next-line eslint/max-params -- The runtime implements summarizeWithSearch with this positional interface signature.
  (
    thisObj: DataControllerInstance,
    ctx: RequestContext,
    listParams: Parameters.ListParameters,
    summaries: Record<string, TableViewFooterSummary>,
    user?: User,
    permissions?: Set<string>,
  ) => Promise<FooterSummaryValues>
>();

/**
 * A table's rows as a route outside its data controller reads them (a page's
 * route, another controller's): the model they are read with and the table's
 * metadata, nothing else of the controller.
 */
export interface BulkRowSource {
  /**
   * The model the rows are read with: the one the calling route is given for
   * its request (`@Model(...)` on its own controller), so the request's tenant.
   */
  model: object;
  /** The table's metadata: `GetMetadata(<data controller class>, TableViewMeta)`. */
  tableView: TableViewMeta;
}

/**
 * The ids of the rows a bulk custom action runs on: the `ids` the selection
 * sent, or — after "Select all N matching" (`allMatching=true`) — every row
 * the table's filters, search and archive view match. Either way it refuses
 * (403) a caller without the table's `list` permission; the route still checks
 * the permission of the action itself. The matching rows are capped (see
 * `MAX_BULK_MATCHING_ROWS`).
 *
 * `table` is `this` from a route of the table's data controller, or a
 * `BulkRowSource` from any other route. A source carries no controller: a
 * filter or a locked field reading another property of the controller
 * throws, naming it, and is resolved from a route of the controller instead.
 */
export const resolveBulkRowIds =
  InterfaceFunction<
    (
      table: DataControllerInstance | BulkRowSource,
      ctx: RequestContext,
      user: User,
    ) => Promise<string[]>
  >();

/**
 * The most rows "Select all N matching" hands a bulk action at once.
 * `resolveBulkRowIds` refuses more with a 413.
 */
export const MAX_BULK_MATCHING_ROWS = 10_000;

/** Query flag of a bulk request covering every matching row. */
export const BULK_ALL_MATCHING_KEY = "allMatching";

/**
 * Queues the export of the rows `ids` name, or of every row the list query
 * matches without `ids`, and answers the job to poll.
 *
 * @internal
 */
export const startExport = InterfaceFunction<
  // oxlint-disable-next-line eslint/max-params -- The runtime implements startExport with this positional interface signature.
  (
    thisObj: DataControllerInstance,
    ctx: RequestContext,
    listParams: Parameters.ListParameters,
    format?: string,
    delivery?: string,
    ids?: string[],
    user?: User,
  ) => { jobId: string; format: string; extension: string }
>();

/**
 * Where an export of this controller's table stands. `error` is set when the
 * job failed.
 *
 * @internal
 */
export const getExportStatus = InterfaceFunction<
  (
    thisObj: DataControllerInstance,
    ctx: RequestContext,
    exportId: string,
    user?: User,
  ) => {
    status: string;
    progress: number;
    error?: string;
  }
>();

/**
 * Streams the file of a completed export to the response.
 *
 * @internal
 */
export const downloadExport =
  InterfaceFunction<
    (
      thisObj: DataControllerInstance,
      ctx: RequestContext,
      exportId: string,
      user?: User,
    ) => void
  >();

/**
 * One reason a CSV import file was refused: the spreadsheet line it sits on
 * (the header is line 1, the first data row line 2), the column the header
 * names it by when one cell is at fault, and a translation key (or the text a
 * refusal of the table's own write carried) with its parameters.
 */
export type TableViewImportRefusal = {
  row: number;
  column?: string;
  reason: string;
  params?: Record<string, string | number>;
};

/** What `TableViewRoutes.Import` answers once every row is stored. */
export type TableViewImportResult = {
  created: number;
  /** The `rowIdKey` value of each created row, in file order. */
  ids: string[];
};

/** The most data rows one import file holds; a bigger file is refused whole. */
export const MAX_IMPORT_ROWS = 1000;

/** @internal */
export const readImportRows =
  InterfaceFunction<
    (
      thisObj: DataControllerInstance,
      ctx: RequestContext,
      csv: Buffer,
      user?: User,
    ) => Promise<TableViewImportRead>
  >();

/**
 * Deletes the rows stored at the table view's row id key, the rows its row
 * rules, audit and file promotion read, and answers how many it deleted.
 *
 * @internal
 */
export const deleteRows =
  InterfaceFunction<(...args: RowBulkOperationParams) => number>();

/**
 * Sets the archive field of the rows stored at the table view's row id key.
 *
 * @internal
 */
export const archiveRows = InterfaceFunction<
  (...args: RowBulkOperationParams) => {
    success: boolean;
    archivedCount: number;
  }
>();

/**
 * Clears the archive field of the rows stored at the table view's row id key.
 *
 * @internal
 */
export const restoreRows = InterfaceFunction<
  (...args: RowBulkOperationParams) => {
    success: boolean;
    restoredCount: number;
  }
>();

interface RuleValidationResult {
  eligibleIds: string[];
  rejectedIds: string[];
}

/**
 * Splits `ids` between the rows `rule` accepts and the ones it refuses. An id
 * no row has is in neither list. With `strictMode`, one refused row throws a
 * 400.
 *
 * @internal
 */
export const validateRowsAgainstRule =
  InterfaceFunction<
    (
      controller: DataControllerInstance,
      ids: string[],
      rule: RowActionRule | undefined,
      strictMode: boolean,
      idField: string,
    ) => Promise<RuleValidationResult>
  >();

/**
 * The row a guard is given: the one whose `idField` is `id`, or `undefined`
 * when there is none.
 *
 * @internal
 */
export const fetchRowForGuard =
  InterfaceFunction<
    (
      controller: DataControllerInstance,
      id: string,
      idField: string,
    ) => Promise<StoredRow | undefined>
  >();

import { HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import type { RequestContext } from "@antelopejs/interface-api";
import {
  type DataControllerInstance,
  DefaultRoutes,
} from "@antelopejs/interface-data-api";
import type { Validation } from "@antelopejs/interface-data-api/components";
import type { FieldValues } from "@antelopejs/interface-data-api/metadata";
import { z } from "zod";
import type { User } from "../../../auth/db";
import { isNumber, isString } from "../../../utils/internal/type-check";
import {
  readImportRows,
  type TableViewImportRefusal,
  type TableViewImportResult,
} from "../data-functions";
import { DEFAULT_ROW_ID_FIELD } from "../options";
import { CREATED_ROW } from "./audit";
import { refusedFieldsOfNewRow } from "./column-conditions";
import type { TableViewImportRow } from "./data-functions";
import { getTableViewMetaFor } from "./meta";

const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;
const REFUSAL_PREFIX = "$dms.refusals.table.";
const IMPORT_REFUSED = `${REFUSAL_PREFIX}import_refused`;
const MISSING_MANDATORY = `${REFUSAL_PREFIX}import_missing_mandatory`;
const INVALID_VALUE = `${REFUSAL_PREFIX}import_invalid_value`;
const ROW_REFUSED = `${REFUSAL_PREFIX}import_row_refused`;

/** The receiver of the import route: the table view's data controller. */
type ImportController = DataControllerInstance & {
  constructor: Parameters<typeof refusedFieldsOfNewRow>[0]["constructor"];
};

/** What an import runs on: the request, its file, and the route a row is created through. */
export interface ImportRun {
  controller: ImportController;
  ctx: RequestContext;
  csv: Buffer;
  user: User | undefined;
  /** The `new` route of the table view, run on one body: it answers the row it created. */
  createRow: (body: Validation.WrittenBody) => Promise<FieldValues>;
}

const refused = (refusals: TableViewImportRefusal[]): HTTPResult =>
  new HTTPResult(HTTP_BAD_REQUEST, {
    message: IMPORT_REFUSED,
    params: { count: refusals.length },
    refusals,
  });

const cellKey = (row: number, column: string | undefined): string =>
  `${row}:${column}`;

/**
 * What the `new` route would refuse in each row before it writes, but for the
 * cells the reader already refused (left out of their row, they would only
 * read as missing).
 */
async function refusalsOfRows(
  controller: ImportController,
  rows: readonly TableViewImportRow[],
  alreadyRefused: readonly TableViewImportRefusal[],
): Promise<TableViewImportRefusal[]> {
  const refusedCells = new Set(
    alreadyRefused.map(({ row, column }) => cellKey(row, column)),
  );
  const refusals: TableViewImportRefusal[] = [];
  for (const { line, body } of rows) {
    const { missing, invalid } = await refusedFieldsOfNewRow(controller, body);
    const reasons = [
      ...missing.map((column) => ({ column, reason: MISSING_MANDATORY })),
      ...invalid.map((column) => ({ column, reason: INVALID_VALUE })),
    ];
    for (const { column, reason } of reasons) {
      if (!refusedCells.has(cellKey(line, column))) {
        refusals.push({ row: line, column, reason });
      }
    }
  }
  return refusals;
}

/** A refusal body of the data API (the fields it names) or of the DMS (a message key and its parameters). */
const CreationRefusalBody = z.union([
  z.object({ code: z.string(), fields: z.array(z.string()) }),
  z.object({
    message: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  }),
]);

function creationRefusalBody(
  body: string,
): z.infer<typeof CreationRefusalBody> | undefined {
  try {
    const parsed = CreationRefusalBody.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The refusals of one row whose creation a route of the table view refused. */
function refusalsOfCreation(
  line: number,
  error: HTTPResult,
): TableViewImportRefusal[] {
  const body = error.getBody();
  const parsed = creationRefusalBody(body);
  if (parsed && "fields" in parsed) {
    const reason =
      parsed.code === "missing_mandatory_fields"
        ? MISSING_MANDATORY
        : INVALID_VALUE;
    return parsed.fields.map((column) => ({ row: line, column, reason }));
  }
  if (parsed) {
    const { message: reason, params } = parsed;
    return [{ row: line, reason, ...(params && { params }) }];
  }
  return [{ row: line, reason: body || ROW_REFUSED }];
}

function createdKey(created: FieldValues, idKey: string): string {
  const value = Object.hasOwn(created, idKey) ? created[idKey] : undefined;
  if (isString(value)) return value;
  if (isNumber(value)) return String(value);
  throw new HTTPResult(HTTP_SERVER_ERROR, {
    message: `The created row answers no ${idKey}.`,
  });
}

async function createRows(
  run: ImportRun,
  rows: readonly TableViewImportRow[],
): Promise<TableViewImportResult> {
  const { controller, ctx, createRow } = run;
  const idKey =
    getTableViewMetaFor(controller).options.rowIdKey || DEFAULT_ROW_ID_FIELD;
  const ids: string[] = [];
  const primaryKeys: string[] = [];
  for (const { line, body } of rows) {
    try {
      const created = await createRow(body);
      primaryKeys.push(CREATED_ROW.parse(created)._id);
      ids.push(createdKey(created, idKey));
    } catch (error) {
      if (primaryKeys.length > 0) {
        await DefaultRoutes.Delete.func.call(controller, ctx, {
          id: primaryKeys,
        });
      }
      if (IsHTTPResult(error) && error.getStatus() < HTTP_SERVER_ERROR) {
        throw refused(refusalsOfCreation(line, error));
      }
      throw error;
    }
  }
  return { created: ids.length, ids };
}

/**
 * Reads the file, checks every row against what the `new` route would refuse
 * before it writes, then creates the rows one after the other through the
 * route. A row the route still refuses deletes the rows created before it, each
 * by its primary key, so a refused import stores nothing and leaves alone a row
 * that shares their row id value.
 *
 * @internal
 */
export async function runImport(
  run: ImportRun,
): Promise<TableViewImportResult> {
  const { controller, ctx, csv, user } = run;
  const read = await readImportRows(controller, ctx, csv, user);
  const invalid = await refusalsOfRows(controller, read.rows, read.refusals);
  const refusals = [...read.refusals, ...invalid].sort(
    (first, second) => first.row - second.row,
  );
  if (refusals.length > 0) throw refused(refusals);
  return createRows(run, read.rows);
}

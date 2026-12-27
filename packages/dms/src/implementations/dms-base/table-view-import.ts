import type { RequestContext } from "@antelopejs/interface-api";
import { HTTPResult } from "@antelopejs/interface-api";
import {
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import type {
  DataAPIMeta,
  FieldValues,
} from "@antelopejs/interface-data-api/metadata";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  MAX_IMPORT_ROWS,
  type TableViewImportRefusal,
} from "@antelopejs/interface-dms/base/table-view";
import type {
  TableViewImportRead,
  TableViewImportRow,
} from "@antelopejs/interface-dms/base/table-view/internal/data-functions";
import { getTableViewMetaFor } from "@antelopejs/interface-dms/base/table-view/internal/meta";
import {
  type DataType,
  getDataTypeId,
} from "@antelopejs/interface-dms/base/data-types";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { ownValue, textOfSpreadsheetCell } from "../../utils";
import {
  type DecodedCell,
  decodeCell,
  type ImportColumn,
  type RowCells,
} from "./table-view-import-cells";
import {
  minorPriceColumns,
  type MinorPriceColumns,
  priceCurrencyColumn,
} from "./table-view-export-money";

const HTTP_BAD_REQUEST = 400;
const REFUSAL_PREFIX = "$dms.refusals.table.";
const PRICE_TYPE_ID = "price";
const HEADER_LINE = 1;
const BYTE_ORDER_MARK = "﻿";

/** One record of the file, with the spreadsheet line it starts on. */
interface CsvRecord {
  line: number;
  cells: string[];
}

type CsvRead =
  | { records: CsvRecord[]; refusal?: undefined }
  | { records?: undefined; refusal: TableViewImportRefusal };

const CsvEntries = z.array(
  z.object({
    record: z.array(z.string()),
    raw: z.string(),
  }),
);

const CsvFault = z.object({ code: z.string(), lines: z.number() });

const refusal = (
  row: number,
  name: string,
  rest: Pick<TableViewImportRefusal, "column" | "params"> = {},
): TableViewImportRefusal => ({
  row,
  reason: `${REFUSAL_PREFIX}${name}`,
  ...rest,
});

/** The parser keeps only the `\r` of the CRLF that ends a record or an empty line. */
const lineBreaks = (text: string): number =>
  (text.match(/\r\n?|\n/g) ?? []).length;

/** The records with the line each starts on: `raw` holds the empty lines skipped before it. */
function numberedRecords(entries: z.infer<typeof CsvEntries>): CsvRecord[] {
  let next = HEADER_LINE;
  return entries.map(({ record, raw }) => {
    const skipped = /^[\r\n]*/.exec(raw)?.[0] ?? "";
    const line = next + lineBreaks(skipped);
    next += lineBreaks(raw);
    return { line, cells: record.map(textOfSpreadsheetCell) };
  });
}

function readCsv(text: string): CsvRead {
  try {
    const entries = CsvEntries.parse(
      parse(text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text, {
        skip_empty_lines: true,
        raw: true,
      }),
    );
    return { records: numberedRecords(entries) };
  } catch (error) {
    const fault = CsvFault.safeParse(error);
    if (!fault.success) throw error;
    return { refusal: refusal(fault.data.lines, "import_malformed_csv") };
  }
}

/** The columns an import file may name: what the export writes. */
function exportedFields(meta: DataAPIMeta): ReadonlySet<string> {
  const exported = meta.pluck.export;
  if (!exported) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: `${REFUSAL_PREFIX}no_pluck_fields`,
      params: { pluckMode: "export" },
    });
  }
  return exported;
}

/** The fields the `new` route writes: the others an export holds are read and ignored. */
function settableFields(meta: DataAPIMeta): ReadonlySet<string> {
  const writable = meta.writable.new ?? meta.writable._default;
  return new Set(
    [...writable.props, ...writable.setters].map(([field]) => field),
  );
}

function headerRefusals(
  header: readonly string[],
  exported: ReadonlySet<string>,
): TableViewImportRefusal[] {
  const seen = new Set<string>();
  const refusals: TableViewImportRefusal[] = [];
  for (const column of header) {
    if (!exported.has(column)) {
      refusals.push(refusal(HEADER_LINE, "import_unknown_column", { column }));
    } else if (seen.has(column)) {
      refusals.push(
        refusal(HEADER_LINE, "import_duplicate_column", { column }),
      );
    }
    seen.add(column);
  }
  return refusals;
}

const columnType = (controller: DataControllerInstance, field: string) =>
  ownValue(getTableViewMetaFor(controller).columns, field)?.type;

const isPriceType = (type: DataType | undefined): type is DataType =>
  type !== undefined && getDataTypeId(type) === PRICE_TYPE_ID;

function importColumn(
  controller: DataControllerInstance,
  field: string,
  minorPrices: MinorPriceColumns,
): ImportColumn {
  const type = columnType(controller, field);
  return {
    field,
    type,
    minorCurrency: minorPrices.get(field),
    currencyColumn: isPriceType(type) ? priceCurrencyColumn(type) : undefined,
  };
}

const hasPriceColumn = (
  controller: DataControllerInstance,
  fields: readonly string[],
): boolean =>
  fields.some((field) => isPriceType(columnType(controller, field)));

const isRefused = (
  decoded: DecodedCell,
): decoded is Extract<DecodedCell, { reason: string }> => "reason" in decoded;

interface ImportHeader {
  names: string[];
  columns: ImportColumn[];
}

/** A data row of the file read: the row to create, or what refuses its cells. */
interface ReadRow {
  row: TableViewImportRow;
  refusals: TableViewImportRefusal[];
}

function readRow(
  { names, columns }: ImportHeader,
  { line, cells }: CsvRecord,
): ReadRow {
  const named: RowCells = new Map(
    names.map((name, index) => [name, cells[index] ?? ""]),
  );
  const body: FieldValues = {};
  const refusals: TableViewImportRefusal[] = [];
  for (const column of columns) {
    const decoded = decodeCell(column, named.get(column.field) ?? "", named);
    if (decoded === undefined) continue;
    if (isRefused(decoded)) {
      refusals.push({
        row: line,
        column: column.field,
        reason: decoded.reason,
        ...(decoded.params && { params: decoded.params }),
      });
    } else {
      body[column.field] = decoded.value;
    }
  }
  return { row: { line, body }, refusals };
}

/**
 * Reads a CSV file the table view's export wrote (or one of the same shape)
 * into the bodies of the rows to create: a header of exported field keys, then
 * one row per line. A column the `new` route cannot write is read and
 * ignored; an empty cell leaves its field out; every other cell is read back
 * as its data type's export wrote it.
 */
export async function readImportRows(
  controller: DataControllerInstance,
  ctx: RequestContext,
  csv: Buffer,
  user?: User,
): Promise<TableViewImportRead> {
  const meta = GetDataControllerMeta(controller);
  const exported = exportedFields(meta);
  const read = readCsv(csv.toString("utf8"));
  if (read.refusal) return { rows: [], refusals: [read.refusal] };
  const [head, ...dataRecords] = read.records;
  if (!head || dataRecords.length === 0) {
    return {
      rows: [],
      refusals: [refusal(HEADER_LINE, "import_no_rows")],
    };
  }
  const refusedHeader = headerRefusals(head.cells, exported);
  if (refusedHeader.length > 0) return { rows: [], refusals: refusedHeader };
  const overCap = dataRecords[MAX_IMPORT_ROWS];
  if (overCap) {
    return {
      rows: [],
      refusals: [
        refusal(overCap.line, "import_too_many_rows", {
          params: { max: MAX_IMPORT_ROWS },
        }),
      ],
    };
  }

  const settable = settableFields(meta);
  const fields = head.cells.filter((name) => settable.has(name));
  const minorPrices = hasPriceColumn(controller, fields)
    ? await minorPriceColumns(controller, ctx, user)
    : new Map<string, string>();
  const header: ImportHeader = {
    names: head.cells,
    columns: fields.map((field) =>
      importColumn(controller, field, minorPrices),
    ),
  };
  const rows: TableViewImportRow[] = [];
  const refusals: TableViewImportRefusal[] = [];
  for (const record of dataRecords) {
    const read = readRow(header, record);
    rows.push(read.row);
    refusals.push(...read.refusals);
  }
  return { rows, refusals };
}

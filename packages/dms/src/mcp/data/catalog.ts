import { z } from "zod";
import { JsonObjectSchema } from "../json";
import type { MemberReader } from "./as-member";
import { blockRows } from "./blocks";
import {
  DATA_PAGE_CONCURRENCY,
  DATA_PAGE_SIZE,
  EVERY_LANGUAGE,
  ROW_ID_FIELD,
  SITE_LAYOUT_PATH,
} from "./constants";
import { withExclusions } from "./exclusions";
import {
  type DatasetSource,
  type DataRow,
  DataRowSchema,
  type RowsQuery,
} from "./datasets";
import {
  type DataPage,
  type DataTable,
  PageLayoutSchema,
  readablePages,
  servedTables,
  SiteLayoutSchema,
} from "./layouts";
import { DataRefusal } from "./refusal";
import { rowsRequest } from "./rows-request";

const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;
const ARRAY_START_BYTES = 1;
const ROW_END_BYTES = 1;

export async function listPages(reader: MemberReader): Promise<DataPage[]> {
  return readablePages(await reader.get(SITE_LAYOUT_PATH, SiteLayoutSchema));
}

async function findPage(reader: MemberReader, path: string): Promise<DataPage> {
  const page = (await listPages(reader)).find((p) => p.path === path);
  if (page === undefined) throw new DataRefusal(HTTP_NOT_FOUND, "no_page");
  return page;
}

export async function tablesOf(
  reader: MemberReader,
  page: DataPage,
): Promise<DataTable[]> {
  const layout = await reader.get(page.layoutUrl, PageLayoutSchema);
  const excluded = await reader.excludedFields();
  return servedTables(layout).map((table) => withExclusions(table, excluded));
}

export async function describePage(
  reader: MemberReader,
  path: string,
): Promise<{ page: DataPage; tables: DataTable[] }> {
  const page = await findPage(reader, path);
  return { page, tables: await tablesOf(reader, page) };
}

/** A table of a page, as the page served to the member shows it. */
export async function findTable(
  reader: MemberReader,
  path: string,
  tableId: string,
): Promise<DataTable> {
  const { tables } = await describePage(reader, path);
  const table = tables.find((t) => t.id === tableId);
  if (table === undefined) throw new DataRefusal(HTTP_NOT_FOUND, "no_table");
  return table;
}

const ListAnswerSchema = z.object({
  results: z.array(DataRowSchema),
  total: z.number(),
  offset: z.number().optional().catch(undefined),
  limit: z.number().optional().catch(undefined),
});

/** One page of rows, as the member sees them. */
interface DataRows {
  rows: DataRow[];
  total: number;
  offset: number;
  limit?: number;
}

function project(row: DataRow, fields: Set<string>): DataRow {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => fields.has(key)),
  );
}

/** The fields a table's rows carry to an AI agent: its columns, and its id unless it is a block, but any a redacted column names. */
export function aiReadableFields(table: DataTable): Set<string> {
  const fields = new Set([
    ...(table.block === undefined ? [ROW_ID_FIELD] : []),
    ...table.columns.map((column) => column.field),
  ]);
  for (const column of table.columns) {
    if (column.redacted === true) fields.delete(column.field);
  }
  return fields;
}

async function answeredRows(
  reader: MemberReader,
  table: DataTable,
  pathAndQuery: string,
): Promise<z.infer<typeof ListAnswerSchema>> {
  if (table.block === undefined) {
    return reader.get(pathAndQuery, ListAnswerSchema, EVERY_LANGUAGE);
  }
  const answer = await reader.get(pathAndQuery, JsonObjectSchema);
  const results = blockRows(answer, table.block.arrangement);
  return { results, total: results.length };
}

/**
 * One page of a table view's rows through its own list route, or a source
 * table's route, as the member: only filters on the columns it serves, a sort
 * only on a sortable one, and only the fields of its listed columns that are
 * not redacted in each row, a `@Localized` one as its texts by language. A
 * source route that answers every row at once is sliced here.
 */
async function readTableRows(
  reader: MemberReader,
  table: DataTable,
  query: URLSearchParams,
): Promise<DataRows> {
  const request = rowsRequest(table, query);
  const answer = await answeredRows(reader, table, request.pathAndQuery);
  const fields = aiReadableFields(table);
  const { slice } = request;
  const results =
    slice === undefined
      ? answer.results
      : answer.results.slice(
          slice.offset,
          slice.limit === undefined ? undefined : slice.offset + slice.limit,
        );
  return {
    rows: results.map((row) => project(row, fields)),
    total: answer.total,
    offset: slice?.offset ?? answer.offset ?? 0,
    limit: slice?.limit ?? answer.limit,
  };
}

/** Rows read from `start` until `wanted` are read or the rows run out, and the matching total. */
export interface ReadRows {
  rows: DataRow[];
  total: number;
}

/** The bytes `rows` add to a JSON array: each row's JSON and the comma or bracket after it. */
function bytesInArray(rows: readonly DataRow[]): number {
  return rows.reduce(
    (bytes, row) =>
      bytes + Buffer.byteLength(JSON.stringify(row)) + ROW_END_BYTES,
    0,
  );
}

async function readPages(
  reader: MemberReader,
  table: DataTable,
  queryAt: RowsQuery,
  pages: Array<{ offset: number; limit: number }>,
  { rows, maxBytes }: { rows: DataRow[]; maxBytes: number },
): Promise<void> {
  let bytes = ARRAY_START_BYTES + bytesInArray(rows);
  for (let i = 0; i < pages.length; i += DATA_PAGE_CONCURRENCY) {
    if (bytes > maxBytes) return;
    const batch = pages.slice(i, i + DATA_PAGE_CONCURRENCY);
    const read = await Promise.all(
      batch.map(({ offset, limit }) =>
        readTableRows(reader, table, queryAt(offset, limit)),
      ),
    );
    for (const [index, page] of read.entries()) {
      rows.push(...page.rows);
      bytes += bytesInArray(page.rows);
      if (page.rows.length < (batch[index]?.limit ?? 0)) return;
    }
  }
}

/**
 * Reads a table's rows from `range.start` until `range.wanted` are read, their
 * JSON passes `range.bytes` or the rows run out. A source route that answers
 * every row at once is read once; a paged list route is read a page at a time, the pages past the first
 * {@link DATA_PAGE_CONCURRENCY} at once.
 */
export async function readRows(
  reader: MemberReader,
  table: DataTable,
  queryAt: RowsQuery,
  range: { start: number; wanted: number; bytes?: number },
): Promise<ReadRows> {
  if (table.source !== undefined && !table.source.paginate) {
    const whole = await readTableRows(
      reader,
      table,
      queryAt(range.start, range.wanted),
    );
    return { rows: whole.rows, total: whole.total };
  }
  const firstLimit = Math.min(DATA_PAGE_SIZE, range.wanted);
  const first = await readTableRows(
    reader,
    table,
    queryAt(range.start, firstLimit),
  );
  const rows = [...first.rows];
  if (first.rows.length < firstLimit) return { rows, total: first.total };
  const end = Math.min(range.start + range.wanted, first.total);
  const pages: Array<{ offset: number; limit: number }> = [];
  for (
    let offset = range.start + first.rows.length;
    offset < end;
    offset += DATA_PAGE_SIZE
  ) {
    pages.push({ offset, limit: Math.min(DATA_PAGE_SIZE, end - offset) });
  }
  await readPages(reader, table, queryAt, pages, {
    rows,
    maxBytes: range.bytes ?? Number.POSITIVE_INFINITY,
  });
  return { rows, total: first.total };
}

/**
 * Whether the member may still read a dataset's rows: its page still shows
 * them the table, no field the dataset holds is redacted since it was loaded,
 * and its list route still answers them a row for the query that loaded it.
 * A refusal of either answers false.
 *
 * @throws DataRefusal when the DMS fails or times out, or the workspace's
 * exclusions cannot be read, which says nothing of the member's access.
 */
export async function canStillRead(
  reader: MemberReader,
  source: DatasetSource,
): Promise<boolean> {
  try {
    const table = await findTable(reader, source.page, source.table);
    const readable = aiReadableFields(table);
    if (source.fields.some((field) => !readable.has(field))) return false;
    await readRows(reader, table, source.query, { start: 0, wanted: 1 });
    return true;
  } catch (error) {
    if (error instanceof DataRefusal && error.status < HTTP_SERVER_ERROR)
      return false;
    throw error;
  }
}

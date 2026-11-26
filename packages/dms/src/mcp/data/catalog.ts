import { z } from "zod";
import type { MemberReader } from "./as-member";
import { ROW_ID_FIELD, SITE_LAYOUT_PATH } from "./constants";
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

export async function listPages(reader: MemberReader): Promise<DataPage[]> {
  return readablePages(await reader.get(SITE_LAYOUT_PATH, SiteLayoutSchema));
}

async function findPage(reader: MemberReader, path: string): Promise<DataPage> {
  const page = (await listPages(reader)).find((p) => p.path === path);
  if (page === undefined) throw new DataRefusal(HTTP_NOT_FOUND, "no_page");
  return page;
}

export async function describePage(
  reader: MemberReader,
  path: string,
): Promise<{ page: DataPage; tables: DataTable[] }> {
  const page = await findPage(reader, path);
  const layout = await reader.get(page.layoutUrl, PageLayoutSchema);
  return { page, tables: servedTables(layout) };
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

const RowSchema = z.record(z.string(), z.json());
type Row = z.infer<typeof RowSchema>;

const ListAnswerSchema = z.object({
  results: z.array(RowSchema),
  total: z.number(),
  offset: z.number().optional().catch(undefined),
  limit: z.number().optional().catch(undefined),
});

/** One page of rows, as the member sees them. */
export interface DataRows {
  rows: Row[];
  total: number;
  offset: number;
  limit?: number;
}

function project(row: Row, fields: Set<string>): Row {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => fields.has(key)),
  );
}

/**
 * One page of a table view's rows through its own list route, or a source
 * table's route, as the member: only filters on the columns it serves, a sort
 * only on a sortable one, and only the fields of its listed columns in each
 * row. A source route that answers every row at once is sliced here.
 */
export async function readTableRows(
  reader: MemberReader,
  table: DataTable,
  query: URLSearchParams,
): Promise<DataRows> {
  const request = rowsRequest(table, query);
  const answer = await reader.get(request.pathAndQuery, ListAnswerSchema);
  const fields = new Set([ROW_ID_FIELD, ...table.columns.map((c) => c.field)]);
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

import { z } from "zod";
import type { McpMember } from "../member";
import { type MemberReader, memberReader } from "../data/as-member";
import {
  describePage,
  findTable,
  listPages,
  readTableRows,
} from "../data/catalog";
import {
  COMPUTE_MEMORY_BYTES,
  COMPUTE_RESULT_CHARS,
  COMPUTE_TIMEOUT_MS,
  DATA_COMPUTE_TOOL_NAME,
  DATA_DEFAULT_LIMIT,
  DATA_DESCRIBE_PAGE_TOOL_NAME,
  DATA_LIST_PAGES_TOOL_NAME,
  DATA_LOAD_TOOL_NAME,
  DATA_PAGE_SIZE,
  DATA_READ_ROWS_TOOL_NAME,
  DATA_ROW_CAP,
  DATASET_NAME_PATTERN,
  DATASET_SAMPLE_ROWS,
  DATASET_SESSION_ROW_CAP,
  DATASETS_EVICTED_MESSAGE,
  RESERVED_DATASET_NAMES,
} from "../data/constants";
import {
  createDatasetRegistry,
  type DataRow,
  DataRowSchema,
  type SessionDatasets,
} from "../data/datasets";
import type { DataPage, DataTable } from "../data/layouts";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { DataRefusal } from "../data/refusal";
import { runDataScript } from "../data/sandbox";
import {
  defineTool,
  type McpTool,
  type McpToolResult,
  textResult,
} from "../tool";

const SESSION_KEY_SEPARATOR = "\u0000";

const datasetRegistry = createDatasetRegistry();

const PAGE = z
  .string()
  .describe(
    `A page path from ${DATA_LIST_PAGES_TOOL_NAME}, e.g. \`/sales/orders\`.`,
  );
const TABLE = z
  .string()
  .describe(`A table id from ${DATA_DESCRIBE_PAGE_TOOL_NAME}.`);
const FILTER = z.object({
  field: z.string(),
  mode: z.string().describe("One of the filter modes the column accepts."),
  value: z.string().optional(),
});
const ARCHIVED = z
  .enum(["active", "archived"])
  .describe(
    "On a table with `hasArchive`: `active` (the default) or `archived` rows, never both.",
  );

/** How a table's rows are picked, as data_read_rows and data_load take it. */
const ROWS_SELECTION = {
  page: PAGE,
  table: TABLE,
  filters: z.array(FILTER).optional(),
  search: z.string().optional(),
  sortField: z.string().optional(),
  sortDirection: z.enum(["asc", "desc"]).optional(),
  archived: ARCHIVED.optional(),
};

const DATASET_NAME = z
  .string()
  .regex(DATASET_NAME_PATTERN)
  .refine((name) => !RESERVED_DATASET_NAMES.has(name), {
    message: "This name is a JavaScript word or global: pick another.",
  })
  .describe(
    `The dataset's name, the global it is under in ${DATA_COMPUTE_TOOL_NAME} scripts: a lowercase letter, then letters, digits or \`_\`.`,
  );

interface RowsSelection {
  page: string;
  table: string;
  filters?: Array<z.infer<typeof FILTER>>;
  search?: string;
  sortField?: string;
  sortDirection?: "asc" | "desc";
  archived?: z.infer<typeof ARCHIVED>;
}

const NO_MEMBER_ANSWER: DataFailure = {
  ok: false,
  error: {
    code: "no_member",
    detail: "This tool reads data as a member: call it with a member token.",
  },
};

interface DataFailure {
  ok: false;
  status?: number;
  error: { code?: string; error?: string; detail?: string };
}

interface PagesAnswer {
  pages: Array<Omit<DataPage, "layoutUrl">>;
}

interface DescribeAnswer {
  page: string;
  tables: Array<ReturnType<typeof describedTable>>;
}

interface RowsAnswer {
  rows: DataRow[];
  total: number;
  offset: number;
  isPartial: boolean;
}

interface LoadAnswer {
  name: string;
  rowCount: number;
  total: number;
  isPartial: boolean;
  columns: string[];
  samples: DataRow[];
}

interface ComputeAnswer {
  result: JsonValue;
  evicted?: string[];
  warning?: string;
}

/** What a data tool answers, as JSON whose `undefined` fields are left out. */
type DataAnswer =
  | DataFailure
  | PagesAnswer
  | DescribeAnswer
  | RowsAnswer
  | LoadAnswer
  | ComputeAnswer;

function failure(code: string, detail: string): DataFailure {
  return { ok: false, error: { code, detail } };
}

function refusalAnswer(refusal: DataRefusal): DataFailure {
  return {
    ok: false,
    status: refusal.status,
    error: { error: refusal.reason, detail: refusal.detail },
  };
}

/** A data tool's answer as JSON text; `undefined` fields are left out. */
function answerOf(value: DataAnswer): McpToolResult {
  return textResult(JSON.stringify(value), "ok" in value && !value.ok);
}

/**
 * Runs a read as the member, and answers a refusal as a failure the agent
 * reads: no member, a DMS route that refused, or a request the table cannot
 * answer.
 */
async function asMember(
  member: McpMember | undefined,
  read: (reader: MemberReader, member: McpMember) => Promise<DataAnswer>,
): Promise<McpToolResult> {
  if (member === undefined) return answerOf(NO_MEMBER_ANSWER);
  try {
    return answerOf(await read(memberReader(member), member));
  } catch (error) {
    if (error instanceof DataRefusal) return answerOf(refusalAnswer(error));
    throw error;
  }
}

function rowsQuery(selection: RowsSelection, offset: number, limit: number) {
  const query = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });
  if (selection.search !== undefined) query.set("search", selection.search);
  if (selection.archived !== undefined) {
    query.set("archived", selection.archived);
  }
  if (selection.sortField !== undefined) {
    query.set("sortKey", selection.sortField);
    query.set("sortDirection", selection.sortDirection ?? "asc");
  }
  for (const filter of selection.filters ?? []) {
    query.append(
      `filter_${filter.field}`,
      `${filter.mode}:${filter.value ?? ""}`,
    );
  }
  return query;
}

/**
 * Pages through the table's list route from `start` until `wanted` rows are
 * read or the rows run out.
 */
async function pageRows(
  reader: MemberReader,
  table: DataTable,
  selection: RowsSelection,
  range: { start: number; wanted: number },
): Promise<{ rows: DataRow[]; total: number }> {
  const rows: DataRow[] = [];
  let total = 0;
  while (rows.length < range.wanted) {
    const size = Math.min(DATA_PAGE_SIZE, range.wanted - rows.length);
    const page = await readTableRows(
      reader,
      table,
      rowsQuery(selection, range.start + rows.length, size),
    );
    total = page.total;
    rows.push(...page.rows);
    if (page.rows.length < size) break;
    if (range.start + rows.length >= total) break;
  }
  return { rows, total };
}

function describedTable({
  id,
  searchable,
  columns,
  archive,
  source,
}: DataTable) {
  return {
    id,
    searchable,
    columns,
    hasArchive: archive !== undefined,
    canViewArchived: archive?.canView,
    followsPeriod: source?.periodScope === undefined ? undefined : true,
  };
}

function columnsOf(rows: readonly DataRow[]): string[] {
  const fields = new Set<string>();
  for (const row of rows) {
    for (const field of Object.keys(row)) fields.add(field);
  }
  return [...fields];
}

/** The datasets of the caller's MCP session, kept apart from every other member's. */
function datasetsOf(
  member: McpMember,
  sessionId: string | undefined,
): SessionDatasets {
  return datasetRegistry.of(
    [String(member.user._id), member.tenantId, sessionId ?? ""].join(
      SESSION_KEY_SEPARATOR,
    ),
  );
}

const listPagesTool = defineTool({
  name: DATA_LIST_PAGES_TOOL_NAME,
  title: "List data pages",
  description:
    "Lists the pages of the dashboard the member may open, each with its path, title and description. Titles starting with `$` are translation keys: read them as the words they name.",
  effect: "data",
  readOnly: true,
  input: z.object({}),
  run: (_args, _sessionId, _client, member) =>
    asMember(member, async (reader) => ({
      pages: (await listPages(reader)).map(
        ({ layoutUrl: _url, ...page }) => page,
      ),
    })),
});

const describePageTool = defineTool({
  name: DATA_DESCRIBE_PAGE_TOOL_NAME,
  title: "Describe a data page",
  description:
    "Lists the tables a page shows the member, each with its id, whether it can be searched, and its columns: the field, header, type, whether it can be sorted, and the filter modes it accepts. `hasArchive` marks a table that keeps archived rows apart, and `canViewArchived` whether the member may read them. `followsPeriod` marks a table whose rows follow a period picked on the page: the data tools read its default period, so say so.",
  effect: "data",
  readOnly: true,
  input: z.object({ page: PAGE }),
  run: ({ page }, _sessionId, _client, member) =>
    asMember(member, async (reader) => {
      const described = await describePage(reader, page);
      return {
        page: described.page.path,
        tables: described.tables.map(describedTable),
      };
    }),
});

const readRowsTool = defineTool({
  name: DATA_READ_ROWS_TOOL_NAME,
  title: "Read table rows",
  description: `Shows a few rows of one table, exactly as the member sees them on that page: only its columns, and only the rows the member may list. Use it to look at examples, never to count, sum or average: load the rows with ${DATA_LOAD_TOOL_NAME} and compute with ${DATA_COMPUTE_TOOL_NAME} instead. Filter with \`filters\` ({ field, mode, value } using a mode the column accepts), search with \`search\`, sort on a sortable column; a filter, search or sort the table does not serve is refused. On a table with \`hasArchive\`, \`archived: "archived"\` reads the archived rows instead of the active ones. Up to ${DATA_ROW_CAP} rows per call, paged from \`offset\`; \`total\` is the number of matching rows.`,
  effect: "data",
  readOnly: true,
  input: z.object({
    ...ROWS_SELECTION,
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(DATA_ROW_CAP).optional(),
  }),
  run: (args, _sessionId, _client, member) =>
    asMember(member, async (reader) => {
      const table = await findTable(reader, args.page, args.table);
      const start = args.offset ?? 0;
      const wanted = Math.min(args.limit ?? DATA_DEFAULT_LIMIT, DATA_ROW_CAP);
      const read = await pageRows(reader, table, args, { start, wanted });
      return {
        rows: read.rows,
        total: read.total,
        offset: start,
        isPartial: start > 0 || start + read.rows.length < read.total,
      };
    }),
});

const loadTool = defineTool({
  name: DATA_LOAD_TOOL_NAME,
  title: "Load a dataset",
  description: `Loads the rows of one table, exactly as ${DATA_READ_ROWS_TOOL_NAME} reads them, into a dataset named \`name\` that ${DATA_COMPUTE_TOOL_NAME} scripts can use; loading a name again replaces that dataset. Filter, search, sort and pick \`archived\` rows as in ${DATA_READ_ROWS_TOOL_NAME}; \`limit\` caps the rows loaded. The rows are not shown: the answer gives the row count, the matching \`total\`, the column fields and at most ${DATASET_SAMPLE_ROWS} sample rows. This session's datasets hold at most ${DATASET_SESSION_ROW_CAP} rows together, and a dataset unused for a while may be dropped to free memory: a script then fails naming it, and it must be loaded again. When \`isPartial\` is true the dataset does not hold every matching row: say what the answer covers, or narrow the load.`,
  effect: "data",
  readOnly: true,
  input: z.object({
    name: DATASET_NAME,
    ...ROWS_SELECTION,
    limit: z.number().int().min(1).max(DATASET_SESSION_ROW_CAP).optional(),
  }),
  run: (args, sessionId, _client, member) =>
    asMember(member, async (reader, caller) => {
      const datasets = datasetsOf(caller, sessionId);
      const room = datasets.room(args.name);
      if (room === 0) {
        return failure(
          "dataset_cap",
          `This session's datasets already hold ${DATASET_SESSION_ROW_CAP} rows: load again under the name of a dataset you no longer need.`,
        );
      }
      const table = await findTable(reader, args.page, args.table);
      const wanted = Math.min(args.limit ?? room, room);
      const read = await pageRows(reader, table, args, { start: 0, wanted });
      const rows = z.array(DataRowSchema).parse(read.rows);
      const rowCount = datasets.put(args.name, rows);
      return {
        name: args.name,
        rowCount,
        total: read.total,
        isPartial: rowCount < read.total,
        columns: columnsOf(rows),
        samples: rows.slice(0, DATASET_SAMPLE_ROWS),
      };
    }),
});

const computeTool = defineTool({
  name: DATA_COMPUTE_TOOL_NAME,
  title: "Compute over datasets",
  description: `Runs JavaScript over the datasets loaded with ${DATA_LOAD_TOOL_NAME} and returns its result. \`code\` is the body of an async function: end it with \`return <value>\`; the value is returned as JSON, at most ${COMPUTE_RESULT_CHARS} characters, so aggregate rather than return rows. Each dataset is a global array of plain row objects under its name, and \`datasets\` maps every name to its array; each run starts from a fresh copy. Pure computation only: no network, files, modules, timers or console. Limits: ${COMPUTE_TIMEOUT_MS / 1000} s, ${COMPUTE_MEMORY_BYTES / 1024 / 1024} MB. Never paste data into the script: load it.`,
  effect: "data",
  readOnly: true,
  input: z.object({
    code: z
      .string()
      .min(1)
      .describe(
        "The body of an async function over the loaded datasets, ending in `return <value>`.",
      ),
  }),
  run: ({ code }, sessionId, _client, member) =>
    asMember(member, async (_reader, caller) => {
      const datasets = datasetsOf(caller, sessionId);
      const outcome = await runDataScript(datasets.all(), code);
      const evicted = datasets.evicted();
      if (outcome.ok) {
        return evicted.length === 0
          ? { result: outcome.value }
          : {
              result: outcome.value,
              evicted: [...evicted],
              warning: DATASETS_EVICTED_MESSAGE,
            };
      }
      return failure(
        "script_failed",
        evicted.length === 0
          ? outcome.error
          : `${outcome.error} ${DATASETS_EVICTED_MESSAGE} ${evicted.join(", ")}`,
      );
    }),
});

/**
 * The tools a member token reaches: the pages, tables and rows the member may
 * see, read through the DMS's own routes as that member, and a sandbox
 * computing over the rows a session loaded.
 */
export const DATA_TOOLS: readonly McpTool[] = [
  listPagesTool,
  describePageTool,
  readRowsTool,
  loadTool,
  computeTool,
];

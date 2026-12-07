import { z } from "zod";
import { readWorkspaceAiDataSettings } from "../../db";
import type { McpMember } from "../member";
import { type MemberReader, memberReader } from "../data/as-member";
import {
  aiReadableFields,
  canStillRead,
  describePage,
  findTable,
  listPages,
  readRows,
} from "../data/catalog";
import {
  COMPUTE_MEMORY_BYTES,
  COMPUTE_RESULT_CHARS,
  COMPUTE_TIMEOUT_MS,
  DATA_COMPUTE_TOOL_NAME,
  DATA_DESCRIBE_PAGE_TOOL_NAME,
  DATA_LIST_PAGES_TOOL_NAME,
  DATA_LOAD_TOOL_NAME,
  DATA_READ_ROWS_TOOL_NAME,
  DATA_ROW_CAP,
  DATASET_NAME_PATTERN,
  DATASET_SESSION_BYTE_CAP,
  DATASET_SESSION_IDLE_MS,
  DATASET_SESSION_ROW_CAP,
  DATASETS_EVICTED_MESSAGE,
  DATASETS_REVOKED_MESSAGE,
  STRICT_COMPUTE_NOTES,
  STRICT_LOAD_NOTES,
} from "../data/constants";
import {
  createDatasetRegistry,
  type DatasetSource,
  type DataRow,
  isReservedDatasetName,
  type RowsQuery,
  type SessionDatasets,
} from "../data/datasets";
import type { DataPage, DataTable } from "../data/layouts";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { DataRefusal } from "../data/refusal";
import { type JsonType, jsonTypeOf } from "../data/json-type";
import { runDataScript, type SandboxOutcome } from "../data/sandbox";
import {
  type DatasetNotices,
  strictDeliveryOf,
  strictResult,
} from "../data/strict-answer";
import {
  defineTool,
  type McpTool,
  type McpToolResult,
  textResult,
} from "../tool";

const SESSION_KEY_SEPARATOR = "\u0000";
const BYTES_PER_MEGABYTE = 1024 * 1024;
const MILLISECONDS_PER_MINUTE = 60_000;

function megabytes(bytes: number): number {
  return bytes / BYTES_PER_MEGABYTE;
}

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
  .refine((name) => !isReservedDatasetName(name), {
    message:
      "This name is a JavaScript word, a global or an object's own member: pick another.",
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

/** What data_load is asked: the rows to load, the dataset's name and the most rows it may hold. */
interface LoadRequest extends RowsSelection {
  name: string;
  limit?: number;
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

/**
 * A loaded dataset's column: its field, the DMS type its table declares for
 * it, whether it holds texts by language, and the JSON types its loaded
 * values hold.
 */
interface LoadedColumn {
  field: string;
  type?: string;
  localized?: true;
  valueTypes: JsonType[];
}

/** What data_load answers: the dataset's shape, and none of its values. */
interface LoadAnswer {
  name: string;
  rowCount: number;
  total: number;
  isPartial: boolean;
  columns: LoadedColumn[];
}

interface ComputeAnswer extends DatasetNotices {
  result: JsonValue;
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
 * answer. The read answers the whole result, for a tool whose answer is not a
 * single block of JSON.
 */
async function asMemberResult(
  member: McpMember | undefined,
  read: (reader: MemberReader, member: McpMember) => Promise<McpToolResult>,
): Promise<McpToolResult> {
  if (member === undefined) return answerOf(NO_MEMBER_ANSWER);
  try {
    return await read(memberReader(member), member);
  } catch (error) {
    if (error instanceof DataRefusal) return answerOf(refusalAnswer(error));
    throw error;
  }
}

/** {@link asMemberResult} for a read whose answer is one block of JSON. */
function asMember(
  member: McpMember | undefined,
  read: (reader: MemberReader, member: McpMember) => Promise<DataAnswer>,
): Promise<McpToolResult> {
  return asMemberResult(member, async (reader, caller) =>
    answerOf(await read(reader, caller)),
  );
}

function rowsQuery(selection: RowsSelection): RowsQuery {
  return (offset, limit) => {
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
  };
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

/**
 * The columns of a loaded dataset: the table's listed columns, then any other
 * field its rows hold, each with the JSON types of its values. Never a value.
 */
function columnsOf(table: DataTable, rows: readonly DataRow[]): LoadedColumn[] {
  const valueTypes = new Map<string, Set<JsonType>>(
    table.columns
      .filter((column) => column.redacted !== true)
      .map((column) => [column.field, new Set()]),
  );
  for (const row of rows) {
    for (const [field, value] of Object.entries(row)) {
      const types = valueTypes.get(field) ?? new Set();
      types.add(jsonTypeOf(value));
      valueTypes.set(field, types);
    }
  }
  const declared = new Map(
    table.columns.map((column) => [column.field, column]),
  );
  return [...valueTypes].map(([field, types]) => ({
    field,
    type: declared.get(field)?.type,
    localized: declared.get(field)?.localized,
    valueTypes: [...types].sort(),
  }));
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

/**
 * Drops the datasets whose rows the member may no longer read, as the DMS
 * answers now: their role, page or membership changed since they were loaded.
 * Answers their names.
 */
async function dropRevoked(
  reader: MemberReader,
  datasets: SessionDatasets,
): Promise<string[]> {
  const revoked: string[] = [];
  for (const [name, source] of datasets.sources()) {
    if (!(await canStillRead(reader, source))) revoked.push(name);
  }
  datasets.drop(revoked);
  return revoked;
}

function noticesOf(
  evicted: readonly string[],
  revoked: readonly string[],
): DatasetNotices {
  const notices: DatasetNotices = {};
  const warnings: string[] = [];
  if (evicted.length > 0) {
    notices.evicted = [...evicted];
    warnings.push(`${DATASETS_EVICTED_MESSAGE} ${evicted.join(", ")}`);
  }
  if (revoked.length > 0) {
    notices.revoked = [...revoked];
    warnings.push(`${DATASETS_REVOKED_MESSAGE} ${revoked.join(", ")}`);
  }
  if (warnings.length > 0) notices.warning = warnings.join(" ");
  return notices;
}

/** What data_compute answers a member of a workspace that is not strict: the result itself, or the script's failure. */
function plainComputeAnswer(
  outcome: SandboxOutcome,
  notices: DatasetNotices,
): ComputeAnswer | DataFailure {
  if (outcome.ok) return { result: outcome.value, ...notices };
  return failure(
    "script_failed",
    notices.warning === undefined
      ? outcome.error
      : `${outcome.error} ${notices.warning}`,
  );
}

/**
 * Loads the rows `request` picks into the session's datasets, and answers
 * what a workspace that is not strict is told of them: the dataset's counts
 * and columns, or that the session's datasets are full.
 */
async function loadRows(
  reader: MemberReader,
  datasets: SessionDatasets,
  request: LoadRequest,
): Promise<LoadAnswer | DataFailure> {
  const room = datasets.room(request.name);
  if (room.rows === 0 || room.bytes === 0) {
    return failure(
      "dataset_cap",
      `This session's datasets already hold ${DATASET_SESSION_ROW_CAP} rows or ${megabytes(DATASET_SESSION_BYTE_CAP)} MB: load again under the name of a dataset you no longer need.`,
    );
  }
  const table = await findTable(reader, request.page, request.table);
  const wanted = Math.min(request.limit ?? room.rows, room.rows);
  const read = await readRows(reader, table, rowsQuery(request), {
    start: 0,
    wanted,
  });
  const source: DatasetSource = {
    page: request.page,
    table: request.table,
    query: rowsQuery(request),
    fields: [...aiReadableFields(table)],
  };
  const rowCount = datasets.put(request.name, read.rows, source);
  const kept = read.rows.slice(0, rowCount);
  return {
    name: request.name,
    rowCount,
    total: read.total,
    isPartial: rowCount < read.total,
    columns: columnsOf(table, kept),
  };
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
    "Lists the tables a page shows the member, each with its id, whether it can be searched, and its columns: the field, header, type, whether it can be sorted, and the filter modes it accepts. `hasArchive` marks a table that keeps archived rows apart, and `canViewArchived` whether the member may read them. `followsPeriod` marks a table whose rows follow a period picked on the page: the data tools read its default period, so say so. A `redacted` column is hidden from AI by the project or the workspace: no tool reads its values, filters, sorts or searches on it, and a table with one cannot be searched; tell the user it is hidden rather than guess it.",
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
  description: `Shows the member rows they asked to see, exactly as the member sees them on that page: only its columns that are not \`redacted\`, and only the rows the member may list. Every row it returns leaves the DMS for the AI provider: call it only when the user asks to see specific rows, never to explore a table, look at examples, count, sum or average. For anything computed, load the rows with ${DATA_LOAD_TOOL_NAME} and compute with ${DATA_COMPUTE_TOOL_NAME} instead; ${DATA_DESCRIBE_PAGE_TOOL_NAME} and ${DATA_LOAD_TOOL_NAME} already give a table's columns and types. Filter with \`filters\` ({ field, mode, value } using a mode the column accepts), search with \`search\`, sort on a sortable column; a filter, search or sort the table does not serve is refused. On a table with \`hasArchive\`, \`archived: "archived"\` reads the archived rows instead of the active ones. Up to ${DATA_ROW_CAP} rows per call, paged from \`offset\`; \`total\` is the number of matching rows.`,
  effect: "data",
  readOnly: true,
  available: async (member) =>
    !(await readWorkspaceAiDataSettings(member.tenantId)).strict,
  input: z.object({
    ...ROWS_SELECTION,
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(DATA_ROW_CAP).optional(),
  }),
  run: (args, _sessionId, _client, member) =>
    asMember(member, async (reader) => {
      const table = await findTable(reader, args.page, args.table);
      const start = args.offset ?? 0;
      const wanted = Math.min(args.limit ?? DATA_ROW_CAP, DATA_ROW_CAP);
      const read = await readRows(reader, table, rowsQuery(args), {
        start,
        wanted,
      });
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
  description: `Loads the rows of one table, exactly as ${DATA_READ_ROWS_TOOL_NAME} reads them, into a dataset named \`name\` that ${DATA_COMPUTE_TOOL_NAME} scripts can use; loading a name again replaces that dataset. Filter, search, sort and pick \`archived\` rows as in ${DATA_READ_ROWS_TOOL_NAME}; \`limit\` caps the rows loaded. The rows stay in the DMS and are never shown: the answer gives the row count, the matching \`total\`, and each column's field, its DMS \`type\` and the JSON \`valueTypes\` its values hold, which is what a ${DATA_COMPUTE_TOOL_NAME} script needs. A \`localized\` column, as ${DATA_DESCRIBE_PAGE_TOOL_NAME} also marks it, holds a translated text: each row, in ${DATA_READ_ROWS_TOOL_NAME} too, gives it as its texts by language code, such as \`{"en":"Shoes","fr":"Chaussures"}\`, and the table neither sorts nor filters on it, so sort, filter and group on it in ${DATA_COMPUTE_TOOL_NAME}, reading the user's language, else another language the row has. This session's datasets hold at most ${DATASET_SESSION_ROW_CAP} rows and ${megabytes(DATASET_SESSION_BYTE_CAP)} MB of JSON together; they are dropped after ${DATASET_SESSION_IDLE_MS / MILLISECONDS_PER_MINUTE} minutes unused, and a dataset unused for a while may be dropped sooner to free memory: a script then fails naming it, and it must be loaded again. When \`isPartial\` is true the dataset does not hold every matching row: say what the answer covers, or narrow the load. In a workspace in strict mode the answer gives none of the counts, \`isPartial\` or \`columns\`: they go to the user, in their chat when their client shows it, and the rows hold \`_id\` and the fields of the columns ${DATA_DESCRIBE_PAGE_TOOL_NAME} lists that are not redacted.`,
  effect: "data",
  readOnly: true,
  input: z.object({
    name: DATASET_NAME,
    ...ROWS_SELECTION,
    limit: z.number().int().min(1).max(DATASET_SESSION_ROW_CAP).optional(),
  }),
  run: (args, sessionId, _client, member, channel) =>
    asMemberResult(member, async (reader, caller) => {
      const plain = await loadRows(reader, datasetsOf(caller, sessionId), args);
      if (
        "ok" in plain ||
        !(await readWorkspaceAiDataSettings(caller.tenantId)).strict
      ) {
        return answerOf(plain);
      }
      return strictResult(
        STRICT_LOAD_NOTES,
        strictDeliveryOf(channel),
        JSON.stringify(plain),
      );
    }),
});

const computeTool = defineTool({
  name: DATA_COMPUTE_TOOL_NAME,
  title: "Compute over datasets",
  description: `Runs JavaScript over the datasets loaded with ${DATA_LOAD_TOOL_NAME} and returns its result. \`code\` is the body of an async function: end it with \`return <value>\`; the value is returned as JSON, at most ${COMPUTE_RESULT_CHARS} characters, and leaves the DMS for the AI provider. Return the answer itself: an aggregate (a count, a sum, a grouping, a top few), or only the rows the user asked to see. Never return a whole dataset, nor rows to read or explore yourself: compute what you need in the script. Each dataset is a global array of plain row objects under its name, and \`datasets\` maps every name to its array; each run starts from a fresh copy. Pure computation only: no network, files, modules, timers or console. Limits: ${COMPUTE_TIMEOUT_MS / 1000} s, ${COMPUTE_MEMORY_BYTES / 1024 / 1024} MB. Never paste data into the script: load it. In a workspace in strict mode the answer is the same whatever the script returns or throws: the result, or the error it failed with, goes to the user in their chat when their client shows it, never to you, and only a script that does not compile answers its error.`,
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
  run: ({ code }, sessionId, _client, member, channel) =>
    asMemberResult(member, async (reader, caller) => {
      const datasets = datasetsOf(caller, sessionId);
      const revoked = await dropRevoked(reader, datasets);
      const outcome = await runDataScript(datasets.all(), code);
      const notices = noticesOf(datasets.evicted(), revoked);
      const plain = plainComputeAnswer(outcome, notices);
      if (
        (!outcome.ok && outcome.stage === "compile") ||
        !(await readWorkspaceAiDataSettings(caller.tenantId)).strict
      ) {
        return answerOf(plain);
      }
      return strictResult(
        STRICT_COMPUTE_NOTES,
        strictDeliveryOf(channel),
        JSON.stringify(plain),
        notices,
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

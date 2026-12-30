import { DataRefusal } from "./refusal";
import { type MemberReader } from "./as-member";
import { aiReadableFields, readRows } from "./catalog";
import {
  COMPUTE_TIMEOUT_MS,
  DATASET_SESSION_BYTE_CAP,
  DATASET_SESSION_ROW_CAP,
  DATASETS_EVICTED_MESSAGE,
  DATASETS_REVOKED_MESSAGE,
  PERIOD_QUERY_KEYS,
  STRICT_COMPUTE_ANSWER_MS,
  STRICT_COMPUTE_NOTES,
  STRICT_LOAD_NOTES,
  type StrictDelivery,
} from "./constants";
import type {
  DataRow,
  DatasetSource,
  RowsQuery,
  SessionDatasets,
} from "./datasets";
import type { DataPage, DataTable } from "./layouts";
import { columnsOf, type LoadedColumn } from "./loaded-columns";
import {
  compileDataScript,
  runDataScript,
  type SandboxOutcome,
} from "./sandbox";
import { type DatasetNotices, strictResult } from "./strict-answer";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { type McpToolResult, textResult } from "../tool";

const BYTES_PER_MEGABYTE = 1024 * 1024;

export function megabytes(bytes: number): number {
  return bytes / BYTES_PER_MEGABYTE;
}

/** What data_list_pages answers. */
interface PagesAnswer {
  pages: Array<Omit<DataPage, "layoutUrl">>;
}

/** What data_describe_page answers. */
interface DescribeAnswer {
  page: string;
  tables: Array<ReturnType<typeof describedTable>>;
}

/** What data_read_rows answers. */
interface RowsAnswer {
  rows: DataRow[];
  total: number;
  offset: number;
  isPartial: boolean;
}

/** What a data tool answers, as JSON whose `undefined` fields are left out. */
export type DataAnswer =
  | DataFailure
  | PagesAnswer
  | DescribeAnswer
  | RowsAnswer
  | LoadAnswer
  | ComputeAnswer;

function describedBlock({ caption, block }: DataTable) {
  if (block === undefined) return undefined;
  return {
    title: caption,
    block: block.type,
    description: block.description,
    figures: block.figures,
    defaultPeriod: block.period,
    unreadable: block.refusal,
  };
}

/** A table as data_describe_page lists it. */
export function describedTable(table: DataTable) {
  const { id, searchable, columns, archive, source } = table;
  return {
    id,
    ...describedBlock(table),
    searchable,
    columns,
    hasArchive: archive !== undefined,
    canViewArchived: archive?.canView,
    followsPeriod: source?.periodScope === undefined ? undefined : true,
  };
}

/** A data tool's answer as JSON text; `undefined` fields are left out. */
export function answerOf(value: DataAnswer): McpToolResult {
  return textResult(JSON.stringify(value), "ok" in value && !value.ok);
}

/** How a table's rows are picked, as data_read_rows and data_load take it. */
export interface RowsSelection {
  page: string;
  table: string;
  filters?: Array<{ field: string; mode: string; value?: string }>;
  search?: string;
  sortField?: string;
  sortDirection?: "asc" | "desc";
  archived?: "active" | "archived";
  period?: RowsPeriod;
}

/** The period a block's figures are read over, as its page's selector would send it. */
export type RowsPeriod = Partial<
  Record<(typeof PERIOD_QUERY_KEYS)[number], string>
>;

/**
 * `selection` with its period read in `timeZone`, the one of the member's
 * profile, unless the period names its own. Without a period or a time zone
 * it stays as it is.
 */
export function inTimeZone<T extends RowsSelection>(
  selection: T,
  timeZone: string | null | undefined,
): T {
  if (!selection.period || !timeZone) return selection;
  return { ...selection, period: { timeZone, ...selection.period } };
}

/** What data_load is asked: the rows to load, the dataset's name and the most rows it may hold. */
export interface LoadRequest extends RowsSelection {
  name: string;
  limit?: number;
}

/** A data tool's refusal, answered as a failure the agent reads. */
export interface DataFailure {
  ok: false;
  status?: number;
  error: { code?: string; error?: string; detail?: string };
}

/** What data_load answers: the dataset's shape, and none of its values. */
export interface LoadAnswer {
  name: string;
  rowCount: number;
  total: number;
  isPartial: boolean;
  columns: LoadedColumn[];
}

/** What data_compute answers a workspace that is not strict. */
export interface ComputeAnswer extends DatasetNotices {
  result: JsonValue;
}

export function failure(code: string, detail: string): DataFailure {
  return { ok: false, error: { code, detail } };
}

/** A refusal as the failure a data tool answers. */
export function refusalAnswer(refusal: DataRefusal): DataFailure {
  return {
    ok: false,
    status: refusal.status,
    error: { error: refusal.reason, detail: refusal.detail },
  };
}

/** The list route query that reads rows `selection` picks, from `offset`, `limit` at a time. */
export function rowsQuery(selection: RowsSelection): RowsQuery {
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
    for (const key of PERIOD_QUERY_KEYS) {
      const bound = selection.period?.[key];
      if (bound !== undefined) query.set(key, bound);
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

/** The datasets a run could not read, named as a workspace that is not strict names them. */
export function noticesOf(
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

/** What data_compute answers while Read reaches rows: the result itself, or the script's failure. */
export function plainComputeAnswer(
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
 * What data_compute answers the model. A workspace that is not strict gets the
 * plain answer. A strict workspace's model gets one block whatever the run
 * came to, the refusal of a busy sandbox and the datasets evicted to free
 * memory included, since each follows from the rows loaded or from how long
 * scripts ran; only a script that does not compile answers its error, and the
 * datasets the member may no longer read are named, as the member's role
 * decides them. The user gets the plain answer.
 *
 * @param run What the script came to, or the refusal that it never ran.
 */
export function computeResult(
  strict: boolean,
  delivery: StrictDelivery,
  run: SandboxOutcome | DataRefusal,
  evicted: readonly string[],
  revoked: readonly string[],
): McpToolResult {
  const forModel = noticesOf([], revoked);
  const plain =
    run instanceof DataRefusal
      ? refusalAnswer(run)
      : plainComputeAnswer(run, noticesOf(evicted, revoked));
  if (!strict) return answerOf(plain);
  if (!(run instanceof DataRefusal) && !run.ok && run.stage === "compile") {
    return answerOf(plainComputeAnswer(run, forModel));
  }
  return strictResult(
    STRICT_COMPUTE_NOTES,
    delivery,
    JSON.stringify(plain),
    forModel,
  );
}

async function runStrict(
  datasets: ReadonlyMap<string, string>,
  code: string,
): Promise<SandboxOutcome | DataRefusal> {
  const deadline = Date.now() + COMPUTE_TIMEOUT_MS;
  try {
    const compiled = await compileDataScript(code, deadline);
    if (!compiled.ok) return compiled;
    return await runDataScript(datasets, code, false, deadline);
  } catch (error) {
    if (error instanceof DataRefusal) return error;
    throw error;
  }
}

/**
 * Runs the script. A strict workspace's call compiles the script on a thread
 * of its own before it asks for one that runs scripts, so a script that does
 * not compile is answered its error whether or not those are busy. It never
 * queues for a run thread and answers its refusal as the run, and it answers
 * only after {@link STRICT_COMPUTE_ANSWER_MS} from its start whatever came of
 * the script, so neither the answer nor its timing measures how long this or
 * other scripts ran.
 */
export async function runScript(
  datasets: ReadonlyMap<string, string>,
  code: string,
  strict: boolean,
): Promise<SandboxOutcome | DataRefusal> {
  if (!strict) return await runDataScript(datasets, code);
  const answerAt = Date.now() + STRICT_COMPUTE_ANSWER_MS;
  try {
    return await runStrict(datasets, code);
  } finally {
    for (
      let left = answerAt - Date.now();
      left > 0;
      left = answerAt - Date.now()
    ) {
      await new Promise((resolve) => setTimeout(resolve, left));
    }
  }
}

/**
 * What data_load answers the model: the plain answer in a workspace that is
 * not strict, else one block whatever the load came to, the refusal that the
 * session's datasets are full included, since the rows the member's filters
 * matched decide it.
 */
export function loadResult(
  strict: boolean,
  delivery: StrictDelivery,
  plain: LoadAnswer | DataFailure,
): McpToolResult {
  if (!strict) return answerOf(plain);
  return strictResult(STRICT_LOAD_NOTES, delivery, JSON.stringify(plain));
}

/**
 * Loads the rows `request` picks into the session's datasets, and answers
 * what a workspace that is not strict is told of them: the dataset's counts
 * and columns, or that the session's datasets are full. A strict workspace's
 * full session still reads one row first, so a request the table refuses is
 * refused the same whether the session is full or not.
 */
export async function loadRows(
  reader: MemberReader,
  datasets: SessionDatasets,
  table: DataTable,
  request: LoadRequest,
  strict: boolean,
): Promise<LoadAnswer | DataFailure> {
  const room = datasets.room(request.name);
  if (room.rows === 0 || room.bytes === 0) {
    if (strict) {
      await readRows(reader, table, rowsQuery(request), {
        start: 0,
        wanted: 1,
      });
    }
    return failure(
      "dataset_cap",
      `This session's datasets already hold ${DATASET_SESSION_ROW_CAP} rows or ${megabytes(DATASET_SESSION_BYTE_CAP)} MB: load again under the name of a dataset you no longer need.`,
    );
  }
  const wanted = Math.min(request.limit ?? room.rows, room.rows);
  const read = await readRows(reader, table, rowsQuery(request), {
    start: 0,
    wanted,
    bytes: room.bytes,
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

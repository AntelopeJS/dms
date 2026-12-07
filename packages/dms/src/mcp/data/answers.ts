import { DataRefusal } from "./refusal";
import { type MemberReader } from "./as-member";
import { aiReadableFields, readRows } from "./catalog";
import {
  DATASET_SESSION_BYTE_CAP,
  DATASET_SESSION_ROW_CAP,
  DATASETS_EVICTED_MESSAGE,
  DATASETS_REVOKED_MESSAGE,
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
import { runDataScript, type SandboxOutcome } from "./sandbox";
import { type DatasetNotices, strictResult } from "./strict-answer";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { type McpToolResult, textResult } from "../tool";

const BYTES_PER_MEGABYTE = 1024 * 1024;

function megabytes(bytes: number): number {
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

/** A table as data_describe_page lists it. */
export function describedTable({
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

/** What data_compute answers a member of a workspace that is not strict: the result itself, or the script's failure. */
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

/**
 * Runs the script. A strict workspace's call never queues for a sandbox thread
 * and answers its refusal as the run, so the answer and its timing do not
 * measure how long other scripts ran.
 */
export async function runScript(
  datasets: ReadonlyMap<string, string>,
  code: string,
  strict: boolean,
): Promise<SandboxOutcome | DataRefusal> {
  try {
    return await runDataScript(datasets, code, !strict);
  } catch (error) {
    if (strict && error instanceof DataRefusal) return error;
    throw error;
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

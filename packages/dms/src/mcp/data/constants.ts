export const SITE_LAYOUT_PATH = "/dms/sitelayout";
export const TABLE_VIEW_COMPONENT_NAME = "dms-table-view";
export const PERIOD_SELECTOR_COMPONENT_NAME = "dms-period-selector";
export const TABLE_LIST_SUFFIX = "/list";
export const ROW_ID_FIELD = "_id";
/** A page path with a parameter needs a record to show, so the data tools skip it. */
export const ROUTE_PARAM_MARK = ":";

/** The page of rows a rows request asks for, as the list route reads it. */
export const RANGE_QUERY_KEYS = ["offset", "limit"] as const;
export const SORT_KEY_QUERY_KEY = "sortKey";
export const SORT_DIRECTION_QUERY_KEY = "sortDirection";
export const SEARCH_QUERY_KEY = "search";
export const FILTER_QUERY_PREFIX = "filter_";
/** The rows-request key picking a table's active or archived rows. */
export const ARCHIVED_QUERY_KEY = "archived";
/** The list route's own key for it, which archive mode reads. */
export const SHOW_ARCHIVED_QUERY_KEY = "showArchived";
/** What the list route reads a filter without a mode as. */
export const DEFAULT_FILTER_MODE = "eq";
/** The rows-request keys giving the period a block's figures are read over, as its `PeriodSelector` sends them. */
export const PERIOD_QUERY_KEYS = [
  "from",
  "to",
  "timeZone",
  "compareFrom",
  "compareTo",
  "preset",
  "comparison",
] as const;
export const QUERY_MARK = "?";
/** A source `fetchUrl` naming its page's parameters or query, as `{{params.id}}`. */
export const SOURCE_URL_TOKEN = "{{";

export const DATA_FETCH_TIMEOUT_MS = 30_000;

/**
 * The header a table's routes read and write `@Localized` fields in every
 * language with, as the dashboard's forms send it: a localized field is a
 * record of its texts by language.
 */
export const EVERY_LANGUAGE = { "x-content-language": "*" } as const;

/**
 * One list request: the most a table view's list route answers at once, as
 * its `limit` parameter is capped to 100 rows.
 */
export const DATA_PAGE_SIZE = 100;
/** The list requests a load keeps in flight at once past its first page. */
export const DATA_PAGE_CONCURRENCY = 8;

/**
 * The most rows one data_read_rows call answers. It shows rows the member
 * asked to see, and every row it answers reaches the AI provider: past it the
 * answer says it is partial, and aggregates go through data_load and
 * data_compute, which keep the rows in the DMS.
 */
export const DATA_ROW_CAP = 20;

/** The most rows one MCP session's datasets hold together. */
export const DATASET_SESSION_ROW_CAP = 50_000;
/** The most bytes of JSON one MCP session's datasets hold together. */
export const DATASET_SESSION_BYTE_CAP = 32 * 1024 * 1024;
/**
 * The rows every session's datasets hold together in the process: past it,
 * the datasets used least recently are evicted.
 */
export const DATASET_PROCESS_ROW_BUDGET = 200_000;
/** The bytes of JSON every session's datasets hold together in the process, evicted as the rows are. */
export const DATASET_PROCESS_BYTE_BUDGET = 256 * 1024 * 1024;
/** How long a session's datasets stay unused before they are dropped. */
export const DATASET_SESSION_IDLE_MS = 30 * 60 * 1000;
/** The MCP sessions whose datasets the process keeps apart before it forgets the oldest. */
export const DATASET_SESSION_LIMIT = 10_000;
export const DATASET_NAME_PATTERN = /^[a-z][A-Za-z0-9_]{0,63}$/;
/**
 * What a dataset may not be called besides a global or an `Object.prototype`
 * member: the sandbox's `datasets` and JavaScript's reserved words.
 */
export const RESERVED_DATASET_NAMES: ReadonlySet<string> = new Set([
  "datasets",
  "arguments",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "package",
  "private",
  "protected",
  "public",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);

/** The longest a data_compute script runs, its datasets' setup included. */
export const COMPUTE_TIMEOUT_MS = 5_000;
/** How long past the time limit the host waits on a sandbox before it stops its thread. */
export const COMPUTE_TERMINATE_GRACE_MS = 1_000;
/**
 * How long a strict workspace's data_compute takes to answer, whatever came of
 * the script: a script runs at most {@link COMPUTE_TIMEOUT_MS}, and the host
 * stops a thread that outlasts it {@link COMPUTE_TERMINATE_GRACE_MS} later.
 */
export const STRICT_COMPUTE_ANSWER_MS =
  COMPUTE_TIMEOUT_MS + COMPUTE_TERMINATE_GRACE_MS;
/** The sandbox threads that run at once; a further run waits for one to finish. */
export const COMPUTE_WORKERS = 2;
/** The sandbox threads that compile a strict workspace's script at once, apart from the ones that run scripts; a further compile is refused. */
export const COMPILE_WORKERS = 2;
/** Scripts that may wait for a sandbox thread at once; a further one is refused. */
export const COMPUTE_QUEUE_LIMIT = 4;
/** How long a script waits for a sandbox thread before it is refused. */
export const COMPUTE_QUEUE_WAIT_MS = 10_000;
export const COMPUTE_BUSY_MESSAGE =
  "Every sandbox thread is busy: run the script again in a few seconds.";
/** Calls one member may make to `/dms/mcp` in a burst. */
export const MEMBER_CALL_BURST = 120;
/** Calls one member earns back per second, up to {@link MEMBER_CALL_BURST}. */
export const MEMBER_CALLS_PER_SECOND = 2;
/** Members whose call budget the process remembers at most. */
export const MEMBER_CALL_KEYS = 10_000;
/** How long a sandbox thread waits unused for its next run before it stops. */
export const COMPUTE_WORKER_IDLE_MS = 60_000;
export const COMPUTE_MEMORY_BYTES = 256 * 1024 * 1024;
/**
 * The sandbox's stack. QuickJS's frames also use the host's own stack, so a
 * larger one lets deep recursion overflow Node's stack before QuickJS's check.
 */
export const COMPUTE_STACK_BYTES = 256 * 1024;
/** The longest JSON result data_compute hands back, in characters. */
export const COMPUTE_RESULT_CHARS = 20_000;

export const DATA_LIST_PAGES_TOOL_NAME = "data_list_pages";
export const DATA_DESCRIBE_PAGE_TOOL_NAME = "data_describe_page";
export const DATA_READ_ROWS_TOOL_NAME = "data_read_rows";
export const DATA_LOAD_TOOL_NAME = "data_load";
export const DATA_COMPUTE_TOOL_NAME = "data_compute";

/**
 * Who a strict workspace's plain answer reached: `user` when the client shows
 * the user what is meant for them, `none` when it shows them nothing.
 */
export type StrictDelivery = "user" | "none";

/** What a strict workspace's data tool tells the model, by who its plain answer reached. */
export type StrictNotes = Readonly<Record<StrictDelivery, string>>;

const STRICT_COMPUTE_REFUSALS =
  "The script may not have run at all: every sandbox thread may have been busy, or a dataset may have been dropped to free memory. You are not told which, since either follows from the rows loaded or from scripts that ran long; if the user says so, run the script again, or load the dataset again.";

/** What a strict workspace's `data_compute` tells the model: never what the script returned, nor whether it failed. */
export const STRICT_COMPUTE_NOTES: StrictNotes = {
  user: `Read is set to structure: you see the structure of this data, not its values. What the script returned, or the error it failed with, went to the user, who sees it in their chat, and not to you: you hold nothing of it, not even whether it failed. Say what you computed and that the user sees the result; never guess or restate it. If the user says the script failed, fix it from what they tell you. ${STRICT_COMPUTE_REFUSALS}`,
  none: `Read is set to structure: you see the structure of this data, not its values, and this client shows no result to the user: nobody saw what the script returned or the error it failed with, and you hold nothing of it. Tell the user that this DMS keeps its data values from AI, so this result cannot be shown here. ${STRICT_COMPUTE_REFUSALS}`,
};

const STRICT_LOAD_FIELDS = `Its rows hold \`_id\`, unless ${DATA_DESCRIBE_PAGE_TOOL_NAME} lists it as redacted, and the fields of the columns it lists that are not redacted.`;

/** What a strict workspace's `data_load` tells the model: never how many rows it loaded nor the types of their values. */
export const STRICT_LOAD_NOTES: StrictNotes = {
  user: `Read is set to structure: you see the structure of this data, not its values. Whether the dataset is loaded or the session's datasets were full, how many rows it holds, whether it holds every matching row and the JSON types of its values went to the user, not to you. ${STRICT_LOAD_FIELDS} If the user says the load was refused because the datasets are full, load again under the name of a dataset you no longer need.`,
  none: `Read is set to structure: you see the structure of this data, not its values. Whether the dataset is loaded or the session's datasets were full, how many rows it holds, whether it holds every matching row and the JSON types of its values are kept from you, and this client shows them to nobody. ${STRICT_LOAD_FIELDS}`,
};

export const DATASETS_EVICTED_MESSAGE =
  "These datasets were dropped to free memory and must be loaded again:";
export const DATASETS_REVOKED_MESSAGE =
  "These datasets were dropped because the member may no longer read their tables:";

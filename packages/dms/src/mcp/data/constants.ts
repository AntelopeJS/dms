export const SITE_LAYOUT_PATH = "/dms/sitelayout";
export const TABLE_VIEW_COMPONENT_NAME = "dms-table-view";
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
/** A source `fetchUrl` naming its page's parameters or query, as `{{params.id}}`. */
export const SOURCE_URL_TOKEN = "{{";

export const DATA_FETCH_TIMEOUT_MS = 30_000;

/** One list request: the most a table view's list route answers at once. */
export const DATA_PAGE_SIZE = 100;
/**
 * The most rows one data_read_rows call gathers by paging. Past it the
 * answer says it is partial rather than guessing the rest.
 */
export const DATA_ROW_CAP = 200;
export const DATA_DEFAULT_LIMIT = 20;

/** The most rows one MCP session's datasets hold together. */
export const DATASET_SESSION_ROW_CAP = 50_000;
/**
 * The rows every session's datasets hold together in the process: past it,
 * the datasets used least recently are evicted.
 */
export const DATASET_PROCESS_ROW_BUDGET = 200_000;
/** The MCP sessions whose datasets the process keeps apart before it forgets the oldest. */
export const DATASET_SESSION_LIMIT = 10_000;
/** The rows of a loaded dataset data_load shows the model. */
export const DATASET_SAMPLE_ROWS = 3;
export const DATASET_NAME_PATTERN = /^[a-z][A-Za-z0-9_]{0,63}$/;
/** What a dataset may not be called: the sandbox's own globals and words. */
export const RESERVED_DATASET_NAMES: ReadonlySet<string> = new Set([
  "datasets",
  "globalThis",
  "undefined",
  "eval",
  "parseInt",
  "parseFloat",
  "isNaN",
  "isFinite",
  "decodeURI",
  "decodeURIComponent",
  "encodeURI",
  "encodeURIComponent",
  "escape",
  "unescape",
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

export const COMPUTE_TIMEOUT_MS = 5_000;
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

export const DATASETS_EVICTED_MESSAGE =
  "These datasets were dropped to free memory and must be loaded again:";

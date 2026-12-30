export const LIST_ACTIONS_TOOL_NAME = "list_actions";
export const PROPOSE_ACTION_TOOL_NAME = "propose_action";
export const EXECUTE_ACTION_TOOL_NAME = "execute_action";

const MILLISECONDS_PER_MINUTE = 60_000;
export const PROPOSAL_TTL_MS = 10 * MILLISECONDS_PER_MINUTE;
export const EXECUTE_WINDOW_MS = 60 * MILLISECONDS_PER_MINUTE;
export const EXECUTES_PER_WINDOW = 30;
/** How many `execute_action` calls of one agent wait for a member at once, on each instance. */
export const MAX_WAITING_EXECUTES = 10;
export const MAX_PROPOSAL_ROWS = 20;
export const NAMED_ROWS = 3;
export const ANSWER_POLL_MS = 500;
/** How far a row that `get` does not answer is looked for in the list: ten pages. */
export const LIST_SCAN_ROWS = 1000;

/** The refusal code of an `execute_action` that cannot wait for the member's decision. */
export const APPROVAL_PENDING_CODE = "approval_pending";

export const ELICITATION_ID_PREFIX = "dms-elicit:";
/** The `_meta` key of an elicitation that carries the action's preview as JSON. */
export const PREVIEW_META_KEY = "antelopejs.dms/actionPreview";

export const ROW_TOKEN = /\{\{\s*row\.([^{}\s]+)\s*\}\}/g;
export const PAGE_TOKEN = /\{\{\s*(?:params|query)\./;
export const DESTRUCTIVE_TONE = "error";

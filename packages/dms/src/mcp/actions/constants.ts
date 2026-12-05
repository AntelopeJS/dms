export const LIST_ACTIONS_TOOL_NAME = "list_actions";
export const PROPOSE_ACTION_TOOL_NAME = "propose_action";
export const EXECUTE_ACTION_TOOL_NAME = "execute_action";

/** The permission every execute needs, on top of the action's own. */
export const ACT_PERMISSION_ID = "mcp.act";

/** The `client` the dashboard chat's member tokens are issued to: all of a member's count as one. */
export const CHAT_TOKEN_CLIENT = "dashboard-chat";

const MILLISECONDS_PER_MINUTE = 60_000;
export const PROPOSAL_TTL_MS = 10 * MILLISECONDS_PER_MINUTE;
export const EXECUTE_WINDOW_MS = 60 * MILLISECONDS_PER_MINUTE;
export const EXECUTES_PER_WINDOW = 30;
export const MAX_PROPOSAL_ROWS = 20;
export const NAMED_ROWS = 3;
export const ANSWER_POLL_MS = 500;
/** How long a proposal is kept past its expiry, so its undo can still be proposed, before the nightly purge deletes it. */
export const PROPOSAL_UNDO_WINDOW_MS = 24 * 60 * MILLISECONDS_PER_MINUTE;
/** How far a row that `get` does not answer is looked for in the list: ten pages. */
export const LIST_SCAN_ROWS = 1000;

export const ELICITATION_ID_PREFIX = "dms-elicit:";
/** The `_meta` key of an elicitation that carries the action's preview as JSON. */
export const PREVIEW_META_KEY = "antelopejs.dms/actionPreview";

export const ROW_TOKEN = /\{\{row\.([\w.]+)\}\}/g;
export const PAGE_TOKEN = /\{\{(?:params|query)\./;
export const DESTRUCTIVE_TONE = "error";

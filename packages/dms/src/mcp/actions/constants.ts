import {
  AI_ACT_PERMISSION_ID,
  ASSISTANT_TOKEN_CLIENT,
} from "@antelopejs/interface-dms/ai";

export const LIST_ACTIONS_TOOL_NAME = "list_actions";
export const PROPOSE_ACTION_TOOL_NAME = "propose_action";
export const EXECUTE_ACTION_TOOL_NAME = "execute_action";

/** The permission every execute needs, on top of the action's own: "Act through an AI agent", which also lets a member grant an agent connection write access. */
export const ACT_PERMISSION_ID = AI_ACT_PERMISSION_ID;

/** The `client` the dashboard chat's member tokens are issued to: all of a member's count as one. */
export const CHAT_TOKEN_CLIENT = ASSISTANT_TOKEN_CLIENT;

const MILLISECONDS_PER_MINUTE = 60_000;
export const PROPOSAL_TTL_MS = 10 * MILLISECONDS_PER_MINUTE;
export const EXECUTE_WINDOW_MS = 60 * MILLISECONDS_PER_MINUTE;
export const EXECUTES_PER_WINDOW = 30;
export const MAX_PROPOSAL_ROWS = 20;
export const NAMED_ROWS = 3;
export const ANSWER_POLL_MS = 500;
/** How far a row that `get` does not answer is looked for in the list: ten pages. */
export const LIST_SCAN_ROWS = 1000;

/** The refusal code of an `execute_action` that cannot wait for the member's decision on their Agent approvals page. */
export const APPROVAL_PENDING_CODE = "approval_pending";

export const ELICITATION_ID_PREFIX = "dms-elicit:";
/** The `_meta` key of an elicitation that carries the action's preview as JSON. */
export const PREVIEW_META_KEY = "antelopejs.dms/actionPreview";

export const ROW_TOKEN = /\{\{row\.([\w.]+)\}\}/g;
export const PAGE_TOKEN = /\{\{(?:params|query)\./;
export const DESTRUCTIVE_TONE = "error";

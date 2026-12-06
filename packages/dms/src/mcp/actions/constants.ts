import { AGENT_WRITE_PERMISSION_ID } from "../../implementations/dms-auth/services";

export const LIST_ACTIONS_TOOL_NAME = "list_actions";
export const PROPOSE_ACTION_TOOL_NAME = "propose_action";
export const EXECUTE_ACTION_TOOL_NAME = "execute_action";

/** The permission every execute needs, on top of the action's own: the one a member grants an agent connection write access with. */
export const ACT_PERMISSION_ID = AGENT_WRITE_PERMISSION_ID;

/** The `client` the dashboard chat's member tokens are issued to: all of a member's count as one. */
export const CHAT_TOKEN_CLIENT = "dashboard-chat";

const MILLISECONDS_PER_MINUTE = 60_000;
export const PROPOSAL_TTL_MS = 10 * MILLISECONDS_PER_MINUTE;
export const EXECUTE_WINDOW_MS = 60 * MILLISECONDS_PER_MINUTE;
export const EXECUTES_PER_WINDOW = 30;
export const MAX_PROPOSAL_ROWS = 20;
export const NAMED_ROWS = 3;
export const ANSWER_POLL_MS = 500;
/** How far a row that `get` does not answer is looked for in the list: ten pages. */
export const LIST_SCAN_ROWS = 1000;

export const ELICITATION_ID_PREFIX = "dms-elicit:";
/** The `_meta` key of an elicitation that carries the action's preview as JSON. */
export const PREVIEW_META_KEY = "antelopejs.dms/actionPreview";

export const ROW_TOKEN = /\{\{row\.([\w.]+)\}\}/g;
export const PAGE_TOKEN = /\{\{(?:params|query)\./;
export const DESTRUCTIVE_TONE = "error";

/**
 * The header a table's routes read and write `@Localized` fields in every
 * language with, as the dashboard's forms send it: a localized field is a
 * record of its texts by language.
 */
export const EVERY_LANGUAGE = { "x-content-language": "*" } as const;

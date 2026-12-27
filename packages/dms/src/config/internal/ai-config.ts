/**
 * What AI agents may do with the DMS through `/dms/mcp`, the dashboard
 * assistant included. The start is refused on a value outside these, and on
 * `actions: true` with `analyst: false`.
 */
export interface DmsAiConfig {
  /**
   * The Read capability. `structure`: agents see the structure of the data,
   * and the counts and a computed result go to the user only. `data`: agents
   * read rows, minus the fields hidden from AI. `false`, the default: in
   * production the member side of `/dms/mcp` and its OAuth routes are off; in
   * development agents read as with `data`.
   */
  analyst?: false | "structure" | "data";
  /** The Act capability: agents run dashboard actions, each approved by its member. Defaults to `false`. */
  actions?: boolean;
  /**
   * Whose AI subscription the dashboard assistant runs on: `member`, the
   * default, each member's own Claude or Codex linked under My AI agents;
   * `server`, the assistant's configured provider with the machine's
   * credential. Development always uses the machine's own subscription.
   */
  subscription?: "member" | "server";
}

import type { MemberPrincipal } from "../implementations/dms-auth/member-tokens";

/**
 * The member a `/dms/mcp` request acts as, through a verified member token,
 * and the origin of the backend that received it: where the member's tools
 * call the DMS's own routes, and the only place the member's credential goes.
 */
export interface McpMember extends MemberPrincipal {
  origin: string;
}

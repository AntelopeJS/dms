import { ASSISTANT_TOKEN_CLIENT } from "@antelopejs/interface-dms/ai";
import type { MemberPrincipal } from "../implementations/dms-auth/services";

/**
 * The member a `/dms/mcp` request acts as, through a verified member token,
 * and the origin of the backend that received it: where the member's tools
 * call the DMS's own routes, and the only place the member's credential goes.
 */
export interface McpMember extends MemberPrincipal {
  origin: string;
}

/**
 * Whether the member's token is the dashboard assistant's: issued in-process,
 * bound to a sign-in session, to {@link ASSISTANT_TOKEN_CLIENT}. Its action
 * proposals are approved in the assistant's chat, through its MCP
 * elicitation; every other client's are approved on the dashboard only. An
 * OAuth client names itself, but its tokens are bound to a connection.
 */
export function approvesInChat(member: McpMember): boolean {
  return (
    member.binding.kind === "session" &&
    member.client === ASSISTANT_TOKEN_CLIENT
  );
}

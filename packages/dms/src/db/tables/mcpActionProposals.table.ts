import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import type { JsonValue } from "@antelopejs/interface-dms/json";

export const mcpActionProposalsTableName = "mcp_action_proposals";

/** How the member answered the confirmation `execute_action` asked for. */
export type McpProposalAnswer = "accept" | "decline" | "cancel";

/** One HTTP request a proposal makes when it runs, as the member. */
export interface McpProposalRequest {
  method: string;
  path: string;
  body?: { [key: string]: JsonValue };
  /** The rows the request acts on. */
  rowIds: string[];
}

/**
 * A dashboard action an agent proposed for a member: single use, bound to the
 * member, the token's rate key and the canonical input, and expired after ten
 * minutes. Every state change goes through `revision`, so two backend
 * instances cannot both answer or run it. The nightly purge deletes it a day
 * after it expired.
 */
@RegisterTable(mcpActionProposalsTableName, TENANT_SCHEMA_NAME)
export class McpActionProposal extends Table {
  @Field("string") declare _id: string;

  @Field("string") declare revision: string;

  @Field("string") declare userId: string;

  @Field("string") declare tokenId?: string;

  @Field("string") declare client?: string;

  @Index()
  @Field("string")
  declare rateKey: string;

  @Field("string") declare actionId: string;

  @Field("string") declare kind: string;

  @Field("string") declare canonicalInput: string;

  @Field("any") declare requests: McpProposalRequest[];

  @Field("any") declare preview: { [key: string]: JsonValue };

  /** Each edited row's values before the edit, by row id: what its undo writes back. */
  @Field("any") declare previous?: {
    [rowId: string]: { [key: string]: JsonValue };
  };

  @Field("string") declare undoOf?: string;

  @Field("date") declare createdAt: Date;

  @Index({ crossInstance: true })
  @Field("date")
  declare expiresAt: Date;

  @Index()
  @Field("string")
  declare elicitationId?: string;

  /**
   * When the proposal was put on its member's Approvals tab, where only
   * the member's answer in the dashboard confirms it. A proposal is confirmed
   * through the channel it was first asked on: this set means the dashboard,
   * `elicitationId` set means an MCP elicitation.
   */
  @Field("date") declare approvalRequestedAt?: Date;

  @Field("string") declare answer?: McpProposalAnswer;

  @Field("any") declare answerContent?: { [key: string]: JsonValue };

  @Field("date") declare usedAt?: Date;

  /** When its requests started to leave, `null` when a run was refused after all: what the rate limit counts. */
  @Field("date") declare ranAt?: Date | null;

  @Field("any") declare outcome?: { [key: string]: JsonValue };
}

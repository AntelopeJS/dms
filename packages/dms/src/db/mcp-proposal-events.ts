import type {
  AuditEvent,
  AuditOutcome,
} from "@antelopejs/interface-dms/audit-trail";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { McpActionProposal } from "./tables";

/** Who an action event names: the member, and the agent client and token the proposal came through. */
export interface Proposer {
  tenantId: string;
  user: Pick<User, "_id" | "name">;
  client?: string;
  tokenId?: string;
}

const ID_SEPARATOR = "#";
const TABLE_SEGMENT = 1;
/** The record id of an event about an action that names no row, such as an add. */
const NO_RECORD = "";

/** The `action` event of `proposal` about the row `recordId`, made by the proposer's agent. */
export function proposalEventOf(
  proposer: Proposer,
  proposal: McpActionProposal,
  recordId: string,
): AuditEvent {
  const origin: AuditEvent["origin"] = { surface: "mcp" };
  if (proposer.client !== undefined) origin.client = proposer.client;
  if (proposer.tokenId !== undefined) origin.tokenId = proposer.tokenId;
  return {
    tenantId: proposer.tenantId,
    table: proposal.actionId.split(ID_SEPARATOR)[TABLE_SEGMENT] ?? "",
    recordId,
    action: "action",
    actionId: proposal.actionId,
    changedFields: [],
    actor: {
      kind: "agent",
      id: String(proposer.user._id),
      name: proposer.user.name,
    },
    origin,
  };
}

/**
 * The events that record `proposal` did not run: one per row it names, or
 * one with an empty record id when it names none, dated `at` when given.
 */
export function unrunEventsOf(
  proposer: Proposer,
  proposal: McpActionProposal,
  outcome: AuditOutcome,
  at?: Date,
): AuditEvent[] {
  const rowIds = [
    ...new Set(proposal.requests.flatMap((request) => request.rowIds)),
  ];
  return (rowIds.length === 0 ? [NO_RECORD] : rowIds).map((recordId) => {
    const event: AuditEvent = {
      ...proposalEventOf(proposer, proposal, recordId),
      outcome,
    };
    if (at !== undefined) event.at = at;
    return event;
  });
}

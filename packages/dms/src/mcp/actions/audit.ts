import type {
  AuditEvent,
  AuditOutcome,
} from "@antelopejs/interface-dms/audit-trail";
import type { McpActionProposal } from "../../db";
import { RecordAuditEvent } from "../../implementations/dms/audit-trail";
import type { McpMember } from "../member";

const ID_SEPARATOR = "#";
const TABLE_SEGMENT = 1;
/** The record id of an event about an action that names no row, such as an add. */
const NO_RECORD = "";

function eventOf(
  member: McpMember,
  proposal: McpActionProposal,
  recordId: string,
): AuditEvent {
  const origin: AuditEvent["origin"] = { surface: "mcp" };
  if (member.client !== undefined) origin.client = member.client;
  if (member.tokenId !== undefined) origin.tokenId = member.tokenId;
  return {
    tenantId: member.tenantId,
    table: proposal.actionId.split(ID_SEPARATOR)[TABLE_SEGMENT] ?? "",
    recordId,
    action: "action",
    actionId: proposal.actionId,
    changedFields: [],
    actor: {
      kind: "agent",
      id: String(member.user._id),
      name: member.user.name,
    },
    origin,
  };
}

/** Records one `action` event per row a custom action ran on. */
export async function auditRan(
  member: McpMember,
  proposal: McpActionProposal,
  rowIds: readonly string[],
): Promise<void> {
  for (const recordId of rowIds) {
    await RecordAuditEvent(eventOf(member, proposal, recordId));
  }
}

/**
 * Records that a proposal the member was asked about did not run, one event
 * per row it names, or one with an empty record id when it names none.
 */
export async function auditUnrun(
  member: McpMember,
  proposal: McpActionProposal,
  outcome: AuditOutcome,
): Promise<void> {
  const rowIds = [
    ...new Set(proposal.requests.flatMap((request) => request.rowIds)),
  ];
  for (const recordId of rowIds.length === 0 ? [NO_RECORD] : rowIds) {
    await RecordAuditEvent({
      ...eventOf(member, proposal, recordId),
      outcome,
    });
  }
}

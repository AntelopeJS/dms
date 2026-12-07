import type { AuditOutcome } from "@antelopejs/interface-dms/audit-trail";
import {
  type McpActionProposal,
  proposalEventOf,
  unrunEventsOf,
} from "../../db";
import {
  RecordAuditEvent,
  RecordAuditEvents,
} from "../../implementations/dms/audit-trail";
import type { McpMember } from "../member";

/** Records one `action` event per row a custom action ran on. */
export async function auditRan(
  member: McpMember,
  proposal: McpActionProposal,
  rowIds: readonly string[],
): Promise<void> {
  for (const recordId of rowIds) {
    await RecordAuditEvent(proposalEventOf(member, proposal, recordId));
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
  await RecordAuditEvents(unrunEventsOf(member, proposal, outcome));
}

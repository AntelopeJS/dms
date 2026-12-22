import type { AuditOutcome } from "@antelopejs/interface-dms/audit-trail";
import {
  type McpActionProposal,
  proposalEventOf,
  unrunEventsOf,
} from "../../db";
import { recordInBackground } from "../../implementations/dms/audit-observer";
import { RecordAuditEvents } from "../../implementations/dms/audit-trail";
import type { McpMember } from "../member";

/** Records one `action` event per row a custom action ran on. */
export function auditRan(
  member: McpMember,
  proposal: McpActionProposal,
  rowIds: readonly string[],
): void {
  recordInBackground(
    "record an agent's action",
    RecordAuditEvents(
      rowIds.map((recordId) => proposalEventOf(member, proposal, recordId)),
    ),
  );
}

/**
 * Records that a proposal the member was asked about did not run, one event
 * per row it names, or one with an empty record id when it names none.
 */
export function auditUnrun(
  member: McpMember,
  proposal: McpActionProposal,
  outcome: AuditOutcome,
): void {
  recordInBackground(
    "record an agent's action that did not run",
    RecordAuditEvents(unrunEventsOf(member, proposal, outcome)),
  );
}

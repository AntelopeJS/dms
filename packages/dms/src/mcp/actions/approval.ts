import { GetModel } from "@antelopejs/interface-database-decorators";
import { MY_AI_AGENTS_PATH } from "@antelopejs/interface-dms/ai";
import { getClientBaseUrl } from "../../config";
import { type McpActionProposal, McpActionProposalModel } from "../../db";

/** The Approvals tab of My AI agents. */
const APPROVALS_TAB_PATH = `${MY_AI_AGENTS_PATH}?tab=approvals`;

const MAX_REQUEST_ATTEMPTS = 3;

export function approvalsPageUrl(): string {
  const base = getClientBaseUrl();
  return base === undefined
    ? APPROVALS_TAB_PATH
    : new URL(APPROVALS_TAB_PATH, base).href;
}

/**
 * Whether the proposal is confirmed on the member's Approvals tab: it was put
 * there, or it came from a client other than the dashboard assistant and no
 * MCP elicitation asked about it first.
 */
export function onDashboard(
  proposal: McpActionProposal,
  dashboardOnly: boolean,
): boolean {
  return (
    proposal.approvalRequestedAt !== undefined ||
    (dashboardOnly && proposal.elicitationId === undefined)
  );
}

/**
 * Puts a proposal on its member's Approvals tab, once: a proposal
 * already there, already answered or spent, or already asked about in an MCP
 * elicitation is left as it is.
 *
 * @returns The stored proposal
 */
export async function requestApproval(
  tenantId: string,
  proposal: McpActionProposal,
  now: Date,
): Promise<McpActionProposal> {
  const model = GetModel(McpActionProposalModel, tenantId);
  let current = proposal;
  for (let attempt = 0; attempt < MAX_REQUEST_ATTEMPTS; attempt += 1) {
    if (
      current.approvalRequestedAt !== undefined ||
      current.elicitationId !== undefined ||
      current.answer !== undefined ||
      current.usedAt !== undefined
    ) {
      return current;
    }
    if (await model.transition(current, { approvalRequestedAt: now })) break;
    current = (await model.find(proposal._id)) ?? current;
  }
  return (await model.find(proposal._id)) ?? current;
}

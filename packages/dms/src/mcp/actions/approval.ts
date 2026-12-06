import { GetModel } from "@antelopejs/interface-database-decorators";
import { getClientBaseUrl } from "../../config";
import { type McpActionProposal, McpActionProposalModel } from "../../db";

export const AGENT_APPROVALS_PAGE_PATH = "/settings/user/agent-approvals";

const MAX_REQUEST_ATTEMPTS = 3;

export function approvalsPageUrl(): string {
  const base = getClientBaseUrl();
  return base === undefined
    ? AGENT_APPROVALS_PAGE_PATH
    : new URL(AGENT_APPROVALS_PAGE_PATH, base).href;
}

/**
 * Whether the proposal is confirmed on the member's Agent approvals page: it
 * was put there, or the workspace requires approval and no MCP elicitation
 * asked about it first. A proposal is confirmed through the channel it was
 * first asked on, whatever the workspace requires later.
 */
export function onDashboard(
  proposal: McpActionProposal,
  approvalRequired: boolean,
): boolean {
  return (
    proposal.approvalRequestedAt !== undefined ||
    (approvalRequired && proposal.elicitationId === undefined)
  );
}

/**
 * Puts a proposal on its member's Agent approvals page, once: a proposal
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

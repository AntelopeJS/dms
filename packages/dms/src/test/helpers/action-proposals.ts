import type { McpActionProposal } from "../../db";

const TEN_MINUTES_MS = 10 * 60 * 1000;

/** One stored archive proposal row for unit tests, overriding only the fields each test varies. */
export function archiveProposalRow(
  id: string,
  expiresAt: Date,
  patch: Partial<McpActionProposal> = {},
): Partial<McpActionProposal> {
  return {
    _id: id,
    revision: "r",
    kind: "archive",
    requests: [],
    preview: {},
    createdAt: new Date(expiresAt.getTime() - TEN_MINUTES_MS),
    expiresAt,
    ...patch,
  };
}

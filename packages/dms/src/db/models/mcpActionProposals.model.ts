import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { McpActionProposal, mcpActionProposalsTableName } from "../tables";

/** A tenant's agent action proposals: open it with `GetModel(McpActionProposalModel, tenantId)`. */
export class McpActionProposalModel extends BasicDataModel(
  McpActionProposal,
  mcpActionProposalsTableName,
) {
  async find(id: string): Promise<McpActionProposal | undefined> {
    const row = await this.get(id);
    return row ?? undefined;
  }

  async byElicitation(
    elicitationId: string,
  ): Promise<McpActionProposal | undefined> {
    const rows = await this.table.getAll(elicitationId, "elicitationId").run();
    const [row] = rows
      .map((stored) => McpActionProposalModel.fromDatabase(stored))
      .filter((stored) => stored !== undefined);
    return row;
  }

  /** The proposals of one rate key: what its open and used proposals are read from. */
  async ofRateKey(rateKey: string): Promise<McpActionProposal[]> {
    const rows = await this.table.getAll(rateKey, "rateKey").run();
    return rows
      .map((stored) => McpActionProposalModel.fromDatabase(stored))
      .filter((stored) => stored !== undefined);
  }

  /** How many proposals of the rate key sent their requests since `since`; one answered without running is not counted. */
  async countRanSince(rateKey: string, since: Date): Promise<number> {
    return this.table
      .getAll(rateKey, "rateKey")
      .filter((row) => row.key("ranAt").default(null).ge(since))
      .count()
      .run();
  }

  /**
   * Applies `patch` when the stored revision is still `proposal.revision`, the
   * one write that answers or spends a proposal.
   *
   * @returns Whether this call's patch is the one stored
   */
  async transition(
    proposal: McpActionProposal,
    patch: Partial<McpActionProposal>,
  ): Promise<boolean> {
    const next = randomUUID();
    const outcome = await this.table
      .atomicMutation(proposal._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: proposal.revision,
        nextRevision: next,
        patch,
      })
      .run();
    if (outcome === "applied") return true;
    if (outcome === "not-applied") return false;
    return (await this.find(proposal._id))?.revision === next;
  }
}

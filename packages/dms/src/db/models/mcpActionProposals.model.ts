import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { getRowInstance } from "@antelopejs/interface-dms/utils/internal/row-instance";
import { McpActionProposal, mcpActionProposalsTableName } from "../tables";

const EXPIRES_AT_INDEX = "expiresAt";

/** How long a proposal is kept past its expiry, so its undo can still be proposed, before the nightly purge deletes it. */
export const PROPOSAL_UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;
const EPOCH = new Date(0);
const END_OF_TIME = new Date(8_640_000_000_000_000);

/** What a reused proposal must match: its member, action and canonical input. */
export interface OpenProposalKey {
  rateKey: string;
  userId: string;
  actionId: string;
  canonicalInput: string;
}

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

  /** The proposal of `key` still open at `now`, neither answered, used nor expired, if one is. */
  async findOpen(
    key: OpenProposalKey,
    now: Date,
  ): Promise<McpActionProposal | undefined> {
    const rows = await this.table
      .getAll(key.rateKey, "rateKey")
      .filter((row) =>
        row
          .key("userId")
          .eq(key.userId)
          .and(row.key("actionId").eq(key.actionId))
          .and(row.key("canonicalInput").eq(key.canonicalInput))
          .and(row.key("expiresAt").gt(now))
          .and(row.key("usedAt").default(null).eq(null))
          .and(row.key("answer").default(null).eq(null)),
      )
      .slice(0, 1)
      .run();
    const [row] = rows
      .map((stored) => McpActionProposalModel.fromDatabase(stored))
      .filter((stored) => stored !== undefined);
    return row;
  }

  /**
   * The proposals of `userId` on the Approvals tab of My AI agents at `now`: put there,
   * and neither answered, spent nor expired.
   */
  async waitingForApproval(
    userId: string,
    now: Date,
  ): Promise<McpActionProposal[]> {
    const rows = await this.table
      .between(EXPIRES_AT_INDEX, now, END_OF_TIME)
      .filter((row) =>
        row
          .key("userId")
          .eq(userId)
          .and(row.key("expiresAt").gt(now))
          .and(row.key("approvalRequestedAt").default(null).ne(null))
          .and(row.key("usedAt").default(null).eq(null))
          .and(row.key("answer").default(null).eq(null)),
      )
      .run();
    return rows
      .map((stored) => McpActionProposalModel.fromDatabase(stored))
      .filter((stored) => stored !== undefined);
  }

  private expiredUnspentRows(before: Date) {
    return this.table
      .between(EXPIRES_AT_INDEX, EPOCH, before)
      .filter((row) => row.key("usedAt").default(null).eq(null))
      .run();
  }

  /** The proposals that expired before `before` unspent: neither run nor recorded as not run. */
  async expiredUnspent(before: Date): Promise<McpActionProposal[]> {
    const rows = await this.expiredUnspentRows(before);
    return rows
      .map((stored) => McpActionProposalModel.fromDatabase(stored))
      .filter((stored) => stored !== undefined);
  }

  async tenantsWithExpiredUnspent(before: Date): Promise<Set<string>> {
    const rows = await this.expiredUnspentRows(before);
    return new Set(rows.map((row) => getRowInstance(row)));
  }

  /** Deletes every proposal made for a user, in every tenant through a cross-instance model. */
  async purgeUser(userId: string): Promise<void> {
    await this.table
      .filter((row) => row.key("userId").eq(userId))
      .delete()
      .run();
  }

  /** Deletes the proposals that expired before `threshold`. */
  async deleteExpiredBefore(threshold: Date): Promise<void> {
    await this.table.between(EXPIRES_AT_INDEX, EPOCH, threshold).delete().run();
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

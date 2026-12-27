import { createHash, randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  type InviteMembershipPhase,
  InviteResolution,
} from "../tables/inviteResolutions.table";
import type { UserInvite } from "../tables/user_invites.table";
import { hashInviteToken } from "./invite-token";
import { inviteResolutionsTableName } from "./table-names";
import type { InviteDecision } from "../models/inviteResolutions.model";

/** @internal */
export function decisionId(tenantId: string, inviteId: string): string {
  return createHash("sha256")
    .update(JSON.stringify([tenantId, inviteId]))
    .digest("hex");
}

/**
 * The invite as a plain record, the only object a provider such as PostgreSQL
 * stores inside a field: it refuses a class instance.
 */
function plainInvite(invite: UserInvite): UserInvite {
  return Object.assign({}, invite);
}

/**
 * Arbitrates terminal invite outcomes using an insert-only primary key, never a lease.
 *
 * @internal
 */
export class InviteResolutionsModel extends BasicDataModel(
  InviteResolution,
  inviteResolutionsTableName,
) {
  /** Finds a retained decision after the original invite has been retired. */
  async getForInvite(
    tenantId: string,
    inviteId: string,
  ): Promise<InviteResolution | undefined> {
    return this.get(decisionId(tenantId, inviteId));
  }

  /**
   * Finds the decision that retired the invitation holding this token. Read
   * through a cross-instance model: a link carries no tenant.
   */
  async getForToken(token: string): Promise<InviteResolution | undefined> {
    const row = await this.table
      .getAll(hashInviteToken(token), "inviteToken")
      .nth(0)
      .default(undefined)
      .run();
    return row ? InviteResolutionsModel.fromDatabase(row) : undefined;
  }

  async tryRecord({
    tenantId,
    invite,
    reason,
    userId,
    replacement,
    extensionKeys,
  }: InviteDecision): Promise<Error | undefined> {
    const id = decisionId(tenantId, invite._id);
    try {
      await this.insert({
        tenantId,
        invite: plainInvite(invite),
        inviteToken: invite.token,
        reason,
        extensionKeys,
        _id: id,
        userId: userId ?? null,
        replacement: replacement
          ? Object.assign({}, replacement, { creationResolutionId: id })
          : null,
        revision: randomUUID(),
        membershipPhase: "pending",
        replacementPhase: "pending",
        completed: false,
        decidedAt: new Date(),
      });
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
    return undefined;
  }

  /** Reads the canonical decision even after a lost insert acknowledgement. */
  async decide(input: InviteDecision): Promise<InviteResolution> {
    const { tenantId, invite } = input;
    const insertError = await this.tryRecord(input);
    const resolution = await this.get(decisionId(tenantId, invite._id));
    if (
      !resolution ||
      resolution.tenantId !== tenantId ||
      resolution.invite.token !== invite.token
    ) {
      throw insertError ?? new Error("Invite decision was not persisted");
    }
    return resolution;
  }

  /**
   * Claims the decision of a fresh invite that lost its email to a rival, so
   * no replacement can be decided on it once it is withdrawn. The claim is
   * stored completed: a withdrawn invite was never announced, so no hook
   * reports its removal.
   *
   * @returns The invite's decision, and whether this call recorded it
   */
  async withdraw(
    tenantId: string,
    invite: UserInvite,
  ): Promise<{ resolution: InviteResolution; claimed: boolean }> {
    const id = decisionId(tenantId, invite._id);
    const revision = randomUUID();
    let insertError: unknown;
    try {
      await this.insert({
        tenantId,
        invite: plainInvite(invite),
        inviteToken: invite.token,
        reason: "cancelled",
        extensionKeys: [],
        _id: id,
        userId: null,
        replacement: null,
        revision,
        membershipPhase: "pending",
        replacementPhase: "pending",
        completed: true,
        decidedAt: new Date(),
      });
    } catch (error) {
      insertError = error;
    }
    const resolution = await this.get(id);
    if (!resolution) {
      throw insertError ?? new Error("Invite withdrawal was not persisted");
    }
    return { resolution, claimed: resolution.revision === revision };
  }

  async complete(id: string): Promise<void> {
    await this.update(id, { completed: true, revision: randomUUID() });
  }

  async claim(resolution: InviteResolution): Promise<boolean> {
    const outcome = await this.table
      .atomicMutation(resolution._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: resolution.revision,
        nextRevision: randomUUID(),
        patch: {},
      })
      .run();
    return outcome === "applied";
  }

  /** Advances a membership stage only against the exact observed revision. */
  async advanceMembership(
    resolution: InviteResolution,
    membershipPhase: InviteMembershipPhase,
    field: "membershipPhase" | "replacementPhase" = "membershipPhase",
  ): Promise<boolean> {
    const nextRevision = randomUUID();
    const outcome = await this.table
      .atomicMutation(resolution._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: resolution.revision,
        nextRevision,
        patch: { [field]: membershipPhase },
      })
      .run();
    if (outcome === "applied") return true;
    if (outcome === "not-applied") return false;
    const current = await this.get(resolution._id);
    if (current?.revision === nextRevision) return true;
    throw new Error(
      "Invite membership transition acknowledgement is indeterminate",
    );
  }
}

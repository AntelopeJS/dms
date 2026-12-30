import { strict as assert } from "node:assert";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { listenersFor } from "../../automation";
import type {
  InviteResolution,
  InviteResolutionReason,
} from "@antelopejs/interface-dms/db/tables/inviteResolutions.table";
import { type UserInvite, UserInviteModel } from "@antelopejs/interface-dms/db";
import {
  type CreateUserInviteTokenOptions,
  createUserInviteToken,
} from "@antelopejs/interface-dms/invites";
import {
  completeInviteResolution,
  decideInvite,
} from "@antelopejs/interface-dms/invite-resolution";

export type ListenerPayload = Parameters<
  Parameters<ReturnType<typeof listenersFor>["add"]>[0]
>[0];

export function hasDeliveryId(
  value: ListenerPayload,
): value is ListenerPayload & { deliveryId: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "deliveryId" in value &&
    typeof value.deliveryId === "string"
  );
}

export function inviteFixture(source: UserInvite): UserInvite {
  return {
    _id: source._id,
    createdAt: source.createdAt,
    email: source.email,
    firstname: source.firstname,
    lastname: source.lastname,
    roles_ids: source.roles_ids,
    language: source.language,
    token: source.token,
    asTenantOwner: source.asTenantOwner,
    expiresAt: source.expiresAt,
    creationResolutionId: source.creationResolutionId,
    extensions: source.extensions,
  };
}

export function resolutionFixture(source: InviteResolution): InviteResolution {
  return {
    _id: source._id,
    tenantId: source.tenantId,
    reason: source.reason,
    userId: source.userId,
    invite: source.invite,
    replacement: source.replacement,
    extensionKeys: source.extensionKeys,
    revision: source.revision,
    membershipPhase: source.membershipPhase,
    replacementPhase: source.replacementPhase,
    completed: source.completed,
    decidedAt: source.decidedAt,
  };
}

export async function retireInvite(
  tenantId: string,
  invite: UserInvite,
  reason: InviteResolutionReason,
  userId?: string,
): Promise<void> {
  const resolution = await decideInvite({ tenantId, invite, reason, userId });
  await completeInviteResolution(resolution);
}

/** Creates and replaces an invite, then stores a stray fresh row beside the kept replacement. */
export async function seedStrayFreshBesideKept(
  options: CreateUserInviteTokenOptions,
  strayId: string,
  strayToken: string,
) {
  const invites = GetModel(UserInviteModel, options.tenantId);
  await createUserInviteToken(options);
  const kept = await createUserInviteToken(options);
  const keptInvite = await invites.get(kept.inviteId);
  assert.ok(keptInvite);
  const stray = Object.assign(inviteFixture(keptInvite), {
    _id: strayId,
    token: strayToken,
    creationResolutionId: "",
  });
  await invites.insert(stray);
  return { invites, kept, keptInvite, stray };
}

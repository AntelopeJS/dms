import { strict as assert } from "node:assert";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserInviteModel } from "@antelopejs/interface-dms/db";
import { decideInvite } from "@antelopejs/interface-dms/invite-resolution";
import { createUserInviteToken } from "@antelopejs/interface-dms/invites";

export const TENANT = "tenant-lifecycle-test";
export const HTTP_PAYMENT_REQUIRED = 402;

export async function createAcceptedInviteResolution(
  email: string,
  userId: string,
) {
  const created = await createUserInviteToken({
    tenantId: TENANT,
    email,
    language: "en",
    roleIds: [],
    asTenantOwner: false,
  });
  const invite = await GetModel(UserInviteModel, TENANT).get(created.inviteId);
  assert.ok(invite);
  return decideInvite({
    tenantId: TENANT,
    invite,
    reason: "accepted",
    userId,
  });
}

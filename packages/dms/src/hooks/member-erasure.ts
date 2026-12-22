import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import {
  Hook,
  RegisterHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { getRowInstance } from "@antelopejs/interface-dms/utils/internal/row-instance";
import {
  AgentConnectionModel,
  McpActionProposalModel,
  MemberTokenModel,
  OAuthAuthorizationModel,
} from "../db";
import { deleteUserExportsInTenant } from "../utils";
import {
  addressesOf,
  eraseFromInvitations,
  eraseInviter,
} from "./internal/invited-member";
import { eraseFromNotifications } from "./internal/notified-member";

/** Deletes what the user let an agent do in their name. It already stopped working with the account. */
async function eraseAgentAccess({
  userId,
}: UserDeletedHookPayload): Promise<void> {
  await GetModel(MemberTokenModel).purgeUser(userId);
  await GetModel(AgentConnectionModel).purgeUser(userId);
  await GetModel(OAuthAuthorizationModel).purgeUser(userId);
  await GetModel(McpActionProposalModel, CROSS_INSTANCE).purgeUser(userId);
}

/** Deletes the exports the user started in the workspaces they left before the deletion. */
async function eraseExports({ userId }: UserDeletedHookPayload): Promise<void> {
  const rows = await GetModel(ExportJobModel, CROSS_INSTANCE)
    .table.filter((row) => row.key("userId").eq(userId))
    .run();
  for (const tenantId of new Set(rows.map((row) => getRowInstance(row)))) {
    await deleteUserExportsInTenant(tenantId, userId);
  }
}

async function eraseSentInvitations({
  userId,
}: UserDeletedHookPayload): Promise<void> {
  await eraseInviter(userId);
}

/** The notifications go first: the invitations hold the addresses the member had before. */
async function eraseNotificationsAndInvitations({
  userId,
  email,
  deletedAt = new Date(),
}: UserDeletedHookPayload): Promise<void> {
  const member = {
    userId,
    emails: await addressesOf(userId, email),
    deletedAt,
  };
  await eraseFromNotifications(member);
  await eraseFromInvitations(member);
}

/**
 * Erases a deleted user from the rows the DMS keeps for other people. Each
 * handler runs again by itself until it succeeds.
 */
export function registerMemberErasure(): void {
  RegisterHook(Hook.USER_DELETED, eraseAgentAccess);
  RegisterHook(Hook.USER_DELETED, eraseExports);
  RegisterHook(Hook.USER_DELETED, eraseSentInvitations);
  RegisterHook(Hook.USER_DELETED, eraseNotificationsAndInvitations);
}

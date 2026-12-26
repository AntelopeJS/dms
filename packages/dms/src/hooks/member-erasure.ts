import { GetResponsibleModule } from "@antelopejs/interface-core";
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
  type PendingErasureHook,
} from "../db";
import { deleteUserExportsInTenant } from "../utils";
import {
  addressesOf,
  eraseFromInvitations,
  eraseInviter,
} from "./internal/invited-member";
import {
  type DeletedMember,
  eraseFromNotifications,
} from "./internal/notified-member";

/**
 * Deletes what the user let an agent do in their name, in every workspace. The
 * approvals go first: a code exchange under way opens its connection, then
 * drops it when its approval is gone.
 */
export async function revokeAgentAccess(userId: string): Promise<void> {
  await GetModel(OAuthAuthorizationModel).purgeUser(userId);
  await GetModel(AgentConnectionModel).purgeUser(userId);
  await GetModel(MemberTokenModel).purgeUser(userId);
  await GetModel(McpActionProposalModel, CROSS_INSTANCE).purgeUser(userId);
}

async function eraseAgentAccess({
  userId,
}: UserDeletedHookPayload): Promise<void> {
  await revokeAgentAccess(userId);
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

/** The members {@link eraseNotificationsTogether} went through in this instance. */
const searchedTogether = new Set<string>();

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
  const searched = searchedTogether.delete(userId) && !email;
  if (!searched) await eraseFromNotifications([member]);
  await eraseFromInvitations(member);
}

/**
 * Takes members deleted earlier out of the notifications with one search,
 * which their own erasures would each repeat. An erasure that knows the
 * member's email, or that another instance or a later start runs, still does.
 */
export async function eraseNotificationsTogether(
  userIds: string[],
): Promise<void> {
  const members: DeletedMember[] = [];
  for (const userId of userIds) {
    const emails = await addressesOf(userId, "");
    members.push({ userId, emails, deletedAt: new Date() });
  }
  await eraseFromNotifications(members);
  for (const userId of userIds) searchedTogether.add(userId);
}

const HANDLERS = [
  eraseAgentAccess,
  eraseExports,
  eraseSentInvitations,
  eraseNotificationsAndInvitations,
];

/**
 * Erases a deleted user from the rows the DMS keeps for other people. Each
 * handler runs again by itself until it succeeds.
 */
export function registerMemberErasure(): void {
  for (const handler of HANDLERS) RegisterHook(Hook.USER_DELETED, handler);
}

/** The handlers `registerMemberErasure` registers, as an erasure stores those left to run. */
export function memberErasureHooks(): PendingErasureHook[] {
  const moduleId = GetResponsibleModule() ?? null;
  return HANDLERS.map(({ name }) => ({ moduleId, handler: name }));
}

import { GetResponsibleModule } from "@antelopejs/interface-core";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import {
  Hook,
  type MemberRemovedHookPayload,
  RegisterHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { getRowInstance } from "@antelopejs/interface-dms/utils/internal/row-instance";
import {
  AgentConnectionModel,
  McpActionProposalModel,
  MemberTokenModel,
  MockupFeedbackModel,
  OAuthAuthorizationModel,
  type PendingErasureHook,
  UserErasureModel,
} from "../db";
import { deleteUserExportsInTenant } from "../utils";
import {
  addressesOf,
  eraseFromInvitations,
  eraseInviter,
  expireInvitesSentBy,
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
  const stored = await GetModel(UserErasureModel).get(userId);
  const member = {
    userId,
    emails: await addressesOf(userId, email, stored?.knownAs?.emails),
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
  members: DeletedMember[],
): Promise<void> {
  await eraseFromNotifications(members);
  for (const { userId } of members) searchedTogether.add(userId);
}

/** Takes the user's name off the comments, replies and answers they wrote on the staging Studio, in every workspace. */
async function eraseMockupFeedback({
  userId,
}: UserDeletedHookPayload): Promise<void> {
  await GetModel(MockupFeedbackModel, CROSS_INSTANCE).forgetAuthor(userId);
}

/** Ends the invitations a removed member sent in the workspace they leave. */
async function endInvitesOfRemoved({
  tenantId,
  userIds,
}: MemberRemovedHookPayload): Promise<undefined> {
  for (const userId of userIds) await expireInvitesSentBy(tenantId, userId);
  return undefined;
}

const HANDLERS = [
  eraseAgentAccess,
  eraseExports,
  eraseSentInvitations,
  eraseNotificationsAndInvitations,
  eraseMockupFeedback,
];

/**
 * Erases a deleted user from the rows the DMS keeps for other people. Each
 * handler runs again by itself until it succeeds. A member who only leaves a
 * workspace takes the invitations they sent there with them.
 */
export function registerMemberErasure(): void {
  for (const handler of HANDLERS) RegisterHook(Hook.USER_DELETED, handler);
  RegisterHook(Hook.MEMBER_REMOVED, endInvitesOfRemoved);
}

/** The handlers `registerMemberErasure` registers, as an erasure stores those left to run. */
export function memberErasureHooks(): PendingErasureHook[] {
  const moduleId = GetResponsibleModule() ?? null;
  return HANDLERS.map(({ name }) => ({ moduleId, handler: name }));
}

import { assert } from "@antelopejs/interface-api-util";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  SessionModel,
  type User,
  UserExternalIdentityModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import {
  RoleModel,
  type TenantMember,
  TenantMemberModel,
  TenantModel,
  type UserInvite,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import {
  ExecuteHooks,
  Hook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ADMISSION_PAUSED } from "@antelopejs/interface-dms/db/internal/tenantLifecycle.model";
import { inOwnerChangeTurn } from "@antelopejs/interface-dms/internal/member-add-turn";
import { describeMemberRemoval } from "@antelopejs/interface-dms/internal/member-changes";
import { observeTenantLifecycle } from "@antelopejs/interface-dms/tenant-lifecycle";
import { changeTenantMembers } from "@antelopejs/interface-dms/tenant-members";
import { isSaasMode } from "@antelopejs/interface-dms/utils/saas-mode";
import {
  UserNotificationPreferencesModel,
  UserNotificationsModel,
} from "../../../db";
import {
  type AccountDeletionSteps,
  deletePersonalRows,
  deleteUserAndErase,
  eraseActorName,
  runAsErasedMember,
} from "../../../hooks";
import { announceSignInsEnded } from "../../../realtime";
import { deleteUserExportsInTenant } from "../../../utils";
import { accountDeletionSchema } from "../../../validation";
import { hasPassword } from "./current-password";
import { canEmailProof, proveIdentity } from "./identity-proof";
import {
  type AccountExport,
  type AccountInviteSource,
  type AccountMembershipSource,
  buildAccountExport,
  type DeletionBlocker,
  findDeletionBlockers,
  isDeletionConfirmed,
} from "./account-data";

const HTTP_CONFLICT = 409;
const DATA_I18N = "$page.settings.profile.data";
const LAST_OWNER_ERROR = `${DATA_I18N}.delete_error_last_owner`;

export interface AccountDeletionResult {
  success: true;
}

/** What deleting the account removes, for the confirmation to list. */
export interface AccountDeletionImpact {
  email: string;
  hasPassword: boolean;
  /** Whether the code asked of an account without a password can be emailed. */
  canEmailCode: boolean;
  memberships: number;
  sessions: number;
  notifications: number;
  externalIdentities: number;
  /** Invitations the user sent: they expire with the account. */
  invitesSent: number;
  /** Non-empty: the account cannot be deleted yet. */
  blockers: DeletionBlocker[];
}

/** Names of the roles `roleIds` stand for in `tenantId`. */
export async function roleNamesOf(
  tenantId: string,
  roleIds: string[],
): Promise<string[]> {
  if (roleIds.length === 0) return [];
  const roles = await GetModel(RoleModel, tenantId).getBy("_id", ...roleIds);
  return roles.map((role) => role.name);
}

async function tenantNames(tenantIds: string[]): Promise<Map<string, string>> {
  const tenants = await GetModel(TenantModel).getMany(tenantIds);
  return new Map(tenants.map((tenant) => [tenant._id, tenant.name]));
}

/** The user's memberships in every tenant, with role names and co-owners. */
export async function loadMemberships(
  userId: string,
): Promise<AccountMembershipSource[]> {
  const rows = await GetModel(
    TenantMemberModel,
    CROSS_INSTANCE,
  ).listByUserWithTenantIds(userId);
  const names = await tenantNames(rows.map((row) => row.tenantId));
  return Promise.all(
    rows.map(async ({ tenantId, member }) => ({
      tenantId,
      tenantName: names.get(tenantId) ?? tenantId,
      member,
      roleNames: await roleNamesOf(tenantId, member.roleIds ?? []),
      otherOwners: await GetModel(
        TenantMemberModel,
        tenantId,
      ).countOwnersExcluding([userId]),
    })),
  );
}

async function invitesSentIn(
  tenantId: string,
  userId: string,
): Promise<AccountInviteSource[]> {
  const model = GetModel(UserInviteModel, tenantId);
  const rows = await model.table
    .filter((row) => row.key("invitedBy").eq(userId))
    .run();
  const invites = rows
    .map((row) => UserInviteModel.fromDatabase(row))
    .filter((invite): invite is UserInvite => invite !== undefined);
  const namesByRoleIds = new Map<string, Promise<string[]>>();
  const namesOf = (roleIds: string[]): Promise<string[]> => {
    const key = JSON.stringify(roleIds);
    const cached = namesByRoleIds.get(key);
    if (cached) return cached;
    const names = roleNamesOf(tenantId, roleIds);
    namesByRoleIds.set(key, names);
    return names;
  };
  return Promise.all(
    invites.map(async (invite) => ({
      tenantId,
      invite,
      roleNames: await namesOf(invite.roles_ids ?? []),
    })),
  );
}

/** Invitations the user sent in the tenants they belong to. */
async function loadInvitesSent(
  userId: string,
  memberships: AccountMembershipSource[],
): Promise<AccountInviteSource[]> {
  const perTenant = await Promise.all(
    memberships.map(({ tenantId }) => invitesSentIn(tenantId, userId)),
  );
  return perTenant.flat();
}

/** The export file of `user`, read from every table keyed on their id. */
export async function loadAccountExport(user: User): Promise<AccountExport> {
  const memberships = await loadMemberships(user._id);
  const [preferences, notifications, sessions, identities, invitesSent] =
    await Promise.all([
      GetModel(UserNotificationPreferencesModel).getByUserId(user._id),
      GetModel(UserNotificationsModel).getByUserId(user._id),
      GetModel(SessionModel).getByUserId(user._id),
      GetModel(UserExternalIdentityModel).getByUserId(user._id),
      loadInvitesSent(user._id, memberships),
    ]);
  return buildAccountExport({
    user,
    hasPassword: await hasPassword(user),
    notificationPreferences: preferences?.preferences ?? {},
    memberships,
    notifications,
    sessions,
    identities,
    invitesSent,
    exportedAt: new Date(),
  });
}

/** Blockers of an account deletion, from its memberships and the platform. */
export async function loadDeletionBlockers(
  user: User,
  memberships: AccountMembershipSource[],
): Promise<DeletionBlocker[]> {
  const isPlatformOwner = user.owner === true;
  const otherPlatformOwners = isPlatformOwner
    ? await GetModel(UserModel).countOwnersExcluding([user._id])
    : 0;
  return findDeletionBlockers(memberships, {
    isPlatformOwner,
    otherPlatformOwners,
  });
}

/** What deleting `user` would remove, and what stands in the way. */
export async function loadDeletionImpact(
  user: User,
): Promise<AccountDeletionImpact> {
  const memberships = await loadMemberships(user._id);
  const [sessions, notifications, identities, invitesSent, blockers] =
    await Promise.all([
      GetModel(SessionModel).getByUserId(user._id),
      GetModel(UserNotificationsModel).countFeed(user._id),
      GetModel(UserExternalIdentityModel).getByUserId(user._id),
      loadInvitesSent(user._id, memberships),
      loadDeletionBlockers(user, memberships),
    ]);
  return {
    email: user.email,
    hasPassword: await hasPassword(user),
    canEmailCode: await canEmailProof(user),
    memberships: memberships.length,
    sessions: sessions.length,
    notifications: notifications.all,
    externalIdentities: identities.length,
    invitesSent: invitesSent.length,
    blockers,
  };
}

async function assertTenantKeepsAnOwner(
  userId: string,
  tenantId: string,
  member: TenantMember,
): Promise<void> {
  if (!member.isTenantOwner) return;
  const otherOwners = await GetModel(
    TenantMemberModel,
    tenantId,
  ).countOwnersExcluding([userId]);
  assert(otherOwners > 0, HTTP_CONFLICT, LAST_OWNER_ERROR);
}

/**
 * Leaves one tenant the way removing a member does, hooks included, with the
 * exports the user started there. A tenant holding a lifecycle barrier
 * refuses it, which stops the account deletion. The membership goes last: it
 * is what makes a deletion cut here leave the tenant again, hooks included.
 */
async function leaveTenant(userId: string, tenantId: string): Promise<void> {
  const memberModel = GetModel(TenantMemberModel, tenantId);
  await changeTenantMembers(tenantId, async () => {
    const member = await memberModel.getByUser(userId);
    if (!member) return { changes: [], write: async () => undefined };
    await assertTenantKeepsAnOwner(userId, tenantId, member);
    return {
      changes: [describeMemberRemoval(member)],
      write: async () => {
        await deleteUserExportsInTenant(tenantId, userId);
        await ExecuteHooks(Hook.MEMBER_REMOVED, {
          tenantId,
          userIds: [userId],
        });
        await memberModel.delete(member._id);
      },
    };
  });
}

/**
 * Refuses unless the user can leave every tenant now, before they leave the
 * first: none loses its last owner, holds a barrier or is being deleted.
 */
async function assertCanLeave(
  user: User,
  memberships: AccountMembershipSource[],
): Promise<void> {
  const blockers = await loadDeletionBlockers(user, memberships);
  assert(blockers.length === 0, HTTP_CONFLICT, LAST_OWNER_ERROR);
  for (const { tenantId } of memberships) {
    const { barrierId, closed } = await observeTenantLifecycle(tenantId);
    assert(!barrierId && !closed, HTTP_CONFLICT, ADMISSION_PAUSED);
  }
}

/** Leaves every tenant the user is still in, one `changeTenantMembers` call each. */
async function leaveTenants(user: User): Promise<void> {
  const memberships = await loadMemberships(user._id);
  if (memberships.length === 0) return;
  await assertCanLeave(user, memberships);
  for (const { tenantId } of memberships) await leaveTenant(user._id, tenantId);
}

/** Deletes every row keyed on the user but their own, and their avatar. */
async function deleteAccountContent(user: User): Promise<void> {
  await GetModel(SessionModel).deleteByUserId(user._id);
  announceSignInsEnded(user._id);
  await deletePersonalRows(user);
  await eraseActorName(user);
}

/**
 * Takes the platform ownership from an account about to go, unless no one else
 * has it: of two owners who leave at once, the second one finds itself alone.
 */
async function giveUpPlatformOwnership({ _id }: User): Promise<void> {
  const users = GetModel(UserModel);
  await inOwnerChangeTurn(
    DEFAULT_TENANT_ID,
    async () => {
      const others = await users.countOwnersExcluding([_id]);
      assert(others > 0, HTTP_CONFLICT, LAST_OWNER_ERROR);
    },
    () => users.update(_id, { owner: false }),
  );
}

/**
 * Gives the platform ownership back to an account that stays, unless it still
 * has it. Outside SaaS mode it follows the ownership of the default workspace,
 * which may have moved meanwhile.
 */
async function takeBackPlatformOwnership({ _id }: User): Promise<void> {
  const users = GetModel(UserModel);
  await inOwnerChangeTurn(
    DEFAULT_TENANT_ID,
    async () => {
      if ((await users.get(_id))?.owner) return true;
      const seat = await GetModel(
        TenantMemberModel,
        DEFAULT_TENANT_ID,
      ).getByUser(_id);
      return (await isSaasMode()) || !seat || seat.isTenantOwner === true;
    },
    (owner) => users.update(_id, { owner }),
  );
}

/** The steps of a deletion, for the request and for the instance that finishes one a stop cut. */
export const accountDeletionSteps: AccountDeletionSteps = {
  giveUpPlatformOwnership,
  takeBackPlatformOwnership,
  leaveWorkspaces: leaveTenants,
  deleteContent: deleteAccountContent,
};

/** What `Hook.USER_DELETED` hands its handlers for a user deleting itself. */
export function selfDeletionPayload(
  user: User,
  memberships: AccountMembershipSource[],
): UserDeletedHookPayload {
  return {
    userId: user._id,
    email: user.email,
    tenantIds: memberships.map(({ tenantId }) => tenantId),
    reason: "self",
  };
}

/**
 * Deletes the account and every row keyed on it: memberships, the exports
 * started in each tenant and their files, notifications and their
 * preferences, known devices and failed sign-ins, a pending email change,
 * sign-in links of providers, sessions — which signs the user out everywhere
 * — and the user row, with its two-factor data. The invitations the user sent
 * expire, and an admin can resend them. `registerMemberErasure` takes the
 * user out of the rows kept for other people. The caller has checked the
 * password and the confirmation; the blockers are checked again here, and
 * each tenant's owners right before leaving it. Nothing is stored or deleted
 * when one of them refuses.
 *
 * The one way the DMS deletes a user: any other path deleting one goes
 * through here, so `Hook.USER_DELETED` fires for every deletion. A handler that
 * fails does not reject: `deleteUserAndErase` stored it and runs it again.
 *
 * It runs as the erased member, not as the member's request or whoever
 * called it: the writes of the deletion and of the `Hook.USER_DELETED`
 * handlers are recorded without naming them and without the values they wrote,
 * since the erasure of the audit trail may have run before them.
 */
export function deleteAccount(user: User): Promise<void> {
  return runAsErasedMember(user._id, () => deleteAccountRows(user));
}

async function deleteAccountRows(user: User): Promise<void> {
  const memberships = await loadMemberships(user._id);
  await assertCanLeave(user, memberships);
  await deleteUserAndErase(
    user,
    selfDeletionPayload(user, memberships),
    accountDeletionSteps,
  );
}

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

/** The stored row of the signed-in user: the guard's copy may be stale. */
export async function requireStoredUser(user: User): Promise<User> {
  const stored = await GetModel(UserModel).get(user._id);
  assert(stored, HTTP_NOT_FOUND, "error.user_not_found");
  return stored;
}

/**
 * Checks the typed e-mail, who is asking and the blockers, then deletes the
 * account of the signed-in user. A last owner is refused with 409.
 *
 * @param user The signed-in user
 * @param input `{ password?, code?, confirmation }`
 */
export async function requestAccountDeletion(
  user: User,
  input: ReturnType<typeof accountDeletionSchema.parse>,
): Promise<AccountDeletionResult> {
  const userModel = GetModel(UserModel);
  const stored = await requireStoredUser(user);
  assert(
    isDeletionConfirmed(stored, input.confirmation),
    HTTP_BAD_REQUEST,
    `${DATA_I18N}.delete_error_confirmation`,
  );
  await proveIdentity(userModel, stored, {
    currentPassword: input.password,
    code: input.code,
  });
  await deleteAccount(stored);
  return { success: true };
}

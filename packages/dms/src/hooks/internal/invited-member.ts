import { CROSS_INSTANCE, ValueProxy } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  type InviteResolution,
  TenantMemberModel,
  type UserInvite,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import {
  completeInviteResolution,
  decideInvite,
} from "@antelopejs/interface-dms/invite-resolution";
import { observeTenantLifecycle } from "@antelopejs/interface-dms/tenant-lifecycle";
import { changeTenantMembers } from "@antelopejs/interface-dms/tenant-members";
import { getRowInstance } from "@antelopejs/interface-dms/utils/internal/row-instance";
import { getUserErasureConfig } from "../../config";
import type { DeletedMember } from "./notified-member";

const NO_EMAIL = "";

/**
 * Runs a write of members or invitations that changes no membership. A closed
 * workspace admits none, and its own deletion drops these rows.
 */
async function writeInWorkspace(
  tenantId: string,
  write: () => Promise<void>,
): Promise<void> {
  if ((await observeTenantLifecycle(tenantId)).closed) return write();
  await changeTenantMembers(tenantId, async () => ({ changes: [], write }));
}

type InstanceId = Parameters<typeof GetModel>[1];

/** Runs `write` once in each workspace that has one of `rows`, read across workspaces. */
async function writeWhere(
  rows: Parameters<typeof getRowInstance>[0][],
  write: (tenantId: string) => Promise<number>,
): Promise<void> {
  for (const tenantId of new Set(rows.map((row) => getRowInstance(row)))) {
    await writeInWorkspace(tenantId, async () => {
      await write(tenantId);
    });
  }
}

/** Ends the invitations of a workspace that the user sent. An admin can still resend them. */
export async function expireInvitesSentBy(
  tenantId: string,
  userId: string,
): Promise<void> {
  const now = new Date();
  await GetModel(UserInviteModel, tenantId)
    .table.filter((row) =>
      row.key("invitedBy").eq(userId).and(row.key("expiresAt").gt(now)),
    )
    .update({ expiresAt: now })
    .run();
}

/**
 * Clears the deleted user as the sender of the members and invitations of
 * every workspace, and ends those invitations.
 */
export async function eraseInviter(userId: string): Promise<void> {
  const membersOf = (instance: InstanceId) =>
    GetModel(TenantMemberModel, instance).table.filter((row) =>
      row.key("invitedBy").eq(userId),
    );
  const invitesOf = (instance: InstanceId) =>
    GetModel(UserInviteModel, instance).table.filter((row) =>
      row.key("invitedBy").eq(userId),
    );
  await writeWhere(await membersOf(CROSS_INSTANCE).run(), (tenantId) =>
    membersOf(tenantId).update({ invitedBy: null }).run(),
  );
  await writeWhere(await invitesOf(CROSS_INSTANCE).run(), async (tenantId) => {
    await expireInvitesSentBy(tenantId, userId);
    return invitesOf(tenantId).update({ invitedBy: null }).run();
  });
}

/** The decisions that name the member, as who joined, was invited or sent the invitation. */
async function decisionsNaming({
  userId,
  emails,
}: DeletedMember): Promise<InviteResolution[]> {
  const addresses = ValueProxy.constant(emails);
  const rows = await GetModel(InviteResolutionsModel, CROSS_INSTANCE)
    .table.filter((row) => {
      const [invite, replacement] = [
        row.key("invite"),
        row.key("replacement").default({}).cast<UserInvite>(),
      ];
      return row
        .key("userId")
        .eq(userId)
        .or(invite.key("invitedBy").eq(userId))
        .or(replacement.key("invitedBy").eq(userId))
        .or(addresses.includes(invite.key("email")))
        .or(addresses.includes(replacement.key("email")));
    })
    .run();
  return rows.flatMap((row) => InviteResolutionsModel.fromDatabase(row) ?? []);
}

/**
 * The member's addresses: the one the account had, those they joined under
 * before they changed it, and the `others` they are known to have had. One of
 * the last two is left out when an account or a pending invitation has it now,
 * because it may name that person.
 */
export async function addressesOf(
  userId: string,
  email: string,
  others: string[] = [],
): Promise<string[]> {
  const joined = await decisionsNaming({
    userId,
    emails: [],
    deletedAt: new Date(),
  });
  const former = joined
    .filter((decision) => decision.userId === userId)
    .map(({ invite }) => invite.email);
  const addresses = new Set([email]);
  for (const address of new Set([...former, ...others])) {
    const isTaken =
      (await GetModel(UserModel).getByEmail(address)) ??
      (await GetModel(UserInviteModel, CROSS_INSTANCE).getByEmail(address));
    if (!isTaken) addresses.add(address);
  }
  addresses.delete(NO_EMAIL);
  return [...addresses];
}

/** A stored invitation, or what PostgreSQL gives back for a null one: nothing. */
type StoredInvite = UserInvite | null | undefined;

/** Whether `invite` was sent to the member, and not since to someone else at the same address. */
function isSentTo(
  invite: StoredInvite,
  { emails, deletedAt }: DeletedMember,
): boolean {
  if (!invite) return false;
  return (
    emails.includes(invite.email) && new Date(invite.createdAt) <= deletedAt
  );
}

function isInvitee(
  invite: StoredInvite,
  { userId }: InviteResolution,
  member: DeletedMember,
): boolean {
  return userId ? userId === member.userId : isSentTo(invite, member);
}

function concerns(decision: InviteResolution, member: DeletedMember): boolean {
  return (
    isInvitee(decision.invite, decision, member) ||
    isInvitee(decision.replacement, decision, member)
  );
}

/**
 * Ends the invitation `decision` retires. An acceptance cut midway is closed
 * as it stands: replayed, it would make the deleted account a member. So is
 * any invitation a module has kept from ending for `missingModuleMs`.
 */
async function settle(
  decision: InviteResolution,
  { deletedAt }: DeletedMember,
): Promise<void> {
  const { tenantId, invite } = decision;
  const decisions = GetModel(InviteResolutionsModel, tenantId);
  const { closed } = await observeTenantLifecycle(tenantId);
  const waitedMs = Date.now() - deletedAt.getTime();
  if (
    decision.completed ||
    decision.reason === "accepted" ||
    closed ||
    waitedMs >= getUserErasureConfig().missingModuleMs
  ) {
    await writeInWorkspace(tenantId, async () => {
      await GetModel(UserInviteModel, tenantId).delete(invite._id);
      await decisions.complete(decision._id);
    });
    return;
  }
  const withoutInviterToNotify = Object.assign({}, invite, { invitedBy: null });
  await decisions.update(decision._id, { invite: withoutInviterToNotify });
  await completeInviteResolution(decision);
}

async function cancelPendingInvites(member: DeletedMember): Promise<void> {
  const invites = GetModel(UserInviteModel, CROSS_INSTANCE);
  for (const email of member.emails) {
    for (const row of await invites.table.getAll(email, "email").run()) {
      const invite = UserInviteModel.fromDatabase(row);
      if (!invite || !isSentTo(invite, member)) continue;
      const tenantId = getRowInstance(row);
      const decided = await GetModel(
        InviteResolutionsModel,
        tenantId,
      ).getForInvite(tenantId, invite._id);
      await settle(
        decided ??
          (await decideInvite({ tenantId, invite, reason: "cancelled" })),
        member,
      );
    }
  }
}

function withoutMember(
  invite: UserInvite,
  decision: InviteResolution,
  member: DeletedMember,
): UserInvite {
  const kept = Object.assign({}, invite);
  if (invite.invitedBy === member.userId) kept.invitedBy = null;
  if (!isInvitee(invite, decision, member)) return kept;
  return Object.assign(kept, {
    email: NO_EMAIL,
    firstname: null,
    lastname: null,
    extensions: null,
  });
}

/**
 * Takes a deleted member out of the invitations of every workspace, deleted
 * ones included. A pending invitation to them is cancelled. The decisions
 * stay, because they are what keeps a retired invitation from working again,
 * without the address, the names and what modules attached.
 */
export async function eraseFromInvitations(
  member: DeletedMember,
): Promise<void> {
  for (const decision of await decisionsNaming(member)) {
    if (!decision.completed && concerns(decision, member)) {
      await settle(decision, member);
    }
  }
  await cancelPendingInvites(member);
  for (const decision of await decisionsNaming(member)) {
    const { _id, tenantId, userId, invite, replacement } = decision;
    if (!decision.completed && concerns(decision, member)) {
      throw new Error(
        `the invitation decision '${_id}' is still being settled`,
      );
    }
    await GetModel(InviteResolutionsModel, tenantId).update(_id, {
      userId: userId === member.userId ? null : (userId ?? null),
      invite: withoutMember(invite, decision, member),
      replacement: replacement
        ? withoutMember(replacement, decision, member)
        : null,
    });
  }
}

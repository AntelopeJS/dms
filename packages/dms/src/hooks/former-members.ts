import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import type { InviteResolution } from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import { SystemStateModel, UserErasureModel } from "../db";
import { memberErasureHooks } from "./member-erasure";

const DECISIONS_PER_PAGE = 500;

/** The users an invitation names by id: who accepted it and who sent it. */
function userIdsOf({
  userId,
  invite,
  replacement,
}: InviteResolution): string[] {
  return [userId, invite.invitedBy, replacement?.invitedBy].filter(
    (id): id is string => !!id,
  );
}

/**
 * Stores an erasure for each of `userIds` whose account is gone, for the
 * DMS's own handlers alone. It holds no email: the handlers find the address
 * in the invitation the user accepted, unless someone else has it now.
 */
async function eraseThoseWithoutAccount(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  const accounts = await GetModel(UserModel).getBy("_id", ...userIds);
  const existing = new Set(accounts.map(({ _id }) => _id));
  const erasures = GetModel(UserErasureModel);
  for (const userId of userIds) {
    if (existing.has(userId)) continue;
    const now = new Date();
    await erasures.recordIfNone({
      _id: userId,
      email: "",
      tenantIds: [],
      reason: "self",
      deletedAt: now,
      pendingHooks: memberErasureHooks(),
      tries: 0,
      nextTryAt: now,
    });
  }
}

/**
 * Erases, once per database, the members deleted before the DMS took them out
 * of the rows it keeps for other people. It finds them by the ids in the
 * invitations of every workspace, one page at a time. A start that stopped
 * halfway begins again, and finds only what is left.
 */
export async function eraseFormerMembers(): Promise<void> {
  const systemState = GetModel(SystemStateModel);
  const state = await systemState.getConfig();
  if (!state || state.former_members_erased_at) return;
  const decisions = GetModel(InviteResolutionsModel, CROSS_INSTANCE);
  let cursor = "";
  for (;;) {
    const page = await decisions.table
      .filter((row) => row.key("_id").gt(cursor))
      .orderBy("_id")
      .slice(0, DECISIONS_PER_PAGE)
      .run();
    const last = page.at(-1);
    if (!last) break;
    await eraseThoseWithoutAccount([...new Set(page.flatMap(userIdsOf))]);
    cursor = last._id;
  }
  await systemState.update(state._id, { former_members_erased_at: new Date() });
}

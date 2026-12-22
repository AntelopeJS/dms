import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import type { InviteResolution } from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import { SystemStateModel, UserErasureModel } from "../db";
import {
  eraseNotificationsTogether,
  memberErasureHooks,
} from "./member-erasure";

const DECISIONS_PER_PAGE = 500;
const MEMBERS_PER_SEARCH = 100;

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

async function withoutAccount(userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const accounts = await GetModel(UserModel).getBy("_id", ...userIds);
  const existing = new Set(accounts.map(({ _id }) => _id));
  return userIds.filter((userId) => !existing.has(userId));
}

/**
 * Stores an erasure for each of `userIds`, for the DMS's own handlers alone.
 * It holds no email: the handlers find the address in the invitation the user
 * accepted, unless someone else has it now.
 */
async function storeErasures(userIds: string[]): Promise<void> {
  const erasures = GetModel(UserErasureModel);
  for (const userId of userIds) {
    const now = new Date();
    await erasures.recordIfNone({
      _id: userId,
      email: "",
      tenantIds: [],
      reason: "self",
      stage: "modules",
      requestedAt: now,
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
 * invitations of every workspace, one page at a time, and searches the
 * notifications once for many of them. A start that stopped halfway begins
 * again, and finds only what is left.
 */
export async function eraseFormerMembers(): Promise<void> {
  const systemState = GetModel(SystemStateModel);
  const state = await systemState.getConfig();
  if (!state || state.former_members_erased_at) return;
  const decisions = GetModel(InviteResolutionsModel, CROSS_INSTANCE);
  const former = new Set<string>();
  let cursor = "";
  for (;;) {
    const page = await decisions.table
      .filter((row) => row.key("_id").gt(cursor))
      .orderBy("_id")
      .slice(0, DECISIONS_PER_PAGE)
      .run();
    const last = page.at(-1);
    if (!last) break;
    const named = [...new Set(page.flatMap(userIdsOf))];
    for (const userId of await withoutAccount(named)) former.add(userId);
    cursor = last._id;
  }
  const userIds = [...former];
  for (let from = 0; from < userIds.length; from += MEMBERS_PER_SEARCH) {
    const together = userIds.slice(from, from + MEMBERS_PER_SEARCH);
    await eraseNotificationsTogether(together);
    await storeErasures(together);
  }
  await systemState.update(state._id, { former_members_erased_at: new Date() });
}

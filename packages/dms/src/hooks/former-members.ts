import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import type { InviteResolution } from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import { inviteeDisplayName } from "@antelopejs/interface-dms/invitee-display-name";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import {
  AuditEventModel,
  type AuditEventRow,
  forEachTenantId,
  SystemStateModel,
  UserErasureModel,
} from "../db";
import {
  auditTrailErasureHook,
  eraseFromAuditTrails,
} from "./audit-trail-erasure";
import { addressesOf } from "./internal/invited-member";
import {
  eraseNotificationsTogether,
  memberErasureHooks,
} from "./member-erasure";

const DECISIONS_PER_PAGE = 500;
const ACCOUNTS_PER_READ = 500;
const MEMBERS_PER_SEARCH = 100;
const NO_EMAIL = "";
const EMAIL = z.email();

/** What the database still tells of a member deleted earlier. */
interface FormerMember {
  /** The workspaces they belonged to. */
  tenantIds: Set<string>;
  emails: Set<string>;
  names: Set<string>;
}

/** The members deleted earlier, by user id. */
type FormerMembers = Map<string, FormerMember>;

function memberIn(former: FormerMembers, userId: string): FormerMember {
  const known = former.get(userId);
  if (known) return known;
  const member = {
    tenantIds: new Set<string>(),
    emails: new Set<string>(),
    names: new Set<string>(),
  };
  former.set(userId, member);
  return member;
}

function* chunksOf(ids: string[], size: number): Generator<string[]> {
  for (let from = 0; from < ids.length; from += size) {
    yield ids.slice(from, from + size);
  }
}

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

async function withoutAccount(userIds: string[]): Promise<Set<string>> {
  const without = new Set(userIds);
  for (const asked of chunksOf([...without], ACCOUNTS_PER_READ)) {
    const accounts = await GetModel(UserModel).getBy("_id", ...asked);
    for (const { _id } of accounts) without.delete(_id);
  }
  return without;
}

/** Adds those the invitations of every workspace name by id, one page at a time. */
async function findInInvitations(former: FormerMembers): Promise<void> {
  const decisions = GetModel(InviteResolutionsModel, CROSS_INSTANCE);
  let cursor = "";
  for (;;) {
    const page = await decisions.table
      .filter((row) => row.key("_id").gt(cursor))
      .orderBy("_id")
      .slice(0, DECISIONS_PER_PAGE)
      .run();
    const last = page.at(-1);
    if (!last) return;
    const gone = await withoutAccount(page.flatMap(userIdsOf));
    for (const userId of gone) memberIn(former, userId);
    for (const { userId, tenantId, invite } of page) {
      if (!userId || !gone.has(userId)) continue;
      const { tenantIds, names } = memberIn(former, userId);
      tenantIds.add(tenantId);
      const name = inviteeDisplayName(invite.firstname, invite.lastname);
      if (name) names.add(name);
    }
    cursor = last._id;
  }
}

/** Adds those whose membership the audit trail of a workspace has an event of. */
async function findInAuditTrails(former: FormerMembers): Promise<void> {
  await forEachTenantId(async (tenantId) => {
    const members = await new AuditEventModel(tenantId).memberIds();
    for (const userId of await withoutAccount(members)) {
      memberIn(former, userId).tenantIds.add(tenantId);
    }
  });
}

function readOwnValues(
  { names, emails }: FormerMember,
  values: AuditEventRow["before"],
): void {
  if (isString(values?.name)) names.add(values.name);
  const email = EMAIL.safeParse(values?.email);
  if (email.success) emails.add(email.data.toLowerCase());
}

/** Adds the names and addresses the audit trail says each member's own record held. */
async function readOwnRecords(former: FormerMembers): Promise<void> {
  await forEachTenantId(async (tenantId) => {
    const trail = new AuditEventModel(tenantId);
    for (const userIds of chunksOf([...former.keys()], MEMBERS_PER_SEARCH)) {
      for await (const page of trail.values(userIds)) {
        for (const { recordId, before, after } of page) {
          const member = memberIn(former, recordId);
          readOwnValues(member, before);
          readOwnValues(member, after);
        }
      }
    }
  });
}

/**
 * The ids of those an audit trail may still name. An erasure reads every trail
 * for one member, so this reads them once for all, and spares the others.
 */
async function namedInAuditTrails(
  former: FormerMembers,
  signal: AbortSignal | undefined,
): Promise<Set<string>> {
  const named = new Set<string>();
  if (former.size === 0) return named;
  const searched = [...former].map(([userId, { emails, names }]) => ({
    userId,
    texts: [userId, ...emails, ...names].map((text) =>
      JSON.stringify(text).slice(1, -1).toLowerCase(),
    ),
  }));
  await forEachTenantId(async (tenantId) => {
    for await (const page of new AuditEventModel(tenantId).values()) {
      if (signal?.aborted) return;
      const written = JSON.stringify(page).toLowerCase();
      for (const { userId, texts } of searched) {
        if (texts.some((text) => written.includes(text))) named.add(userId);
      }
    }
  });
  return named;
}

/**
 * Stores an erasure of the member, for the DMS's own handlers alone. It holds
 * no email: the handlers find the address in the invitation the user accepted,
 * unless someone else has it now.
 *
 * @returns Whether the stored erasure does all it must: one stored before may
 * leave the audit trail out
 */
async function storeErasure(
  userId: string,
  { tenantIds, emails, names }: FormerMember,
  isNamedInTrail: boolean,
): Promise<boolean> {
  const now = new Date();
  const { pendingHooks } = await GetModel(UserErasureModel).recordIfNone({
    _id: userId,
    email: NO_EMAIL,
    knownAs: isNamedInTrail ? { emails: [...emails], names: [...names] } : null,
    tenantIds: [...tenantIds],
    reason: "self",
    stage: "modules",
    requestedAt: now,
    deletedAt: now,
    pendingHooks: isNamedInTrail
      ? [auditTrailErasureHook(), ...memberErasureHooks()]
      : memberErasureHooks(),
    tries: 0,
    nextTryAt: now,
  });
  return (
    !isNamedInTrail ||
    pendingHooks.some(({ handler }) => handler === eraseFromAuditTrails.name)
  );
}

/**
 * Erases, once per database, the members deleted before the DMS took them out
 * of the rows it keeps for other people and of what the audit trail says was
 * written. It finds them by the ids in the invitations and the audit trail of
 * every workspace, and searches the notifications once for many of them. A
 * start that stopped halfway begins again, and finds only what is left.
 */
export async function eraseFormerMembers(signal?: AbortSignal): Promise<void> {
  const systemState = GetModel(SystemStateModel);
  const state = await systemState.getConfig();
  if (!state || state.former_members_erased_from_trail_at) return;
  const former: FormerMembers = new Map();
  await findInInvitations(former);
  await findInAuditTrails(former);
  await readOwnRecords(former);
  for (const [userId, member] of former) {
    member.emails = new Set(
      await addressesOf(userId, NO_EMAIL, [...member.emails]),
    );
  }
  const named = await namedInAuditTrails(former, signal);
  if (signal?.aborted) return;
  let isComplete = true;
  for (const userIds of chunksOf([...former.keys()], MEMBERS_PER_SEARCH)) {
    const deletedAt = new Date();
    await eraseNotificationsTogether(
      userIds.map((userId) => ({
        userId,
        emails: [...memberIn(former, userId).emails],
        deletedAt,
      })),
    );
    for (const userId of userIds) {
      const isStored = await storeErasure(
        userId,
        memberIn(former, userId),
        named.has(userId),
      );
      isComplete &&= isStored;
    }
  }
  if (!isComplete) return;
  await systemState.update(state._id, {
    former_members_erased_from_trail_at: new Date(),
  });
}

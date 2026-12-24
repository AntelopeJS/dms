import { HTTPResult } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { InviteDecision } from "./db/models/inviteResolutions.model";
import { InviteResolutionsModel } from "./db/internal/inviteResolutions.model";
import type { InviteResolution } from "./db/tables/inviteResolutions.table";
import { UserInviteModel } from "./db/models/user_invites.model";
import type { UserInvite } from "./db/tables/user_invites.table";
import { changeTenantMembers } from "./tenant-members";
import {
  completeAdmittedInviteResolution,
  inviteExtensionKeys,
} from "./internal/invite-resolution";
import { describeInviteMembership } from "./internal/invite-membership";
import { isSameInviteContent } from "./internal/invite-content";

const HTTP_CONFLICT = 409;
/**
 * The outcome {@link decideInvite} records. The DMS works out the extension
 * keys, so a caller does not pass them.
 */
export type ResolveInviteInput = Omit<InviteDecision, "extensionKeys">;

/** Loads the exact incarnation or its durable snapshot so failed actions can resume. */
export async function loadInviteForAction(
  tenantId: string,
  inviteId: string,
): Promise<UserInvite | undefined> {
  const invite = await GetModel(UserInviteModel, tenantId).get(inviteId);
  if (invite) return invite;
  const resolution = await GetModel(
    InviteResolutionsModel,
    tenantId,
  ).getForInvite(tenantId, inviteId);
  return resolution?.invite;
}

/**
 * Rejects actions on a replacement until its creating hooks complete.
 *
 * @throws HTTPResult 409 `$dms.refusals.invite.creation_pending` until then
 */
export async function assertInviteReady(
  tenantId: string,
  invite: UserInvite,
): Promise<void> {
  if (!invite.creationResolutionId) return;
  const parent = await GetModel(InviteResolutionsModel, tenantId).get(
    invite.creationResolutionId,
  );
  assert(
    parent?.completed,
    HTTP_CONFLICT,
    "$dms.refusals.invite.creation_pending",
  );
}

function assertSameDecision(
  resolution: InviteResolution,
  input: ResolveInviteInput,
): void {
  assert(
    resolution.reason === input.reason &&
      (resolution.userId ?? null) === (input.userId ?? null),
    HTTP_CONFLICT,
    "$dms.refusals.invite.different_decision",
  );
  assert(
    isSameInviteContent(resolution.replacement, input.replacement),
    HTTP_CONFLICT,
    "$dms.refusals.invite.different_replacement",
  );
}

async function assertOnlyInviteOfEmail(
  tenantId: string,
  invite: UserInvite,
): Promise<void> {
  const invites = GetModel(UserInviteModel, tenantId);
  if (await invites.isOnlyInviteOfEmail(invite)) return;
  const stored = await invites.listByEmail(invite.email);
  const other = stored.some((row) => row._id === invite._id)
    ? stored.find((row) => row._id !== invite._id)
    : undefined;
  throw new HTTPResult(
    HTTP_CONFLICT,
    other
      ? {
          message: "$dms.refusals.invite.another_invite_pending",
          params: {
            inviteId: other._id,
            createdAt: other.createdAt.toISOString(),
          },
        }
      : "$dms.refusals.invite.email_invited_concurrently",
  );
}

/**
 * Chooses one permanent outcome; all competing lifecycle paths must use this before effects.
 * A new replacement is refused with HTTP 409 unless its invite is the only invite of its email,
 * so a fresh invite that lost a concurrent creation is withdrawn, never replaced. While the
 * invite is stored, the refusal names another invite of the email, whose cancellation lets
 * the replacement through.
 *
 * Deciding the same outcome again returns the stored decision, so a failed
 * action can resume. It does not authorize the caller, and it has no effect of
 * its own: pass what it returns to {@link completeInviteResolution}.
 *
 * @throws HTTPResult 409 when the invite already has a decision with another
 * reason, user or replacement content, when its own creation is not complete,
 * or when a new acceptance comes after it expired
 */
export async function decideInvite(
  input: ResolveInviteInput,
): Promise<InviteResolution> {
  await assertInviteReady(input.tenantId, input.invite);
  const model = GetModel(InviteResolutionsModel, input.tenantId);
  const existing = await model.getForInvite(input.tenantId, input.invite._id);
  assert(
    input.reason !== "accepted" ||
      existing ||
      new Date(input.invite.expiresAt) > new Date(),
    HTTP_CONFLICT,
    "$dms.refusals.invite.expired_before_acceptance",
  );
  if (input.replacement && !existing)
    await assertOnlyInviteOfEmail(input.tenantId, input.invite);
  const resolution = await model.decide({
    ...input,
    extensionKeys: inviteExtensionKeys(input.invite),
  });
  assertSameDecision(resolution, input);
  return resolution;
}

/**
 * Replays durable effects. Contributor callbacks must deduplicate by deliveryId; failures retain the snapshot.
 *
 * It goes through `changeTenantMembers`: it grants the membership of an
 * acceptance, fires the hooks, creates the replacement and deletes the invite's
 * row. The DMS completes a decision left incomplete at its next start and every
 * night.
 */
export async function completeInviteResolution(
  resolution: InviteResolution,
): Promise<void> {
  await changeTenantMembers(resolution.tenantId, async () => ({
    changes: await describeInviteMembership(resolution),
    write: () => completeAdmittedInviteResolution(resolution),
  }));
}

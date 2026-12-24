import { IsHTTPResult } from "@antelopejs/interface-api";
import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import { Logging } from "@antelopejs/interface-core/logging";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import cron, { type ScheduledTask } from "node-cron";
import {
  type InviteResolution,
  type UserInvite,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import {
  decisionId,
  InviteResolutionsModel,
} from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import {
  completeStoredInviteResolution,
  inviteExtensionKeys,
} from "@antelopejs/interface-dms/internal/invite-resolution";
import { completeInviteResolution } from "@antelopejs/interface-dms/invite-resolution";
import { changeTenantMembers } from "@antelopejs/interface-dms/tenant-members";
import { getRowInstance } from "@antelopejs/interface-dms/utils/internal/row-instance";
import { shareReads } from "../utils";

export const CLEANUP_USER_INVITES_CRON_NAME = "cleanup-user-invites";
const CLEANUP_USER_INVITES_SCHEDULE = "0 3 * * *";
const CLEANUP_BATCH_SIZE = 500;
const EPOCH_LOWER_BOUND = new Date(0);
const HTTP_SERVER_ERROR = 500;

function incompleteMessage(resolution: InviteResolution): string {
  return `Invite resolution '${resolution._id}' remains incomplete:`;
}

function onlyRemovesInvite(resolution: InviteResolution): boolean {
  return (
    resolution.completed ||
    (resolution.reason !== "accepted" && !resolution.replacement)
  );
}

async function removeInvitesOf(
  tenantId: string,
  resolutions: InviteResolution[],
): Promise<void> {
  const model = GetModel(InviteResolutionsModel, tenantId);
  const failures: unknown[] = [];
  const write = async () => {
    const stored = await model.getBy(
      "_id",
      ...resolutions.map(({ _id }) => _id),
    );
    for (const current of stored) {
      try {
        if (current.completed || (await model.claim(current)))
          await completeStoredInviteResolution(current);
      } catch (error) {
        Logging.Error(incompleteMessage(current), error);
        failures.push(error);
      }
    }
    const effectUnknown = failures.find(
      (failure) =>
        !IsHTTPResult(failure) || failure.getStatus() >= HTTP_SERVER_ERROR,
    );
    if (failures.length > 0) throw effectUnknown ?? failures[0];
  };
  try {
    await shareReads(() =>
      changeTenantMembers(tenantId, async () => ({ changes: [], write })),
    );
  } catch (error) {
    if (!failures.includes(error))
      Logging.Error(
        `Invite resolutions of workspace '${tenantId}' remain incomplete:`,
        error,
      );
  }
}

async function completeResolutions(
  resolutions: InviteResolution[],
): Promise<void> {
  const removals = Map.groupBy(
    resolutions.filter(onlyRemovesInvite),
    ({ tenantId }) => tenantId,
  );
  for (const [tenantId, ofTenant] of removals)
    await removeInvitesOf(tenantId, ofTenant);
  for (const resolution of resolutions) {
    if (onlyRemovesInvite(resolution)) continue;
    await completeInviteResolution(resolution).catch((error: unknown) => {
      Logging.Error(incompleteMessage(resolution), error);
    });
  }
}

async function storedResolutions(
  ids: string[],
): Promise<Map<string, InviteResolution>> {
  if (ids.length === 0) return new Map();
  const resolutions = await GetModel(
    InviteResolutionsModel,
    CROSS_INSTANCE,
  ).getBy("_id", ...ids);
  return new Map(resolutions.map((resolution) => [resolution._id, resolution]));
}

async function settleExpiredRows(rows: UserInvite[]): Promise<void> {
  const expired = rows.flatMap((row) => {
    const invite = UserInviteModel.fromDatabase(row);
    const tenantId = getRowInstance(row);
    return invite
      ? [{ id: decisionId(tenantId, invite._id), tenantId, invite }]
      : [];
  });
  const stored = await storedResolutions(
    expired.flatMap(({ id, invite }) =>
      invite.creationResolutionId ? [id, invite.creationResolutionId] : [id],
    ),
  );
  const undecided = expired.filter(({ id }) => !stored.has(id));
  const failures = new Map<string, unknown>();
  for (const { id, tenantId, invite } of undecided) {
    const creation = invite.creationResolutionId;
    if (creation && !stored.get(creation)?.completed) {
      failures.set(id, new Error("The invite's creation is not completed"));
      continue;
    }
    const refused = await GetModel(InviteResolutionsModel, tenantId).tryRecord({
      tenantId,
      invite,
      reason: "expired",
      extensionKeys: inviteExtensionKeys(invite),
    });
    if (refused) failures.set(id, refused);
  }
  const decidedMeanwhile = await storedResolutions([...failures.keys()]);
  for (const [id, error] of failures) {
    if (!decidedMeanwhile.has(id))
      Logging.Error("Invite expiry decision failed:", error);
  }
  await completeResolutions(
    expired.flatMap(({ id }) => {
      const decided = stored.get(id);
      return decided?.completed ? [decided] : [];
    }),
  );
}

async function decideExpiredInvites(): Promise<void> {
  const invites = GetModel(UserInviteModel, CROSS_INSTANCE);
  const cutoff = new Date();
  let cursor = "";
  while (true) {
    const rows = await invites.table
      .between("expiresAt", EPOCH_LOWER_BOUND, cutoff)
      .filter((row) => row.key("_id").gt(cursor))
      .orderBy("_id")
      .slice(0, CLEANUP_BATCH_SIZE)
      .run();
    if (!rows.length) return;
    await settleExpiredRows(rows);
    cursor = rows[rows.length - 1]._id;

    const boundary = await invites.table
      .getAll(cursor)
      .filter((row) => row.key("expiresAt").lt(cutoff))
      .run();
    await settleExpiredRows(boundary);
  }
}

/** Replays incomplete terminal decisions across tenants; errors preserve snapshots for another run. */
export async function runCleanupUserInvites(): Promise<void> {
  await decideExpiredInvites();
  let cursor = "";
  while (true) {
    const pending = await GetModel(InviteResolutionsModel, CROSS_INSTANCE)
      .table.getAll(false, "completed")
      .filter((row) => row.key("_id").gt(cursor))
      .orderBy("_id")
      .slice(0, CLEANUP_BATCH_SIZE)
      .run();
    if (!pending.length) return;
    await completeResolutions(
      pending.flatMap((row) => InviteResolutionsModel.fromDatabase(row) ?? []),
    );
    cursor = pending[pending.length - 1]._id;
  }
}

/** Schedules replayable invitation work on every process, without fleet ownership. */
export function scheduleCleanupUserInvites(): ScheduledTask {
  return cron.schedule(CLEANUP_USER_INVITES_SCHEDULE, () => {
    void runAsCron(CLEANUP_USER_INVITES_CRON_NAME, runCleanupUserInvites).catch(
      (error: unknown) => {
        Logging.Error(
          `Cron '${CLEANUP_USER_INVITES_CRON_NAME}' failed:`,
          error,
        );
      },
    );
  });
}

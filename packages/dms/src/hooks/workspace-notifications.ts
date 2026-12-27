import { Logging } from "@antelopejs/interface-core/logging";
import {
  Hook,
  type InviteDeletedHookPayload,
  RegisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  notifyInviteAccepted,
  notifyInviteExpired,
} from "./internal/workspace-notifications";

/**
 * Runs inside the invitation's completion, which a throwing handler would
 * leave incomplete: a notification failure is logged and swallowed.
 */
async function onInviteDeleted(
  payload: InviteDeletedHookPayload,
): Promise<undefined> {
  const { tenantId, deliveryId, reason } = payload;
  if (!deliveryId) return undefined;
  try {
    if (reason === "accepted") await notifyInviteAccepted(tenantId, deliveryId);
    if (reason === "expired") await notifyInviteExpired(payload, deliveryId);
  } catch (error) {
    Logging.Error(
      `[DMS] Could not notify the inviter of invitation "${payload.inviteId}": ${String(error)}`,
    );
  }
  return undefined;
}

/**
 * Notifies inviters of their invitations' outcome. Members hear of changes
 * other people made to their membership from the members table's guards.
 *
 * Called once per module generation, from `construct`; the hook registry
 * releases it with the generation.
 */
export function registerWorkspaceNotifications(): void {
  RegisterHook(Hook.INVITE_DELETED, onInviteDeleted);
}

import {
  Hook,
  RegisterHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { forEachAuditTrail } from "../db";

/**
 * Erases a deleted user from the audit trail of every workspace, the ones they
 * left before included: their name, address and browser go, their writes stay.
 */
export async function eraseFromAuditTrails({
  userId,
}: Pick<UserDeletedHookPayload, "userId">): Promise<void> {
  await forEachAuditTrail((trail) => trail.eraseActor(userId));
}

export function registerAuditTrailErasure(): void {
  RegisterHook(Hook.USER_DELETED, eraseFromAuditTrails);
}

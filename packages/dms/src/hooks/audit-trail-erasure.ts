import {
  Hook,
  RegisterHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import { AuditEventModel, forEachTenantId, settleObservedWrites } from "../db";

/**
 * Erases a deleted user from the audit trail of every workspace, the ones they
 * left before included: their name, address and browser go, their writes stay.
 * It waits for the events still being recorded, which may name the user too.
 */
export async function eraseFromAuditTrails({
  userId,
}: Pick<UserDeletedHookPayload, "userId">): Promise<void> {
  await settleObservedWrites();
  await forEachTenantId((tenantId) =>
    new AuditEventModel(tenantId).eraseActor(userId),
  );
}

export function registerAuditTrailErasure(): void {
  RegisterHook(Hook.USER_DELETED, eraseFromAuditTrails);
}

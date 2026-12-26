import { assert } from "@antelopejs/interface-api-util";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { belongsToTenant } from "../../implementations/dms-auth/services";

const HTTP_FORBIDDEN = 403;

/**
 * Refuses new tokens for a tenant its user no longer belongs to.
 *
 * @throws HTTPResult(403) unless `user` is a member of the tenant or a platform owner
 */
export async function assertBelongsToTenant(
  user: User,
  tenantId: string,
): Promise<void> {
  assert(
    await belongsToTenant(user, tenantId),
    HTTP_FORBIDDEN,
    "error.not_a_member",
  );
}

import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  Hook,
  RegisterHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";
import {
  AuditEventModel,
  auditRedaction,
  type ErasedName,
  forEachTenantId,
  settleObservedWrites,
  UserErasureModel,
} from "../db";
import { addressesOf } from "./internal/invited-member";

type ErasedAccount = Pick<
  UserDeletedHookPayload,
  "userId" | "email" | "tenantIds"
>;

async function isShared(name: string, userId: string): Promise<boolean> {
  const namesakes = await GetModel(UserModel)
    .table.filter((row) =>
      row.key("name").eq(name).and(row.key("_id").ne(userId)),
    )
    .count()
    .run();
  return namesakes > 0;
}

/**
 * The names of the member: the one their stored deletion kept from the account,
 * and those their events were written under.
 */
async function namesOf(userId: string): Promise<ErasedName[]> {
  const stored = await GetModel(UserErasureModel).get(userId);
  const names = new Set(stored?.name ? [stored.name] : []);
  await forEachTenantId(async (tenantId) => {
    const written = await new AuditEventModel(tenantId).actorNames(userId);
    for (const name of written) if (name) names.add(name);
  });
  return Promise.all(
    [...names].map(async (value) => ({
      value,
      shared: await isShared(value, userId),
    })),
  );
}

/**
 * Takes the member out of what the audit trail says was written: the values,
 * record ids and record names, whoever wrote them. Their id and addresses go
 * from every workspace, their name only from those they took part in, the ones
 * they left before included. The events stay.
 */
async function eraseFromAuditValues({
  userId,
  email,
  tenantIds,
}: ErasedAccount): Promise<void> {
  const redact = auditRedaction({
    userId,
    emails: await addressesOf(userId, email),
    names: await namesOf(userId),
  });
  const joined = new Set(tenantIds);
  await forEachTenantId((tenantId) =>
    new AuditEventModel(tenantId).redact(redact, {
      userId,
      member: joined.has(tenantId),
    }),
  );
}

/**
 * Erases a deleted user from the audit trail of every workspace: their id,
 * name, address and browser go, their writes stay. It waits for the events
 * still being recorded, which may name them too. The values go first, while the
 * events they made still tell their names and where they took part.
 *
 * It reads the whole trail, so a deletion runs it after its answer.
 */
export async function eraseFromAuditTrails(
  account: ErasedAccount,
): Promise<void> {
  await settleObservedWrites();
  await eraseFromAuditValues(account);
  await forEachTenantId((tenantId) =>
    new AuditEventModel(tenantId).eraseActor(account.userId),
  );
}

export function registerAuditTrailErasure(): void {
  RegisterHook(Hook.USER_DELETED, eraseFromAuditTrails);
}

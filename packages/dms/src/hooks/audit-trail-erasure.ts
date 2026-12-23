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
} from "../db";
import { addressesOf } from "./internal/invited-member";

type ErasedAccount = Pick<UserDeletedHookPayload, "userId" | "email">;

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
 * The names of the member: the account's, which only the caller can tell while
 * the account exists, and those their events were written under.
 */
async function namesOf(
  userId: string,
  accountName: string | undefined,
): Promise<ErasedName[]> {
  const names = new Set(accountName ? [accountName] : []);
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
 * Takes the member out of what the audit trail of every workspace says was
 * written: the values, record ids and record names, whoever wrote them. The
 * events stay. It waits for the events still being recorded.
 *
 * A name the member never wrote under is known from their account alone, so a
 * deletion calls this before the account goes.
 */
export async function eraseFromAuditValues(
  { userId, email }: ErasedAccount,
  accountName?: string,
): Promise<void> {
  await settleObservedWrites();
  const redact = auditRedaction({
    userId,
    emails: await addressesOf(userId, email),
    names: await namesOf(userId, accountName),
  });
  await forEachTenantId((tenantId) =>
    new AuditEventModel(tenantId).redact(redact),
  );
}

/**
 * Erases a deleted user from the audit trail of every workspace, the ones they
 * left before included: their id, name, address and browser go, their writes
 * stay. The values go first, while the events they made still tell their names.
 */
export async function eraseFromAuditTrails(
  account: ErasedAccount,
): Promise<void> {
  await eraseFromAuditValues(account);
  await forEachTenantId((tenantId) =>
    new AuditEventModel(tenantId).eraseActor(account.userId),
  );
}

export function registerAuditTrailErasure(): void {
  RegisterHook(Hook.USER_DELETED, eraseFromAuditTrails);
}

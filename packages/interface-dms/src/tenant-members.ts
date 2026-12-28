import { stopSharingMember } from "./db/internal/shared-member";
import { ExecuteHooks, Hook, type MemberChange } from "./hooks";
import { inOwnerChangeTurn } from "./internal/member-add-turn";
import { runTenantLifecycleOperation } from "./tenant-lifecycle";

/** What one membership or invitation write changes, and the write itself. */
export interface TenantMembersWrite<T> {
  /**
   * Announced through `Hook.MEMBER_BEING_CHANGED`, in order, before `write`
   * runs. Empty for a write that changes no membership, such as an invitation
   * created, edited or retired.
   */
  changes: MemberChange[];
  /** Runs once every handler accepted every change; not at all otherwise. */
  write: () => Promise<T>;
}

/** Whether a workspace could lose its last owner to `change` and another one written at once. */
function mayTakeOwner({ kind }: MemberChange): boolean {
  return kind === "removed" || kind === "ownership";
}

/** Announces the changes of `planned`, and answers its write once every handler accepted them. */
async function announced<T>(
  tenantId: string,
  { changes, write }: TenantMembersWrite<T>,
): Promise<() => Promise<T>> {
  for (const change of changes) {
    await ExecuteHooks(Hook.MEMBER_BEING_CHANGED, { tenantId, ...change });
  }
  return write;
}

/**
 * The one entry point for writing tenant members and invitations: every
 * insert, update or delete of a `TenantMemberModel` or `UserInviteModel` row
 * goes through it. It admits the write under the tenant's lifecycle (refused
 * while a barrier is held or once the tenant is closed), calls `plan` to read
 * the current state and describe the change, fires `Hook.MEMBER_BEING_CHANGED`
 * for each change (a throwing handler refuses the write, replays included),
 * then runs the write and releases the admission.
 *
 * `plan` runs inside the admission so the change it describes is read from
 * state no paused initiator is validating. A change that removes a member or
 * moves the ownership waits for the others of its workspace, then `plan` runs
 * again: a check it makes, such as that another owner remains, holds until
 * `write` ends. So `plan` only reads. Never call this from inside
 * another `changeTenantMembers` or `runTenantLifecycleOperation` callback:
 * each call takes its own admission.
 */
export async function changeTenantMembers<T>(
  tenantId: string,
  plan: () => Promise<TenantMembersWrite<T>>,
): Promise<T> {
  stopSharingMember();
  return runTenantLifecycleOperation(tenantId, async () => {
    const planned = await plan();
    if (!planned.changes.some(mayTakeOwner))
      return (await announced(tenantId, planned))();
    return inOwnerChangeTurn(
      tenantId,
      async () => announced(tenantId, await plan()),
      (write) => write(),
    );
  });
}

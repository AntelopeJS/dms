import { setTimeout } from "node:timers/promises";
import {
  WriteObservers,
  type WriteOperation,
} from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  GetModel,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { runWithRequestPrincipal } from "@antelopejs/interface-api";
import type { AuditSource } from "@antelopejs/interface-dms/audit-trail";
import {
  CORE_SCHEMA_NAME,
  DEFAULT_TENANT_ID,
} from "@antelopejs/interface-dms/constants";
import {
  Hook,
  type MemberRemovedHookPayload,
  RegisterHook,
  type UserDeletedHookPayload,
} from "@antelopejs/interface-dms/hooks";

const NOTES_TABLE = "replica-notes";
const TRIES_TABLE = "replica-erasure-tries";
const REMOVALS_TABLE = "replica-removals";
const FAILURES = Number(process.env.REPLICA_HOST_ERASURE_FAILURES ?? 0);
const DURATION_MS = Number(process.env.REPLICA_HOST_ERASURE_MS ?? 0);
const KILL_ON_WRITE = process.env.REPLICA_HOST_KILL_ON_WRITE;
const AUDIT_MS = Number(process.env.REPLICA_HOST_AUDIT_MS ?? 0);
const AUDITED: AuditSource = {
  tenantId: DEFAULT_TENANT_ID,
  actor: { kind: "system", id: "replica-host", name: "Replica host" },
  origin: { surface: "cron" },
};

@RegisterTable(NOTES_TABLE, CORE_SCHEMA_NAME)
class MemberNote extends Table {
  @Field("string") declare memberId: string;
}

class MemberNoteModel extends BasicDataModel(MemberNote, NOTES_TABLE) {}

/** One run of the erasure handler, shared by every replica of the database. */
@RegisterTable(TRIES_TABLE, CORE_SCHEMA_NAME)
class ErasureTry extends Table {
  @Field("number") declare pid: number;
  @Field(["string"]) declare tenantIds: string[];
  @Field("date") declare startedAt: Date;
  @Field("date") declare endedAt?: Date;
}

class ErasureTryModel extends BasicDataModel(ErasureTry, TRIES_TABLE) {}

/** One run of the `MEMBER_REMOVED` handler. */
@RegisterTable(REMOVALS_TABLE, CORE_SCHEMA_NAME)
class Removal extends Table {
  @Field("string") declare tenantId: string;
}

class RemovalModel extends BasicDataModel(Removal, REMOVALS_TABLE) {}

async function recordRemoval({
  tenantId,
}: MemberRemovedHookPayload): Promise<undefined> {
  await GetModel(RemovalModel).insert({ tenantId });
  return undefined;
}

/** Runs `write` for an actor the audit trail waits `REPLICA_HOST_AUDIT_MS` to know. */
function underSlowAudit<T>(write: () => Promise<T>): Promise<T> {
  if (AUDIT_MS === 0) return write();
  const slowActor = {
    id: AUDITED.actor.id,
    auditSource: () => setTimeout(AUDIT_MS, AUDITED),
  };
  return runWithRequestPrincipal(slowActor, write);
}

/** Fails its first runs, counted over every replica, then erases the member. */
async function eraseNotes({
  userId,
  tenantIds,
}: UserDeletedHookPayload): Promise<void> {
  const tries = GetModel(ErasureTryModel);
  const [tryId] = await underSlowAudit(() =>
    tries.insert({ pid: process.pid, tenantIds, startedAt: new Date() }),
  );
  const { length } = await tries.getAll();
  await setTimeout(DURATION_MS);
  await tries.update(tryId, { endedAt: new Date() });
  if (length <= FAILURES) throw new Error(`failure ${length}`);
  await GetModel(MemberNoteModel)
    .table.filter((row) => row.key("memberId").eq(userId))
    .delete()
    .run();
}

function killOnWrite(event: { table: string; operation: WriteOperation }) {
  if (`${event.table}:${event.operation}` !== KILL_ON_WRITE) return;
  process.kill(process.pid, "SIGKILL");
}

/** Keeps notes about members, and stops the process at the write a test names. */
export function registerMemberNotes(): void {
  RegisterHook(Hook.USER_DELETED, eraseNotes);
  RegisterHook(Hook.MEMBER_REMOVED, recordRemoval);
  if (KILL_ON_WRITE) WriteObservers.register(killOnWrite);
}

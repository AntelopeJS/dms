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
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";

const NOTES_TABLE = "replica-notes";
const TRIES_TABLE = "replica-erasure-tries";
const FAILURES = Number(process.env.REPLICA_HOST_ERASURE_FAILURES ?? 0);
const DURATION_MS = Number(process.env.REPLICA_HOST_ERASURE_MS ?? 0);
const KILL_ON_WRITE = process.env.REPLICA_HOST_KILL_ON_WRITE;

@RegisterTable(NOTES_TABLE, CORE_SCHEMA_NAME)
class MemberNote extends Table {
  @Field("string") declare memberId: string;
}

class MemberNoteModel extends BasicDataModel(MemberNote, NOTES_TABLE) {}

/** One run of the erasure handler, shared by every replica of the database. */
@RegisterTable(TRIES_TABLE, CORE_SCHEMA_NAME)
class ErasureTry extends Table {
  @Field("number") declare pid: number;
  @Field("date") declare startedAt: Date;
  @Field("date") declare endedAt?: Date;
}

class ErasureTryModel extends BasicDataModel(ErasureTry, TRIES_TABLE) {}

/** Fails its first runs, counted over every replica, then erases the member. */
async function eraseNotes({ userId }: { userId: string }): Promise<void> {
  const tries = GetModel(ErasureTryModel);
  const [tryId] = await tries.insert({
    pid: process.pid,
    startedAt: new Date(),
  });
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
  if (KILL_ON_WRITE) WriteObservers.register(killOnWrite);
}

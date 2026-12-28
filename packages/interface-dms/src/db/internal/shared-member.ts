/** @internal @packageDocumentation */
import { AsyncLocalStorage } from "node:async_hooks";
import type {
  InstanceId,
  SchemaInstance,
  WriteEvent,
} from "@antelopejs/interface-database";
import { IsQueryStage } from "@antelopejs/interface-database/common";
import { TENANT_SCHEMA_NAME } from "../../constants";
import { type TenantMember, tenantMembersTableName } from "../tables";

interface PageCaller {
  userId: string | undefined;
  tenantId: string;
}

interface MemberSharing extends PageCaller {
  isOpen: boolean;
  answer?: { row: TenantMember; writesBefore: number };
}

const sharings = new AsyncLocalStorage<MemberSharing>();

let memberWrites = 0;

function instanceIdOf(
  database: SchemaInstance<unknown>,
): InstanceId | undefined {
  return database.build().find((stage) => IsQueryStage(stage, "instance"))
    ?.options.id;
}

/** @internal */
export async function withSharedMember<T>(
  caller: PageCaller,
  serve: () => Promise<T>,
): Promise<T> {
  const current = sharings.getStore();
  if (
    current?.isOpen &&
    current.userId === caller.userId &&
    current.tenantId === caller.tenantId
  ) {
    return serve();
  }
  const sharing: MemberSharing = { ...caller, isOpen: true };
  try {
    return await sharings.run(sharing, serve);
  } finally {
    sharing.isOpen = false;
  }
}

/** @internal */
export function stopSharingMember(): void {
  const sharing = sharings.getStore();
  if (sharing) sharing.isOpen = false;
}

/** @internal */
export function forgetWrittenMembers({ schema, table }: WriteEvent): void {
  if (schema === TENANT_SCHEMA_NAME && table === tenantMembersTableName) {
    memberWrites += 1;
  }
}

/** @internal */
export async function readSharedMember(
  database: SchemaInstance<unknown>,
  userId: string,
  read: () => PromiseLike<TenantMember | undefined>,
): Promise<TenantMember | undefined> {
  const sharing = sharings.getStore();
  if (
    !sharing?.isOpen ||
    sharing.userId !== userId ||
    sharing.tenantId !== instanceIdOf(database)
  ) {
    return read();
  }
  if (sharing.answer?.writesBefore === memberWrites) {
    return structuredClone(sharing.answer.row);
  }
  const writesBefore = memberWrites;
  const row = await read();
  if (row) sharing.answer = { row: structuredClone(row), writesBefore };
  return row;
}

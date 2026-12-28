/** @internal @packageDocumentation */
import type { WriteEvent } from "@antelopejs/interface-database";
import { type User, USERS_TABLE_NAME } from "../auth/db/tables/users.table";
import { SESSIONS_TABLE_NAME } from "../auth/db/tables/sessions.table";
import { ROLES_TABLE_NAME } from "../db/tables/roles.table";
import { tenantMembersTableName } from "../db/tables/tenantMembers.table";
import { tenantsTableName } from "../db/tables/tenants.table";

const MOST_KEPT = 10_000;
const MILLISECONDS_PER_SECOND = 1000;
const LAST_SEEN_FIELDS = new Set(["lastActiveAt", "updatedAt"]);
const ACCESS_TABLES = new Set([
  USERS_TABLE_NAME,
  SESSIONS_TABLE_NAME,
  tenantsTableName,
  tenantMembersTableName,
  ROLES_TABLE_NAME,
]);

let keptForMs = 0;

class KeptReads<Value> {
  private readonly reads = new Map<
    string,
    { until: number; value: Promise<Value> }
  >();

  read(key: string, read: () => Promise<Value>): Promise<Value> {
    if (keptForMs === 0) return read();
    const now = performance.now();
    const known = this.reads.get(key);
    if (known && known.until > now) return known.value;
    const value = read();
    this.reads.delete(key);
    this.reads.set(key, { until: now + keptForMs, value });
    value.catch(() => {
      if (this.reads.get(key)?.value === value) this.reads.delete(key);
    });
    const [oldest] = this.reads.keys();
    if (this.reads.size > MOST_KEPT && oldest !== undefined) {
      this.reads.delete(oldest);
    }
    return value;
  }

  clear(): void {
    this.reads.clear();
  }
}

const users = new KeptReads<User>();
const permissions = new KeptReads<Set<string> | undefined>();

/** @internal */
export function readKeptUser(
  token: string,
  read: () => Promise<User>,
): Promise<User> {
  return users.read(token, read);
}

/** @internal */
export async function readKeptPermissions(
  userId: string,
  tenantId: string,
  read: () => Promise<Set<string> | undefined>,
): Promise<Set<string> | undefined> {
  const held = await permissions.read(JSON.stringify([tenantId, userId]), read);
  return held && new Set(held);
}

function forgetAccess(): void {
  users.clear();
  permissions.clear();
}

/** @internal */
export function keepAccessFor(seconds: number): void {
  keptForMs = seconds * MILLISECONDS_PER_SECOND;
  forgetAccess();
}

/** @internal */
export function forgetWrittenAccess({ table, fields = [] }: WriteEvent): void {
  const isLastSeen =
    fields.length > 0 && fields.every((field) => LAST_SEEN_FIELDS.has(field));
  if (ACCESS_TABLES.has(table) && !isLastSeen) forgetAccess();
}

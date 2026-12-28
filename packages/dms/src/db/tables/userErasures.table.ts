import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import type { UserDeletionReason } from "@antelopejs/interface-dms/hooks";

export const userErasuresTableName = "user_erasures";

/** A `Hook.USER_DELETED` handler that has not succeeded yet. */
export interface PendingErasureHook {
  /** Null when the registration named no module. */
  moduleId: string | null;
  /** The function name of the handler, empty for an anonymous one. */
  handler: string;
}

/**
 * What is left of a deletion: the account and then the handlers, or the
 * handlers alone. Only a row in stage `account` may delete an account.
 */
type UserErasureStage = "account" | "modules";

/**
 * An account being deleted, then one whose `Hook.USER_DELETED` handlers have
 * not all succeeded, under the id of the user. The row is written before
 * anything is deleted and goes with its last pending handler, so it names the
 * member only while a module or the audit trail may still do so.
 */
@RegisterTable(userErasuresTableName, CORE_SCHEMA_NAME)
export class UserErasure extends Table {
  @Field("string") declare _id: string;

  @Field("string") declare email: string;

  /**
   * The account's name, set just before it is deleted: the erasure of the audit
   * trail searches for it, and the account no longer tells it.
   */
  @Field("string") declare name?: string;

  /**
   * What else the erasures search for: the addresses and names the member went
   * by, which nothing tells once the erasures began.
   */
  @Field("any") declare knownAs?: { emails: string[]; names: string[] } | null;

  @Field(["string"]) declare tenantIds: string[];

  /**
   * Set before the account gives up the platform ownership, which it gets back
   * when the deletion ends without it.
   */
  @Field("boolean") declare ownedPlatform?: boolean | null;

  @Field("string") declare reason: UserDeletionReason;

  @Field("string") declare stage: UserErasureStage;

  @Field("date") declare requestedAt: Date;

  /** Set just before the account is deleted. */
  @Field("date") declare deletedAt?: Date | null;

  @Field("any") declare pendingHooks: PendingErasureHook[];

  /** How many times this stage was tried and failed. */
  @Field("number") declare tries: number;

  /** When an instance may take the row up. The one that holds it keeps this ahead. */
  @Index()
  @Field("date")
  declare nextTryAt: Date;

  /** Replaced by every write, so two instances cannot both take the row up. */
  @Field("string") declare revision: string;
}

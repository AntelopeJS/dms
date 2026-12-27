import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../../constants";
import type { UserInvite } from "./user_invites.table";
import type { InviteDeletedReason } from "../../hooks";
import { inviteResolutionsTableName } from "../internal/table-names";

/** Why an invitation ended, the same reasons `Hook.INVITE_DELETED` reports. */
export type InviteResolutionReason = InviteDeletedReason | "expired";
/**
 * How far writing a row went: not begun, begun, or confirmed written. A write
 * found `applying` after a failure is checked against the table and never done
 * again.
 */
export type InviteMembershipPhase = "pending" | "applying" | "applied";

/**
 * Immutable terminal decision and retry snapshot; completion only moves to
 * true. Treat it as read-only and hand it to `completeInviteResolution`, which
 * moves the phases. The rows must outlive the tenant: they keep an ended
 * invitation from working again.
 */
@RegisterTable(inviteResolutionsTableName, TENANT_SCHEMA_NAME)
export class InviteResolution extends Table {
  /**
   * Computed from the tenant and the invitation, so an invitation has one
   * decision. Hooks and extension callbacks receive it as `deliveryId`.
   */
  @Field("string") declare _id: string;
  @Field("string") declare tenantId: string;
  @Field("string") declare reason: InviteResolutionReason;
  /** The user who accepted, `null` for any other reason. */
  @Field("string") declare userId: string | null;
  /** The invitation as it was when it ended, kept after its row is deleted. */
  @Field("any") declare invite: UserInvite;
  /**
   * The digest of the retired invitation's token, lifted out of the snapshot
   * so a stale link can be told why it stopped working. Absent on older
   * decisions.
   */
  @Index({ crossInstance: true })
  @Field("string")
  declare inviteToken?: string;
  /** The invitation created in its place, `null` when nothing replaces it. */
  @Field("any") declare replacement: UserInvite | null;
  /**
   * The invite extensions that must be registered for the decision to complete.
   * Completing it throws while one of them is missing.
   */
  @Field(["string"]) declare extensionKeys: string[];
  /** Changes with each phase, so two instances cannot take the same step. */
  @Field("string") declare revision: string;
  /** Of the member's row. Stays `pending` unless `reason` is `accepted`. */
  @Field("string") declare membershipPhase: InviteMembershipPhase;
  /** Of the `replacement` row. Stays `pending` when there is none. */
  @Field("string") declare replacementPhase: InviteMembershipPhase;
  /**
   * Whether every effect of the decision is done. The DMS completes the others
   * at its next start and every night.
   */
  @Index({ crossInstance: true }) @Field("boolean") declare completed: boolean;
  @Field("date") declare decidedAt: Date;
}

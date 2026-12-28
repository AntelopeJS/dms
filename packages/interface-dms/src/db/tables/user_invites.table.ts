import {
  CreationTime,
  Field,
  Index,
  RegisterTable,
  Relation,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../../constants";
import type { InviteExtensionPayloads } from "../../invite-extension-payloads";
import { Role } from "./roles.table";

export const USER_INVITES_TABLE_NAME = "user_invites";
const PENDING_INVITE_INDEX = "email_creationResolutionId";

/** How an invitation created without a replacement settled. */
export type FreshInviteOutcome = "kept" | "withdrawn";

/**
 * A pending invitation to one tenant. The table has one instance per tenant, so
 * a row does not name its tenant. Write it through `changeTenantMembers` only.
 */
@RegisterTable(USER_INVITES_TABLE_NAME, TENANT_SCHEMA_NAME)
export class UserInvite extends Table {
  /** The `inviteId` that `createUserInviteToken` and the hooks report. */
  @Field("string")
  declare _id: string;

  @Index({ crossInstance: true })
  @CreationTime()
  @Field("date")
  declare createdAt: Date;

  /**
   * Stored trimmed and lowercased. Indexed across tenants, to find every
   * invitation of an address.
   */
  @Index({ group: PENDING_INVITE_INDEX, unique: true })
  @Index({ crossInstance: true })
  @Field("string")
  declare email: string;

  /** `null` when the invitation was created without one. */
  @Field("string")
  declare firstname: string | null;

  /** `null` when the invitation was created without one. */
  @Field("string")
  declare lastname: string | null;

  /** Roles granted on joining. */
  @Field(["string"])
  @Relation({ to: () => Role, many: true })
  declare roles_ids: string[];

  /**
   * Language of the emails sent for the invitation, and of the account the
   * invitee creates unless they pick another one.
   */
  @Field("string")
  declare language: string;

  /**
   * SHA-256 hex digest of the token the invitation's link carries. The token
   * itself is never stored: only the call that mints it receives it, and
   * `UserInviteModel.getByToken` finds the row from it.
   */
  @Index({ crossInstance: true })
  @Field("string")
  declare token: string;

  /** Whether the invitee joins as an owner of the tenant. */
  @Field("boolean")
  declare asTenantOwner: boolean;

  /**
   * `INVITE_EXPIRY_DAYS` after the creation. The invitation cannot be accepted
   * past it. The row stays until the DMS ends it, at its next start or in the
   * night.
   */
  @Index({ crossInstance: true })
  @Field("date")
  declare expiresAt: Date;

  /**
   * Id of the resolution that created this invitation as a replacement, which
   * is actionable only once that resolution completes. Empty for an invitation
   * created without one: unique with `email`, so concurrent invitations of one
   * email keep a single row.
   */
  @Index({ group: PENDING_INVITE_INDEX, unique: true })
  @Field("string")
  declare creationResolutionId?: string;

  /**
   * How an invitation created without a replacement settled after it looked
   * for another invitation of its email: `kept`, or `withdrawn` because it
   * found one. Absent while it is undecided. Written once, through
   * `UserInviteModel.settleFresh`, so whichever of its creator's withdrawal
   * and another caller's adoption writes first decides. Undeclared because
   * that write expects it absent, which a SQL database cannot tell apart from
   * null on a declared column.
   */
  declare freshOutcome?: FreshInviteOutcome;

  /**
   * Id of the user who sent the invitation, or last resent it. `null` for an
   * invitation created outside a signed-in request (an import, a module).
   */
  @Field("string")
  declare invitedBy?: string | null;

  /**
   * Permission the sender must still hold in the tenant for the invitation to
   * be accepted. Absent when the sender's rights were never asked for.
   */
  @Field("string")
  declare senderPermission?: string | null;

  /**
   * Whether the link went to the address by email, and to nobody else: opening
   * it then proves that its reader reads that address. Absent counts as not
   * emailed, so the link proves nothing.
   */
  @Field("boolean")
  declare isLinkEmailed?: boolean;

  /**
   * Payloads modules attached to the invitation through
   * `RegisterInviteExtension`, keyed by extension key. Delivered to their
   * owners when the invitee joins, and gone with the row when it does not.
   */
  @Field("any")
  declare extensions: InviteExtensionPayloads | null;
}

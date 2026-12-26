import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { normalizeEmail } from "../../auth/db/models/users.model";
import { getRowInstance } from "../../utils/internal/row-instance";
import { hashInviteToken } from "../internal/invite-token";
import {
  type FreshInviteOutcome,
  USER_INVITES_TABLE_NAME,
  UserInvite,
} from "../tables/user_invites.table";

interface InviteWithTenant {
  invite: UserInvite;
  tenantId: string;
}

/**
 * The pending invitations of the tenant `GetModel(UserInviteModel, tenantId)`
 * is given, or of every tenant with `CROSS_INSTANCE`.
 *
 * End an invitation with `decideInvite` and `completeInviteResolution`. A
 * delete made here records no decision, fires no hook and runs no cleanup of
 * the invite extensions.
 */
export class UserInviteModel extends BasicDataModel(
  UserInvite,
  USER_INVITES_TABLE_NAME,
) {
  /**
   * Get the oldest invite sent to the email. While a replacement is being
   * created, both invites are stored, and the replaced one is the one to act on
   *
   * @param email The email the invite was sent to
   * @returns The invite or undefined if not found
   */
  getByEmail(email: string): Promise<UserInvite | undefined> {
    return this.table
      .getAll(normalizeEmail(email), "email")
      .orderBy("createdAt", "asc")
      .nth(0)
      .default(undefined)
      .run()
      .then((res) => (res ? UserInviteModel.fromDatabase(res) : undefined));
  }

  /**
   * Get an invite sent to the email other than the one with the given id
   *
   * @param email The email the invite was sent to
   * @param exceptId The id of the invite to leave out
   * @returns The invite or undefined if not found
   */
  getOtherByEmail(
    email: string,
    exceptId: string,
  ): Promise<UserInvite | undefined> {
    return this.table
      .getAll(normalizeEmail(email), "email")
      .filter((row) => row.key("_id").ne(exceptId))
      .nth(0)
      .default(undefined)
      .run()
      .then((res) => (res ? UserInviteModel.fromDatabase(res) : undefined));
  }

  /**
   * Get every invite sent to the email
   *
   * @param email The email the invites were sent to
   * @returns The stored invites of the email
   */
  async listByEmail(email: string): Promise<UserInvite[]> {
    const rows = await this.table.getAll(normalizeEmail(email), "email").run();
    return rows.flatMap((row) => UserInviteModel.fromDatabase(row) ?? []);
  }

  /**
   * Whether the invite is stored and is the only invite sent to its email
   *
   * @param invite The invite to look for
   * @returns True when the email's invites are exactly this one
   */
  async isOnlyInviteOfEmail(invite: UserInvite): Promise<boolean> {
    const rows = await this.table
      .getAll(normalizeEmail(invite.email), "email")
      .run();
    return rows.length === 1 && rows[0]?._id === invite._id;
  }

  /**
   * Settles an invite created without a replacement as kept or withdrawn,
   * unless it is settled already: the first outcome written stands.
   *
   * @param inviteId The invite to settle
   * @param outcome The outcome to write
   * @returns The invite's outcome after this call, or undefined when it is no longer stored
   */
  async settleFresh(
    inviteId: string,
    outcome: FreshInviteOutcome,
  ): Promise<FreshInviteOutcome | undefined> {
    const written = await this.table
      .atomicMutation(inviteId, {
        type: "update",
        revisionField: "freshOutcome",
        expectedRevision: { kind: "missing" },
        nextRevision: outcome,
        patch: {},
      })
      .run();
    if (written === "applied") return outcome;
    return (await this.get(inviteId))?.freshOutcome;
  }

  /**
   * Get an invite by its token
   *
   * @param token The token its link carries
   * @returns The invite or undefined if not found
   */
  getByToken(token: string): Promise<UserInvite | undefined> {
    return this.table
      .getAll(hashInviteToken(token), "token")
      .nth(0)
      .default(undefined)
      .run()
      .then((res) => (res ? UserInviteModel.fromDatabase(res) : undefined));
  }

  /**
   * Get an invite by token along with the tenant it belongs to.
   * Intended for cross-tenant lookups during unauthenticated flows like signup.
   * Call it on a `CROSS_INSTANCE` model: a row read for one tenant does not
   * carry the tenant id, and the call throws.
   *
   * @param token The token its link carries
   * @returns The invite and its tenant id, or undefined if not found
   */
  async getByTokenWithTenant(
    token: string,
  ): Promise<InviteWithTenant | undefined> {
    const row = await this.table
      .getAll(hashInviteToken(token), "token")
      .nth(0)
      .default(undefined)
      .run();
    if (!row) return undefined;
    const invite = UserInviteModel.fromDatabase(row);
    if (!invite) return undefined;
    return { invite, tenantId: getRowInstance(row) };
  }

  /**
   * Delete an invite by its token. The invitation ends without a recorded
   * decision, a hook or a cleanup of the invite extensions.
   *
   * @param token The token its link carries
   */
  deleteByToken(token: string) {
    return this.table.getAll(hashInviteToken(token), "token").delete().run();
  }
}

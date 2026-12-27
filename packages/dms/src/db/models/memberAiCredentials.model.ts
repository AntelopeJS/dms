import { randomUUID } from "node:crypto";
import { IsDuplicateKeyError } from "@antelopejs/interface-database";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { MemberAiCredential, memberAiCredentialsTableName } from "../tables";

/** What `save` and `compareAndSet` write; the model adds the revision and `updatedAt`. */
export type MemberAiCredentialPatch = Partial<
  Omit<MemberAiCredential, "_id" | "revision" | "updatedAt">
>;

/** The members' own AI credentials, one row per user. */
export class MemberAiCredentialModel extends BasicDataModel(
  MemberAiCredential,
  memberAiCredentialsTableName,
) {
  async find(userId: string): Promise<MemberAiCredential | undefined> {
    return (await this.get(userId)) ?? undefined;
  }

  /** Replaces the user's row with `row`: a new credential drops the previous one, a Codex sign-in in progress included. */
  async save(userId: string, row: MemberAiCredentialPatch): Promise<void> {
    await this.table
      .insert(
        {
          ...row,
          _id: userId,
          revision: randomUUID(),
          updatedAt: new Date(),
        },
        { conflict: "replace" },
      )
      .run();
  }

  /**
   * Stores `row` when the user has none.
   *
   * @returns Whether this call's row is the one stored
   */
  async insertIfNone(
    userId: string,
    row: MemberAiCredentialPatch,
  ): Promise<boolean> {
    try {
      await this.table
        .insert({
          ...row,
          _id: userId,
          revision: randomUUID(),
          updatedAt: new Date(),
        })
        .run();
      return true;
    } catch (error) {
      if (!IsDuplicateKeyError(error)) throw error;
      return false;
    }
  }

  /**
   * Applies `patch` when the stored revision is still `current.revision`.
   *
   * @returns Whether this call's patch is the one stored
   */
  async compareAndSet(
    current: MemberAiCredential,
    patch: MemberAiCredentialPatch,
  ): Promise<boolean> {
    const next = randomUUID();
    const outcome = await this.table
      .atomicMutation(current._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: current.revision,
        nextRevision: next,
        patch: { ...patch, updatedAt: new Date() },
      })
      .run();
    if (outcome === "applied") return true;
    if (outcome === "not-applied") return false;
    return (await this.find(current._id))?.revision === next;
  }
}

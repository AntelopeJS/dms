import { randomUUID } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { UserErasure, userErasuresTableName } from "../tables";

const EPOCH = new Date(0);

export class UserErasureModel extends BasicDataModel(
  UserErasure,
  userErasuresTableName,
) {
  /**
   * Stores an erasure, over the row an interrupted deletion of the same
   * account left.
   *
   * @returns The revision its first {@link advance} expects
   */
  async record(erasure: Omit<UserErasure, "revision">): Promise<string> {
    const revision = randomUUID();
    await this.table
      .insert({ ...erasure, revision }, { conflict: "replace" })
      .run();
    return revision;
  }

  /**
   * Stores an erasure unless the same account has one, which may have more
   * handlers left to run.
   *
   * @returns The stored one
   */
  async recordIfNone(
    erasure: Omit<UserErasure, "revision">,
  ): Promise<Omit<UserErasure, "revision">> {
    const stored = await this.get(erasure._id);
    if (stored) return stored;
    try {
      await this.table.insert({ ...erasure, revision: randomUUID() }).run();
      return erasure;
    } catch (error) {
      const storedMeanwhile = await this.get(erasure._id);
      if (!storedMeanwhile) throw error;
      return storedMeanwhile;
    }
  }

  /** The erasures whose next try is due at `now`, held by no running instance. */
  async listDue(now: Date): Promise<UserErasure[]> {
    const rows = await this.table.between("nextTryAt", EPOCH, now).run();
    return rows
      .map((row) => UserErasureModel.fromDatabase(row))
      .filter((row): row is UserErasure => row !== undefined);
  }

  /**
   * Applies `patch` while the stored revision is still `revision`, the one
   * write that claims, renews or updates an erasure.
   *
   * @returns The new revision, or undefined when another instance changed or
   * removed the row
   */
  async advance(
    userId: string,
    revision: string,
    patch: Partial<UserErasure>,
  ): Promise<string | undefined> {
    const next = randomUUID();
    const outcome = await this.table
      .atomicMutation(userId, {
        type: "update",
        revisionField: "revision",
        expectedRevision: revision,
        nextRevision: next,
        patch,
      })
      .run();
    if (outcome === "applied") return next;
    if (outcome === "not-applied") return undefined;
    return (await this.get(userId))?.revision === next ? next : undefined;
  }

  /** Removes the row while its revision is still `revision`. */
  async forget(userId: string, revision: string): Promise<void> {
    await this.table
      .atomicMutation(userId, {
        type: "delete",
        revisionField: "revision",
        expectedRevision: revision,
      })
      .run();
  }
}

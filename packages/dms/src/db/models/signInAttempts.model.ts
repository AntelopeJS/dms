import { createHash } from "node:crypto";
import { IsDuplicateKeyError } from "@antelopejs/interface-database";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { SignInAttempt, signInAttemptsTableName } from "../tables";
import type { AccountTryKind, AccountTurn } from "../../types";
import type { SignInAttemptKind } from "../tables/signInAttempts.table";

function derivedId(...parts: string[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function turnId({ kind, key }: AccountTurn): string {
  return derivedId("turn", kind, key);
}

/** Codes tried against one challenge, and by its account within a window. */
export interface TwoFactorTries {
  challengeTries: number;
  accountTries: number;
}

export class SignInAttemptsModel extends BasicDataModel(
  SignInAttempt,
  signInAttemptsTableName,
) {
  async recordFailure(userId: string, now: Date): Promise<void> {
    await this.table.insert({ userId, kind: "failed", createdAt: now }).run();
  }

  private recordedSince(userId: string, since: Date, kind: SignInAttemptKind) {
    return this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("createdAt").gt(since))
      .filter((row) => row.key("kind").eq(kind));
  }

  /**
   * What a burst check reads after `since`, bounded whatever the number of
   * rows: the oldest `failureLimit` failures, and one alert if any was
   * claimed.
   */
  async listBurst(
    userId: string,
    since: Date,
    failureLimit: number,
  ): Promise<SignInAttempt[]> {
    const [failures, alerts] = await Promise.all([
      this.recordedSince(userId, since, "failed")
        .orderBy("createdAt")
        .slice(0, failureLimit)
        .run(),
      this.recordedSince(userId, since, "alerted").slice(0, 1).run(),
    ]);
    return [...failures, ...alerts]
      .map((row) => SignInAttemptsModel.fromDatabase(row))
      .filter((row): row is SignInAttempt => row !== undefined);
  }

  /**
   * Claims the alert of one burst. The id derives from the burst, so when two
   * instances see the same burst cross the threshold only one insert wins.
   *
   * @returns Whether this caller claimed it and should notify
   */
  claimAlert(userId: string, alertKey: string, now: Date): Promise<boolean> {
    return this.insertOnce({
      _id: derivedId("alert", userId, alertKey),
      userId,
      kind: "alerted",
      createdAt: now,
    });
  }

  /** @returns Whether this insert wrote the row, false when it already existed */
  private async insertOnce(row: SignInAttempt): Promise<boolean> {
    try {
      await this.table.insert(row).run();
      return true;
    } catch (error) {
      if (!(await this.table.get(row._id).run())) throw error;
      return false;
    }
  }

  private async deleteRecorded(
    userId: string,
    kind: SignInAttemptKind,
  ): Promise<void> {
    await this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("kind").eq(kind))
      .delete()
      .run();
  }

  private twoFactorAttempts(userId: string, challenge: string) {
    return this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("kind").eq("two_factor"))
      .filter((row) => row.key("challenge").eq(challenge));
  }

  /**
   * Counts a code tried against a two-factor challenge. Recorded before the
   * code is checked, so concurrent tries on several instances share one
   * budget: the n-th insert always counts at least n.
   *
   * @param since Start of the window the account's tries are counted over
   * @returns The tries so far, this one included
   */
  async recordTwoFactorAttempt(
    userId: string,
    challenge: string,
    since: Date,
    now: Date,
  ): Promise<TwoFactorTries> {
    await this.table
      .insert({ userId, kind: "two_factor", challenge, createdAt: now })
      .run();
    return this.countTwoFactorAttempts(userId, challenge, since);
  }

  /**
   * The tries made so far against a two-factor challenge, and by its account
   * since `since` across all its challenges.
   */
  async countTwoFactorAttempts(
    userId: string,
    challenge: string,
    since: Date,
  ): Promise<TwoFactorTries> {
    const [challengeTries, accountTries] = await Promise.all([
      this.twoFactorAttempts(userId, challenge).count().run(),
      this.countAccountTries(userId, "two_factor", since),
    ]);
    return { challengeTries, accountTries };
  }

  /** Id of the account's oldest two-factor try since `since`, if any. */
  async oldestTwoFactorAttempt(
    userId: string,
    since: Date,
  ): Promise<string | undefined> {
    const [oldest] = await this.recordedSince(userId, since, "two_factor")
      .orderBy("createdAt")
      .slice(0, 1)
      .run();
    return oldest?._id;
  }

  /**
   * Claims the warning that the account's two-factor codes are refused, unless
   * one was claimed since `since`. The id derives from `oldestTry`, so of two
   * requests that see the same tries only one insert wins.
   *
   * @returns Whether this caller claimed it and should notify
   */
  async claimTwoFactorAlert(
    userId: string,
    oldestTry: string,
    since: Date,
    now: Date,
  ): Promise<boolean> {
    const claimed = this.recordedSince(userId, since, "two_factor_alerted");
    if ((await claimed.count().run()) > 0) return false;
    return this.insertOnce({
      _id: derivedId("two_factor_alerted", userId, oldestTry),
      userId,
      kind: "two_factor_alerted",
      createdAt: now,
    });
  }

  /**
   * Marks a two-factor challenge used. The id derives from the challenge, so
   * when two requests complete it at once only one insert wins.
   *
   * @returns Whether this caller claimed it and may open the session
   */
  claimTwoFactorChallenge(
    userId: string,
    challenge: string,
    now: Date,
  ): Promise<boolean> {
    return this.insertOnce({
      _id: derivedId("two_factor_used", challenge),
      userId,
      kind: "two_factor_used",
      challenge,
      createdAt: now,
    });
  }

  /** Whether a two-factor challenge already opened its session. */
  async isTwoFactorChallengeUsed(challenge: string): Promise<boolean> {
    const row = await this.table
      .get(derivedId("two_factor_used", challenge))
      .run();
    return Boolean(row);
  }

  /** Forgets the failed attempts once the right password is given. */
  async clearFailures(userId: string): Promise<void> {
    await this.deleteRecorded(userId, "failed");
  }

  /** The last reset emails sent to the account at `email`, newest first. */
  async latestResetEmails(
    userId: string,
    email: string,
    limit: number,
  ): Promise<SignInAttempt[]> {
    const rows = await this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("kind").eq("reset_email"))
      .filter((row) => row.key("challenge").eq(derivedId(email)))
      .orderBy("createdAt", "desc")
      .slice(0, limit)
      .run();
    return rows
      .map((row) => SignInAttemptsModel.fromDatabase(row))
      .filter((row): row is SignInAttempt => row !== undefined);
  }

  /**
   * Claims the reset email that follows `previousId`, the last one sent. The
   * id derives from it, so when several requests saw the same last email only
   * one insert wins.
   *
   * @returns Whether this caller claimed it and should send the email
   */
  claimResetEmail(
    userId: string,
    email: string,
    previousId: string | undefined,
    now: Date,
  ): Promise<boolean> {
    return this.insertOnce({
      _id: derivedId("reset_email", userId, email, previousId ?? ""),
      userId,
      kind: "reset_email",
      challenge: derivedId(email),
      createdAt: now,
    });
  }

  /** Id of the write whose turn it is, if any. */
  async turnHolder(turn: AccountTurn): Promise<string | undefined> {
    return (await this.get(turnId(turn)))?.challenge;
  }

  /**
   * Gives `writeId` the turn, when `previous` still has it, or when no one does
   * and `previous` is undefined.
   *
   * @returns Whether `writeId` has the turn
   */
  async takeTurn(
    turn: AccountTurn,
    writeId: string,
    previous: string | undefined,
    now: Date,
  ): Promise<boolean> {
    const _id = turnId(turn);
    if (previous === undefined) {
      try {
        await this.table
          .insert({
            _id,
            userId: "",
            kind: "turn",
            challenge: writeId,
            createdAt: now,
          })
          .run();
        return true;
      } catch (error) {
        if (!IsDuplicateKeyError(error)) throw error;
        return false;
      }
    }
    const outcome = await this.table
      .atomicMutation(_id, {
        type: "update",
        revisionField: "challenge",
        expectedRevision: previous,
        nextRevision: writeId,
        patch: { createdAt: now },
      })
      .run();
    return outcome === "applied";
  }

  /** Ends the turn of `writeId`, unless another write took it over. */
  async endTurn(turn: AccountTurn, writeId: string): Promise<void> {
    await this.table
      .atomicMutation(turnId(turn), {
        type: "delete",
        revisionField: "challenge",
        expectedRevision: writeId,
      })
      .run();
  }

  /**
   * Counts a try of `kind` against the account. Recorded before what was typed
   * is checked, so concurrent tries on several instances share one budget: the
   * n-th insert always counts at least n.
   *
   * @param since Start of the window the tries are counted over
   * @returns The tries since `since`, this one included
   */
  async recordAccountTry(
    userId: string,
    kind: AccountTryKind,
    since: Date,
    now: Date,
  ): Promise<number> {
    await this.table.insert({ userId, kind, createdAt: now }).run();
    return this.countAccountTries(userId, kind, since);
  }

  /** The tries of `kind` the account took since `since`. */
  countAccountTries(
    userId: string,
    kind: AccountTryKind,
    since: Date,
  ): Promise<number> {
    return this.recordedSince(userId, since, kind).count().run();
  }

  /** Forgets the account's tries of `kind`, and the warning about them, once the right one is given. */
  async forgetAccountTries(
    userId: string,
    kind: AccountTryKind,
  ): Promise<void> {
    await this.deleteRecorded(userId, kind);
    if (kind === "two_factor")
      await this.deleteRecorded(userId, "two_factor_alerted");
  }

  async pruneBefore(userId: string, before: Date): Promise<void> {
    await this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("createdAt").lt(before))
      .delete()
      .run();
  }

  /** Removes the attempts of a user whose account is deleted. */
  async purgeUser(userId: string): Promise<void> {
    await this.table.getAll(userId, "userId").delete().run();
  }
}

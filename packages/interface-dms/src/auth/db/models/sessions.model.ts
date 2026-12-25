import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { SESSIONS_TABLE_NAME, Session } from "../tables/sessions.table";
import {
  isImmediateRefreshTokenPredecessor,
  hashRefreshToken,
  hashesMatch,
} from "../internal/sessions.model";

const SEAL_ALGORITHM = "aes-256-gcm";
const SEAL_IV_BYTES = 12;
const SEAL_ENCODING = "base64";
const SEAL_SEPARATOR = ".";
const SEAL_KEY_DOMAIN = "dms-refresh-successor:";
const LAST_ACTIVE_AT_INDEX = "lastActiveAt";
const EPOCH_LOWER_BOUND = new Date(0);

function sealKey(predecessor: string): Buffer {
  return createHash("sha256")
    .update(SEAL_KEY_DOMAIN + predecessor)
    .digest();
}

function sealRefreshToken(token: string, predecessor: string): string {
  const iv = randomBytes(SEAL_IV_BYTES);
  const cipher = createCipheriv(SEAL_ALGORITHM, sealKey(predecessor), iv);
  const sealed = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), sealed]
    .map((part) => part.toString(SEAL_ENCODING))
    .join(SEAL_SEPARATOR);
}

function openRefreshToken(sealed: string, predecessor: string): string | null {
  const [iv, authTag, ciphertext] = sealed
    .split(SEAL_SEPARATOR)
    .map((part) => Buffer.from(part, SEAL_ENCODING));
  if (!iv || !authTag || !ciphertext) return null;
  try {
    const decipher = createDecipheriv(SEAL_ALGORITHM, sealKey(predecessor), iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Whether a presented refresh token is the session's current one. The two
 * hashes are compared in constant time. A session that holds no token yet
 * answers false.
 *
 * @param session The session the token claims
 * @param presentedToken Token the client presented
 * @returns True when the token is the session's current refresh token
 */
export function isCurrentRefreshToken(
  session: Session,
  presentedToken: string,
): boolean {
  return (
    !!session.refreshTokenHash &&
    hashesMatch(session.refreshTokenHash, hashRefreshToken(presentedToken))
  );
}

function recoverSuccessor(
  session: Session,
  presentedToken: string,
): string | null {
  if (!session.sealedRefreshToken) return null;
  return openRefreshToken(session.sealedRefreshToken, presentedToken);
}

/**
 * Reads, rotates and revokes sessions. Every tenant shares them, so their model
 * takes no tenant id.
 */
export class SessionModel extends BasicDataModel(Session, SESSIONS_TABLE_NAME) {
  /**
   * Atomically rotates a token or resolves its immediate predecessor within
   * the rotation grace window. Any other token is a replay of a superseded
   * one: the session is deleted.
   *
   * The grace window lasts 15 seconds. A client that presents the immediate
   * predecessor within it gets the current token back, so two tabs that refresh
   * at once both stay signed in. The predecessor after that window counts as a
   * replay. A rotation also sets `lastActiveAt`.
   *
   * @param sessionId The session the presented token names
   * @param presentedToken A token whose signature the caller verified and
   * whose claims name `sessionId`
   * @param refreshToken The new token, which becomes the current one
   * @param rotatedAt When the rotation happens, now by default
   * @returns The session's current token, or `null` when the presented one
   * is refused
   */
  async rotateRefreshToken(
    sessionId: string,
    presentedToken: string,
    refreshToken: string,
    rotatedAt = new Date(),
  ): Promise<string | null> {
    const modified = await this.currentTokenIs(sessionId, presentedToken)
      .update({
        refreshTokenHash: hashRefreshToken(refreshToken),
        sealedRefreshToken: sealRefreshToken(refreshToken, presentedToken),
        previousRefreshTokenHash: hashRefreshToken(presentedToken),
        refreshTokenRotatedAt: rotatedAt,
        lastActiveAt: rotatedAt,
      })
      .run();
    if (modified > 0) return refreshToken;

    const session = await this.endIfReplayed(
      sessionId,
      presentedToken,
      rotatedAt,
    );
    return session ? recoverSuccessor(session, presentedToken) : null;
  }

  /**
   * Atomically exchanges the session's current token for `refreshToken`, of
   * another workspace. Unlike {@link rotateRefreshToken}, a second holder of
   * the presented token gets no successor: that one opens another workspace
   * than the token it holds. Within the rotation grace window it is refused;
   * past it, or for an older token, the session is deleted.
   *
   * @param presentedToken A token whose signature the caller verified and
   * whose claims name `sessionId`
   * @returns Whether `refreshToken` is now the session's
   */
  async exchangeRefreshToken(
    sessionId: string,
    presentedToken: string,
    refreshToken: string,
    exchangedAt = new Date(),
  ): Promise<boolean> {
    const modified = await this.currentTokenIs(sessionId, presentedToken)
      .update({
        refreshTokenHash: hashRefreshToken(refreshToken),
        sealedRefreshToken: null,
        previousRefreshTokenHash: hashRefreshToken(presentedToken),
        refreshTokenRotatedAt: exchangedAt,
        lastActiveAt: exchangedAt,
      })
      .run();
    if (modified > 0) return true;
    await this.endIfReplayed(sessionId, presentedToken, exchangedAt);
    return false;
  }

  private currentTokenIs(sessionId: string, presentedToken: string) {
    return this.table
      .getAll(sessionId)
      .filter((row) =>
        row.key("refreshTokenHash").eq(hashRefreshToken(presentedToken)),
      );
  }

  /**
   * Deletes the session a superseded token names, unless that token is the
   * immediate predecessor within the rotation grace window.
   *
   * @returns The session, when it is kept
   */
  private async endIfReplayed(
    sessionId: string,
    presentedToken: string,
    now: Date,
  ): Promise<Session | undefined> {
    const session = await this.get(sessionId);
    if (!session) return undefined;
    if (isImmediateRefreshTokenPredecessor(session, presentedToken, now))
      return session;
    await this.delete(sessionId);
    return undefined;
  }

  /**
   * Replaces a refresh token without retaining predecessor eligibility. Only
   * the sha256 of the new token is stored. The token it replaces gets no grace
   * window.
   */
  async replaceRefreshToken(
    sessionId: string,
    refreshToken: string,
  ): Promise<void> {
    await this.update(sessionId, {
      refreshTokenHash: hashRefreshToken(refreshToken),
      sealedRefreshToken: null,
      previousRefreshTokenHash: null,
      refreshTokenRotatedAt: null,
    });
  }

  /**
   * Deletes the sessions nobody has used since a date. A session's current
   * refresh token is issued no later than its last activity, so once that
   * activity is older than the refresh token lifetime, no token can revive it.
   *
   * @param threshold Sessions last active before this date are deleted
   */
  async deleteInactiveSince(threshold: Date): Promise<void> {
    await this.table
      .between(LAST_ACTIVE_AT_INDEX, EPOCH_LOWER_BOUND, threshold)
      .delete()
      .run();
  }

  getByUserId(userId: string): Promise<Session[]> {
    return this.table
      .getAll(userId, "userId")
      .run()
      .then((res) =>
        res
          .map((s) => SessionModel.fromDatabase(s))
          .filter((s) => s !== undefined),
      );
  }

  /** Signs the user out of every device, their access tokens included. */
  deleteByUserId(userId: string): Promise<void> {
    return this.table
      .getAll(userId, "userId")
      .delete()
      .run()
      .then(() => undefined);
  }
}

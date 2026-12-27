import {
  CreationTime,
  Field,
  Index,
  RegisterTable,
  Relation,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "../../../constants";
import { User } from "./users.table";

export const SESSIONS_TABLE_NAME = "sessions";

/**
 * One sign-in of a user. Every tenant shares the sessions, so their model takes
 * no tenant id. Deleting the row signs the device out, and the DMS refuses its
 * access and refresh tokens from then on.
 */
@RegisterTable(SESSIONS_TABLE_NAME, CORE_SCHEMA_NAME)
export class Session extends Table {
  /** The `sessionId` claim of the access and refresh tokens of this sign-in. */
  @Field("string")
  declare _id: string;

  @Index()
  @Field("string")
  @Relation({ to: () => User })
  declare userId: string;

  /** sha256 of the current refresh token: the token itself is never stored. */
  @Field("string")
  declare refreshTokenHash?: string | null;

  /**
   * The current refresh token sealed under a key only its predecessor
   * derives, so the rotation grace window can hand it back to a client that
   * still holds the predecessor without the token being readable at rest.
   */
  @Field("string")
  declare sealedRefreshToken?: string | null;

  /**
   * sha256 of the refresh token the last rotation replaced. Null until a first
   * rotation, and again after `SessionModel.replaceRefreshToken`.
   */
  @Field("string")
  declare previousRefreshTokenHash?: string | null;

  /**
   * When the last rotation happened, which starts the 15-second grace window of
   * the token it replaced. Null when no rotation happened since the last
   * `SessionModel.replaceRefreshToken`.
   */
  @Field("date")
  declare refreshTokenRotatedAt?: Date | null;

  /** The raw `User-Agent` header at sign-in; empty when the client sent none. */
  @Field("string")
  declare userAgent: string;

  /** Client address at sign-in, as the caller of `createSession` gave it; empty when unknown. */
  @Field("string")
  declare ip: string;

  /** Name and version read from `userAgent`, or `Unknown`. */
  @Field("string")
  declare browser: string;

  /** Name and version read from `userAgent`, or `Unknown`. */
  @Field("string")
  declare os: string;

  /** `mobile`, `tablet`, or `desktop` for any other `userAgent`. */
  @Field("string")
  declare deviceType: string;

  /**
   * Free text shown with the session in the account's security settings. The
   * DMS leaves it empty.
   */
  @Field("string")
  declare location: string;

  /** Set on insert. An update through the model never changes it. */
  @Index()
  @CreationTime()
  @Field("date")
  declare createdAt: Date;

  /**
   * Last sign-in, token refresh or tenant switch. An ordinary request does not
   * move it. Every day at 03:30 server time, the DMS deletes the sessions last
   * active longer ago than `auth.refreshTokenLifetime`.
   */
  @Index()
  @Field("date")
  declare lastActiveAt: Date;
}

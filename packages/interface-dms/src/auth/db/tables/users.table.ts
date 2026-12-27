import {
  CreationTime,
  Field,
  Hashed,
  HashModifier,
  Index,
  RegisterTable,
  Table,
  UpdateTime,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "../../../constants";
import type { ImageValue } from "../../../types";
import { brandClass } from "../../../utils/internal/brand";

export const USERS_TABLE_NAME = "users";

/** First day of the week: 0 Sunday, 1 Monday, 6 Saturday. */
export type UserWeekStart = 0 | 1 | 6;

/** `h23`: 24-hour clock (14:05); `h12`: 12-hour clock (2:05 PM). */
export type UserTimeFormat = "h23" | "h12";

/** `numeric`: 01/10/2026; `text`: the month as a word (1 Oct 2026). */
export type UserDateFormat = "numeric" | "text";

/**
 * An account of the platform. Every tenant shares the accounts, so their model
 * takes no tenant id. `TenantMember` says which tenants a user belongs to.
 *
 * A row holds authentication secrets. Pass it through `sanitizeUser` before it
 * leaves in an HTTP response.
 *
 * `UserModel.getBy` finds a user by an indexed field: `email`, `language`,
 * `isValidated`, `validationToken`, `forgotPasswordToken`, `createdAt` or
 * `updatedAt`.
 */
@RegisterTable(USERS_TABLE_NAME, CORE_SCHEMA_NAME)
export class User extends Table.with(HashModifier) {
  @Field("string")
  declare _id: string;

  /** Set on insert. An update through the model never changes it. */
  @Index()
  @CreationTime()
  @Field("date")
  declare createdAt: Date;

  /** Set on insert and on every update through the model. */
  @Index()
  @UpdateTime()
  @Field("date")
  declare updatedAt: Date;

  /**
   * Sign-in address, stored trimmed and lowercased. Write it through
   * `normalizeEmail`: `UserModel.getByEmail` looks up that form.
   */
  @Index()
  @Field("string")
  declare email: string;

  @Field("string")
  declare name: string;

  /**
   * Profile picture as an image value ({ key, alt? }) in the default storage,
   * downscaled client-side to a square of at most 100x100 pixels.
   */
  @Field("any")
  declare avatar: ImageValue | null;

  /**
   * User's preferred language/locale (e.g., 'en', 'fr')
   */
  @Index()
  @Field("string")
  declare language: string;

  /**
   * IANA time zone dates and times are shown in (`Europe/Brussels`). Null shows
   * them in the browser's time zone.
   */
  @Field("string")
  declare timeZone?: string | null;

  /** First day of the week in calendars and date pickers. Null follows the locale. */
  @Field("number")
  declare weekStart?: UserWeekStart | null;

  /** Clock used for times. Null follows the locale. */
  @Field("string")
  declare timeFormat?: UserTimeFormat | null;

  /** How full dates are written. Null keeps the format each screen asks for. */
  @Field("string")
  declare dateFormat?: UserDateFormat | null;

  /**
   * Salted hash of the password, never the plain text. The model hashes the
   * plain text it is given, so write the `normalizePassword` form. Check a
   * candidate with `user.testHashAsync("password", candidate)`. Leave it
   * out for an account that has no password: the model hashes `null` like any
   * other value.
   */
  @Hashed()
  @Field("string")
  declare password: string | null;

  /**
   * When the password was last set by the user (change or recovery); null
   * for accounts that never changed it since this field exists.
   */
  @Field("date")
  declare passwordChangedAt: Date | null;

  /**
   * Per-user secret that every token issued to the user is bound to. Replacing
   * it makes the DMS refuse the access, refresh, two-factor and
   * tenant-assignment tokens issued before.
   */
  @Field("string")
  declare authKey: string;

  /**
   * Is the user email validated? An account created from an invitation starts
   * validated.
   */
  @Index()
  @Field("boolean")
  declare isValidated: boolean;

  /**
   * Token for email validation: the uppercase code `sendEmailValidationEmail`
   * sends. Null when no validation is pending.
   */
  @Index()
  @Field("string")
  declare validationToken: string | null;

  /**
   * Date when the validation token was requested. The code expires
   * `auth.emailValidationTokenLifetime` later, and the DMS issues at most one a
   * minute.
   */
  @Field("date")
  declare validationRequestedAt: Date | null;

  /**
   * Token for password reset: the uppercase code `sendEmailForgotEmail` sends.
   * Null when no reset is pending.
   */
  @Index()
  @Field("string")
  declare forgotPasswordToken: string | null;

  /**
   * Date when the forgot password token was requested. The code expires
   * `auth.passwordRecoverTokenLifetime` later, and the DMS issues at most one a
   * minute.
   */
  @Field("date")
  declare forgotPasswordRequestedAt: Date | null;

  /**
   * Is the user an owner with full access to everything? This is the platform
   * owner that `AuthOwnerOnly` checks, not the owner of one tenant.
   */
  @Field("boolean")
  declare owner: boolean;

  /**
   * Last time the user was seen using the dashboard with a valid access token.
   * Written at most once per `USER_ACTIVITY_WRITE_INTERVAL_MS` (one minute), so
   * it is accurate to that interval; `null` until the first authenticated
   * request.
   */
  @Field("date")
  declare lastActiveAt: Date | null;

  /**
   * Second factors the user turned on, `totp` or `email`. Signing in asks for
   * one of them when the list is not empty.
   */
  @Field(["string"])
  declare twoFactorMethods: string[];

  /**
   * Secret shared with the user's authenticator app. Set once a code from the
   * app was accepted, null while `totp` is off.
   */
  @Field("string")
  declare twoFactorSecret: string | null;

  /**
   * Secret of an authenticator app being set up. It becomes `twoFactorSecret`
   * once a code from the app is accepted.
   */
  @Field("string")
  declare twoFactorPendingSecret: string | null;

  /**
   * Time step (30-second window) of the last authenticator code accepted: a
   * code from that step or an earlier one is refused, so each code works
   * once. Unset until a code is accepted.
   */
  @Field("number")
  declare twoFactorTotpLastStep?: number | null;

  /**
   * Hex SHA-256 of each unused backup code, never the codes themselves. A code
   * leaves the list once it is used.
   */
  @Field(["string"])
  declare twoFactorBackupCodes: string[];

  /** When the current set of backup codes was generated. */
  @Field("date")
  declare twoFactorBackupCodesGeneratedAt: Date | null;

  /**
   * When the user confirmed they kept the current backup codes (downloaded,
   * copied or acknowledged); null until then.
   */
  @Field("date")
  declare twoFactorBackupCodesSavedAt: Date | null;

  /**
   * Hash of the last code emailed for two-factor, never the code itself. Null
   * once that code is used.
   */
  @Field("string")
  declare twoFactorEmailCode: string | null;

  /**
   * When the last code was emailed. The code expires 10 minutes later, and the
   * DMS emails at most one a minute. Null once that code is used.
   */
  @Field("date")
  declare twoFactorEmailCodeRequestedAt: Date | null;
}

/**
 * Whether `value` is a {@link User} row, including one built by another copy of this package,
 * where `instanceof` answers false.
 */
export const IsUser = brandClass(User, "User");

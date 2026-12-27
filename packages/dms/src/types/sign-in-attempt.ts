/**
 * `failed`: a wrong password. `alerted`: the user was told about a burst of
 * them. `reset_email`: a password-reset code was emailed. `two_factor`: a code
 * was tried against a two-factor challenge. `two_factor_alerted`: the
 * user was told their codes are refused. `two_factor_used`: a two-factor
 * challenge opened its session, and opens no other. `current_password`: a
 * signed-in session gave the account password again (Security page, account
 * deletion). `email_validation`: a code was tried to validate the account's
 * address. `turn`: a write to an account is under way, see `AccountTurn`.
 */
export type SignInAttemptKind =
  | "failed"
  | "alerted"
  | "reset_email"
  | "two_factor"
  | "two_factor_alerted"
  | "two_factor_used"
  | "current_password"
  | "email_validation"
  | "turn";

/** What one write at a time may change: who has the address `key`, or the two-factor methods of the user `key`. */
export interface AccountTurn {
  kind: "address" | "two-factor";
  key: string;
}

/** The tries counted for the account as a whole, whoever makes them. */
export type AccountTryKind = Extract<
  SignInAttemptKind,
  "two_factor" | "current_password" | "email_validation"
>;

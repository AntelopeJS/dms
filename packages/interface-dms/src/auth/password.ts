/** Minimum number of characters a password must have, once normalized. */
export const PASSWORD_MIN_LENGTH = 8;

/**
 * Maximum number of characters a password may have, once normalized. Counted
 * in UTF-16 code units, the way `string.length` and zod's `.max` count.
 */
export const PASSWORD_MAX_LENGTH = 128;

/** An uppercase letter of any script, an accented capital included. */
const UPPERCASE = /\p{Lu}/u;

/** A decimal digit of any script. */
const DIGIT = /\p{Nd}/u;

/**
 * A special character: anything that is neither a letter nor a digit, so a
 * symbol, a punctuation mark or a space.
 */
const SPECIAL = /[^\p{L}\p{Nd}]/u;

/** A non-empty password with no control character in any position. */
const NO_CONTROL_CHARACTER = /^[^\p{Cc}]+$/u;

/** Identifies one rule of the password policy. */
export type PasswordRuleId =
  | "length"
  | "uppercase"
  | "digit"
  | "special"
  | "characters";

/** One rule of the password policy. */
export interface PasswordRule {
  /** Stable identifier of the rule, to label it or key a message. */
  readonly id: PasswordRuleId;
  /**
   * Whether a password satisfies this rule.
   *
   * @param password Candidate password, already normalized with
   * `normalizePassword`
   */
  test(password: string): boolean;
}

/**
 * The rules of the DMS password policy, in display order: between
 * `PASSWORD_MIN_LENGTH` and `PASSWORD_MAX_LENGTH` characters, one uppercase
 * letter, one digit, one special character (neither a letter nor a digit,
 * a space included) and no control character. Each `test` takes a password
 * already normalized with `normalizePassword`.
 */
export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: "length",
    test: (password) =>
      password.length >= PASSWORD_MIN_LENGTH &&
      password.length <= PASSWORD_MAX_LENGTH,
  },
  { id: "uppercase", test: (password) => UPPERCASE.test(password) },
  { id: "digit", test: (password) => DIGIT.test(password) },
  { id: "special", test: (password) => SPECIAL.test(password) },
  {
    id: "characters",
    test: (password) => NO_CONTROL_CHARACTER.test(password),
  },
];

/**
 * The character rules of the policy, without the length: at least one
 * uppercase letter, one digit and one special character (neither a letter nor
 * a digit), and no control character. The `s` flag lets `.` cross U+2028 and
 * U+2029, which are not control characters.
 */
export const PASSWORD_PATTERN = new RegExp(
  `(?=.*${UPPERCASE.source})(?=.*${DIGIT.source})(?=.*${SPECIAL.source})${NO_CONTROL_CHARACTER.source}`,
  "su",
);

/**
 * The form every DMS flow hashes and compares a password in: Unicode
 * normalization form C, so the same text typed on two keyboards is one
 * password. An ASCII password is unchanged, so stored passwords keep matching.
 *
 * @param password Password as typed
 * @returns The NFC form of the password
 */
export function normalizePassword(password: string): string {
  return password.normalize("NFC");
}

/**
 * Whether a password satisfies the DMS password policy: every rule of
 * `PASSWORD_RULES`, checked on its `normalizePassword` form.
 *
 * @param password Candidate password, in clear
 * @returns True when the DMS would accept the password
 */
export function isPasswordCompliant(password: string): boolean {
  const normalized = normalizePassword(password);
  return PASSWORD_RULES.every((rule) => rule.test(normalized));
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { isPasswordCompliant } from "@antelopejs/interface-dms/auth/password";
import {
  passwordSchema,
  usePasswordStrength,
} from "../layers/dms-ui/app/composables/usePasswordStrength";

const MAX_LENGTH = 128;

/** The same literals as the backend unit test, with the verdict the dashboard's own rules and the interface policy share. */
const PASSWORDS: ReadonlyArray<
  readonly [label: string, password: string, accepted: boolean]
> = [
  ["a Proton Pass password", "k#9Vq-_^x.Lm~2 é", true],
  ["the old ASCII set", "StrongP@ss1", true],
  ["a trailing hash", "StrongP@ss1#", true],
  ["a trailing space", "StrongP@ss1 ", true],
  ["a trailing accent", "StrongP@ss1é", true],
  ["a space as the only special character", "Abcdef1 x", true],
  ["an accented capital", "épreuve1@É", true],
  ["an uppercase letter after U+2028", "abcdef1@\u2028A", true],
  [
    "a decomposed password over 128 units that is shorter once composed",
    `${"e\u0301".repeat(64)}A1!`,
    true,
  ],
  ["exactly 128 characters", `Aa1!${"x".repeat(MAX_LENGTH - 4)}`, true],
  ["129 characters", `Aa1!${"x".repeat(MAX_LENGTH - 3)}`, false],
  ["7 characters", "Abcde1@", false],
  ["no uppercase letter", "weakp@ss1", false],
  ["no digit", "Weakpass@", false],
  ["no special character", "Weakpass1", false],
  ["only accented letters besides digits", "Wéakpassé1", false],
  ["a tab", "Abcdef1@\t", false],
  ["a line break", "Abcdef1@\n", false],
  ["a null character", "\u0000Abcdef1@", false],
  ["a delete character", "Abcdef1@\u007F", false],
  ["a next-line character", "Abcdef1@\u0085", false],
];

function rowsOf(password: string) {
  return usePasswordStrength(ref(password)).strength.value;
}

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("password policy parity between the dashboard and the interface", () => {
  it.each(PASSWORDS)(
    "agrees with isPasswordCompliant on %s (fails when the dashboard's own rules drift from the interface policy)",
    (_label, password, accepted) => {
      const rows = rowsOf(password);
      expect(isPasswordCompliant(password)).toBe(accepted);
      expect(passwordSchema.safeParse(password).success).toBe(accepted);
      expect(rows.every((row) => row.met)).toBe(accepted);
    },
  );

  it("shows the five rules of the policy, the missing one unmet (fails when a rule loses its row)", () => {
    expect(rowsOf("weakp@ss1").map((row) => [row.text, row.met])).toEqual([
      ["form.password_strength.min", true],
      ["form.password_strength.upercase", false],
      ["form.password_strength.number", true],
      ["form.password_strength.special", true],
      ["form.password_strength.allowed_only", true],
    ]);
  });

  it("leaves the length row unmet for a decomposed password shorter than 8 once composed (fails when rows read the raw string)", () => {
    const decomposed = `${"e\u0301".repeat(4)}A1!`;
    expect(rowsOf(decomposed)[0]?.met).toBe(false);
    expect(passwordSchema.safeParse(decomposed).success).toBe(false);
  });

  it("asks for the password when it is empty and for the rules when it is not compliant", () => {
    expect(passwordSchema.safeParse("").error?.issues[0]?.message).toBe(
      "$dms.field_errors.required",
    );
    expect(passwordSchema.safeParse("abc").error?.issues[0]?.message).toBe(
      "$dms.field_errors.password_rules",
    );
  });
});

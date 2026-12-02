import { expect } from "chai";
import {
  isPasswordCompliant,
  normalizePassword,
  PASSWORD_PATTERN,
  PASSWORD_RULES,
} from "@antelopejs/interface-dms/auth/password";
import { passwordSchema } from "../../../../validation/password";

const COMPLIANT_PASSWORD = "StrongP@ss1";
const PASSWORD_MANAGER_PASSWORD = "k#9Vq-_^x.Lm~2 é";
const SPECIAL_CHARS = "@$!%*?&#-_^.~ €";
const CONTROL_CHARS = ["\u0000", "\t", "\n", "\u007f", "\u0085"];
const NFD_E_ACUTE = "e\u0301";

function padded(length: number): string {
  return `Aa1!${"x".repeat(length - 4)}`;
}

describe("[unit] auth/password policy", () => {
  it("accepts a password meeting every rule", () => {
    expect(isPasswordCompliant(COMPLIANT_PASSWORD)).to.equal(true);
  });

  it("accepts a password of exactly the minimum length", () => {
    expect(isPasswordCompliant("Abcdef1@")).to.equal(true);
  });

  it("accepts the special characters a password manager generates", () => {
    for (const special of SPECIAL_CHARS) {
      expect(isPasswordCompliant(`Abcdef1${special}`), special).to.equal(true);
    }
  });

  it("accepts a Proton Pass style password in the helper and in the backend schema", () => {
    expect(isPasswordCompliant(PASSWORD_MANAGER_PASSWORD)).to.equal(true);
    expect(
      passwordSchema.safeParse(PASSWORD_MANAGER_PASSWORD).success,
    ).to.equal(true);
  });

  it("accepts a password whose only special character is a space", () => {
    expect(isPasswordCompliant("Abcdef1 x")).to.equal(true);
  });

  it("accepts a trailing symbol, space or accent that the old ASCII set refused", () => {
    expect(isPasswordCompliant("StrongP@ss1#")).to.equal(true);
    expect(isPasswordCompliant("StrongP@ss1 ")).to.equal(true);
    expect(isPasswordCompliant("StrongP@ss1é")).to.equal(true);
  });

  it("rejects a password shorter than the minimum length", () => {
    expect(isPasswordCompliant("Abcde1@")).to.equal(false);
  });

  it("rejects a password without an uppercase letter", () => {
    expect(isPasswordCompliant("weakp@ss1")).to.equal(false);
  });

  it("rejects a password without a digit", () => {
    expect(isPasswordCompliant("Weakpass@")).to.equal(false);
  });

  it("rejects a password without a special character", () => {
    expect(isPasswordCompliant("Weakpass1")).to.equal(false);
    expect(isPasswordCompliant("Wéakpassé1")).to.equal(false);
  });

  it("rejects a control character anywhere in the password", () => {
    for (const control of CONTROL_CHARS) {
      expect(isPasswordCompliant(`Abcdef1@${control}`), control).to.equal(
        false,
      );
      expect(isPasswordCompliant(`${control}Abcdef1@`), control).to.equal(
        false,
      );
      expect(
        passwordSchema.safeParse(`Abcdef1@${control}`).success,
        control,
      ).to.equal(false);
    }
  });

  it("rejects an empty password", () => {
    expect(isPasswordCompliant("")).to.equal(false);
  });

  it("counts an accented capital as an uppercase letter", () => {
    expect(isPasswordCompliant("épreuve1@É")).to.equal(true);
    expect(isPasswordCompliant("épreuve1@é")).to.equal(false);
  });

  it("finds the uppercase letter after a line separator that is not a control character", () => {
    const password = "abcdef1@\u2028A";
    expect(isPasswordCompliant(password)).to.equal(true);
    expect(PASSWORD_PATTERN.test(password)).to.equal(true);
    expect(isPasswordCompliant("abcdef1@\u2029A")).to.equal(true);
  });
});

describe("[unit] auth/password length", () => {
  it("accepts exactly the maximum length", () => {
    expect(isPasswordCompliant(padded(128))).to.equal(true);
    expect(passwordSchema.safeParse(padded(128)).success).to.equal(true);
  });

  it("rejects a password one character over the maximum length", () => {
    expect(isPasswordCompliant(padded(129))).to.equal(false);
    expect(passwordSchema.safeParse(padded(129)).success).to.equal(false);
  });

  it("counts the length after NFC normalization", () => {
    const decomposed = `${NFD_E_ACUTE.repeat(64)}A1!`;
    expect(decomposed.length).to.be.greaterThan(128);
    expect(isPasswordCompliant(decomposed)).to.equal(true);
    expect(passwordSchema.safeParse(decomposed).success).to.equal(true);
  });

  it("counts a password whose NFC form is shorter than the minimum as too short", () => {
    const decomposed = `${NFD_E_ACUTE.repeat(4)}A1!`;
    expect(decomposed.length).to.equal(11);
    expect(isPasswordCompliant(decomposed)).to.equal(false);
  });
});

describe("[unit] auth/password normalizePassword", () => {
  it("returns the NFC form", () => {
    expect(normalizePassword(`Abcdef1@${NFD_E_ACUTE}`)).to.equal("Abcdef1@é");
  });

  it("leaves an ASCII password untouched so stored hashes keep matching", () => {
    expect(normalizePassword(COMPLIANT_PASSWORD)).to.equal(COMPLIANT_PASSWORD);
  });
});

describe("[unit] auth/password passwordSchema", () => {
  it("outputs the NFC form of a decomposed input", () => {
    const parsed = passwordSchema.parse(`Abcdef1@${NFD_E_ACUTE}`);
    expect(parsed).to.equal("Abcdef1@é");
  });

  it("agrees with isPasswordCompliant on every rule", () => {
    const samples = [
      COMPLIANT_PASSWORD,
      PASSWORD_MANAGER_PASSWORD,
      "Abcde1@",
      "weakp@ss1",
      "Weakpass@",
      "Weakpass1",
      "Abcdef1@\t",
      "",
      padded(128),
      padded(129),
    ];
    for (const sample of samples) {
      expect(passwordSchema.safeParse(sample).success, sample).to.equal(
        isPasswordCompliant(sample),
      );
    }
  });
});

describe("[unit] auth/password PASSWORD_PATTERN", () => {
  it("agrees with the character rules of isPasswordCompliant", () => {
    const samples = [
      PASSWORD_MANAGER_PASSWORD,
      "weakp@ss1",
      "Weakpass@",
      "Weakpass1",
      "Abcdef1@\t",
      "Abcdef1 ",
      "abcdef1@\u2028A",
    ];
    const characterRules = PASSWORD_RULES.filter(
      (rule) => rule.id !== "length",
    );
    for (const sample of samples) {
      expect(PASSWORD_PATTERN.test(sample), sample).to.equal(
        characterRules.every((rule) => rule.test(sample)),
      );
    }
  });
});

describe("[unit] auth/password PASSWORD_RULES", () => {
  it("lists the rules in display order", () => {
    expect(PASSWORD_RULES.map((rule) => rule.id)).to.deep.equal([
      "length",
      "uppercase",
      "digit",
      "special",
      "characters",
    ]);
  });
});

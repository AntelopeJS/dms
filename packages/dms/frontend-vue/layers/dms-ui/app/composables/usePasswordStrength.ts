import { z } from "zod";
import type { Ref, ComputedRef } from "vue";
import {
  isPasswordCompliant,
  normalizePassword,
  PASSWORD_RULES,
  type PasswordRuleId,
} from "@antelopejs/interface-dms/auth/password";

export interface PasswordRequirement {
  met: boolean;
  text: string;
}

/** The i18n key that words each rule of the shared password policy. */
const RULE_MESSAGE_KEYS: Record<PasswordRuleId, string> = {
  length: "form.password_strength.min",
  uppercase: "form.password_strength.upercase",
  digit: "form.password_strength.number",
  special: "form.password_strength.special",
  characters: "form.password_strength.allowed_only",
};

const SCORE_THRESHOLDS = {
  error: 1,
  warning: 4,
} as const;

type StrengthColor =
  | "error"
  | "primary"
  | "secondary"
  | "success"
  | "info"
  | "warning"
  | "neutral";

const PASSWORD_REQUIRED = { message: "$dms.field_errors.required" };
const PASSWORD_NOT_COMPLIANT = { message: "$dms.field_errors.password_rules" };

/**
 * The rule of a new password, the one the backend enforces. It keeps what was
 * typed: the backend normalizes the password before it hashes it.
 */
export const passwordSchema = z
  .string(PASSWORD_REQUIRED)
  .min(1, PASSWORD_REQUIRED)
  .refine(isPasswordCompliant, PASSWORD_NOT_COMPLIANT);

export function usePasswordStrength(password: Ref<string>) {
  const { t } = useI18n();

  const strength: ComputedRef<PasswordRequirement[]> = computed(() =>
    PASSWORD_RULES.map((rule) => ({
      met: rule.test(normalizePassword(password.value || "")),
      text: t(RULE_MESSAGE_KEYS[rule.id]),
    })),
  );

  const score: ComputedRef<number> = computed(
    () => strength.value.filter((req) => req.met).length,
  );

  const color: ComputedRef<StrengthColor> = computed(() => {
    if (score.value <= SCORE_THRESHOLDS.error) return "error";
    if (score.value <= SCORE_THRESHOLDS.warning) return "warning";
    return "success";
  });

  return { strength, score, color, passwordSchema };
}

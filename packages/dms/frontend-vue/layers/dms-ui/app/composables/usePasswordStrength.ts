import { z } from "zod";
import type { Ref, ComputedRef } from "vue";

export interface PasswordRequirement {
  met: boolean;
  text: string;
}

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

/**
 * The rules of the DMS password policy, in display order. Keep in sync with
 * `PASSWORD_RULES` from `@antelopejs/interface-dms/auth/password`, which the
 * backend enforces: the layer is built against the released interface, so it
 * cannot import them yet. `password-policy-parity.test.ts` fails when the two
 * disagree. Each `test` takes a password already normalized to NFC.
 */
const PASSWORD_REQUIREMENTS = [
  {
    messageKey: "form.password_strength.min",
    test: (password: string) =>
      password.length >= MIN_PASSWORD_LENGTH &&
      password.length <= MAX_PASSWORD_LENGTH,
  },
  {
    messageKey: "form.password_strength.upercase",
    test: (password: string) => /\p{Lu}/u.test(password),
  },
  {
    messageKey: "form.password_strength.number",
    test: (password: string) => /\p{Nd}/u.test(password),
  },
  {
    messageKey: "form.password_strength.special",
    test: (password: string) => /[^\p{L}\p{Nd}]/u.test(password),
  },
  {
    messageKey: "form.password_strength.allowed_only",
    test: (password: string) => /^\P{Cc}+$/u.test(password),
  },
] as const;

/** Whether a password, as typed, meets every rule once normalized to NFC. */
function isCompliant(password: string): boolean {
  const normalized = password.normalize("NFC");
  return PASSWORD_REQUIREMENTS.every((req) => req.test(normalized));
}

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
  .refine(isCompliant, PASSWORD_NOT_COMPLIANT);

export function usePasswordStrength(password: Ref<string>) {
  const { t } = useI18n();

  const strength: ComputedRef<PasswordRequirement[]> = computed(() => {
    const normalized = (password.value || "").normalize("NFC");
    return PASSWORD_REQUIREMENTS.map((req) => ({
      met: req.test(normalized),
      text: t(req.messageKey),
    }));
  });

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

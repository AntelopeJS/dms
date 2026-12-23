import type { FormError } from "@nuxt/ui";
import { formIssueMessage } from "#dms-core/app/composables/useFormValidation";
import { resolveApiMessage } from "#dms-core/app/composables/translation/useTranslation";

const EMAIL_PATTERN =
  /^(?:[\w'+-]+\.)*[\w'+-]*[\w+-]@(?:[A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;

/**
 * The message key of an address zod's `email()` refuses, else `undefined`.
 * The rule is written out so that a visitor's sign-in page loads no zod.
 */
export function emailError(email = ""): string | undefined {
  return EMAIL_PATTERN.test(email)
    ? undefined
    : formIssueMessage({ code: "invalid_format", format: "email" }, email);
}

/**
 * The `validate` function of a `UForm`, in the current locale.
 *
 * @param rules Reads the form state and gives each field's message key, or
 * `undefined` for a field without an error
 */
export function useAuthFieldRules(
  rules: () => Record<string, string | undefined>,
): () => FormError[] {
  const { t } = useI18n();
  return () =>
    Object.entries(rules()).flatMap(([name, message]) =>
      message
        ? {
            name,
            message: resolveApiMessage(
              (key, params) => t(key, params),
              message,
            ),
          }
        : [],
    );
}

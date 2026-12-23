import type { FormError } from "@nuxt/ui";
import {
  isBlankValue,
  REQUIRED_MESSAGE,
} from "#dms-core/app/composables/useFormValidation";
import { resolveApiMessage } from "#dms-core/app/composables/translation/useTranslation";

const INVALID_EMAIL_MESSAGE = "$dms.field_errors.invalid_email";
const EMAIL_PATTERN =
  /^(?:[\w'+-]+\.)*[\w'+-]*[\w+-]@(?:[A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;

/**
 * The message key of an address zod's `email()` refuses, else `undefined`.
 * The rule is written out so that a visitor's sign-in page loads no zod.
 */
export function emailError(email = ""): string | undefined {
  if (EMAIL_PATTERN.test(email)) return undefined;
  return isBlankValue(email) ? REQUIRED_MESSAGE : INVALID_EMAIL_MESSAGE;
}

/**
 * Sends the messages a form's first check can show along with its page: a page
 * served to a visitor carries only the messages its server render read.
 */
export function useFirstCheckMessages(messages: readonly string[]): void {
  if (!import.meta.env.SSR) return;
  const { t } = useI18n();
  for (const message of messages)
    resolveApiMessage((key, params) => t(key, params), message);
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
  const translate = (message: string) =>
    resolveApiMessage((key, params) => t(key, params), message);
  useFirstCheckMessages([REQUIRED_MESSAGE, INVALID_EMAIL_MESSAGE]);
  return () =>
    Object.entries(rules()).flatMap(([name, message]) =>
      message ? { name, message: translate(message) } : [],
    );
}

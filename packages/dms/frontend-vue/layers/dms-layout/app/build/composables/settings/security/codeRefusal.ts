import { resolveFieldErrors } from "#dms-core/app/composables/useFieldErrors";

export const INVALID_CODE_KEY = "page.settings.two_factor.invalid_code";

const CODE_ERRORS = {
  "error.invalid_2fa_code": "code",
  "error.2fa_code_expired": "code",
} as const;

/** Whether the API refused the typed code itself (not the request). */
export function isCodeError(
  error: Parameters<typeof resolveFieldErrors>[0],
): boolean {
  return (
    resolveFieldErrors(error, { fields: ["code"], codes: CODE_ERRORS }).fields
      .length > 0
  );
}

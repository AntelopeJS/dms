import type { TwoFactorRequiredResponse } from "#dms-core/app/types/auth";
import { isObject } from "#dms-core/app/utils/type-check";

/** Whether a right password still needs the account's second factor. */
export function isTwoFactorRequired(
  response: unknown,
): response is TwoFactorRequiredResponse {
  return (
    !!response &&
    isObject(response) &&
    "requires_2fa" in response &&
    response.requires_2fa === true
  );
}

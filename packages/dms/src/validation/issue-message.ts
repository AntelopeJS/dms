import { ZodError } from "zod";

/**
 * An `assertValidation` error handler answering with the first issue's
 * message, for a schema whose messages are i18n keys and whose client acts on
 * one key, not on a field. Without it the whole `ZodError` is stringified into
 * an issue list, which the dashboard's `resolveFieldErrors` reads: it shows the
 * first issue of each field under that field. A route behind a form keeps the
 * issue list, because this handler drops the field.
 */
export function firstIssueMessage(cause: unknown): string {
  const [issue] = cause instanceof ZodError ? cause.issues : [];
  return issue ? issue.message : String(cause);
}

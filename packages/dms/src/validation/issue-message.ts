import { ZodError } from "zod";

/**
 * An `assertValidation` error handler answering with the first issue's
 * message, for a schema whose messages are i18n keys and whose client acts on
 * one key, not on a field. A route behind a form answers through
 * `validateFields` instead, because this handler drops the field.
 */
export function firstIssueMessage(cause: unknown): string {
  const [issue] = cause instanceof ZodError ? cause.issues : [];
  return issue ? issue.message : String(cause);
}

import { type HTTPBody, HTTPResult } from "@antelopejs/interface-api";
import * as z from "zod";

/** Every translation key a refused body answers with. */
export const VALIDATION_KEYS = {
  required: "$dms.field_errors.required",
  invalid: "$dms.field_errors.invalid",
  invalidEmail: "$dms.field_errors.invalid_email",
  tooShort: "$dms.field_errors.too_short",
  tooLong: "$dms.field_errors.too_long",
  tooSmall: "$dms.field_errors.too_small",
  tooLarge: "$dms.field_errors.too_large",
  notAnObject: "$dms.refusals.body.not_an_object",
  passwordRules: "$dms.field_errors.password_rules",
  codeIncomplete: "$dms.field_errors.code_incomplete",
  invalidFileName: "$dms.field_errors.invalid_file_name",
  unsafePath: "$dms.field_errors.unsafe_path",
  preferenceRequired: "$dms.refusals.notifications.preference_required",
} as const;

const HTTP_BAD_REQUEST = 400;

const COUNTED_ORIGINS: ReadonlySet<unknown> = new Set([
  "string",
  "array",
  "set",
]);

const OBJECT_TYPES: ReadonlySet<unknown> = new Set(["object", "record"]);

const issueKey: z.core.$ZodErrorMap = (issue) => {
  switch (issue.code) {
    case "invalid_type":
      if (OBJECT_TYPES.has(issue.expected) && !issue.path?.length) {
        return VALIDATION_KEYS.notAnObject;
      }
      return issue.input === undefined
        ? VALIDATION_KEYS.required
        : VALIDATION_KEYS.invalid;
    case "too_small":
      if (!COUNTED_ORIGINS.has(issue.origin)) return VALIDATION_KEYS.tooSmall;
      return Number(issue.minimum) <= 1
        ? VALIDATION_KEYS.required
        : VALIDATION_KEYS.tooShort;
    case "too_big":
      return COUNTED_ORIGINS.has(issue.origin)
        ? VALIDATION_KEYS.tooLong
        : VALIDATION_KEYS.tooLarge;
    case "invalid_format":
      return issue.format === "email"
        ? VALIDATION_KEYS.invalidEmail
        : VALIDATION_KEYS.invalid;
    default:
      return VALIDATION_KEYS.invalid;
  }
};

function fieldRefusal(cause: unknown): HTTPBody {
  if (!(cause instanceof z.ZodError)) throw cause;
  const [issue] = cause.issues;
  const field = z.string().safeParse(issue.path[0]);
  return field.success
    ? { field: field.data, message: issue.message }
    : issue.message;
}

/**
 * Parses a request body with `schema` and answers a refusal with its first
 * issue as a translation key: `{ field, message }` when the issue names a
 * field, the bare key string when it names none. A rule's own key is kept; an
 * issue without one answers the generic `VALIDATION_KEYS` entry of its code.
 */
export function validateFields<S extends z.ZodType>(
  body: unknown,
  schema: S,
): z.output<S> {
  try {
    return schema.parse(body, { error: issueKey });
  } catch (cause) {
    throw new HTTPResult(HTTP_BAD_REQUEST, fieldRefusal(cause));
  }
}

/** The async twin of `validateFields`, for a schema with asynchronous checks. */
export async function validateFieldsAsync<S extends z.ZodType>(
  body: z.input<S>,
  schema: S,
): Promise<z.output<S>> {
  try {
    return await schema.parseAsync(body, { error: issueKey });
  } catch (cause) {
    throw new HTTPResult(HTTP_BAD_REQUEST, fieldRefusal(cause));
  }
}

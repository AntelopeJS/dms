import { z } from "zod";

/**
 * A parse's message for a key its object does not take, naming the keys it
 * takes; zod's own message for any other issue. Pass it as a parse's
 * `error`: `schema.safeParse(input, { error: allowedKeysError })`.
 */
export const allowedKeysError: z.core.$ZodErrorMap = (issue) => {
  if (issue.code !== "unrecognized_keys") return undefined;
  if (!(issue.inst instanceof z.core.$ZodObject)) return undefined;
  const written = issue.keys.map((key) => `"${key}"`).join(", ");
  const allowed = Object.keys(issue.inst._zod.def.shape).join(", ");
  const noun = issue.keys.length === 1 ? "key" : "keys";
  return `Unrecognized ${noun}: ${written}; the keys are ${allowed}`;
};

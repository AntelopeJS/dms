import { z } from "zod";
import { pointerSegments } from "./json";
import type { MockupIssue } from "./model";

/** The most characters a warning's or an issue's title holds: the Problems menu draws it on one line. */
export const WARNING_TITLE_MAX = 48;

/** The most characters a warning's or an issue's hint holds. */
export const WARNING_HINT_MAX = 60;

/** The two lines the Problems menu shows for a problem. */
export type ProblemText = Pick<MockupIssue, "title" | "hint">;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * The two lines the Problems menu shows for a warning or an issue, clipped to
 * {@link WARNING_TITLE_MAX} and {@link WARNING_HINT_MAX} characters so a long
 * page id, key or module id cannot wrap the row.
 */
export function userText(title: string, hint: string): ProblemText {
  return {
    title: clip(title, WARNING_TITLE_MAX),
    hint: clip(hint, WARNING_HINT_MAX),
  };
}

/** What a custom zod issue carries in its `params` to head its Problems row. */
const textParamsSchema = z.object({ title: z.string(), hint: z.string() });

/** The key a JSON pointer ends at, quoted for a title; `the spec` for the whole file. */
function nameAt(pointer: string): string {
  const key = pointerSegments(pointer).at(-1) ?? "";
  return key === "" ? "the spec" : `"${key}"`;
}

/** The text of a value a block's schema refuses, which carries no code to tell why. */
export function invalidValueText(path: string): ProblemText {
  return userText(
    `Invalid value for ${nameAt(path)}`,
    "Write a value the block accepts",
  );
}

/** The codes a zod schema refuses an absent value with. */
const ABSENT_CODES: ReadonlySet<z.core.$ZodIssue["code"]> = new Set([
  "invalid_type",
  "invalid_value",
  "invalid_union",
  "custom",
]);

/**
 * The text of an issue of a zod parse at `path`: the `title` and `hint` a
 * custom issue carries in its `params`, else what its code says went wrong.
 * `absent` tells that the spec wrote no value at `path`: a required value
 * that is missing is said so, whatever its schema's code.
 */
export function zodIssueText(
  issue: z.core.$ZodIssue,
  path: string,
  absent: boolean,
): ProblemText {
  const own = textParamsSchema.safeParse(
    issue.code === "custom" ? issue.params : undefined,
  );
  if (own.success) return userText(own.data.title, own.data.hint);
  const name = nameAt(path);
  if (absent && ABSENT_CODES.has(issue.code)) {
    return userText(`${name} is missing`, "Add it: it is required");
  }
  switch (issue.code) {
    case "invalid_type":
      return userText(
        `Wrong kind of value for ${name}`,
        "Write the kind of value it takes",
      );
    case "too_small":
      return userText(
        `${name} is too small`,
        "Raise it, or add what is missing",
      );
    case "too_big":
      return userText(`${name} is too large`, "Lower it, or remove the excess");
    case "invalid_format":
      return userText(
        `${name} has the wrong format`,
        "Write it in the format it takes",
      );
    case "invalid_value":
      return userText(
        `${name} is not an allowed value`,
        "Pick one of the allowed values",
      );
    case "unrecognized_keys":
      return userText(
        `Unknown key "${issue.keys[0] ?? ""}"`,
        "Remove it, or fix its name",
      );
    case "invalid_union":
      return userText(
        `${name} matches no accepted form`,
        "Write one of the accepted forms",
      );
    default:
      return userText(
        `Invalid value for ${name}`,
        "Write a value the spec accepts",
      );
  }
}

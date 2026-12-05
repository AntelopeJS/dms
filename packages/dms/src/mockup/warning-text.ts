import type { MockupWarning } from "./model";

/** The most characters a warning's title holds: the Problems menu draws it on one line. */
export const WARNING_TITLE_MAX = 48;

/** The most characters a warning's hint holds. */
export const WARNING_HINT_MAX = 60;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * The two lines the Problems menu shows for a warning, clipped to
 * {@link WARNING_TITLE_MAX} and {@link WARNING_HINT_MAX} characters so a long
 * page id, key or module id cannot wrap the row.
 */
export function userText(
  title: string,
  hint: string,
): Pick<MockupWarning, "title" | "hint"> {
  return {
    title: clip(title, WARNING_TITLE_MAX),
    hint: clip(hint, WARNING_HINT_MAX),
  };
}

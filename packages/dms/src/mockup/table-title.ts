import { z } from "zod";
import { blockTypeOf } from "./block-catalog";
import { specNodes, TABLE_TYPE } from "./form-page-modes";
import { jsonPointer, type MockupIssue, type MockupSpec } from "./model";
import { userText } from "./warning-text";

/** The message of a mockup table that has no title. */
export const TABLE_CAPTION_MESSAGE =
  'a table needs a caption: set its options.caption to the title of the table, such as "Orders". Without one, on a page with two or more tables, the real TableView moves its status tabs into the header and draws the views strip under them.';

/** A caption that names nothing: absent or blank. Text of any other kind is refused by the options' own schema. */
const noCaption = z.union([z.undefined(), z.string().trim().max(0)]);

/**
 * The tables of `spec` that have no caption, each at its `options/caption`.
 * A table whose `options.caption` is absent or blank counts; a page linked to
 * a live page is left out, since its tables mirror that page's own.
 */
export function tableCaptionIssues(spec: MockupSpec): MockupIssue[] {
  const linked = new Set(
    spec.pages.filter((page) => page.livePage).map((page) => page.id),
  );
  return specNodes(spec).flatMap(({ node, page, path }) =>
    !linked.has(page) &&
    blockTypeOf(node) === TABLE_TYPE &&
    noCaption.safeParse(node.options?.caption).success
      ? [
          {
            path: jsonPointer([...path, "options", "caption"]),
            message: TABLE_CAPTION_MESSAGE,
            ...userText(
              "The table has no caption",
              "Set options.caption to its title",
            ),
          },
        ]
      : [],
  );
}

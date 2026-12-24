import { z } from "zod";
import { type BlockOptionsFor, ui } from "../../block-registry";
import type { GroupedOptions } from "../options";
import { groupOrderSchema } from "./group-order";

/**
 * The options of the `grouped` display, as the block catalog describes them.
 *
 * @internal
 */
export const groupedSchema = z.object({
  groupByField: ui(
    z.string().describe("Sortable field the rows are grouped on."),
    { label: "Group by", widget: "field", fieldAspect: "sortable" },
  ),
  by: ui(
    z
      .enum(["value", "day", "week"])
      .optional()
      .describe(
        "One group per value (the default), or per day or week of a date field.",
      ),
    { label: "Group by value, day or week" },
  ),
  order: ui(
    z
      .union([z.literal("items"), groupOrderSchema])
      .optional()
      .describe(
        'Order of the groups, with `by: "value"` only: "items" follows the items of a single select field, a list names the values in order.',
      ),
    { label: "Group order", widget: "json" },
  ),
  collapsible: ui(
    z
      .boolean()
      .optional()
      .describe("A click on a group's header folds its rows. Off by default."),
    { label: "Collapsible groups", widget: "switch" },
  ),
  count: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Shows how many rows each group holds. The field must be filterable. Off by default.",
      ),
    { label: "Count rows per group", widget: "switch" },
  ),
  pinned: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Gathers the rows `pinnedRows` names in a group of their own, before the others.",
      ),
    { label: "Pinned group", widget: "switch" },
  ),
  pinnedLabel: ui(
    z
      .string()
      .optional()
      .describe('Heading of the pinned group; "Pinned" when left out.'),
    { label: "Pinned group label" },
  ),
}) satisfies BlockOptionsFor<GroupedOptions>;

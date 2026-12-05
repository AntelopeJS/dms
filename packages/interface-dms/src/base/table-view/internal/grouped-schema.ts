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
  by: ui(z.enum(["value", "day", "week"]).optional(), {
    label: "Group by value, day or week",
  }),
  order: ui(
    z
      .union([z.literal("items"), groupOrderSchema])
      .optional()
      .describe(
        'Order of the groups, with `by: "value"` only: "items" follows the items of a single select field, a list names the values in order.',
      ),
    { label: "Group order", widget: "json" },
  ),
  collapsible: ui(z.boolean().optional(), {
    label: "Collapsible groups",
    widget: "switch",
  }),
  count: ui(z.boolean().optional(), {
    label: "Count rows per group",
    widget: "switch",
  }),
  pinned: ui(z.boolean().optional(), {
    label: "Pinned group",
    widget: "switch",
  }),
  pinnedLabel: ui(z.string().optional(), { label: "Pinned group label" }),
}) satisfies BlockOptionsFor<GroupedOptions>;

import { z } from "zod";
import { narrowString, opaqueOption, ui } from "../../block-registry";
import type { BlockOptionsFor } from "../../block-registry";
import { toneEnum } from "../../internal/display";
import type { ColorValue } from "../../types";
import { TONES } from "../../types/tone";
import type { TableViewTab } from "../options";

export const tabFilterSchema = z.object({
  accessorKey: ui(z.string(), {
    label: "Field",
    widget: "field",
    fieldAspect: "filterable",
  }),
  value: z.string().optional(),
  mode: z.string(),
});

export const tabSchema = z.object({
  id: z.string(),
  label: z.string(),
  filter: ui(
    tabFilterSchema
      .optional()
      .describe("Filter on one column. A tab with a link filters nothing."),
    { label: "Filter" },
  ),
  icon: ui(z.string().optional(), { widget: "icon" }),
  textColor: ui(narrowString<ColorValue>().optional(), { widget: "color" }),
  iconColor: ui(narrowString<ColorValue>().optional(), { widget: "color" }),
  to: ui(opaqueOption<TableViewTab["to"]>().optional(), {
    label: "Link to",
    widget: "url",
  }),
  permission: ui(
    z.string().optional().describe("An action of this table, by name."),
    { label: "Action", advanced: true },
  ),
  permissionId: ui(z.string().optional(), {
    label: "Permission",
    widget: "permission",
  }),
  countFrom: ui(opaqueOption<TableViewTab["countFrom"]>().optional(), {
    label: "Count from",
    hidden: true,
  }),
  navBadge: ui(
    z
      .union([z.boolean(), z.object({ tone: toneEnum(TONES).optional() })])
      .optional()
      .describe("`true`, or `{ tone }` to draw the badge in a tone."),
    { label: "Navigation badge", widget: "switch" },
  ),
}) satisfies BlockOptionsFor<TableViewTab>;

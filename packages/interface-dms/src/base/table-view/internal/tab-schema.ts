import { z } from "zod";
import { narrowString, opaqueOption, ui } from "../../block-registry";
import type { BlockOptionsFor } from "../../block-registry";
import { toneEnum } from "../../internal/display";
import type { ColorValue } from "../../types";
import { TONES } from "../../types/tone";
import type { TableViewTab } from "../options";

export const tabFilterSchema = z.object({
  accessorKey: ui(z.string().describe("Column the filter compares."), {
    label: "Field",
    widget: "field",
    fieldAspect: "filterable",
  }),
  value: z
    .string()
    .optional()
    .describe("Value compared; separate several values with commas."),
  mode: z
    .string()
    .describe("How the column is compared with the value, e.g. `is`."),
});

export const tabSchema = z.object({
  id: z
    .string()
    .describe(
      "Name of the tab in the page's web address. `all` replaces the tab that lists every row.",
    ),
  label: z.string(),
  filter: ui(
    tabFilterSchema
      .optional()
      .describe("Filter on one column. A tab with a link filters nothing."),
    { label: "Filter" },
  ),
  icon: ui(z.string().optional(), { widget: "icon" }),
  textColor: ui(
    narrowString<ColorValue>()
      .optional()
      .describe("Color of the label while another tab is open."),
    { widget: "color" },
  ),
  iconColor: ui(
    narrowString<ColorValue>()
      .optional()
      .describe("Color of the icon while another tab is open."),
    { widget: "color" },
  ),
  to: ui(
    opaqueOption<TableViewTab["to"]>()
      .optional()
      .describe("Page the tab opens instead of filtering the rows."),
    { label: "Link to", widget: "url" },
  ),
  permission: ui(
    z.string().optional().describe("An action of this table, by name."),
    { label: "Action", advanced: true },
  ),
  permissionId: ui(
    z
      .string()
      .optional()
      .describe("Permission a user needs to see the tab. It wins over Action."),
    { label: "Permission", widget: "permission" },
  ),
  countFrom: ui(
    opaqueOption<TableViewTab["countFrom"]>()
      .optional()
      .describe("Resource whose number of rows a tab with a link shows."),
    { label: "Count from", hidden: true },
  ),
  navBadge: ui(
    z
      .union([z.boolean(), z.object({ tone: toneEnum(TONES).optional() })])
      .optional()
      .describe("`true`, or `{ tone }` to draw the badge in a tone."),
    { label: "Navigation badge", widget: "switch" },
  ),
}) satisfies BlockOptionsFor<TableViewTab>;

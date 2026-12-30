import { z } from "zod";
import { type BlockOptionsFor, opaqueOption, ui } from "../../block-registry";
import {
  type KanbanOptions,
  MAX_TABLE_PAGE_SIZE,
  type TableViewCardOptions,
  type TableViewDisplayOption,
  type TableViewExpandableComponent,
  type TableViewExpandableOptions,
} from "../options";

const DEFAULT_KANBAN_COLUMN_MAX_HEIGHT = "60vh";

/**
 * The options of the `kanban` display, as the block catalog describes them.
 *
 * @internal
 */
export const kanbanSchema = z.object({
  groupByField: ui(
    z.string().describe("Field the cards are grouped into columns by."),
    { label: "Group by", widget: "field", fieldAspect: "filterable" },
  ),
  draggable: ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Dropping a card in another column changes the field of its row. On by default.",
      ),
    { label: "Drag between columns", widget: "switch" },
  ),
  columnMaxHeight: z
    .string()
    .default(DEFAULT_KANBAN_COLUMN_MAX_HEIGHT)
    .describe(
      "Height a column of cards reaches before it scrolls, e.g. 480px. Defaults to 60vh.",
    ),
}) satisfies BlockOptionsFor<KanbanOptions>;

/**
 * The options of the `card` display, as the block catalog describes them.
 *
 * @internal
 */
export const cardSchema = z.object({
  fields: ui(
    z
      .array(z.string())
      .optional()
      .describe(
        "Columns shown under the card's title. Left out, the first few columns of the table.",
      ),
    { label: "Card fields", widget: "field", fieldAspect: "listable" },
  ),
  component: ui(
    opaqueOption<TableViewCardOptions["component"]>()
      .optional()
      .describe("A module's component that draws the whole card."),
    { label: "Card component", hidden: true },
  ),
}) satisfies BlockOptionsFor<TableViewCardOptions>;

/**
 * One custom display a table offers, as the block catalog describes it.
 *
 * @internal
 */
export const displaySchema = z.object({
  id: z
    .string()
    .describe(
      "`table`, `cards`, `kanban` or `grouped`, or a module's display, written `<module>:<name>`.",
    ),
  options: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("Settings handed to a module's display as they are."),
  component: ui(
    opaqueOption<TableViewDisplayOption["component"]>()
      .optional()
      .describe("The component that draws a module's display."),
    { hidden: true },
  ),
  selfManagedData: z
    .boolean()
    .optional()
    .describe(
      "The display loads the rows itself, so the table loads none. On by default for the kanban board only.",
    ),
  capabilities: z
    .object({
      columnManagement: z
        .boolean()
        .optional()
        .describe("The menu that shows, hides and orders the columns."),
      filters: z.boolean().optional(),
      search: z.boolean().optional(),
      sorting: z.boolean().optional(),
      tabs: z.boolean().optional(),
      header: z
        .boolean()
        .optional()
        .describe(
          "The table's title, toolbar, tabs and filters. Turn it off for a display that draws its own.",
        ),
    })
    .optional()
    .describe(
      "The controls shown around the display. One left out keeps the default of the display.",
    ),
}) satisfies BlockOptionsFor<TableViewDisplayOption>;

const expandableFieldSchema = z.union([
  ui(z.string(), {
    widget: "field",
    fieldAspect: "listable",
  }),
  z.object({
    key: ui(z.string().describe("Column whose value is shown."), {
      widget: "field",
      fieldAspect: "listable",
    }),
    label: z.string().optional().describe("Defaults to the column's name."),
    fullWidth: ui(
      z
        .boolean()
        .optional()
        .describe(
          "Shows the whole value on a line of its own instead of cutting it.",
        ),
      { label: "Full width", widget: "switch" },
    ),
    hideEmpty: ui(
      z
        .boolean()
        .optional()
        .describe("Leaves the field out of a row that has no value for it."),
      { label: "Hide when empty", widget: "switch" },
    ),
  }),
]);

const expandableBehaviorOptions = {
  defaultExpanded: ui(
    z
      .enum(["none", "first", "all"])
      .default("none")
      .describe(
        "Rows open when the table lists a page: none (the default), the first one or all.",
      ),
    { label: "Open on arrival", widget: "segmented" },
  ),
  single: ui(
    z
      .boolean()
      .optional()
      .describe("Opening a row closes the one that was open."),
    { label: "One row at a time", widget: "switch" },
  ),
  lazyLoad: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Loads the whole row when it opens, to show fields the list does not load.",
      ),
    { label: "Load the row on open", widget: "switch" },
  ),
};

/**
 * The options of a table's expandable rows, as the block catalog describes them.
 *
 * @internal
 */
export const expandableSchema = z.union([
  z.object({
    fields: ui(
      z
        .array(expandableFieldSchema)
        .describe("Columns listed under the open row, each with its name."),
      { label: "Detail fields" },
    ),
    fieldsLabel: ui(
      z.string().optional().describe("Small heading above the fields."),
      { label: "Fields heading" },
    ),
    ...expandableBehaviorOptions,
  }),
  z.object({
    component: ui(
      opaqueOption<TableViewExpandableComponent["component"]>().describe(
        "A module's component that draws all that shows under the open row.",
      ),
      { label: "Detail component", hidden: true },
    ),
    ...expandableBehaviorOptions,
  }),
]) satisfies BlockOptionsFor<TableViewExpandableOptions>;

/**
 * An option naming one of the displays offered.
 *
 * @internal
 */
export const displayIdOption = (label: string, description: string) =>
  ui(z.string().optional().describe(description), {
    label,
    group: "advanced",
  });

/**
 * Rows shown per page, shared by `TableView` and `Matrix`.
 *
 * @internal
 */
export const pageSizeSchema = ui(
  z
    .number()
    .int()
    .min(1)
    .max(MAX_TABLE_PAGE_SIZE)
    .optional()
    .describe(
      "Rows shown per page until the user picks another number, from 1 to 50. Defaults to 10.",
    ),
  {
    label: "Rows per page",
    group: "appearance",
    widget: "number",
    min: 1,
    max: MAX_TABLE_PAGE_SIZE,
  },
);

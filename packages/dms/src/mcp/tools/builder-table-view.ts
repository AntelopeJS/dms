import { groupOrderSchema } from "@antelopejs/interface-dms/base/table-view/internal/group-order";
import { ConfigureTableView } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { defineTool } from "../tool";
import {
  containsExprSentinel,
  exprRefusal,
  withEscalationNote,
  opResult,
} from "./builder-shared";

const COLUMN = z
  .string()
  .describe("A column name as builder_resource_structure lists it.");

const DISPLAY = z.enum(["table", "kanban", "cards", "grouped"]);

const KANBAN = z.object({
  groupBy: COLUMN.describe(
    "A single-choice column: a select that is not multiple, a boolean or a status.",
  ),
  draggable: z.boolean().optional(),
});

const GROUPED = z.object({
  groupBy: COLUMN.describe(
    "A sortable column; `day` and `week` need a date column.",
  ),
  by: z.enum(["value", "day", "week"]).optional(),
  order: z
    .union([z.literal("items"), groupOrderSchema])
    .nullable()
    .optional()
    .describe(
      'The order of the groups, with `by: "value"` only: `"items"` follows the items of a single select column, a list names 1 to 50 values once each (rows holding another value or none follow); `null` removes it, left out keeps the page\'s while the grouped column stays.',
    ),
  collapsible: z.boolean().optional(),
  count: z.boolean().optional().describe("Needs a filterable groupBy column."),
});

const CARDS = z.object({
  fields: z
    .array(COLUMN)
    .optional()
    .describe(
      "Listable columns shown under the card's title; the first few by default.",
    ),
});

const VIEW_FILTER = z.object({
  column: COLUMN.describe("A filterable column."),
  mode: z
    .enum([
      "is",
      "is_not",
      "include",
      "exclude",
      "contains",
      "not_contains",
      "greater_than",
      "less_than",
      "greater_than_or_equal_to",
      "less_than_or_equal_to",
      "is_empty",
      "is_not_empty",
    ])
    .optional()
    .describe("`is` by default."),
  value: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .describe(
      "A list is joined with commas. Tokens: `{{user.id}}`, `{{now}}`, `{{now-7d}}`, `{{now+14d}}`.",
    ),
});

const VIEW = z.object({
  id: z.string().describe("Lower-case words joined by dashes: `late-orders`."),
  label: z.string(),
  icon: z.string().optional(),
  count: z.boolean().optional().describe("Shows how many rows the view lists."),
  filters: z.array(VIEW_FILTER).optional(),
  search: z.string().optional(),
  sort: z
    .array(
      z.object({
        column: COLUMN.describe("A sortable column."),
        desc: z.boolean().optional(),
      }),
    )
    .optional(),
  columns: z
    .object({
      visible: z.array(COLUMN).optional(),
      hidden: z.array(COLUMN).optional(),
      order: z.array(COLUMN).optional(),
    })
    .optional(),
  display: DISPLAY.optional().describe("One of the displays the table offers."),
  density: z.enum(["default", "compact"]).optional(),
});

const VIEWS = z.object({
  items: z.array(VIEW),
  layout: z.enum(["tabs", "strip", "menu"]).optional(),
  defaultView: z
    .string()
    .optional()
    .describe("The id of the view opened on arrival."),
  userViews: z.boolean().optional(),
});

const FOOTER_SUMMARY = z.object({
  label: z.string().describe("Shown before the figure: `Revenue`."),
  op: z.enum(["sum", "count"]),
  field: COLUMN.optional().describe(
    "The number or price column a `sum` adds up. A price column adds its amounts in the unit it stores, minor (whole cents) unless it states major; a new money column stores minor units.",
  ),
  where: z
    .object({
      column: COLUMN,
      op: z.enum(["equals", "notEquals", "in", "notIn"]),
      value: z.union([
        z.string(),
        z.number(),
        z.boolean(),
        z.array(z.union([z.string(), z.number(), z.boolean()])),
      ]),
    })
    .optional()
    .describe(
      "Only the rows where the column compares to the value are summed or counted.",
    ),
});

export const TABLE_VIEW_SETTINGS = {
  kanban: KANBAN.nullable()
    .optional()
    .describe("A board, one column per value; `null` removes it."),
  grouped: GROUPED.nullable()
    .optional()
    .describe("Rows under group headers; `null` removes it."),
  cards: CARDS.nullable()
    .optional()
    .describe("A card per row; `null` stops offering it."),
  defaultDisplay: DISPLAY.nullable()
    .optional()
    .describe(
      "The display shown first, one the table offers; `null` goes back to the first offered.",
    ),
  views: VIEWS.nullable()
    .optional()
    .describe("Named views of the table; `null` removes them."),
  footer: z
    .object({ summary: z.array(FOOTER_SUMMARY).optional() })
    .nullable()
    .optional()
    .describe(
      "Footer figures; an empty `summary` removes them, `null` removes the footer.",
    ),
};

const DESCRIPTION =
  "Sets displays, named views and footer figures on a table page's TableView, checking every choice against the columns of the table first: a kanban needs a single-choice column, a sum a number or price column (a price adds up in the unit it stores, minor, whole cents, unless it states major), a view's filters filterable columns and its sort sortable ones, the default display one the table offers. A key left out stays as the page has it; `null` removes it. A footer figure also mounts the controller's summary route. Nothing is written when a choice is refused. When only the page's own rewrite is refused, as when it would not typecheck, what the choices needed of the controller stays: its columns marked filterable or sortable, and its summary route. Read the column names and types with builder_resource_structure first. For the page's title, icon, description and order use builder_configure_page.";

export const builderTableViewTool = defineTool({
  name: "builder_configure_table_view",
  title: "Configure table view",
  description: withEscalationNote(DESCRIPTION),
  effect: "builder",
  input: z.object({
    pageRef: z.string(),
    block: z
      .string()
      .optional()
      .describe(
        "The TableView block's name; only needed when the page holds several.",
      ),
    ...TABLE_VIEW_SETTINGS,
  }),
  async run({ pageRef, block, ...settings }) {
    if (containsExprSentinel.parse(settings)) return exprRefusal();
    const set = Object.fromEntries(
      Object.entries(settings).filter(([, value]) => value !== undefined),
    );
    return opResult(
      await ConfigureTableView(
        pageRef,
        set,
        block === undefined ? undefined : { block },
      ),
    );
  },
});

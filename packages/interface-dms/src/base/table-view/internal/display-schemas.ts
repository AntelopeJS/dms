import { z } from "zod";
import { type BlockOptionsFor, opaqueOption, ui } from "../../block-registry";
import type {
  KanbanOptions,
  TableViewCardOptions,
  TableViewDisplayOption,
  TableViewExpandableComponent,
  TableViewExpandableOptions,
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
  draggable: ui(z.boolean().default(true), {
    label: "Drag between columns",
    widget: "switch",
  }),
  columnMaxHeight: z.string().default(DEFAULT_KANBAN_COLUMN_MAX_HEIGHT),
}) satisfies BlockOptionsFor<KanbanOptions>;

/**
 * The options of the `card` display, as the block catalog describes them.
 *
 * @internal
 */
export const cardSchema = z.object({
  fields: ui(z.array(z.string()).optional(), {
    label: "Card fields",
    widget: "field",
    fieldAspect: "listable",
  }),
  component: ui(opaqueOption<TableViewCardOptions["component"]>().optional(), {
    label: "Card component",
    hidden: true,
  }),
}) satisfies BlockOptionsFor<TableViewCardOptions>;

/**
 * One custom display a table offers, as the block catalog describes it.
 *
 * @internal
 */
export const displaySchema = z.object({
  id: z.string(),
  options: z.record(z.string(), z.unknown()).optional(),
  component: ui(
    opaqueOption<TableViewDisplayOption["component"]>().optional(),
    { hidden: true },
  ),
  selfManagedData: z.boolean().optional(),
  capabilities: z
    .object({
      columnManagement: z.boolean().optional(),
      filters: z.boolean().optional(),
      search: z.boolean().optional(),
      sorting: z.boolean().optional(),
      tabs: z.boolean().optional(),
      header: z.boolean().optional(),
    })
    .optional(),
}) satisfies BlockOptionsFor<TableViewDisplayOption>;

const expandableFieldSchema = z.union([
  ui(z.string(), {
    widget: "field",
    fieldAspect: "listable",
  }),
  z.object({
    key: ui(z.string(), { widget: "field", fieldAspect: "listable" }),
    label: z.string().optional(),
    fullWidth: ui(z.boolean().optional(), {
      label: "Full width",
      widget: "switch",
    }),
    hideEmpty: ui(z.boolean().optional(), {
      label: "Hide when empty",
      widget: "switch",
    }),
  }),
]);

const expandableBehaviorOptions = {
  defaultExpanded: ui(z.enum(["none", "first", "all"]).default("none"), {
    label: "Open on arrival",
    widget: "segmented",
  }),
  single: ui(z.boolean().optional(), {
    label: "One row at a time",
    widget: "switch",
  }),
  lazyLoad: ui(z.boolean().optional(), {
    label: "Load the row on open",
    widget: "switch",
  }),
};

/**
 * The options of a table's expandable rows, as the block catalog describes them.
 *
 * @internal
 */
export const expandableSchema = z.union([
  z.object({
    fields: ui(z.array(expandableFieldSchema), { label: "Detail fields" }),
    fieldsLabel: ui(z.string().optional(), { label: "Fields heading" }),
    ...expandableBehaviorOptions,
  }),
  z.object({
    component: ui(opaqueOption<TableViewExpandableComponent["component"]>(), {
      label: "Detail component",
      hidden: true,
    }),
    ...expandableBehaviorOptions,
  }),
]) satisfies BlockOptionsFor<TableViewExpandableOptions>;

/**
 * An option naming one of the displays offered.
 *
 * @internal
 */
export const displayIdOption = (label: string, description?: string) =>
  ui(
    description
      ? z.string().optional().describe(description)
      : z.string().optional(),
    { label, group: "advanced" },
  );

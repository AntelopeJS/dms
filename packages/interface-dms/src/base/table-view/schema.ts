import { z } from "zod";
import { TableViewAuditSchema } from "./internal/audit-schema";
import {
  type BlockOptionsFor,
  narrowString,
  opaqueOption,
  RegisterBlockType,
  ui,
} from "../block-registry";
import type { CustomButton } from "../types/custom-button";
import type { TableViewGuards } from "../types/guards";
import type { RowActionRule } from "../types/row-action";
import type { ModalSize } from "../types/size";
import {
  DEFAULT_ROW_ID_FIELD,
  type FormContainer,
  MAX_TABLE_PAGE_SIZE,
  type QueryParamFilter,
  type RouteParamFilter,
  type TableViewQuickFilter,
  type TableViewOptions,
} from "./options";
import {
  cardSchema,
  displayIdOption,
  displaySchema,
  expandableSchema,
  kanbanSchema,
} from "./internal/display-schemas";
import { groupedSchema } from "./internal/grouped-schema";
import { inlineEditSchema } from "./internal/inline-edit-schema";
import { TABLE_VIEW_COMPONENT_NAME } from "./internal/options";
import { rowActionsSchema } from "./internal/row-actions-schema";
import { TABLE_VIEW_SAMPLE } from "./internal/sample";
import { tabFilterSchema, tabSchema } from "./internal/tab-schema";

const quickFilterSchema = z.object({
  field: ui(z.string().describe("Column whose values the button lists."), {
    label: "Field",
    widget: "field",
    fieldAspect: "filterable",
  }),
  label: z.string().optional().describe("Defaults to the column's name."),
  icon: ui(z.string().optional().describe("Defaults to a funnel."), {
    widget: "icon",
  }),
  allLabel: z
    .string()
    .optional()
    .describe('Text of the entry that clears the filter; "All" when left out.'),
  mode: z
    .enum(["is", "is_not", "include", "exclude", "array_contains_string"])
    .optional()
    .describe(
      "How the column is compared with the picked value. Left out, it follows the column's type.",
    ),
}) satisfies BlockOptionsFor<TableViewQuickFilter>;

const formContainerPageConfigSchema = z.object({
  urlSlug: z
    .string()
    .optional()
    .describe(
      "Path of the form after the page's own. For edit and details it must contain `:id`.",
    ),
  displayName: z.string().optional(),
  description: z.string().optional(),
  customPage: z
    .boolean()
    .optional()
    .describe("A module declares this page itself, so the DMS adds none."),
});

const formContainerPageTextsSchema = z.object({
  displayName: z.string().optional(),
  description: z.string().optional(),
});

const formContainerPagesSchema = <Page extends z.ZodTypeAny>(page: Page) =>
  z
    .object({
      new: page.optional(),
      edit: page.optional(),
      details: page.optional(),
    })
    .optional()
    .describe("Titles of the add, edit and details forms.");

const formContainerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("drawer"),
    direction: ui(
      z
        .enum(["bottom", "right"])
        .optional()
        .describe(
          "The edge the drawer slides in from: bottom (the default) or right, a side sheet.",
        ),
      {
        label: "Direction",
        widget: "segmented",
        valueLabels: { bottom: "Bottom", right: "Right" },
      },
    ),
    pages: formContainerPagesSchema(formContainerPageTextsSchema),
  }),
  z.object({
    type: z.literal("modal"),
    size: narrowString<ModalSize>().optional(),
    pages: formContainerPagesSchema(formContainerPageTextsSchema),
  }),
  z.object({
    type: z.literal("page"),
    pages: formContainerPagesSchema(formContainerPageConfigSchema),
  }),
]) satisfies BlockOptionsFor<FormContainer>;

const paramFilterSchema = z.object({
  field: ui(z.string().describe("Column compared with the parameter."), {
    widget: "field",
    fieldAspect: "filterable",
  }),
  mode: z
    .string()
    .optional()
    .describe("How the column is compared; `is` when left out."),
}) satisfies BlockOptionsFor<RouteParamFilter>;

const queryParamFilterSchema = paramFilterSchema.extend({
  visible: z
    .boolean()
    .optional()
    .describe("Shows the filter as a chip the user can remove."),
  label: z.string().optional().describe("Name shown on that chip."),
}) satisfies BlockOptionsFor<QueryParamFilter>;

/** The options `TableView` accepts, after its controller argument. */
export const TableViewSchema = z.object({
  caption: ui(
    z
      .string()
      .optional()
      .describe(
        "Heading above the table. Unset, the page's only table takes the page's title; \"\" keeps it without a heading.",
      ),
    {
      label: "Table title",
      order: 1,
      group: "content",
    },
  ),
  density: ui(
    z
      .enum(["default", "compact"])
      .optional()
      .describe(
        "Row height the table opens with; compact rows are shorter. The user can change it from the table's menu.",
      ),
    { label: "Density", group: "appearance", widget: "segmented" },
  ),
  maxHeight: ui(
    z
      .string()
      .optional()
      .describe(
        "Height of the rows' own scroll area, under a sticky header, e.g. 60vh.",
      ),
    { label: "Max height", group: "appearance", advanced: true },
  ),
  rowClick: ui(
    z
      .enum(["single", "double", "none"])
      .optional()
      .describe("Whether a row opens with one click, two, or not at all."),
    { label: "Row click", group: "features", widget: "segmented" },
  ),
  inlineEdit: inlineEditSchema,
  expandable: ui(
    expandableSchema
      .optional()
      .describe("A caret column opens a detail band under each row."),
    { label: "Expandable rows", group: "features", advanced: true },
  ),
  layout: ui(
    z
      .enum(["full", "compact"])
      .optional()
      .describe(
        "Full for a page of its own, compact for a short list in a settings page.",
      ),
    { label: "Layout", group: "appearance", widget: "segmented" },
  ),
  searchPlaceholder: ui(
    z.string().optional().describe("Text shown in the empty search field."),
    { label: "Search placeholder", group: "content" },
  ),
  searchShortcut: ui(
    z
      .string()
      .optional()
      .describe(
        'Key opening the search, as defineShortcuts names it ("/", "shift_f").',
      ),
    { label: "Search shortcut", group: "features", advanced: true },
  ),
  quickFilters: ui(
    z
      .array(quickFilterSchema)
      .optional()
      .describe(
        "Buttons in the toolbar that filter the rows on one column, by a value picked in a list.",
      ),
    { label: "Quick filters", group: "features" },
  ),
  pageSize: ui(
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
  ),
  footer: ui(
    z
      .object({
        countLabel: z
          .string()
          .optional()
          .describe('Row count, with {count}. Defaults to "{count} items".'),
        hint: z
          .string()
          .optional()
          .describe("Short text at the right of the row count."),
      })
      .optional()
      .describe("Texts of the band under the rows."),
    { label: "Footer texts", group: "content" },
  ),
  rowIdKey: ui(
    z
      .string()
      .default(DEFAULT_ROW_ID_FIELD)
      .describe(
        "The column whose value identifies a row when it is opened, edited or deleted. Defaults to `_id`.",
      ),
    {
      label: "Row id field",
      group: "advanced",
      widget: "field",
      fieldAspect: "listable",
    },
  ),
  labelKey: ui(
    z
      .string()
      .optional()
      .describe("The column that names a row in the titles of its windows."),
    {
      label: "Label field",
      order: 2,
      group: "content",
      widget: "field",
      fieldAspect: "listable",
    },
  ),
  rowActions: ui(
    rowActionsSchema
      .optional()
      .describe(
        "What users can do with the rows. An action shows only to a user who holds its permission.",
      ),
    { label: "Features", group: "features", flatten: true },
  ),
  customButtons: ui(
    opaqueOption<CustomButton[]>()
      .optional()
      .describe("Buttons a module adds to the toolbar or the page's header."),
    { label: "Toolbar buttons", hidden: true },
  ),
  formContainer: ui(
    formContainerSchema
      .optional()
      .describe(
        "Where the add, edit and details forms open: a modal when left out, a drawer, or a page of their own.",
      ),
    {
      label: "Form container",
      group: "advanced",
    },
  ),
  archiveMode: ui(
    z
      .boolean()
      .optional()
      .describe(
        "The row is archived instead of erased, and stays readable in archive mode.",
      ),
    { label: "Ghost delete", order: 4, group: "features", widget: "switch" },
  ),
  archivedCountLabel: ui(
    z
      .string()
      .optional()
      .describe(
        'Count shown after the heading while the archive is listed, with {count}. Unset, it reads "{count} archived" ("Invoices 13 archived"); a text such as "{count} archived invoices" names the rows.',
      ),
    { label: "Archived count", group: "content" },
  ),
  defaultFilters: ui(
    z
      .array(tabFilterSchema)
      .optional()
      .describe(
        "Filters set when the table opens. The user can change their value but not remove them.",
      ),
    { label: "Default filters", group: "advanced", widget: "json" },
  ),
  defaultSort: ui(
    z
      .object({
        field: ui(z.string(), { widget: "field", fieldAspect: "sortable" }),
        desc: z
          .boolean()
          .optional()
          .describe("Largest or newest first; the reverse when left out."),
      })
      .optional()
      .describe("How the rows are sorted until the user picks another sort."),
    { label: "Default sort", group: "data" },
  ),
  pinnedRows: ui(
    opaqueOption<RowActionRule>()
      .optional()
      .describe("Rows listed first whatever the sort: a rule on their fields."),
    { label: "Pinned rows", group: "data", widget: "json", advanced: true },
  ),
  queryParamFilters: ui(
    z
      .record(z.string(), queryParamFilterSchema)
      .optional()
      .describe(
        "Filters read from the page's web address, by parameter name: `customer` for `?customer=42`. The user does not see them unless `visible` is set.",
      ),
    { label: "Query parameter filters", group: "advanced", widget: "json" },
  ),
  routeParamFilters: ui(
    z
      .record(z.string(), paramFilterSchema)
      .optional()
      .describe(
        "Filters read from the page's path, by parameter name: `id` for `/customers/:id`. The user does not see them.",
      ),
    { label: "Route parameter filters", group: "advanced", widget: "json" },
  ),
  strictRuleValidation: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Refuses a whole bulk action when the action's rule refuses one of the rows. Off, the action runs on the other rows.",
      ),
    { label: "Strict rule validation", group: "advanced", widget: "switch" },
  ),
  tabs: ui(
    z
      .array(tabSchema)
      .optional()
      .describe(
        'Tabs above the table: each filters the rows on one column or opens another page. An "All" tab is added.',
      ),
    { label: "Tabs", group: "advanced" },
  ),
  realtime: ui(
    z
      .boolean()
      .default(true)
      .describe(
        "Shows the changes other users make to the rows as they happen, and who has a row open. On by default.",
      ),
    { label: "Realtime updates", group: "advanced", widget: "switch" },
  ),
  realtimeTopic: ui(
    z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe("Topics whose events make the table read its rows again."),
    { label: "Realtime topics", group: "data", advanced: true },
  ),
  liveHold: ui(
    z
      .object({
        whileOnScreen: z.boolean(),
        whileRowOpen: z.boolean().optional(),
        whileScrolled: z.boolean().optional(),
        whileSearching: z.boolean().optional(),
        whileSorted: z.boolean().optional(),
        missedLabel: z.string().optional(),
      })
      .optional()
      .describe(
        "On a live page, keeps the rows while paused and shows what is new over them; `whileOnScreen` says whether it also holds them while on screen in Direct (`true`) or lets them follow the feed (`false`), `{ whileRowOpen, whileScrolled, whileSearching, whileSorted }` also names why it holds in Direct, `missedLabel` words the new rows.",
      ),
    {
      label: "Hold rows on a live page",
      group: "data",
      widget: "json",
      advanced: true,
    },
  ),
  kanban: ui(
    kanbanSchema
      .optional()
      .describe(
        "Offers a board that draws each row as a card, in one column per value of a field.",
      ),
    { label: "Kanban", group: "advanced" },
  ),
  grouped: ui(
    groupedSchema
      .optional()
      .describe(
        "Offers the table with its rows gathered under headers, one per value, day or week of a column.",
      ),
    { label: "Grouped rows", group: "advanced" },
  ),
  card: ui(
    cardSchema
      .optional()
      .describe(
        "What a card of the board and of the cards display shows; the row's label and first columns when left out.",
      ),
    { label: "Cards", group: "advanced" },
  ),
  displays: ui(
    z
      .array(displaySchema)
      .optional()
      .describe(
        "The displays the user can switch between. The table opens in the first one, unless a default display is set. Left out, the table, plus the board and the grouped rows when they are set.",
      ),
    { label: "Displays", group: "advanced" },
  ),
  defaultDisplay: displayIdOption(
    "Default display",
    "Display the table opens in until the user picks another. Defaults to the first one offered.",
  ),
  mobileDisplay: displayIdOption(
    "Display on phones",
    'Display a phone opens on. Defaults to cards when the table offers it; "table" keeps phones on the grid.',
  ),
  guards: ui(
    opaqueOption<TableViewGuards>()
      .optional()
      .describe(
        "Server checks that run before a row is read or changed, and can refuse it.",
      ),
    { label: "Guards", hidden: true },
  ),
  bypassTenantAccessGate: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Keeps the rows readable for a suspended workspace, such as its invoices. Changes and exports stay blocked.",
      ),
    { label: "Bypass tenant access gate", group: "advanced", widget: "switch" },
  ),
  audit: ui(TableViewAuditSchema, { label: "Audit trail", group: "advanced" }),
}) satisfies BlockOptionsFor<TableViewOptions>;

RegisterBlockType({
  type: "TableView",
  componentName: TABLE_VIEW_COMPONENT_NAME,
  schema: TableViewSchema,
  controllerArg: true,
  meta: {
    name: "Table",
    icon: "i-ph-table",
    description: "Paginated table over a resource, with its forms and actions.",
    group: "data",
    level: "organism",
    madeOf: ["card", "input", "button", "tabs", "table", "status", "badge"],
  },
  sample: TABLE_VIEW_SAMPLE,
});

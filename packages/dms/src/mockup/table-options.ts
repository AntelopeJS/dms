import type { BlockOptionSchema } from "@antelopejs/interface-dms/base/block-types";
import { describeOptions } from "@antelopejs/interface-dms/base/block-registry/internal/describe";
import { getDataTypeId } from "@antelopejs/interface-dms/base/data-types";
import {
  type GroupedOptions,
  type TableViewOptions,
  TableViewSchema,
  type TableViewSourceColumn,
  type TableViewSourceOptions,
  type TableViewTab,
  type TableViewViewsOptions,
} from "@antelopejs/interface-dms/base/table-view";
import { serializeTableViewDisplays } from "@antelopejs/interface-dms/base/table-view/internal/factory-helpers";
import { groupOrderSchema } from "@antelopejs/interface-dms/base/table-view/internal/group-order";
import {
  offeredDisplayIds,
  validateDefaultDisplay,
} from "@antelopejs/interface-dms/base/table-view/internal/validation";
import { serializeTableViewViews } from "@antelopejs/interface-dms/base/table-view/internal/views";
import { TONES } from "@antelopejs/interface-dms/base/types/tone";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import type { TabsChoice } from "@antelopejs/interface-dms-builder";
import { badgeTabs } from "@antelopejs/interface-dms/base/internal/column-badges";
import { z } from "zod";
import type { MockupIssue } from "./model";
import { badgeOf, type SpecColumn } from "./table-columns";
import { userText } from "./warning-text";

const tabSchema = TableViewSchema.shape.tabs.unwrap().element;

const TAB_KEYS: readonly string[] = Object.keys(tabSchema.shape);

const TAB_COLORS =
  "textColor colours its label and iconColor its icon, each a tone such as success";

/** What a tab key that is not a tab's says instead: the key a writer meant. */
const TAB_KEY_HINTS: ReadonlyMap<string, string> = new Map([
  ["color", TAB_COLORS],
  ["colour", TAB_COLORS],
  ["tone", TAB_COLORS],
]);

/**
 * The tabs, as `TableView` takes them, a key no tab has refused at that key
 * rather than dropped: a `color` names `textColor` and `iconColor`.
 */
export const strictTabsSchema = z.array(
  tabSchema.passthrough().superRefine((tab, context) => {
    for (const key of Object.keys(tab)) {
      if (TAB_KEYS.includes(key)) continue;
      const hint =
        TAB_KEY_HINTS.get(key) ?? `its keys are ${TAB_KEYS.join(", ")}`;
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `a tab has no "${key}": ${hint}`,
        params: userText(`A tab has no "${key}"`, "Use one of the tab's keys"),
      });
    }
  }),
);

/** The kanban board, as `TableView` takes it. */
const kanbanSchema = TableViewSchema.shape.kanban.unwrap().strict();

/** The grouped display, as `TableView` takes it. */
const groupedSchema = z
  .object({
    groupByField: z.string(),
    by: z.enum(["value", "day", "week"]).optional(),
    order: z.union([z.literal("items"), groupOrderSchema]).optional(),
    collapsible: z.boolean().optional(),
    count: z.boolean().optional(),
    pinned: z.boolean().optional(),
    pinnedLabel: z.string().optional(),
  })
  .strict() satisfies z.ZodType<GroupedOptions>;

const viewSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    icon: z.string().optional(),
    tone: z.enum(TONES).optional(),
    dot: z.enum(TONES).optional(),
    count: z.boolean().optional(),
    filters: z
      .array(
        z
          .object({
            accessorKey: z.string(),
            value: z.string().optional(),
            mode: z.string(),
          })
          .strict(),
      )
      .optional(),
    search: z.string().optional(),
    sort: z
      .array(
        z.object({ field: z.string(), desc: z.boolean().optional() }).strict(),
      )
      .optional(),
    columns: z
      .object({
        visible: z.array(z.string()).optional(),
        hidden: z.array(z.string()).optional(),
        order: z.array(z.string()).optional(),
      })
      .strict()
      .optional(),
    display: z.string().optional(),
    density: z.enum(["default", "compact"]).optional(),
  })
  .strict();

/** The saved views, as `TableView` takes them; a view's permission is code, so a mockup holds none. */
const viewsSchema = z
  .object({
    items: z.array(viewSchema),
    layout: z.enum(["tabs", "strip", "menu"]).optional(),
    defaultView: z.string().optional(),
    userViews: z.boolean().optional(),
  })
  .strict() satisfies z.ZodType<TableViewViewsOptions>;

/** Tabs read from a badge column, as the builder writes them for a mapped relation. */
const tabsFromSchema = z
  .object({ column: z.string() })
  .strict() satisfies z.ZodType<TabsChoice>;

/** What a mockup table takes beyond `TableView.fromSource`, which the real `TableView` has. */
export const tableOptionsSchema = z.object({
  kanban: kanbanSchema
    .optional()
    .describe(
      "The kanban board: a column of cards per value of groupByField, a select (a badge), boolean or status column. A card never moves in a mockup.",
    ),
  grouped: groupedSchema
    .optional()
    .describe(
      'The grid with a header row per group of groupByField, a sortable column; by day or week needs a date column. order: "items" lists the groups in the order of the badge\'s items, or a list of values gives that order. pinned: true leads it with the rows pinnedRows accepts, under pinnedLabel.',
    ),
  views: viewsSchema
    .optional()
    .describe(
      "The saved views: filters on filterable columns, sorts on sortable ones, a display the table offers.",
    ),
  tabsFrom: tabsFromSchema
    .optional()
    .describe(
      'Tabs read from a filterable badge column, as the builder writes them: "All", then one per badge item in its tone. Leave tabs out.',
    ),
});

/** {@link tableOptionsSchema}, described for the JSON Schema. */
export function describeTableOptions(): Record<string, BlockOptionSchema> {
  return describeOptions(tableOptionsSchema);
}

/** A mockup table's options that reach beyond its columns. */
export type TableOptions = z.infer<typeof tableOptionsSchema> &
  Pick<
    TableViewSourceOptions,
    | "displays"
    | "card"
    | "expandable"
    | "labelKey"
    | "quickFilters"
    | "tabs"
    | "defaultDisplay"
    | "mobileDisplay"
    | "pinnedRows"
  >;

/** What a mockup table adds to the options `TableView.fromSource` serialized. */
type SerializedOptions = Pick<
  TableViewOptions,
  "defaultDisplay" | "mobileDisplay"
> & {
  displays: ReturnType<typeof serializeTableViewDisplays>;
  views?: ReturnType<typeof serializeTableViewViews>;
};

/** A table's columns, as written and as built. */
export interface TableColumns {
  written: Record<string, SpecColumn>;
  built: Record<string, TableViewSourceColumn>;
}

const KANBAN_TYPES: ReadonlySet<string> = new Set([
  "select",
  "boolean",
  "status",
]);

/** Whether a column of `type` holds several values, as a select with `multiple` does. */
function holdsSeveral(type: { options?: { multiple?: boolean } }): boolean {
  return type.options?.multiple === true;
}

/** Collects what a table's options get wrong about its columns. */
class ColumnCheck {
  readonly issues: MockupIssue[] = [];

  constructor(
    private readonly columns: TableColumns,
    private readonly pointer: string,
  ) {}

  refuse(
    at: string,
    message: string,
    text: Pick<MockupIssue, "title" | "hint">,
  ): void {
    this.issues.push({ path: `${this.pointer}${at}`, message, ...text });
  }

  /** The column `name` as written; an unknown one is refused, naming the columns. */
  column(at: string, name: string): SpecColumn | undefined {
    const { written } = this.columns;
    if (Object.hasOwn(written, name)) return written[name];
    this.refuse(
      at,
      `the table has no column "${name}"; its columns are ${Object.keys(written).join(", ")}`,
      userText(
        `The table has no column "${name}"`,
        "Use a column of the table",
      ),
    );
    return undefined;
  }

  typeOf(name: string): string | undefined {
    const { built } = this.columns;
    return Object.hasOwn(built, name)
      ? getDataTypeId(built[name].type)
      : undefined;
  }

  /** Whether the column `name` holds several values, refused at `at` for `use`, which takes one. */
  refusesSeveral(at: string, name: string, use: string): boolean {
    const { built } = this.columns;
    if (!Object.hasOwn(built, name) || !holdsSeveral(built[name].type)) {
      return false;
    }
    this.refuse(
      at,
      `${use} takes a column of one value, and "${name}" holds several: leave typeOptions.multiple out, or name another column`,
      userText(`"${name}" holds several values`, "Use a column of one value"),
    );
    return true;
  }

  kanban(groupByField: string): void {
    if (!this.column("/kanban/groupByField", groupByField)) return;
    const type = this.typeOf(groupByField);
    if (this.refusesSeveral("/kanban/groupByField", groupByField, "a kanban")) {
      return;
    }
    if (type === undefined || !KANBAN_TYPES.has(type)) {
      this.refuse(
        "/kanban/groupByField",
        `a kanban groups its cards on a select, a boolean or a status column, and "${groupByField}" is ${type ?? "unknown"}: give it a badge display`,
        userText(
          `Kanban cannot group on "${groupByField}"`,
          "Group on a badge column",
        ),
      );
    }
  }

  grouped({ groupByField, by, order }: GroupedOptions): void {
    const column = this.column("/grouped/groupByField", groupByField);
    if (!column) return;
    if (!column.sortable) {
      this.refuse(
        "/grouped/groupByField",
        `"${groupByField}" must be sortable: the grouped display lists the rows sorted on it`,
        userText(
          `"${groupByField}" is not sortable`,
          "Make the column sortable",
        ),
      );
    }
    const type = this.typeOf(groupByField);
    if (by && by !== "value" && type !== "date") {
      this.refuse(
        "/grouped/by",
        `grouping by ${by} needs a date column, and "${groupByField}" is ${type ?? "unknown"}`,
        userText(
          `Grouping by ${by} needs a date column`,
          "Group on a date column",
        ),
      );
    }
    if (order !== undefined && by && by !== "value") {
      this.refuse(
        "/grouped/order",
        `order sorts groups of one value each, and "${groupByField}" is grouped by ${by}`,
        userText(
          "Groups of one value need no order",
          "Remove order, or group by value",
        ),
      );
    }
    if (order === "items" && type !== "select") {
      this.refuse(
        "/grouped/order",
        `order "items" follows the items of a badge, and "${groupByField}" is ${type ?? "unknown"}: give it a badge display, or list its values`,
        userText(
          'Order "items" needs a badge column',
          "Give the column a badge display",
        ),
      );
    } else if (order === "items") {
      this.refusesSeveral("/grouped/order", groupByField, 'order "items"');
    }
    if (Array.isArray(order)) this.distinct("/grouped/order", order);
  }

  /** Each value of `listed` stands once: a repeated one is refused at its place. */
  distinct(at: string, listed: readonly unknown[]): void {
    const seen = new Set<string>();
    listed.forEach((value, index) => {
      const text = JSON.stringify(value);
      if (seen.has(text)) {
        this.refuse(
          `${at}/${index}`,
          `${text} is listed twice: give each value once`,
          userText("A group is listed twice", "List each value once"),
        );
      }
      seen.add(text);
    });
  }

  refuseUnfilterable(at: string, name: string): void {
    this.refuse(
      at,
      `"${name}" is not filterable`,
      userText(`"${name}" is not filterable`, "Make the column filterable"),
    );
  }

  views(views: z.infer<typeof viewsSchema>, offered: Set<string>): void {
    const ids = new Set<string>();
    views.items.forEach((view, index) => {
      const at = `/views/items/${index}`;
      if (ids.has(view.id)) {
        this.refuse(
          `${at}/id`,
          `the view id "${view.id}" is taken`,
          userText(
            `Two views share the id "${view.id}"`,
            "Give one of them another id",
          ),
        );
      }
      ids.add(view.id);
      (view.filters ?? []).forEach(({ accessorKey }, filter) => {
        const where = `${at}/filters/${filter}/accessorKey`;
        const column = this.column(where, accessorKey);
        if (column && !column.filterable) {
          this.refuseUnfilterable(where, accessorKey);
        }
      });
      (view.sort ?? []).forEach(({ field }, sort) => {
        const where = `${at}/sort/${sort}/field`;
        const column = this.column(where, field);
        if (column && !column.sortable) {
          this.refuse(
            where,
            `"${field}" is not sortable`,
            userText(`"${field}" is not sortable`, "Make the column sortable"),
          );
        }
      });
      for (const [key, names] of Object.entries(view.columns ?? {})) {
        for (const name of names ?? [])
          this.column(`${at}/columns/${key}`, name);
      }
      if (view.display && !offered.has(view.display)) {
        this.refuse(
          `${at}/display`,
          `the table does not offer the ${view.display} display; it offers ${[...offered].join(", ")}`,
          userText(
            `The table has no ${view.display} display`,
            "Use a display the table offers",
          ),
        );
      }
    });
    if (views.defaultView !== undefined && !ids.has(views.defaultView)) {
      this.refuse(
        "/views/defaultView",
        `defaultView "${views.defaultView}" is not one of the views`,
        userText(
          `No view has the id "${views.defaultView}"`,
          "Name one of the views",
        ),
      );
    }
  }

  /** The columns the card, the expanded row, the row label, the quick filters and the written tabs name. */
  references({
    card,
    expandable,
    labelKey,
    quickFilters,
    tabs,
  }: TableOptions): void {
    (card?.fields ?? []).forEach((name, index) =>
      this.column(`/card/fields/${index}`, name),
    );
    const detail =
      expandable && "fields" in expandable ? expandable.fields : [];
    (detail ?? []).forEach((field, index) => {
      if (isString(field)) {
        this.column(`/expandable/fields/${index}`, field);
      } else this.column(`/expandable/fields/${index}/key`, field.key);
    });
    if (labelKey !== undefined) this.column("/labelKey", labelKey);
    (quickFilters ?? []).forEach(({ field }, index) => {
      const at = `/quickFilters/${index}/field`;
      const column = this.column(at, field);
      if (column && !column.filterable) this.refuseUnfilterable(at, field);
    });
    (tabs ?? []).forEach(({ filter }, index) => {
      if (filter) {
        this.column(`/tabs/${index}/filter/accessorKey`, filter.accessorKey);
      }
    });
  }

  /** "All", then a tab per value of the badge column, as the builder writes them. */
  tabsFrom({ column: name }: TabsChoice): TableViewTab[] {
    const column = this.column("/tabsFrom/column", name);
    if (!column) return [];
    const badge = badgeOf(column);
    if (!column.filterable || !badge) {
      this.refuse(
        "/tabsFrom/column",
        `tabs by "${name}" need a column the table filters, with a badge display`,
        userText(
          `Tabs cannot follow "${name}"`,
          "Use a filterable badge column",
        ),
      );
      return [];
    }
    return badgeTabs(name, badge.items);
  }
}

/** What a mockup table's options get wrong about its columns, and the tabs they draw. */
export interface CheckedTableOptions {
  issues: MockupIssue[];
  tabs: TableViewTab[] | undefined;
}

/**
 * Checks the options of a mockup table that name its columns, each refusal at
 * the option naming the column; `tabsFrom` writes the tabs.
 */
export function checkTableOptions(
  options: TableOptions,
  columns: TableColumns,
  pointer: string,
): CheckedTableOptions {
  const check = new ColumnCheck(columns, pointer);
  const { kanban, grouped, views, tabsFrom } = options;
  if (tabsFrom && options.tabs) {
    check.refuse(
      "/tabsFrom",
      "tabsFrom writes the tabs: leave tabs out",
      userText("Tabs are written twice", "Leave tabs out, or tabsFrom"),
    );
  }
  check.references(options);
  if (kanban) check.kanban(kanban.groupByField);
  if (grouped) check.grouped(grouped);
  if (grouped?.pinned && !options.pinnedRows) {
    check.refuse(
      "/grouped/pinned",
      "the grouped display pins the rows pinnedRows accepts: declare pinnedRows",
      userText("Pinned groups need pinnedRows", "Declare pinnedRows"),
    );
  }
  if (grouped?.pinnedLabel !== undefined && !grouped.pinned) {
    check.refuse(
      "/grouped/pinnedLabel",
      "pinnedLabel heads the pinned group: set pinned to true, or leave it out",
      userText("pinnedLabel heads no group", "Set pinned to true"),
    );
  }
  if (views) check.views(views, offeredDisplayIds(options));
  const tabs = tabsFrom ? check.tabsFrom(tabsFrom) : options.tabs;
  return { issues: check.issues, tabs };
}

/**
 * The options a mockup table adds, serialized as `TableView` does: the kanban
 * board and the grouped display as entries of `displays`, and the views. A
 * card never moves on the board, since the fixture rows are read-only.
 * @throws When the default display, or the one on phones, is not offered.
 */
export function serializeTableOptions(
  options: TableOptions,
  where: string,
): SerializedOptions {
  const { kanban, defaultDisplay, mobileDisplay, views } = options;
  const declared = {
    ...options,
    kanban: kanban && { ...kanban, draggable: false },
  };
  validateDefaultDisplay(where, declared);
  return {
    displays: serializeTableViewDisplays(declared),
    defaultDisplay,
    mobileDisplay,
    views: serializeTableViewViews(views),
  };
}

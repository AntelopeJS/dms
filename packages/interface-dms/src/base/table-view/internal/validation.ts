import { GetMetadata } from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  AccessMode,
  DataAPIMeta,
} from "@antelopejs/interface-data-api/metadata";
import { type DataType, getDataTypeId } from "../../data-types";
import { type ColumnOptions, TableViewMeta } from "../meta";
import {
  type FormContainerPages,
  CARDS_DISPLAY_ID,
  GROUPED_DISPLAY_ID,
  type GroupedOptions,
  KANBAN_DISPLAY_ID,
  type KanbanOptions,
  MAX_TABLE_PAGE_SIZE,
  TABLE_DISPLAY_ID,
  type TableViewDisplayOption,
  type TableViewOptions,
  type TableViewQuickFilter,
  type TableViewTab,
  type TableViewView,
  type TableViewViewsOptions,
} from "../options";

/**
 * A column's `visibleWhen` and `disabledWhen` name another column of the
 * controller and at least one value.
 *
 * @internal
 */
export function validateColumnConditions(
  controllerName: string,
  meta: Pick<TableViewMeta, "columns">,
): void {
  for (const [key, column] of Object.entries(meta.columns)) {
    for (const option of ["visibleWhen", "disabledWhen"] as const) {
      const condition = column[option];
      if (!condition) continue;
      const where = `${option} of column "${key}"`;
      assertKnownColumns(controllerName, meta, where, [condition.field]);
      if (condition.field === key || condition.in.length === 0) {
        throw new Error(
          `TableView ${where} on ${controllerName} must name another column and at least one value`,
        );
      }
    }
  }
}

/**
 * `pageSize` is a whole number of rows, from 1 up to {@link MAX_TABLE_PAGE_SIZE}.
 *
 * @internal
 */
export function validatePageSize(
  controllerName: string,
  pageSize: number | undefined,
): void {
  if (pageSize === undefined) return;
  if (
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > MAX_TABLE_PAGE_SIZE
  ) {
    throw new Error(
      `TableView pageSize on ${controllerName} must be a whole number from 1 to ${MAX_TABLE_PAGE_SIZE} (got ${pageSize})`,
    );
  }
}

/**
 * Throws when a table view option names a column the controller lacks.
 *
 * @internal
 */
export function assertKnownColumns(
  controllerName: string,
  meta: Pick<TableViewMeta, "columns">,
  option: string,
  keys: string[],
): void {
  for (const key of keys) {
    if (!meta.columns[key]) {
      throw new Error(
        `TableView ${option} on ${controllerName} references unknown column "${key}"`,
      );
    }
  }
}

const QUICK_FILTER_VALUED_TYPES = new Set([
  "boolean",
  "status",
  "relation",
  "cascader_relation",
]);

interface QuickFilterInputOptions {
  items?: unknown[];
  /** A select's column whose values the page reads as its items. */
  itemsFrom?: unknown;
  /** A tags column's suggested tags. */
  suggestions?: unknown[];
  searchUrl?: string;
}

/**
 * Whether the toolbar can list values for a quick filter on a column of this
 * type, by the rule the browser applies: a boolean or a status, the `items`
 * or `suggestions` of its input (a select, a tags column), or the endpoint
 * its input searches (a relation).
 * A type whose input cannot be built here is given the benefit of the doubt.
 */
function offersQuickFilterValues(type: DataType): boolean {
  const typeId = getDataTypeId(type);
  if (typeId && QUICK_FILTER_VALUED_TYPES.has(typeId)) return true;
  try {
    const options: QuickFilterInputOptions =
      type.inputComponent().options ?? {};
    return (
      (options.items?.length ?? 0) > 0 ||
      options.itemsFrom !== undefined ||
      (options.suggestions?.length ?? 0) > 0 ||
      !!options.searchUrl
    );
  } catch {
    return true;
  }
}

const warnedValuelessQuickFilters = new Set<string>();

/**
 * A quick filter whose column offers nothing to pick — a free-text string, a
 * number, a date, a select without items: its position in `quickFilters`, its
 * field, and why the browser leaves it out of the toolbar.
 *
 * @internal
 */
export interface ValuelessQuickFilter {
  index: number;
  field: string;
  message: string;
}

/**
 * The quick filters of `quickFilters` whose column offers nothing to pick. A
 * field naming no column is not one of them.
 *
 * @internal
 */
export function valuelessQuickFilters(
  columns: Record<string, Pick<ColumnOptions, "type"> | undefined>,
  quickFilters: readonly TableViewQuickFilter[] | undefined,
): ValuelessQuickFilter[] {
  return (quickFilters ?? []).flatMap(({ field }, index) => {
    const column = Object.hasOwn(columns, field) ? columns[field] : undefined;
    if (!column || offersQuickFilterValues(column.type)) return [];
    return [
      {
        index,
        field,
        message: `column "${field}" (${getDataTypeId(column.type) ?? "custom type"}) has no values to pick, so the toolbar leaves it out. A quick filter needs a select with items, a boolean, a status or a relation column; filter a free-text column from the filters row or the search instead.`,
      },
    ];
  });
}

/**
 * Warns, once per table and field, about each of
 * {@link valuelessQuickFilters}. Not thrown, so that an application already
 * declaring one keeps starting.
 *
 * @internal
 */
export function warnIfQuickFiltersLackValues(
  controllerName: string,
  columns: Record<string, Pick<ColumnOptions, "type"> | undefined>,
  quickFilters: TableViewQuickFilter[] | undefined,
): void {
  for (const { field, message } of valuelessQuickFilters(
    columns,
    quickFilters,
  )) {
    const key = `${controllerName} ${field}`;
    if (warnedValuelessQuickFilters.has(key)) continue;
    warnedValuelessQuickFilters.add(key);
    Logging.Warn(
      `[DMS] TableView quickFilters on ${controllerName}: ${message}`,
    );
  }
}

/**
 * Quick filters must name filterable columns: they filter with `filter_<field>`.
 * One on a column with no values to pick is only warned about.
 *
 * @internal
 */
export function validateQuickFilters(
  controllerName: string,
  meta: TableViewMeta,
  quickFilters: TableViewQuickFilter[] | undefined,
): void {
  for (const { field } of quickFilters ?? []) {
    const column = meta.columns[field];
    if (!column) {
      throw new Error(
        `TableView quickFilters on ${controllerName} references unknown column "${field}"`,
      );
    }
    if (!column.filterable) {
      throw new Error(
        `TableView quickFilters on ${controllerName}: column "${field}" must be filterable`,
      );
    }
  }
  warnIfQuickFiltersLackValues(controllerName, meta.columns, quickFilters);
}

interface KanbanGroupColumnType {
  options?: { multiple?: boolean };
}

const KANBAN_GROUP_TYPE_ELIGIBILITY = new Map<
  string,
  (type: KanbanGroupColumnType) => boolean
>([
  ["select", (type) => !type.options?.multiple],
  ["boolean", () => true],
  ["status", () => true],
]);

function validateKanbanField(
  controllerName: string,
  meta: TableViewMeta,
  groupByField: string,
): void {
  const groupColumn = meta.columns[groupByField];
  if (!groupColumn) {
    throw new Error(
      `TableView kanban groupByField on ${controllerName} references unknown column "${groupByField}"`,
    );
  }
  const typeId = getDataTypeId(groupColumn.type);
  const isEligible =
    typeId !== undefined &&
    KANBAN_GROUP_TYPE_ELIGIBILITY.get(typeId)?.(groupColumn.type);
  if (!isEligible) {
    throw new Error(
      `TableView kanban groupByField "${groupByField}" on ${controllerName} must be a non-multiple SelectType, a BooleanType or a StatusType column (got "${typeId}")`,
    );
  }
}

/**
 * The kanban groups on an eligible column and shows declared columns on its
 * cards.
 *
 * @internal
 */
export function validateKanbanOptions(
  controllerName: string,
  meta: TableViewMeta,
  kanban: KanbanOptions | undefined,
): void {
  if (!kanban) return;
  validateKanbanField(controllerName, meta, kanban.groupByField);
}

/** Display ids the DMS keeps for its built-in displays. */
const RESERVED_DISPLAY_IDS: readonly string[] = [
  TABLE_DISPLAY_ID,
  KANBAN_DISPLAY_ID,
  CARDS_DISPLAY_ID,
  GROUPED_DISPLAY_ID,
];
const MODULE_DISPLAY_ID = /^[a-z0-9][\w-]*:[\w-]+$/i;

/**
 * A display a table view offers is a built-in one, named by its reserved id
 * and drawn by the DMS (no `component` of its own), or a module's, named
 * `<module>:<id>`.
 *
 * @internal
 */
export function validateDisplayIds(
  controllerName: string,
  displays: TableViewDisplayOption[] | undefined,
): void {
  for (const { id, component } of displays ?? []) {
    if (RESERVED_DISPLAY_IDS.includes(id)) {
      if (component) {
        throw new Error(
          `TableView on ${controllerName} gives the built-in display "${id}" a component: a module display takes an id of its own, "<module>:${id}"`,
        );
      }
      continue;
    }
    if (!MODULE_DISPLAY_ID.test(id)) {
      throw new Error(
        `TableView on ${controllerName} offers display "${id}": a module display is named "<module>:<id>", e.g. "saas:plan-cards"`,
      );
    }
  }
}

/** What a table view's displays are declared from. */
interface DisplayDeclarations {
  kanban?: KanbanOptions;
  grouped?: GroupedOptions;
  displays?: TableViewDisplayOption[];
}

const IMPLICIT_DISPLAYS: readonly TableViewDisplayOption[] = [
  { id: TABLE_DISPLAY_ID },
];

/**
 * The displays a table view lists: its `displays`, else the built-in table
 * alone. A table view that lists its displays names the table among them to
 * keep it.
 */
function listedDisplays(
  displays: TableViewDisplayOption[] | undefined,
): readonly TableViewDisplayOption[] {
  return displays ?? IMPLICIT_DISPLAYS;
}

/**
 * The displays a table view offers, in the switcher's order: the listed ones,
 * then the kanban board and the grouped display their own options declare
 * when the list does not place them.
 *
 * @internal
 */
export function offeredDisplays(
  options: DisplayDeclarations,
): TableViewDisplayOption[] {
  const listed = listedDisplays(options.displays);
  const declaredByOption = [
    ...(options.kanban ? [KANBAN_DISPLAY_ID] : []),
    ...(options.grouped ? [GROUPED_DISPLAY_ID] : []),
  ].filter((id) => !listed.some((display) => display.id === id));
  return [...listed, ...declaredByOption.map((id) => ({ id }))];
}

/**
 * The ids of the displays a table view offers.
 *
 * @internal
 */
export function offeredDisplayIds(options: DisplayDeclarations): Set<string> {
  return new Set(offeredDisplays(options).map((display) => display.id));
}

/**
 * A table view offers at least one display, and its default display and its
 * display on phones are among them. Left out, the default is the first
 * display offered.
 *
 * @internal
 */
export function validateDefaultDisplay(
  controllerName: string,
  options: DisplayDeclarations & {
    defaultDisplay?: string;
    mobileDisplay?: string;
  },
): void {
  const offered = offeredDisplayIds(options);
  if (offered.size === 0) {
    throw new Error(
      `TableView on ${controllerName} offers no display: list one in displays, e.g. { id: "${TABLE_DISPLAY_ID}" }`,
    );
  }
  const { defaultDisplay } = options;
  if (defaultDisplay && !offered.has(defaultDisplay)) {
    throw new Error(
      `TableView on ${controllerName} defaults to display "${defaultDisplay}" which is not declared in displays`,
    );
  }
  const { mobileDisplay } = options;
  if (mobileDisplay && !offered.has(mobileDisplay)) {
    throw new Error(
      `TableView on ${controllerName} opens phones on display "${mobileDisplay}" which is not declared in displays`,
    );
  }
}

function isSortableColumn(meta: TableViewMeta, key: string): boolean {
  const fields = GetMetadata(meta.target, DataAPIMeta).fields;
  return fields[key]?.sortable !== undefined;
}

const DAY_GROUPING_TYPE_ID = "date";

/**
 * The most values `grouped.order` lists: the list route reads one group at a
 * time.
 *
 * @internal
 */
export const MAX_GROUP_ORDER_VALUES = 50;

/**
 * `grouped.order` orders the groups of one value each: `"items"` on a single
 * `SelectType` column, else values listed once each.
 */
function validateGroupOrder(
  controllerName: string,
  grouped: GroupedOptions,
  typeId: string | undefined,
  type: { options?: { multiple?: boolean } },
): void {
  const { order, groupByField, by } = grouped;
  if (order === undefined) return;
  const where = `TableView grouped order on ${controllerName}`;
  if (by && by !== "value") {
    throw new Error(
      `${where} orders groups of one value each, and "${groupByField}" is grouped by ${by}`,
    );
  }
  if (order === "items") {
    if (typeId !== "select" || type.options?.multiple) {
      throw new Error(
        `${where} follows the items of a SelectType, and "${groupByField}" is ${typeId ?? "untyped"}${type.options?.multiple ? " (multiple)" : ""}`,
      );
    }
    return;
  }
  if (order.length === 0 || order.length > MAX_GROUP_ORDER_VALUES) {
    throw new Error(
      `${where} lists ${order.length} values: give between 1 and ${MAX_GROUP_ORDER_VALUES}`,
    );
  }
  const seen = new Set(order.map((value) => JSON.stringify(value)));
  if (seen.size !== order.length) {
    throw new Error(`${where} lists a value twice`);
  }
}

/**
 * The grouped display sorts on its column, which must therefore be a sortable
 * column, and a date one to be grouped by day or week.
 *
 * @internal
 */
export function validateGroupedOptions(
  controllerName: string,
  meta: TableViewMeta,
  grouped: GroupedOptions | undefined,
): void {
  if (!grouped) return;
  const { groupByField, by } = grouped;
  const column = meta.columns[groupByField];
  if (!column) {
    throw new Error(
      `TableView grouped groupByField on ${controllerName} references unknown column "${groupByField}"`,
    );
  }
  if (!isSortableColumn(meta, groupByField)) {
    throw new Error(
      `TableView grouped groupByField "${groupByField}" on ${controllerName} must be @Sortable(): the rows are listed sorted on it`,
    );
  }
  const typeId = getDataTypeId(column.type);
  if (by && by !== "value" && typeId !== DAY_GROUPING_TYPE_ID) {
    throw new Error(
      `TableView grouped on ${controllerName} groups "${groupByField}" by ${by}, which needs a DateType column (got "${typeId}")`,
    );
  }
  validateGroupOrder(controllerName, grouped, typeId, column.type);
  const filters = GetMetadata(meta.target, DataAPIMeta).filters;
  if (grouped.count && !filters[groupByField]) {
    Logging.Warn(
      `[DMS] TableView grouped on ${controllerName} counts its groups, but "${groupByField}" is not filterable: every group would count every row. Declare the column \`filterable: true\`.`,
    );
  }
}

const NUMBER_TYPE_ID = "number";

/**
 * A hand-ordered table writes its position column through the edit route:
 * the column must be a writable, sortable number, and the edit action on.
 *
 * @internal
 */
export function validateReorder<T extends object>(
  controllerName: string,
  meta: TableViewMeta,
  options: TableViewOptions<T>,
): void {
  const field = options.reorder?.field;
  if (!field) return;
  const where = `TableView reorder field "${field}" on ${controllerName}`;
  const column = meta.columns[field];
  if (!column || getDataTypeId(column.type) !== NUMBER_TYPE_ID) {
    throw new Error(`${where} must be a NumberType column`);
  }
  const fieldMeta = GetMetadata(meta.target, DataAPIMeta).fields[field];
  if (fieldMeta?.sortable === undefined) {
    throw new Error(
      `${where} must be @Sortable(): the rows are listed sorted on it`,
    );
  }
  if (fieldMeta.mode === AccessMode.ReadOnly) {
    throw new Error(`${where} must be writable: moving a row edits it`);
  }
  if (options.rowActions?.edit === false) {
    throw new Error(`${where} needs the edit action: moving a row edits it`);
  }
  if (options.pinnedRows) {
    throw new Error(
      `${where} excludes pinnedRows: hand-ordered rows keep their position`,
    );
  }
}

function assertViewFilters(
  where: string,
  meta: TableViewMeta,
  view: TableViewView,
): void {
  for (const { accessorKey } of view.filters ?? []) {
    if (!meta.columns[accessorKey]?.filterable) {
      throw new Error(
        `${where} filters on "${accessorKey}", which is not a filterable column`,
      );
    }
  }
  for (const { field } of view.sort ?? []) {
    if (!meta.columns[field] || !isSortableColumn(meta, field)) {
      throw new Error(
        `${where} sorts on "${field}", which is not a @Sortable() column`,
      );
    }
  }
  const { visible = [], hidden = [], order = [] } = view.columns ?? {};
  for (const key of [...visible, ...hidden, ...order]) {
    if (!meta.columns[key]) {
      throw new Error(`${where} references unknown column "${key}"`);
    }
  }
}

/**
 * Views have unique ids, and each one names columns, a sort and a display the
 * table view has; the default view is one of them.
 *
 * @internal
 */
export function validateViews(
  controllerName: string,
  meta: TableViewMeta,
  options: DisplayDeclarations & { views?: TableViewViewsOptions },
): void {
  const { views } = options;
  if (!views) return;
  const displays = offeredDisplayIds(options);
  const ids = new Set<string>();
  for (const view of views.items) {
    const where = `TableView view "${view.id}" on ${controllerName}`;
    if (ids.has(view.id)) {
      throw new Error(`${where} is declared twice: view ids are unique`);
    }
    ids.add(view.id);
    assertViewFilters(where, meta, view);
    if (view.display && !displays.has(view.display)) {
      throw new Error(
        `${where} opens display "${view.display}", which the table does not offer`,
      );
    }
  }
  if (views.defaultView && !ids.has(views.defaultView)) {
    throw new Error(
      `TableView on ${controllerName} defaults to view "${views.defaultView}", which is not declared`,
    );
  }
}

/** The kinds addressing one row, whose slug therefore has to carry an `:id`. */
const ROW_SCOPED_FORM_PAGE_KINDS = ["edit", "details"] as const;

/**
 * A declared slug for a row-scoped form page must carry the row's `:id`.
 *
 * @internal
 */
export function assertRowScopedFormSlugs(
  pages: FormContainerPages | undefined,
): void {
  for (const kind of ROW_SCOPED_FORM_PAGE_KINDS) {
    const declared = pages?.[kind]?.urlSlug;
    if (declared && !declared.includes(":id")) {
      throw new Error(
        `TableView formContainer.pages.${kind}.urlSlug must contain :id placeholder. Got: ${declared}`,
      );
    }
  }
}

/**
 * A tab filters the rows or opens another page, never both.
 *
 * @internal
 */
export function assertTabTargets(
  controllerName: string,
  tabs: TableViewTab[] | undefined,
): void {
  for (const tab of tabs ?? []) {
    if (tab.filter && tab.to) {
      throw new Error(
        `TableView tab "${tab.id}" on ${controllerName} gives both a filter and a link (to): a tab filters the rows or opens another page, not both`,
      );
    }
  }
}

/**
 * Tabs are listed in `tabs` or read from a column with `tabsFrom`, never
 * both, and the column they are read from is a filterable one.
 *
 * @internal
 */
export function assertTabsFrom(
  controllerName: string,
  meta: TableViewMeta,
  options: Pick<TableViewOptions, "tabs" | "tabsFrom">,
): void {
  const { tabs, tabsFrom } = options;
  if (!tabsFrom) return;
  if (tabs !== undefined) {
    throw new Error(
      `TableView on ${controllerName} gives both tabs and tabsFrom: list the tabs or read them from a column, not both`,
    );
  }
  if (!meta.columns[tabsFrom.column]?.filterable) {
    throw new Error(
      `TableView tabsFrom on ${controllerName} reads "${tabsFrom.column}", which is not a filterable column`,
    );
  }
}

/**
 * Every declaration check `TableView()` runs before it builds anything: the
 * options naming columns, displays, tabs and sizes name ones the table view
 * can have.
 *
 * @internal
 */
export function validateTableViewOptions<T extends object>(
  controllerName: string,
  meta: TableViewMeta,
  options: TableViewOptions<T>,
): void {
  validateKanbanOptions(controllerName, meta, options.kanban);
  validateColumnConditions(controllerName, meta);
  assertKnownColumns(
    controllerName,
    meta,
    "card fields",
    options.card?.fields ?? [],
  );
  assertKnownColumns(
    controllerName,
    meta,
    "columns.hidden",
    options.columns?.hidden ?? [],
  );
  validateGroupedOptions(controllerName, meta, options.grouped);
  validateDisplayIds(controllerName, options.displays);
  validateDefaultDisplay(controllerName, options);
  validateViews(controllerName, meta, options);
  validateReorder(controllerName, meta, options);
  validateQuickFilters(controllerName, meta, options.quickFilters);
  validatePageSize(controllerName, options.pageSize);
  assertTabTargets(controllerName, options.tabs);
  assertTabsFrom(controllerName, meta, options);
}

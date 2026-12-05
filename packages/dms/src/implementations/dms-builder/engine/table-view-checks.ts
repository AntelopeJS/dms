import {
  groupOrderSchema,
  MAX_GROUP_ORDER_VALUES,
} from "@antelopejs/interface-dms/base/table-view/internal/group-order";
import type {
  ConfigObject,
  FooterSummarySetting,
  GroupOrderSetting,
  OpWarning,
  ResourceFieldStructure,
  ValidationIssue,
  ViewSetting,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { buildResourceStructure } from "./resource-structure";

const KANBAN_TYPES = new Set(["select", "boolean", "status"]);
const ADDITIVE_TYPES = new Set(["number", "price"]);
const VIEW_ID = /^[a-z0-9][a-z0-9-]*$/;
const VALUELESS_MODES = new Set(["is_empty", "is_not_empty"]);
const LIST_OPERATORS = new Set(["in", "notIn"]);

/** The part of a block's `kanban` option its registration checks against the columns. */
const kanbanOptionSchema = z.object({ groupByField: z.string() });

/**
 * The part of a block's `grouped` option its registration checks against the columns. The
 * order's length is left to {@link Check.groupOrder}, which answers it.
 */
const groupedOptionSchema = z.object({
  groupByField: z.string(),
  by: z.string().optional(),
  count: z.boolean().optional(),
  order: z
    .union([
      z.literal("items"),
      z.array(z.union([z.string(), z.number(), z.boolean()])),
    ])
    .optional(),
});

/** What the settings check about one column of the table the page reads. */
export interface Column {
  name: string;
  /** The DataType id; absent for a column the builder cannot read (a relation, a hand-written one). */
  type?: string;
  multiple: boolean;
  filterable?: boolean;
  sortable?: boolean;
  listable?: boolean;
}

export function columnOf(field: ResourceFieldStructure): Column {
  const config = field.dataType?.config;
  return {
    name: field.name,
    type: field.dataType?.$dataType,
    multiple: config?.multiple === true,
    filterable: field.opaque ? undefined : (field.filterable ?? false),
    sortable: field.opaque ? undefined : (field.sortable ?? false),
    listable: field.opaque ? undefined : (field.listable ?? true),
  };
}

/** Collects what the settings get wrong against the table's columns, and what they leave behind. */
export class Check {
  readonly issues: ValidationIssue[] = [];
  readonly warnings: OpWarning[] = [];
  /** The columns the settings need filterable or sortable, which the builder marks as such. */
  readonly flags = {
    filterable: new Set<string>(),
    sortable: new Set<string>(),
  };

  constructor(private readonly columns: ReadonlyMap<string, Column>) {}

  refuse(pointer: string, message: string): void {
    this.issues.push({ pointer, message });
  }

  /** Asks for a column to be made filterable or sortable when it is not. */
  private need(
    column: Column | undefined,
    flag: "filterable" | "sortable",
  ): void {
    if (
      column &&
      column[flag] === false &&
      !this.flags[flag].has(column.name)
    ) {
      this.flags[flag].add(column.name);
      this.warnings.push({
        code: "field_flag_set",
        message: `"${column.name}" was marked ${flag}: the settings use it`,
      });
    }
  }

  /** The column when the table has it; an unknown one is a refusal naming the columns. */
  column(pointer: string, name: string): Column | undefined {
    const found = this.columns.get(name);
    if (!found) {
      this.refuse(
        pointer,
        `the table has no column "${name}"; its columns are ${[...this.columns.keys()].join(", ")}`,
      );
    }
    return found;
  }

  kanban(groupBy: string): void {
    const column = this.column("/kanban/groupBy", groupBy);
    if (!column) {
      return;
    }
    const eligible =
      column.type !== undefined &&
      KANBAN_TYPES.has(column.type) &&
      !column.multiple;
    if (!eligible) {
      this.refuse(
        "/kanban/groupBy",
        `a kanban groups on a single-choice column (a select that is not multiple, a boolean or a status), and "${groupBy}" is ${column.type ?? "not readable by the builder"}`,
      );
    }
  }

  grouped(groupBy: string, by: string | undefined, count: boolean): void {
    const column = this.column("/grouped/groupBy", groupBy);
    if (!column) {
      return;
    }
    this.need(column, "sortable");
    if (by && by !== "value" && column.type !== "date") {
      this.refuse(
        "/grouped/by",
        `grouping by ${by} needs a date column, and "${groupBy}" is ${column.type ?? "not readable by the builder"}`,
      );
    }
    if (count) {
      this.need(column, "filterable");
    }
  }

  /** What the page's registration refuses of a grouped order, before a page that would throw is written. */
  groupOrder(
    groupBy: string,
    by: string | undefined,
    order: GroupOrderSetting,
  ): void {
    const pointer = "/grouped/order";
    if (by && by !== "value") {
      this.refuse(
        pointer,
        `an order lists groups of one value each, and "${groupBy}" is grouped by ${by}: send \`by: "value"\` with the order`,
      );
      return;
    }
    if (order === "items") {
      const column = this.columns.get(groupBy);
      if (column && (column.type !== "select" || column.multiple)) {
        this.refuse(
          pointer,
          `"items" follows the items of a select column that is not multiple, and "${groupBy}" is ${column.type ?? "not readable by the builder"}${column.multiple ? " (multiple)" : ""}`,
        );
      }
      return;
    }
    const listed = groupOrderSchema.safeParse(order);
    if (!listed.success) {
      this.refuse(
        pointer,
        `an order lists 1 to ${MAX_GROUP_ORDER_VALUES} values, each a string, a number or a boolean`,
      );
      return;
    }
    const distinct = new Set(order.map((value) => JSON.stringify(value)));
    if (distinct.size !== order.length) {
      this.refuse(pointer, "an order lists a value twice");
    }
  }

  /** What the page's registration refuses of the `kanban` and `grouped` options as they are written. */
  displayOptions(options: ConfigObject): void {
    const kanban = kanbanOptionSchema.safeParse(options.kanban);
    if (kanban.success) {
      this.kanban(kanban.data.groupByField);
    }
    const grouped = groupedOptionSchema.safeParse(options.grouped);
    if (!grouped.success) {
      return;
    }
    const { groupByField, by, count, order } = grouped.data;
    this.grouped(groupByField, by, count === true);
    if (order !== undefined) {
      this.groupOrder(groupByField, by, order);
    }
  }

  cardFields(fields: string[]): void {
    for (const name of fields) {
      const column = this.column("/cards/fields", name);
      if (column?.listable === false) {
        this.refuse("/cards/fields", `"${name}" is not listable`);
      }
    }
  }

  summary(entry: FooterSummarySetting, pointer: string): void {
    if (!entry.label.trim()) {
      this.refuse(`${pointer}/label`, "a footer figure needs a label");
    }
    if (entry.op === "sum") {
      this.sum(entry, pointer);
    }
    if (entry.where) {
      this.need(
        this.column(`${pointer}/where/column`, entry.where.column),
        "filterable",
      );
      const isList = Array.isArray(entry.where.value);
      if (LIST_OPERATORS.has(entry.where.op) !== isList) {
        this.refuse(
          `${pointer}/where/value`,
          `${entry.where.op} takes ${LIST_OPERATORS.has(entry.where.op) ? "a list" : "a single value"}`,
        );
      }
    }
  }

  private sum(entry: FooterSummarySetting, pointer: string): void {
    if (!entry.field) {
      this.refuse(`${pointer}/field`, "a sum needs the column it adds up");
      return;
    }
    const column = this.column(`${pointer}/field`, entry.field);
    if (column && !(column.type && ADDITIVE_TYPES.has(column.type))) {
      this.refuse(
        `${pointer}/field`,
        `a sum adds up a number or price column, and "${entry.field}" is ${column.type ?? "not readable by the builder"}`,
      );
    }
  }

  view(view: ViewSetting, index: number, offered: ReadonlySet<string>): void {
    const pointer = `/views/items/${index}`;
    if (!VIEW_ID.test(view.id)) {
      this.refuse(
        `${pointer}/id`,
        `"${view.id}" is not a view id: use lower-case words joined by dashes`,
      );
    }
    if (!view.label.trim()) {
      this.refuse(`${pointer}/label`, "a view needs a label");
    }
    this.viewFilters(view, pointer);
    (view.sort ?? []).forEach((sort, at) => {
      const column = this.column(`${pointer}/sort/${at}/column`, sort.column);
      this.need(column, "sortable");
    });
    for (const [key, names] of Object.entries(view.columns ?? {})) {
      for (const name of names ?? []) {
        this.column(`${pointer}/columns/${key}`, name);
      }
    }
    if (view.display && !offered.has(view.display)) {
      this.refuse(
        `${pointer}/display`,
        `the table does not offer the ${view.display} display; it offers ${[...offered].join(", ")}`,
      );
    }
  }

  private viewFilters(view: ViewSetting, pointer: string): void {
    (view.filters ?? []).forEach((filter, at) => {
      const where = `${pointer}/filters/${at}`;
      const column = this.column(`${where}/column`, filter.column);
      this.need(column, "filterable");
      const valueless = VALUELESS_MODES.has(filter.mode ?? "is");
      if (!valueless && (filter.value === undefined || filter.value === "")) {
        this.refuse(
          `${where}/value`,
          `a ${filter.mode ?? "is"} filter needs a value`,
        );
      }
    });
  }
}

/** Where the settings' `groupBy` sits in the options a block holds. */
const OPTION_POINTERS = new Map([
  ["/kanban/groupBy", "/kanban/groupByField"],
  ["/grouped/groupBy", "/grouped/groupByField"],
]);

/**
 * What a TableView's registration throws on in the `kanban` and `grouped` options written into
 * a block, checked against the columns of the resource it reads: the refusals
 * `configureTableView` answers, each under `pointer`, and a grouped column that is not sortable,
 * which `configureTableView` marks sortable instead. Any other block, or a TableView whose
 * resource the builder cannot read, has none.
 */
export function tableViewOptionIssues(
  block: { type?: string; controller?: string },
  options: ConfigObject,
  pointer: string,
): ValidationIssue[] {
  if (block.type !== "TableView" || block.controller === undefined) {
    return [];
  }
  const resource = buildResourceStructure(block.controller);
  if (!resource.ok) {
    return [];
  }
  const check = new Check(
    new Map(resource.data.fields.map((field) => [field.name, columnOf(field)])),
  );
  check.displayOptions(options);
  const unsortable = [...check.flags.sortable].map((name) => ({
    pointer: "/grouped/groupBy",
    message: `the grouped display lists the rows sorted on its column, and "${name}" is not sortable: mark it sortable with builder_configure_field, or set grouped with builder_configure_table_view, which marks it`,
  }));
  return [...check.issues, ...unsortable].map((issue) => ({
    pointer: `${pointer}${OPTION_POINTERS.get(issue.pointer) ?? issue.pointer}`,
    message: issue.message,
  }));
}

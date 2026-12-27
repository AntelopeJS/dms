import type {
  BlockNode,
  FieldSpec,
  MappedResource,
  MapResourcesInput,
  OpWarning,
  TableViewSettings,
  TabsChoice,
} from "@antelopejs/interface-dms-builder";
import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import { z } from "zod";
import { type TabsPlanning, plannedTabs } from "./column-display";
import { MappingRefusal } from "./mapping-refusal";

const ID_COLUMN = "_id";

function relationName(description: RelationDescription): string {
  return `${description.schema}.${description.name}`;
}

/**
 * The label a relation's columns are shown by, as the generated code can read it: a single-column
 * key is the controller's `_id`, a column the mapping does not list is dropped.
 */
export function readableLabel(
  resource: MappedResource,
  description: RelationDescription,
  warnings: OpWarning[],
): string | undefined {
  const { label } = resource;
  if (label === undefined || label === ID_COLUMN) {
    return label;
  }
  const key = description.key?.columns ?? [];
  if (key.length === 1 && key[0] === label) {
    warnings.push({
      code: "label_changed",
      message: `${relationName(description)}: the label ${label} is the primary key, which the controller names ${ID_COLUMN}: label set to ${ID_COLUMN}`,
    });
    return ID_COLUMN;
  }
  if (!resource.fields.some((field) => field.column === label)) {
    warnings.push({
      code: "label_changed",
      message: `${relationName(description)}: the label ${label} is not one of the fields mapped, so the relation has no label`,
    });
    return undefined;
  }
  return label;
}

/** The columns that must be filterable and the ones that must be sortable. */
interface NeededFlags {
  filterable: Set<string>;
  sortable: Set<string>;
}

const viewSchema = z.object({
  filters: z.array(z.object({ accessorKey: z.string() })).default([]),
  sort: z.array(z.object({ field: z.string() })).default([]),
});

/** The part of a TableView's options that names columns it filters on or sorts by. */
const heldOptionsSchema = z.object({
  tabsFrom: z.object({ column: z.string() }).optional().catch(undefined),
  tabs: z
    .array(
      z.object({
        filter: z.object({ accessorKey: z.string() }).optional(),
      }),
    )
    .catch([]),
  quickFilters: z.array(z.object({ field: z.string() })).catch([]),
  views: z
    .object({ items: z.array(viewSchema) })
    .optional()
    .catch(undefined),
  grouped: z
    .object({ groupByField: z.string(), count: z.boolean().optional() })
    .optional()
    .catch(undefined),
  footer: z
    .object({
      summary: z.array(
        z.object({ where: z.object({ field: z.string() }).optional() }),
      ),
    })
    .optional()
    .catch(undefined),
});

/** What the options a page holds filter on and sort by, without the ones the call replaces. */
function heldFlags(
  held: BlockNode["config"],
  replaced: TableViewSettings | undefined,
): NeededFlags {
  const { tabsFrom, tabs, quickFilters, ...options } = heldOptionsSchema.parse(
    held ?? {},
  );
  const views =
    replaced?.views === undefined ? (options.views?.items ?? []) : [];
  const grouped = replaced?.grouped === undefined ? options.grouped : undefined;
  const summary =
    replaced?.footer === undefined ? (options.footer?.summary ?? []) : [];
  return {
    filterable: new Set([
      ...(tabsFrom ? [tabsFrom.column] : []),
      ...tabs.flatMap(({ filter }) => (filter ? [filter.accessorKey] : [])),
      ...quickFilters.map(({ field }) => field),
      ...views.flatMap(({ filters }) =>
        filters.map(({ accessorKey }) => accessorKey),
      ),
      ...summary.flatMap(({ where }) => (where ? [where.field] : [])),
      ...(grouped?.count ? [grouped.groupByField] : []),
    ]),
    sortable: new Set([
      ...views.flatMap(({ sort }) => sort.map(({ field }) => field)),
      ...(grouped ? [grouped.groupByField] : []),
    ]),
  };
}

/**
 * The columns the table options filter on and sort by, which the controller must let the TableView do.
 */
function neededFlags(
  options: TableViewSettings | undefined,
  tabsColumn: string | undefined,
): NeededFlags {
  const filterable = new Set<string>();
  const sortable = new Set<string>();
  if (tabsColumn) {
    filterable.add(tabsColumn);
  }
  for (const view of options?.views?.items ?? []) {
    view.filters?.forEach((filter) => filterable.add(filter.column));
    view.sort?.forEach((sort) => sortable.add(sort.column));
  }
  for (const entry of options?.footer?.summary ?? []) {
    if (entry.where) {
      filterable.add(entry.where.column);
    }
  }
  if (options?.grouped) {
    sortable.add(options.grouped.groupBy);
    if (options.grouped.count) {
      filterable.add(options.grouped.groupBy);
    }
  }
  return { filterable, sortable };
}

/**
 * Marks filterable or sortable the shown columns the page's tabs, views, footer figures and
 * grouping need, the ones the call sends and the ones the page holds and keeps: the builder writes
 * the controller, so it gives the page what it asks of it.
 */
export function raiseFlags(
  where: string,
  apiFields: FieldSpec[],
  options: TableViewSettings | undefined,
  { tabsColumn, held }: PageNeeds,
  warnings: OpWarning[],
): void {
  const sent = neededFlags(options, tabsColumn);
  const kept = heldFlags(held, options);
  for (const spec of apiFields) {
    for (const flag of ["filterable", "sortable"] as const) {
      const isNeeded = sent[flag].has(spec.name) || kept[flag].has(spec.name);
      if (isNeeded && spec[flag] !== true) {
        spec[flag] = true;
        warnings.push({
          code: "field_flag_set",
          message: `${where}.${spec.name} was marked ${flag}: the table options use it`,
        });
      }
    }
  }
}

/** What the page asks of the controller beside the table options the call sends. */
interface PageNeeds {
  /** The column the mapping's tabs read. */
  tabsColumn?: string;
  /** The options the page's TableView holds and keeps. */
  held?: BlockNode["config"];
}

/** The column a table's tabs read, and whether they were left out. */
interface SafeTabs {
  tabs?: TabsChoice;
  dropped: boolean;
}

/**
 * Tabs the table cannot show are left out with a warning, the page is written without them.
 */
export function safeTabs(
  planning: TabsPlanning,
  warnings: OpWarning[],
): SafeTabs {
  try {
    return { tabs: plannedTabs(planning), dropped: false };
  } catch (error) {
    if (!(error instanceof MappingRefusal)) {
      throw error;
    }
    warnings.push({
      code: "display_dropped",
      message: `${error.message}: written without tabs`,
    });
    return { dropped: true };
  }
}

/** The relations whose columns point at a relation already refused, which would point at nothing. */
export function dependents(
  input: MapResourcesInput,
  refused: Map<string, string>,
): void {
  let grew = true;
  while (grew) {
    grew = false;
    for (const resource of input.resources) {
      const gone = resource.fields.find(
        (field) =>
          field.relation != null &&
          refused.has(field.relation) &&
          !refused.has(resource.relation),
      );
      if (gone) {
        refused.set(
          resource.relation,
          `${gone.column} refers to ${gone.relation}, which was not written`,
        );
        grew = true;
      }
    }
  }
}

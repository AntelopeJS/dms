import { z } from "zod";
import {
  blockTables,
  type DataBlock,
  type DefaultPeriod,
  drawsForItsChildren,
  type PeriodSelectors,
  periodSelectorOf,
} from "./blocks";
import {
  QUERY_MARK,
  ROUTE_PARAM_MARK,
  ROW_ID_FIELD,
  TABLE_VIEW_COMPONENT_NAME,
} from "./constants";

const SitePageSchema = z.object({
  displayName: z.string().optional().catch(undefined),
  description: z.string().optional().catch(undefined),
  fullSlug: z.string(),
  layoutUrl: z.string(),
  hasAccess: z.boolean().optional().catch(undefined),
  hidden: z.boolean().optional().catch(undefined),
});

export const SiteLayoutSchema = z.object({
  siteLayout: z.object({
    pages: z.record(z.string(), z.unknown()),
  }),
});

/** A page the user may open, as the site layout served to them lists it. */
export interface DataPage {
  path: string;
  title?: string;
  description?: string;
  layoutUrl: string;
}

/**
 * The pages of the site layout served to the user that they may open and
 * that show without a record: hidden pages (forms, sign-in) and paths with a
 * parameter are left out.
 */
export function readablePages(siteLayout: z.infer<typeof SiteLayoutSchema>) {
  const pages: DataPage[] = [];
  for (const entry of Object.values(siteLayout.siteLayout.pages)) {
    const page = SitePageSchema.safeParse(entry);
    if (!page.success) continue;
    const { fullSlug, hasAccess, hidden } = page.data;
    if (hasAccess !== true || hidden === true) continue;
    if (fullSlug.includes(ROUTE_PARAM_MARK)) continue;
    pages.push({
      path: fullSlug,
      title: page.data.displayName,
      description: page.data.description,
      layoutUrl: page.data.layoutUrl,
    });
  }
  return pages;
}

const ColumnSchema = z.object({
  id: z.string(),
  accessorKey: z.string().optional().catch(undefined),
  header: z.string().optional().catch(undefined),
  localized: z.boolean().optional().catch(undefined),
  listable: z.boolean().optional().catch(undefined),
  enableSorting: z.boolean().optional().catch(undefined),
  enableColumnFilter: z.boolean().optional().catch(undefined),
  ai: z.boolean().optional().catch(undefined),
  type: z
    .object({
      id: z.string().optional().catch(undefined),
      compareModes: z.array(z.string()).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

const SourceCapabilitiesSchema = z.object({
  search: z.boolean().optional().catch(undefined),
  sort: z.boolean().optional().catch(undefined),
  paginate: z.boolean().optional().catch(undefined),
  filter: z.boolean().optional().catch(undefined),
});

const SourceSchema = z.object({
  fetchUrl: z.string(),
  capabilities: SourceCapabilitiesSchema.optional().catch(undefined),
  periodScope: z.string().optional().catch(undefined),
});

const TableViewOptionsSchema = z.object({
  location: z.string(),
  caption: z.string().optional().catch(undefined),
  columns: z.array(z.unknown()),
  searchable: z.boolean().optional().catch(undefined),
  searchableByAi: z.boolean().optional().catch(undefined),
  archiveMode: z.boolean().optional().catch(undefined),
  rowActions: z
    .object({ showArchived: z.boolean().optional().catch(undefined) })
    .optional()
    .catch(undefined),
  source: SourceSchema.optional(),
});

interface SerializedComponent {
  componentName?: unknown;
  options?: unknown;
  children?: unknown;
}

const ChildSchema = z.object({ id: z.string(), component: z.unknown() });
const ComponentSchema = z.looseObject({
  componentName: z.unknown().optional(),
  options: z.unknown().optional(),
  children: z.unknown().optional(),
});

export const PageLayoutSchema = z.object({
  components: z.record(z.string(), z.unknown()),
});

/** A column of a table view, as the table view served to the user lists it. */
export interface DataColumn {
  field: string;
  header?: string;
  type?: string;
  /**
   * A `@Localized` field, read as its texts by language, which the list
   * route neither sorts nor filters on.
   */
  localized?: true;
  sortable: boolean;
  filterModes: string[];
  /** No AI agent reads its values: its code or its workspace keeps it from AI. */
  redacted?: true;
}

/**
 * The route a `TableView.fromSource` table reads its rows from, and what that
 * route does itself with the list query: the browser does the rest.
 */
export interface DataSource {
  fetchUrl: string;
  search: boolean;
  sort: boolean;
  paginate: boolean;
  filter: boolean;
  /** The `PeriodSelector` the rows follow; the data tools send only a period the agent gives. */
  periodScope?: string;
}

/**
 * A table view of a page, with the list route its rows come from. `archive`
 * is set for a table in archive mode, `source` for a table over a module's
 * own route, `block` for a figure, a chart or a module's own block, whose
 * answer reads as rows.
 */
export interface DataTable {
  id: string;
  location: string;
  /** The table's caption, a translation key when it starts with `$`. */
  caption?: string;
  /** Whether an agent may search it: its route searches, and no field hidden from AI is among those it could match. */
  searchable: boolean;
  columns: DataColumn[];
  archive?: { canView: boolean };
  source?: DataSource;
  block?: DataBlock;
}

/** A data route as an exclusion or a declared source names it: its path, without a query string. */
export function routePath(route: string): string {
  const mark = route.indexOf(QUERY_MARK);
  return mark === -1 ? route : route.slice(0, mark);
}

/** A column whose values no AI agent reads: no sort, no filter. */
export function redactedColumn(column: DataColumn): DataColumn {
  return {
    field: column.field,
    header: column.header,
    type: column.type,
    sortable: false,
    filterModes: [],
    redacted: true,
  };
}

function sourceOf(source: z.infer<typeof SourceSchema>): DataSource {
  const capabilities = source.capabilities ?? {};
  return {
    fetchUrl: source.fetchUrl,
    search: capabilities.search === true,
    sort: capabilities.sort === true,
    paginate: capabilities.paginate === true,
    filter: capabilities.filter === true,
    periodScope: source.periodScope,
  };
}

/** The columns a table lists, and its row id when its code hides it from AI, since every row holds it. */
function listedColumns(columns: unknown[]): DataColumn[] {
  const listed: DataColumn[] = [];
  for (const entry of columns) {
    const column = ColumnSchema.safeParse(entry);
    if (!column.success) continue;
    const { data } = column;
    const field = data.accessorKey ?? data.id;
    const hidesRowId = data.ai === false && field === ROW_ID_FIELD;
    if (data.listable === false && !hidesRowId) continue;
    if (data.ai === false) {
      listed.push(
        redactedColumn({
          field,
          header: data.header,
          type: data.type?.id,
          sortable: false,
          filterModes: [],
        }),
      );
      continue;
    }
    const localized = data.localized === true;
    listed.push({
      field,
      header: data.header,
      type: data.type?.id,
      ...(localized && { localized }),
      sortable: data.enableSorting === true && !localized,
      filterModes:
        data.enableColumnFilter === false || localized
          ? []
          : (data.type?.compareModes ?? []),
    });
  }
  return listed;
}

/** Whether a column, listed or not, is kept from AI by its code. */
function hidesColumn(columns: unknown[]): boolean {
  return columns.some(
    (entry) => ColumnSchema.safeParse(entry).data?.ai === false,
  );
}

function tableOf(
  id: string,
  options: z.infer<typeof TableViewOptionsSchema>,
): DataTable {
  const columns = listedColumns(options.columns);
  const searchable =
    options.searchableByAi !== false && !hidesColumn(options.columns);
  if (options.source !== undefined) {
    const source = sourceOf(options.source);
    return {
      id,
      location: options.location,
      caption: options.caption,
      searchable: searchable && source.search,
      columns: columns.map((column) => ({
        ...column,
        sortable: column.sortable && source.sort,
      })),
      source,
    };
  }
  return {
    id,
    location: options.location,
    caption: options.caption,
    searchable: searchable && options.searchable === true,
    columns,
    archive:
      options.archiveMode === true
        ? { canView: options.rowActions?.showArchived === true }
        : undefined,
  };
}

interface ServedComponent {
  id: string;
  component: SerializedComponent;
}

/**
 * A component and every one under it, each named by the path of ids leading
 * to it. The chart in a card is left out: it draws the card's own answer.
 */
function* withDescendants(
  id: string,
  entry: unknown,
): Generator<ServedComponent> {
  const component = ComponentSchema.safeParse(entry).data;
  if (component === undefined) return;
  yield { id, component };
  if (drawsForItsChildren(component)) return;
  const children = z.array(ChildSchema).safeParse(component.children).data;
  for (const child of children ?? []) {
    yield* withDescendants(`${id}.${child.id}`, child.component);
  }
}

function tablesOf(
  { id, component }: ServedComponent,
  periods: PeriodSelectors,
): DataTable[] {
  if (component.componentName !== TABLE_VIEW_COMPONENT_NAME) {
    return blockTables(id, component, periods);
  }
  const options = TableViewOptionsSchema.safeParse(component.options);
  return options.success ? [tableOf(id, options.data)] : [];
}

/**
 * The table views of a page layout served to the user, and the blocks that
 * read as tables. The layout route has already left out every component the
 * user may not see.
 */
export function servedTables(
  layout: z.infer<typeof PageLayoutSchema>,
): DataTable[] {
  const served = Object.entries(layout.components).flatMap(([id, entry]) => [
    ...withDescendants(id, entry),
  ]);
  const periods = new Map<string, DefaultPeriod>(
    served.flatMap(({ component }) => {
      const selector = periodSelectorOf(component);
      return selector === undefined ? [] : [selector];
    }),
  );
  return served.flatMap((component) => tablesOf(component, periods));
}

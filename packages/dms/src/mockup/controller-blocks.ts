import {
  type BlockOptionSchema,
  type BlockTypeDescriptor,
  opaqueOption,
} from "@antelopejs/interface-dms/base/block-types";
import {
  type ColumnGroupConfig,
  TableView,
  type TableViewOptions,
  TableViewSchema,
  type TableViewSourceOptions,
} from "@antelopejs/interface-dms/base/table-view";
import { allowedKeysError } from "../validation";
import { describeSchema } from "@antelopejs/interface-dms/base/block-registry/internal/describe";
import { valuelessQuickFilters } from "@antelopejs/interface-dms/base/table-view/internal/validation";
import { z } from "zod";
import type { FixtureScope } from "./fixtures";
import type { JsonObject, MockupNode, MockupWarning } from "./model";
import { jsonObjectSchema, jsonPointer, zodIssues } from "./model";
import { userText } from "./warning-text";
import { rewriteLinkObject, rewriteLinks } from "./page-links";
import { paramFilterIssues, paramFilterOptions } from "./table-param-filters";
import {
  FIXTURE_ROWS_CAPABILITIES,
  rowsOf,
  type TableRows,
} from "./table-rows";
import {
  archiveActionIssues,
  archiveModeRowActions,
  type DrawnActions,
  ruleArchiveMode,
} from "./table-archive";
import { type FormGroups, tableFormOptions } from "./table-forms";
import { codeOnlyIssues } from "./table-row-actions";
import {
  describeFooterOption,
  footerIssues,
  footerSchema,
  serializeFooter,
} from "./table-footer";
import {
  buildColumn,
  COLUMN_DISPLAY_OPTION,
  COLUMN_TYPE_OPTIONS,
  columnSchema,
} from "./table-columns";
import {
  checkTableOptions,
  describeTableOptions,
  serializeTableOptions,
  strictTabsSchema,
  tableOptionsSchema,
} from "./table-options";
import { unknownKeyWarnings } from "./unknown-keys";
import { MATRIX_TYPE, matrix } from "./matrix-block";
import { RESOURCE_FORM_TYPE, resourceForm } from "./resource-form-block";

/**
 * How a mockup builds a block whose factory takes a controller class: what
 * its options are in a spec, and the node the preview draws from them.
 */
export interface ControllerBlock {
  /** The options a spec writes, described for the JSON Schema. */
  options(descriptor: BlockTypeDescriptor): Record<string, BlockOptionSchema>;
  /** Every key its options take, described or not, when it refuses any other. */
  optionKeys?: readonly string[];
  compile(node: MockupNode, pointer: string, scope: FixtureScope): MockupNode;
}

const capabilitiesSchema = z
  .object({
    search: z.boolean().optional(),
    sort: z.boolean().optional(),
    paginate: z.boolean().optional(),
    filter: z.boolean().optional(),
  })
  .strict();

export const TABLE_SOURCE_PICKED = {
  caption: true,
  layout: true,
  density: true,
  maxHeight: true,
  rowClick: true,
  pageSize: true,
  searchPlaceholder: true,
  searchShortcut: true,
  labelKey: true,
  customButtons: true,
  displays: true,
  defaultDisplay: true,
  mobileDisplay: true,
  card: true,
  expandable: true,
  tabs: true,
  quickFilters: true,
  defaultSort: true,
  pinnedRows: true,
  realtimeTopic: true,
  liveHold: true,
  queryParamFilters: true,
  routeParamFilters: true,
  rowIdKey: true,
  rowActions: true,
  footer: true,
  inlineEdit: true,
  archiveMode: true,
  archivedCountLabel: true,
} as const;

/** A group of a table's form fields, as `@ColumnGroup` declares it. */
const columnGroupSchema = z
  .object({
    label: z.string(),
    description: z.string().optional(),
    orientation: z.enum(["horizontal", "vertical"]).optional(),
    order: z.number().optional(),
  })
  .strict() satisfies z.ZodType<ColumnGroupConfig>;

const TABLE_VIEW_TYPE = "TableView";

/** `TableView.fromSource` options as a spec writes them. */
const tableSourceSchema = TableViewSchema.pick(TABLE_SOURCE_PICKED)
  .extend({
    fetchUrl: z.string(),
    fetchRowUrl: z.string().optional(),
    periodScope: z.string().optional(),
    capabilities: capabilitiesSchema.optional(),
    formContainer: TableViewSchema.shape.formContainer,
    columns: z.record(z.string(), columnSchema),
    footer: footerSchema.optional(),
    columnGroups: z.record(z.string(), columnGroupSchema).optional(),
    pagination: opaqueOption<TableViewOptions["pagination"]>().optional(),
    emptyStates: opaqueOption<TableViewOptions["emptyStates"]>().optional(),
    ...tableOptionsSchema.shape,
    tabs: strictTabsSchema.optional(),
  })
  .strict();

/** What the rows route does itself: it reads every parameter of the list query. */
type TableSource = z.infer<typeof tableSourceSchema>;

const DEFAULT_ROW_ID_KEY = "_id";

/**
 * A table's options with each `page:<id>` link rewritten: a link of a row
 * action passes the row's id, read at the table's `rowIdKey`. The spec pages
 * of `formContainer` are its forms', which {@link tableFormOptions} links.
 */
function linkedTableOptions(
  options: JsonObject,
  pointer: string,
  scope: FixtureScope,
): JsonObject {
  const { rowActions, formContainer, ...rest } = options;
  const linked = {
    ...rewriteLinkObject(rest, pointer, scope),
    ...(formContainer !== undefined && { formContainer }),
  };
  if (rowActions === undefined) return linked;
  const rowIdKey = z.string().catch(DEFAULT_ROW_ID_KEY).parse(options.rowIdKey);
  return {
    ...linked,
    rowActions: rewriteLinks(
      rowActions,
      `${pointer}/rowActions`,
      scope,
      `{{row.${rowIdKey}}}`,
    ),
  };
}

/**
 * The add, edit, details, archive and restore row actions the spec writes.
 * The interface's schema reads an absent action as on, which a mockup table,
 * read-only unless it asks, does not.
 */
function writtenActions(
  source: TableSource,
  written: JsonObject,
): DrawnActions {
  const actions = jsonObjectSchema.catch({}).parse(written.rowActions);
  const pick = <Key extends keyof DrawnActions>(key: Key) =>
    Object.hasOwn(actions, key) ? source.rowActions?.[key] : undefined;
  return {
    add: pick("add"),
    edit: pick("edit"),
    details: pick("details"),
    archive: pick("archive"),
    restore: pick("restore"),
  };
}

/** The row actions of the real `TableView` a mockup table never draws. */
const UNDRAWN_ACTIONS = ["duplicate", "delete", "copyLink"] as const;

/** A warning at each row action the spec turns on that a mockup table does not draw. */
function undrawnActionWarnings(
  written: JsonObject,
  pointer: string,
): MockupWarning[] {
  const actions = jsonObjectSchema.catch({}).parse(written.rowActions);
  return UNDRAWN_ACTIONS.flatMap((key) => {
    const action = Object.hasOwn(actions, key) ? actions[key] : undefined;
    const { isEnabled } = jsonObjectSchema.catch({}).parse(action);
    if (!action || isEnabled === false) return [];
    const path = `${pointer}/rowActions/${key}`;
    return [
      {
        path,
        message: `a mockup table draws no ${key} action: the built table does`,
        fix: `remove it, { "op": "remove", "path": "${path}" }`,
        ...userText(`The mockup draws no ${key} action`, "Remove it"),
      },
    ];
  });
}

/**
 * The options a table's archive mode adds beside its row actions, as the real
 * `TableView` serves them: the mode and the archive count's label. None
 * without `archiveMode`.
 */
function archiveModeOptions(source: TableSource): JsonObject {
  if (!source.archiveMode) return {};
  return {
    archiveMode: true,
    ...(source.archivedCountLabel !== undefined && {
      archivedCountLabel: source.archivedCountLabel,
    }),
  };
}

/** The groups of a table's form fields: each column's `group`, and the `columnGroups` declaring them. */
function formGroups(
  columns: TableSource["columns"],
  declared: TableSource["columnGroups"],
): FormGroups {
  return {
    ofColumn: new Map(
      Object.entries(columns).flatMap(([key, { group }]) =>
        group === undefined ? [] : [[key, group]],
      ),
    ),
    declared: new Map(Object.entries(declared ?? {})),
  };
}

function quickFilterWarnings(
  source: TableSource,
  columns: TableViewSourceOptions["columns"],
  pointer: string,
): MockupWarning[] {
  return valuelessQuickFilters(columns, source.quickFilters).map(
    ({ index, field, message }) => ({
      path: `${pointer}/quickFilters/${index}/field`,
      message: `TableView quickFilters: ${message}`,
      fix: `remove the quick filter, { "op": "remove", "path": "${pointer}/quickFilters/${index}" }, or point its field at a select, boolean, status or relation column`,
      ...userText(
        `Quick filter "${field}" has no values to pick`,
        "Use a select column, or remove it",
      ),
    }),
  );
}

function buildTable(
  source: TableSource,
  written: JsonObject,
  rows: TableRows,
  pointer: string,
  scope: FixtureScope,
): JsonObject | undefined {
  const columns: TableViewSourceOptions["columns"] = {};
  for (const [key, column] of Object.entries(source.columns)) {
    const at = `${pointer}${jsonPointer(["columns", key])}`;
    const built = buildColumn(column, key, at, scope);
    if (built.ok) columns[key] = built.column;
    else scope.issues.push(...built.issues);
  }
  if (Object.keys(columns).length !== Object.keys(source.columns).length) {
    return undefined;
  }
  const {
    kanban,
    grouped,
    views,
    tabsFrom,
    defaultDisplay,
    mobileDisplay,
    formContainer,
    archiveMode,
    archivedCountLabel: _archivedCountLabel,
    columnGroups,
    routeParamFilters,
    footer,
    inlineEdit,
    ...fromSource
  } = source;
  const actions = writtenActions(source, written);
  const checked = checkTableOptions(
    source,
    { written: source.columns, built: columns },
    pointer,
  );
  const issues = [
    ...checked.issues,
    ...paramFilterIssues(source, pointer, scope),
    ...footerIssues(footer, columns, pointer),
  ];
  if (issues.length > 0) {
    scope.issues.push(...issues);
    return undefined;
  }
  if (!archiveMode) scope.issues.push(...archiveActionIssues(actions, pointer));
  scope.warnings.push(
    ...quickFilterWarnings(source, columns, pointer),
    ...undrawnActionWarnings(written, pointer),
  );
  const ruled = archiveMode ? ruleArchiveMode(actions) : actions;
  try {
    const built = TableView.fromSource({
      ...fromSource,
      tabs: checked.tabs,
      fetchUrl: rows.url,
      capabilities: source.capabilities ?? FIXTURE_ROWS_CAPABILITIES,
      columns,
      footer: footer && {
        countLabel: footer.countLabel,
        hint: footer.hint,
        legend: footer.legend,
      },
    }).serializeSync();
    const where = `TableView.fromSource(${rows.url})`;
    const options = jsonObjectSchema.safeParse(
      JSON.parse(
        JSON.stringify({
          ...built.options,
          ...serializeTableOptions(source, where),
        }),
      ),
    );
    if (!options.success) return undefined;
    const forms = tableFormOptions(
      {
        rowActions: {
          add: ruled.add,
          edit: ruled.edit,
          details: ruled.details,
        },
        formContainer,
        columns,
        groups: formGroups(source.columns, columnGroups),
        rowIdKey: source.rowIdKey,
        rows,
      },
      pointer,
      scope,
    );
    const rowActions = jsonObjectSchema.safeParse(options.data.rowActions);
    const formActions = jsonObjectSchema.safeParse(forms.rowActions);
    return {
      ...options.data,
      ...forms,
      ...archiveModeOptions(source),
      ...(routeParamFilters && { routeParamFilters }),
      ...(inlineEdit !== undefined && { inlineEdit }),
      ...(footer && { footer: serializeFooter(footer) }),
      rowActions: {
        ...(rowActions.success && rowActions.data),
        ...(formActions.success && formActions.data),
        ...(archiveMode && archiveModeRowActions(ruled)),
      },
    };
  } catch (error) {
    scope.issues.push({
      path: pointer,
      message: error instanceof Error ? error.message : String(error),
      ...userText("The table cannot be built", "Check the table's options"),
    });
    return undefined;
  }
}

/**
 * `TableView.fromSource` over a fixture's rows, built by the real factory.
 * A table that does not build is emitted with its options as written, which
 * the preview shows as a block that needs a backend.
 */
const tableView: ControllerBlock = {
  optionKeys: Object.keys(tableSourceSchema.shape),
  options: (descriptor) => ({
    ...Object.fromEntries(
      Object.entries(descriptor.config).filter(([key]) =>
        Object.hasOwn(TABLE_SOURCE_PICKED, key),
      ),
    ),
    caption: {
      type: "string",
      optional: true,
      description:
        'The title of the table, such as "Orders". A mockup table needs one: without it, on a page with two or more tables, the real table moves its status tabs into the header and draws the views strip under them.',
    },
    fetchUrl: {
      type: "string",
      description: '"fixture:<key>" naming an array of row objects.',
    },
    columns: {
      type: "record",
      description: "The columns, keyed by row field.",
      values: {
        type: "object",
        keys: { type: "string", enum: Object.keys(columnSchema.shape) },
        properties: {
          name: { type: "string", optional: true },
          type: {
            type: "string",
            description: 'A data type id: "string", "number", "date"...',
          },
          sortable: { type: "boolean", optional: true },
          filterable: { type: "boolean", optional: true },
          order: { type: "number", optional: true },
          display: COLUMN_DISPLAY_OPTION,
          typeOptions: COLUMN_TYPE_OPTIONS,
          group: {
            type: "string",
            optional: true,
            description:
              "The id of the group the column's field joins in the add, edit and details forms, as @Column({ group }): the group's fields are gathered where its first column stands, under its columnGroups label, else its id.",
          },
        },
      },
    },
    columnGroups: {
      ...describeSchema(z.record(z.string(), columnGroupSchema)),
      optional: true,
      description:
        "Each form group's title and layout, by the id the columns' group names, as @ColumnGroup(id, config) declares it on a controller.",
    },
    capabilities: {
      type: "object",
      optional: true,
      description:
        "Defaults to search, sort, paginate and filter, all on: the rows route applies tabs, quick filters and column filters. A table that sets it keeps its own value, and tabs, quick filters, routeParamFilters and queryParamFilters need filter: true.",
    },
    ...paramFilterOptions(descriptor.config),
    ...(descriptor.config.formContainer && {
      formContainer: {
        ...descriptor.config.formContainer,
        description:
          'Where the forms of rowActions add, edit and details open. "modal", the default, or "drawer" draws a form over the columns: add and edit close on save and keep nothing, details shows the row read-only. Prefer it for details. A drawer slides in from the bottom, or from the right with direction: "right". "page" opens each form on a page of its own, for a long record or a long or sectioned form: by default a generated page holding the generated form, read-only for details, with a Cancel back to the table, which pages.new, pages.edit and pages.details may title with a displayName and a description, with no spec page to write; or, for a details page that adds something, such as KPIs or related lists, the spec page the entry names: { "urlSlug": "page:<id>", "customPage": true }, whose edit and details pages take a route, ":id", and receive the row\'s id. A ResourceForm on the details page is in mode "view", on the edit page in mode "edit".',
      },
    }),
    ...(descriptor.config.archiveMode && {
      archiveMode: {
        ...descriptor.config.archiveMode,
        description:
          'Archive mode, drawn as the real TableView draws it: a "Show archived" toggle above the rows, archive on the rows not archived and restore on the archived ones, edit only on the rows not archived. A row is archived when its isArchived field is true; a fixture whose rows have no isArchived gets the last quarter of its rows archived. rowActions archive and restore need it.',
      },
    }),
    footer: describeFooterOption(),
    ...describeTableOptions(),
  }),
  compile(node, pointer, scope) {
    const optionsAt = `${pointer}/options`;
    const written = linkedTableOptions(node.options ?? {}, optionsAt, scope);
    const rows = rowsOf(node, optionsAt, scope);
    const parsed = tableSourceSchema.safeParse(written, {
      error: allowedKeysError,
    });
    if (parsed.success) {
      scope.warnings.push(
        ...unknownKeyWarnings(
          TABLE_VIEW_TYPE,
          written,
          tableSourceSchema,
          optionsAt,
        ),
      );
    } else scope.issues.push(...zodIssues(optionsAt, parsed.error, written));
    const codeOnly = codeOnlyIssues(written, optionsAt);
    scope.issues.push(...codeOnly);
    const options =
      rows && parsed.success && codeOnly.length === 0
        ? buildTable(parsed.data, written, rows, optionsAt, scope)
        : undefined;
    return { ...node, options: options ?? written };
  },
};

/** The controller blocks a mockup can build, keyed by block type. */
export const CONTROLLER_BLOCKS = new Map<string, ControllerBlock>([
  [TABLE_VIEW_TYPE, tableView],
  [RESOURCE_FORM_TYPE, resourceForm],
  [MATRIX_TYPE, matrix],
]);

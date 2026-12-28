import { InterfaceFunction } from "@antelopejs/interface-core";
import type { CategoryRef, PageRef } from "./addressing";
import type { MutationOpts, OpResult } from "./results";
import type { ConfigObject, DataTypeValue } from "./values";

/**
 * A resource's stable ref — its `name`, e.g. `"product"`. It is in kebab case:
 * `"order-line"` for a resource created as `OrderLine`. The ref of a mapped
 * relation is `<connection>/<schema>/<name>`.
 */
export type ResourceRef = string;

/** A field's address within a resource: `<resourceRef>#<fieldName>`. */
export type FieldPath = string;

/** The absolute paths of the files a resource is composed of. */
export interface ResourceFiles {
  /** Declares the table class and the model. */
  database: string;
  /** Declares the DataAPI controller, which serves the table over HTTP. */
  dataApi: string;
  /** The barrel that exports the two others. */
  index: string;
}

/**
 * A cell display of the TableView, as `@Column({ display })` takes it: the id
 * of one of the DMS's `DefaultDisplays` (`identity`, `two_line`,
 * `status_pill`, …) and the options of its class. It is written as
 * `new DefaultDisplays.<Class>(options)`.
 */
export interface CellDisplay {
  /** The display's id, as `@RegisterDisplay` names it. */
  type: string;
  /** The options of the display's class, checked against them before a write. */
  options?: ConfigObject;
}

/** How the TableView presents a column, as the `@Column` options of the same names take it. */
export interface ColumnPresentation {
  /** The column's help text. */
  description?: string;
  /** The id of the `@ColumnGroup` the column's form field joins. */
  group?: string;
  /** Whether the grid shows the column before the person picks columns. Default true. */
  isVisible?: boolean;
  /** Default width of the grid column, in px. */
  size?: number;
  /** Wrap grid cell content without a line limit. */
  cellWrap?: boolean;
  /** How table cells draw the value, in place of its data type's rendering. */
  display?: CellDisplay;
}

/**
 * A patch of a field's aspects: each one sent replaces the one written, and a
 * presentation option sent as `null` is removed.
 */
export type FieldAspectsPatch = Omit<
  Partial<FieldAspects>,
  keyof ColumnPresentation
> & {
  [Key in keyof ColumnPresentation]?: ColumnPresentation[Key] | null;
};

/** The title and layout of a group of form fields, as `@ColumnGroup(id, config)` takes them. */
export interface ColumnGroupSpec {
  /** Heading of the group; an empty one is refused. `$`-prefixed: an i18n key. */
  label: string;
  /** Text under the heading. `$`-prefixed: an i18n key. */
  description?: string;
  /** How the fields of the group are laid out, `horizontal` by default. */
  orientation?: "horizontal" | "vertical";
  /**
   * The groups giving an order trade places among themselves, lowest first. A
   * group without one, or a field outside every group, keeps its place.
   */
  order?: number;
}

/** The column groups to write on a resource, by id: `null` removes the group's `@ColumnGroup`. */
export type ColumnGroupsPatch = Record<string, ColumnGroupSpec | null>;

/**
 * The semantic aspects of a resource field. The engine maps these to the paired
 * `@Field`/`@Index` (Table) and `@Select`/`@Listable`/`@Column`/`@Access`/…
 * (DataAPI) decorator stacks; the consumer never touches raw decorators.
 */
export interface FieldAspects extends ColumnPresentation {
  /**
   * The field's DataType value, e.g. `{ $dataType: "string" }`. A `price` states
   * its `unit` in `config`: `minor` for whole minor units, or `major`.
   */
  dataType: DataTypeValue;
  /** Column header label; defaults to the field name. */
  label?: string;
  /** Listed by the DataAPI's list route (`@Listable`). Default true. */
  listable?: boolean;
  /** Offered to relation pickers by the select route (`@Select`). */
  selectable?: boolean;
  /** Full-text searchable. */
  searchable?: boolean;
  /** Sortable in the TableView. */
  sortable?: boolean;
  /**
   * Column-filterable in the TableView. Never on an archive field: the filter
   * `@ArchiveField` registers serves it, and `TableView` refuses another.
   */
  filterable?: boolean;
  /**
   * Field access mode. Default `"readwrite"`. A resource's structure leaves it
   * out for a field whose `@Access` is another one: write-only, a mode per
   * route, or none, which gives no access.
   */
  access?: "read" | "readwrite";
  /** Whether the field is required. Default false → `@Optional()`. */
  required?: boolean;
  /**
   * Whether the Table column is indexed. When a field is created, defaults to
   * true for `relation`, `cascader_relation` and `tree` fields and to false
   * otherwise.
   */
  indexed?: boolean;
  /** The `@Column` display order. */
  order?: number;
  /** Included in the resource's CSV export (`@Exported`). */
  exported?: boolean;
  /** The boolean column archiving marks (`@ArchiveField`). */
  archiveField?: boolean;
  /** Routes the field is mandatory on, e.g. `["new", "edit"]` (`@Mandatory`). */
  mandatory?: string[];
  /**
   * How the column is declared on the Table, as it stands: the `@Field(...)`
   * argument and the TypeScript type. Only a handful of DataTypes map to a
   * database type, so a field the builder did not write keeps its own
   * declaration instead of being narrowed to the `string` fallback.
   */
  dbField?: {
    field: string;
    ts: string;
    optional?: boolean;
    /**
     * The Table decorators the builder does not model — `@Localized()` and
     * anything else its author put there — carried verbatim. Dropping one
     * changes how the column is stored, so it is never re-derived.
     */
    decorators?: string[];
  };
  /**
   * The `@Column` options the builder does not model, such as `defaultValue`,
   * or one it models that is written as code it cannot evaluate. They are read
   * back and written again untouched, so configuring a field never silently
   * drops what the builder did not put there.
   */
  columnExtras?: ConfigObject;
}

/** A field in a `CreateResource`/`AddField` request. */
export interface FieldSpec extends FieldAspects {
  /**
   * Field name — immutable; rename = `RemoveField` + `AddField`. A name in the
   * catalog's `reservedFieldNames` is `invalid_config`.
   */
  name: string;
}

/**
 * A route a resource's DataAPI exposes. Selecting a subset lets a resource serve
 * only the endpoints it needs (e.g. a singleton edit form wants `["get", "edit"]`
 * and no list/create/delete). Each name maps to the paired `TableViewRoutes`
 * members the engine emits:
 *
 * - **`list`** — the paginated table listing (`list`, `count`, `countBatch` and
 *   `summary`).
 * - **`get`** — read a single row (detail / view).
 * - **`create`** — create a row (`new`), and import the rows of a CSV file (`import`).
 * - **`edit`** — update a row.
 * - **`delete`** — delete a row.
 * - **`select`** — option lists for relation pickers that reference this resource.
 * - **`archive`** — soft delete + undo (`archive` + `restore`).
 * - **`export`** — CSV/export endpoints (`exportStart`/`exportStatus`/`exportDownload`).
 */
export type ResourceRoute =
  | "list"
  | "get"
  | "create"
  | "edit"
  | "delete"
  | "select"
  | "archive"
  | "export";

/**
 * Where a resource's `<name>/` folder is placed, and which barrel re-exports it.
 * The nearest ancestor barrel to the resolved folder is wired (the root barrel is
 * the ultimate fallback), so a relative import chain to `src/index.ts` is kept.
 *
 * - **Omitted** — a `<name>/` folder at the src root (`src/<name>/`), as before.
 * - **A `dir` string** — an explicit folder relative to the src root; the resource
 *   lands at `src/<dir>/<name>/`. Must stay within the src tree.
 * - **`{ category }`** — the source folder of that category (mirrors page
 *   placement): `src/<category-dir>/<name>/`. A root category falls back to the
 *   src root.
 * - **`{ page }`** — nested inside that page's feature folder:
 *   `src/<page-dir>/<name>/`, so the page imports `./<name>/data-api`.
 *
 * A `dir` that leaves the src tree, an unknown category and an unknown page are
 * `invalid_config`.
 */
export type ResourceLocation =
  | string
  | { category: CategoryRef }
  | { page: PageRef };

/**
 * Input for `CreateResource`. Creates a `<name>/` folder (see `location`) and
 * wires the nearest barrel.
 */
export interface CreateResourceInput {
  /**
   * Unique resource name — duplicate → `duplicate_name`, and so is a target
   * folder that exists. A name with no letter or digit is `invalid_config`.
   *
   * Every generated name comes from it: `product` gives the table class
   * `Product`, the model `ProductModel`, the controller `productDataAPI` on
   * `/api/product`, and the table `products`. A name whose table the DMS or
   * another resource already uses, such as `user`, is `invalid_config`.
   */
  name: string;
  /** DB schema; defaults to `CORE_SCHEMA_NAME` (`dms-core`). */
  schema?: string;
  fields: FieldSpec[];
  /** `@Fixture` seed rows; each row must supply its own `_id`. */
  seeds?: ConfigObject[];
  /** File placement; omit for `src/<name>/`. */
  location?: ResourceLocation;
  /**
   * Which DataAPI routes to expose. Omit for the full set (list/get/create/edit/
   * delete/select/archive/export); pass a subset to serve only those endpoints —
   * an omitted route's HTTP endpoint is simply not registered. Must be non-empty
   * when provided, else `invalid_config`.
   */
  routes?: ResourceRoute[];
  /**
   * The project module to write into, by its id in the project configuration. Unset, the
   * project's own module. A module is one of the project's local modules with an `src/index.ts`;
   * what it writes may only use declarations from that same module.
   */
  module?: string;
}

/**
 * A field as reported by `GetResourceStructure`. Aspects are present for
 * cleanly-reversed fields; an `opaque` field, whose code the builder cannot
 * read, such as an unknown decorator, carries only `name` + `opaqueReason`.
 */
export interface ResourceFieldStructure extends Partial<FieldAspects> {
  name: string;
  /** True when the field's decorator stack could not be reversed. */
  opaque?: boolean;
  /**
   * Set when `opaque === true`: what the builder could not read, such as an
   * unsupported decorator or a missing `@Column`.
   */
  opaqueReason?: string;
}

/** A resource's full structure. `version` is a content hash of both files. */
export interface ResourceStructure {
  ref: ResourceRef;
  /** The table class, such as `Product`. */
  className: string;
  tableName: string;
  /** Base route of the DataAPI, such as `/api/product`. */
  route: string;
  /** The database schema the table is registered in, `dms-core` by default. */
  schema: string;
  files: ResourceFiles;
  /**
   * In the order the DataAPI controller declares them, without the `_id` and
   * `model` members every resource has.
   */
  fields: ResourceFieldStructure[];
  /** The `@ColumnGroup` decorators of the DataAPI controller, by id, when it has any. */
  columnGroups?: Record<string, ColumnGroupSpec>;
  /**
   * The exposed DataAPI routes when the resource serves a subset; omitted when it
   * serves the full set (`TableViewRoutes.All`). Best-effort — absent for a
   * hand-edited route map the engine could not map back to semantic names. Empty
   * for a relation mapped for stats only, which serves no route.
   */
  routes?: ResourceRoute[];
  version: string;
}

/** A lightweight resource listing entry. */
export interface ResourceSummary {
  ref: ResourceRef;
  /** The table class, such as `Product`. */
  className: string;
  tableName: string;
  /** Base route of the DataAPI, such as `/api/product`. */
  route: string;
  /** Counts `_id` too, which `ResourceStructure.fields` leaves out. */
  fieldCount: number;
  /** As the `ResourceFiles` of the same names, without the barrel. */
  files: { database: string; dataApi: string };
  /** The project module the resource lives in, when it is not the project's own. */
  sourceModule?: string;
}

/** Options for `DeleteResource`. */
export interface DeleteResourceOpts extends MutationOpts {
  /**
   * Keep the resource's database table data. By default `DeleteResource` also
   * deletes every row of the resource's table (so a later resource reusing the
   * name/table re-seeds cleanly instead of inheriting stale documents), except
   * the rows of each tenant when its schema is per-tenant; set `true` to leave
   * the data in place.
   */
  keepData?: boolean;
}

/**
 * Writes a resource: its table class and model, its DataAPI controller, and the
 * barrel that exports them. In a module mapped onto an external database it is
 * `invalid_config`, since no table is created there: `MapResources` maps a
 * relation instead.
 */
export const CreateResource =
  InterfaceFunction<
    (
      input: CreateResourceInput,
    ) => Promise<OpResult<{ ref: ResourceRef; files: ResourceFiles }>>
  >();
/** The resource fields `ConfigureResource` may patch. */
export interface EditableResourceMeta {
  /**
   * Which DataAPI routes the resource exposes. Replaces the current set, so
   * pass the whole list; omit the field to leave it alone.
   */
  routes?: ResourceRoute[];
}

/**
 * Patch a resource's DataAPI surface. Only what a route map can express is
 * patchable — a resource's fields are edited with `AddField`/`ConfigureField`.
 * Empty `routes` are `invalid_config`, and so are write routes on a relation
 * mapped from a connection with `read` access. A controller with no route map is
 * `unsupported`.
 *
 * The map keeps its custom keys, a spread that adds only custom keys, and a
 * handler written by hand for a route still in the list. A handler for a route
 * that leaves the list goes with it. A computed map, a constant that holds custom
 * members, and a spread that serves a `ResourceRoute` are `unsupported`.
 */
export const ConfigureResource =
  InterfaceFunction<
    (
      ref: ResourceRef,
      patch: EditableResourceMeta,
      opts?: MutationOpts,
    ) => Promise<OpResult>
  >();

/**
 * Delete a resource's files and, unless `keepData`, its table rows. Refused
 * with `referential_integrity` while another resource references it (a
 * relation field pointing at it); `blockedBy` lists those resources.
 *
 * Every import of the resource is removed too, and its folder once empty. When
 * the rows could not be deleted, the call succeeds with a `data_not_dropped`
 * warning, and so does the deletion of a resource in a per-tenant schema: the
 * rows of each tenant are left in place. The rows of a relation mapped from an
 * external database are kept, with a `data_kept` warning.
 */
export const DeleteResource =
  InterfaceFunction<
    (ref: ResourceRef, opts?: DeleteResourceOpts) => Promise<OpResult>
  >();
/**
 * Adds a field to the table class and to the DataAPI controller. A name either
 * already declares is `duplicate_name`. A resource mapped from an external
 * database is `invalid_config`, since its columns belong to that database.
 */
export const AddField =
  InterfaceFunction<
    (
      ref: ResourceRef,
      field: FieldSpec,
      opts?: MutationOpts,
    ) => Promise<OpResult<{ path: FieldPath }>>
  >();
/**
 * Writes a field again from its current aspects with `patch` over them, and keeps
 * its comments. An opaque field is `opaque_target`.
 *
 * The table's file changes only when the patch sets `dataType` or `indexed`. A
 * `dataType` sent also resets how the column is declared (`dbField`), and a
 * `price` sent without a `unit` keeps the one written. A `dbField` in the patch
 * is not written, and is `invalid_config` on a resource mapped from an external
 * database.
 */
export const ConfigureField =
  InterfaceFunction<
    (
      path: FieldPath,
      patch: FieldAspectsPatch,
      opts?: MutationOpts,
    ) => Promise<OpResult>
  >();
/**
 * Write or remove the class-level `@ColumnGroup` decorators of a resource's
 * DataAPI controller. A group sent replaces the one of the same id; `null`
 * removes it. Groups left out stay as they are.
 */
export const ConfigureColumnGroups =
  InterfaceFunction<
    (
      ref: ResourceRef,
      groups: ColumnGroupsPatch,
      opts?: MutationOpts,
    ) => Promise<OpResult>
  >();
/**
 * Removes a field, an opaque one too, from the table class and the DataAPI
 * controller. The rows already stored are not changed.
 */
export const RemoveField =
  InterfaceFunction<
    (path: FieldPath, opts?: MutationOpts) => Promise<OpResult>
  >();
/** The resources the source of the project and of its local modules declares. */
export const ListResources =
  InterfaceFunction<() => Promise<ResourceSummary[]>>();
/** Reads a resource back from its files. */
export const GetResourceStructure =
  InterfaceFunction<
    (ref: ResourceRef) => Promise<OpResult<ResourceStructure>>
  >();

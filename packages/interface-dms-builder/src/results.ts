import type { BlockPath } from "./addressing";

/** A single file mutation staged by an operation. */
export interface FileChange {
  /** Absolute path of the file, or of a deleted folder. */
  path: string;
  kind: "create" | "modify" | "delete";
  /**
   * The change as unified diff hunks (`@@ -a,b +c,d @@`, then lines prefixed with a space, `-`
   * or `+`), with no file headers; empty for a deleted file or folder.
   * `binary file, <size> bytes` for a file written as bytes, such as an image.
   */
  diff: string;
}

/** A config validation failure, addressed by a JSON pointer. */
export type ValidationIssue = {
  /**
   * A JSON pointer into the operation's input, such as `/where/0/op`. Empty when
   * the failure is not tied to one key. `AddQuery` and `ConfigureQuery` point
   * into the query's `params`, except for `/name`, `/endpoint`, `/compare` and
   * `/template`.
   */
  pointer: string;
  /** What is wrong, for a person. It often names the operation that lists the valid values. */
  message: string;
};

/**
 * A TypeScript diagnostic from the in-memory typecheck gate. A relative import
 * of a file that belongs to another module is reported the same way, with a
 * message that names that module.
 */
export type TypecheckError = {
  /** Absolute path; not always a file the operation wrote, as the whole project is checked. */
  file: string;
  /** Counted from 1; 0 when the diagnostic has no line. */
  line: number;
  message: string;
};

/** A query on the page was taken over by hand, so the draft left it alone. */
type QueryOpaqueCode = "query_opaque";

/** A query the draft dropped is still read by a block, so it was kept. */
type QueryKeptCode = "query_kept";

/** A page moved category, so its route changed and old links break. */
type RouteChangedCode = "route_changed";

/** A mapped resource was deleted; its rows belong to the external database and were kept. */
type DataKeptCode = "data_kept";

/** A mapped relation's tables were written, but its TableView page could not be. */
type PageNotWrittenCode = "page_not_written";

/** A relation the module maps is no longer in the database, or the role can no longer see it. */
type RelationMissingCode = "relation_missing";

/** An SVG logo had scripts, event handlers or external references removed. */
type SvgSanitizedCode = "svg_sanitized";

/** A logo file an earlier builder wrote stays in the layer's `public/`: the design holds its copy. */
type LogoLeftInPublicCode = "logo_left_in_public";

/** The app config sets `branding.logo` in code the builder does not rewrite, so its logos stay there. */
type LogoSetInCodeCode = "logo_set_in_code";

/**
 * A relation was mapped without the `display` of its text columns, and neither a profile nor
 * an analysis was there to propose a badge from, so those columns were written plain.
 */
type DisplayNotProposedCode = "display_not_proposed";

/**
 * The mapping was written, but the module it was written into did not load again afterwards:
 * it was unloaded and did not start within the wait, or the runtime does not report it active.
 * The message names the module; the backend log holds the error.
 */
type ModuleNotLoadedCode = "module_not_loaded";

/**
 * A setting the page held no longer holds, because another change removed what it needed, such
 * as a default display the table no longer offers.
 */
type SettingDroppedCode = "setting_dropped";

/** A relation of a batch was left out because one of its choices was refused; the others were written. */
type RelationSkippedCode = "relation_skipped";

/** A relation asked writable was mapped read-only, because the database account may not insert, update or delete its rows. */
type RelationReadOnlyCode = "relation_read_only";

/** A column display was not written because it does not suit the column; the column is written plain. */
type DisplayDroppedCode = "display_dropped";

/** A column was marked filterable or sortable because a view, footer figure, tab or grouping needs it. */
type FieldFlagSetCode = "field_flag_set";

/** A relation's label was changed to one the generated code can read, or dropped when no column offers it. */
type LabelChangedCode = "label_changed";

/** A page was created without a description, so its menu entry and header show none. */
type PageDescriptionMissingCode = "page_description_missing";

/** A non-fatal advisory attached to an otherwise successful operation. */
export interface OpWarning {
  /**
   * What happened. The named codes say it above their types; the others are:
   *
   * - `index_clamped`: `AddBlock` or `MoveBlock` got an index outside the
   *   siblings, so the block went to the nearest end.
   * - `datatype_fallback`: the builder maps the DataType of a field to no
   *   database type, so the column is declared a string, or a query filter
   *   compares it as one.
   * - `data_not_dropped`: `DeleteResource` deleted the source files but could
   *   not delete the rows of the table, which may remain.
   *
   * `GetMapping` raises `relation_missing`, `UpdateDesign` the logo and SVG
   * codes, and `MapResources` the codes about a mapped relation, its columns or
   * its module. `ConfigureTableView` also raises `setting_dropped` and
   * `field_flag_set`.
   */
  code:
    | QueryOpaqueCode
    | QueryKeptCode
    | "index_clamped"
    | "datatype_fallback"
    | "data_not_dropped"
    | RouteChangedCode
    | DataKeptCode
    | PageNotWrittenCode
    | RelationMissingCode
    | SvgSanitizedCode
    | LogoLeftInPublicCode
    | LogoSetInCodeCode
    | DisplayNotProposedCode
    | ModuleNotLoadedCode
    | SettingDroppedCode
    | RelationSkippedCode
    | RelationReadOnlyCode
    | DisplayDroppedCode
    | FieldFlagSetCode
    | LabelChangedCode
    | PageDescriptionMissingCode;
  message: string;
}

/**
 * The scope a duplicate name collides within, which says what to rename.
 *
 * - `page`: a top-level block of the page, or the route of another page.
 * - `siblings`: another child of the same container block.
 * - `category`: another category.
 * - `resource`: another resource, or another field of the resource.
 * - `query`: a member of the page's class, a route path the page already serves
 *   (`name` then holds the endpoint), or a member of the resource's model.
 * - `module`: no operation answers it.
 */
export type DuplicateScope =
  | "page"
  | "siblings"
  | "category"
  | "resource"
  | "query"
  | "module";

/**
 * Every way an operation can fail.
 *
 * - `not_found`: `ref` is a page, category, block, resource, field or query that
 *   does not exist. List them again for a valid ref.
 * - `duplicate_name`: `name` is already taken within `scope`. Choose another.
 * - `invalid_config`: the input did not validate. Correct each of `issues`.
 * - `opaque_target`: the target exists, but the builder cannot rewrite its code.
 *   `path` is a `FieldPath` for a field and a `QueryRef` for a query. A person
 *   changes that code by hand.
 * - `unsupported`: the engine does not handle the request as sent. `detail` says
 *   why, for a person: show it, or change the request.
 * - `referential_integrity`: `blockedBy` lists the refs that still depend on what
 *   the call would delete. Change or delete those first.
 * - `stale`: the source is not the one `expectedVersion` was read from, or it
 *   changed on disk while the operation ran. `ref` is the file's path for a page
 *   or a design, and the resource's ref for a resource. When a change landed
 *   while a page, resource or project configuration operation ran, `ref` is the
 *   path of the changed file and `currentVersion` the hash of that file alone.
 *   Read the structure again and decide again before a retry.
 * - `typecheck_failed`: the edit would not compile, so nothing was written.
 *   `diagnostics` cover the whole project, not only the files edited.
 */
export type BuilderError =
  | { code: "not_found"; ref: string }
  | { code: "duplicate_name"; name: string; scope: DuplicateScope }
  | { code: "invalid_config"; issues: ValidationIssue[] }
  | { code: "opaque_target"; path: BlockPath }
  | { code: "unsupported"; detail: string }
  | { code: "referential_integrity"; blockedBy: string[] }
  | { code: "stale"; ref: string; currentVersion: string }
  | { code: "typecheck_failed"; diagnostics: TypecheckError[] };

/**
 * The result of a builder operation. On success, carries the staged changes. An
 * expected failure, such as an unknown ref, is answered with `ok: false` and not
 * thrown.
 *
 * `changes` has one entry per file and is empty for a read. `warnings` is absent
 * when there are none.
 */
export type OpResult<T = void> =
  | { ok: true; data: T; changes: FileChange[]; warnings?: OpWarning[] }
  | { ok: false; error: BuilderError };

/**
 * Optional trailing options for version-checked mutations. The creations of a
 * page, a category, a resource and a frontend layer, `ConfigureCategory`,
 * `DeleteCategory`, and the operations on the project and its databases do not
 * accept them.
 */
export interface MutationOpts {
  /**
   * The page or resource structure's `version` last read → `stale` on mismatch.
   * `UpdateDesign` takes the design structure's. Without it, a change made since
   * the caller's read is not noticed.
   */
  expectedVersion?: string;
}

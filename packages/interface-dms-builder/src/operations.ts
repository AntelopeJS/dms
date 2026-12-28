import { InterfaceFunction } from "@antelopejs/interface-core";
import type { BlockPath, CategoryRef, PageRef } from "./addressing";
import type { BlockCatalog, DataSourceDescriptor } from "./catalog";
import type { ResourceRef } from "./resources";
import type { MutationOpts, OpResult } from "./results";
import type {
  CategorySummary,
  EditableCategoryMeta,
  EditablePageMeta,
  PagePermission,
  PageStructure,
  PageSummary,
} from "./structure";
import type { ConfigObject } from "./values";

/** What `RefreshSourceIndex` keeps. Omit it to drop the source index and the catalog. */
export interface RefreshScope {
  /**
   * Any page keeps the cached block catalog. The source index is dropped whole
   * all the same, not for this page alone.
   */
  page?: PageRef;
}

/** Input for `CreatePage`. Attaches to an EXISTING category only in v1. */
export interface CreatePageInput {
  /**
   * Unique route id/slug — duplicate → `duplicate_name`. Lowercase letters,
   * digits and single dashes, else `invalid_config`.
   */
  name: string;
  /** The label the menu shows, written as sent. A text starting with `$` is an i18n key. */
  displayName: string;
  /** The category the page goes in; an unknown one is `not_found`. */
  category: CategoryRef;
  /** The icon the menu shows beside the page, by name, such as `i-ph-chart-line`. */
  icon?: string;
  /**
   * Sorts the page among the others of its category, lowest first. A page
   * without one sorts as 0, and equal orders sort by display name.
   */
  order?: number;
  /**
   * What the page is for; its menu entry and its header show it. Without one,
   * the result warns `page_description_missing`.
   */
  description?: string;
  /**
   * Changes parts of the permission that guards the page. The DMS registers one
   * for every page, with the page's id, `displayName` and `icon`.
   */
  permission?: PagePermission;
  /**
   * Override the default category-relative placement with an explicit folder
   * relative to the src root; the page lands at `src/<dir>/<name>/page.ts` and
   * the nearest barrel is wired. Must stay within the src tree, else
   * `unsupported`.
   *
   * Left out, the page goes to `<category folder>/<name>/page.ts` when the
   * project declares the category with an `index.ts` beside it, and to
   * `src/<name>.ts` otherwise.
   */
  dir?: string;
  /**
   * The project module to write into, by its id in the project configuration. Unset, the
   * project's own module. A module is one of the project's local modules with an `src/index.ts`;
   * what it writes may only use declarations from that same module.
   *
   * Unset with a `category` that is the root another local module registers, the page goes into
   * that module. A category declared in another module than the one written into is
   * `invalid_config`.
   */
  module?: string;
}

/** Input for `CreateCategory`. */
export interface CreateCategoryInput {
  /**
   * Last segment of the category's ref. Lowercase letters, digits and single
   * dashes, else `invalid_config`; a name already taken is `duplicate_name`. A
   * section cannot be named `pages`, `modules` or `settings`.
   */
  name: string;
  /** The label the menu shows, written as sent. A text starting with `$` is an i18n key. */
  displayName: string;
  /** The category it goes under, the root `pages` by default; an unknown one is `not_found`. */
  parent?: CategoryRef;
  /** The icon the menu shows beside the category, by name, such as `i-ph-folder`. */
  icon?: string;
  /** Its place among its siblings in the menu, lowest first. */
  order?: number;
  /** As `CreatePageInput.module`. */
  module?: string;
  /**
   * Writes a sidebar section (`RootCategory`): a header at the top of the
   * sidebar, beside Pages, listing the pages created in it. Its ref is its
   * name. A section takes no `parent`, else `invalid_config`.
   */
  section?: boolean;
  /**
   * `"footer"` pins the section in the sidebar footer, above Modules, instead
   * of the scrolling menu. Needs `section: true`, else `invalid_config`: a
   * category folded under a parent has no footer.
   */
  placement?: "footer";
}

/** Input for `AddBlock`. */
export interface AddBlockInput {
  /** The page to add to. `parent` is resolved on it, whatever page that path names. */
  page: PageRef;
  /**
   * Omit = top-level static; else must be an editable container. An opaque one
   * is `opaque_target`.
   */
  parent?: BlockPath;
  /** The container slot the block fills. Ignored for a top-level block. */
  slot?: string;
  /**
   * Position among siblings; default = append. One out of range is moved to the
   * nearest end, with an `index_clamped` warning.
   */
  index?: number;
  /**
   * An identifier, such as `myCard`, else `invalid_config`. A top-level one
   * cannot start with `_`, which a page leaves out of its blocks. Unique among
   * siblings, else `duplicate_name`.
   */
  name: string;
  /**
   * Child metadata emitted alongside `slot` in the third argument of `.child()`
   * — `{ colSpan: 2 }` for a grid child. Ignored for a top-level block.
   */
  meta?: ConfigObject;
  /** A block type from the catalog; an unknown one is `unsupported`. */
  type: string;
  /** The block's options. A value that is not plain JSON takes an encoding of `ConfigValue`. */
  config: ConfigObject;
  /**
   * Required for controller-leading block types (catalog `controllerArg: true`,
   * e.g. `TableView`): the resource whose DataAPI class is the leading argument.
   * The engine emits it as the imported class identifier. Rejected for other
   * block types. Both mismatches are `invalid_config`.
   */
  controller?: ResourceRef;
}

/** Destination for `MoveBlock`. */
export interface MoveDest {
  /**
   * The container to move the block into. Without it, the move is
   * `unsupported`. It is resolved on the page of the moved block, whatever page
   * the path names.
   */
  parent?: BlockPath;
  /** Not read: the block keeps its own slot and child metadata. */
  slot?: string;
  /**
   * Position among the destination's children once the block is taken out. One
   * out of range is moved to the nearest end, with an `index_clamped` warning.
   */
  index: number;
}

/** Options for a write of block options: `AddBlock`, `ConfigureBlock` and `ComposePage`. */
export interface BlockWriteOpts extends MutationOpts {
  /**
   * The write is made for an agent. It is refused with `invalid_config`, and
   * writes nothing, when the options it writes send a request outside the
   * page's data API (a resource's DataAPI endpoint) or hold a link that would
   * run a script. The options are judged as the builder writes them, after the
   * version check: a `ConfigureBlock` patch on the options it merges into, a
   * `ComposePage` block with its query's route in the option `query.into`
   * names.
   *
   * A TableView's `kanban` or `grouped` display that its registration would
   * throw on is refused too. The pointers start with `/config` in `AddBlock`,
   * `/patch` in `ConfigureBlock` and `/blocks/0/config` in `ComposePage`. A
   * patch that touches a URL of a block whose options the builder cannot read
   * is refused at `/path`.
   *
   * A `fetchUrl` read with GET is not judged. `$expr` is refused only in a URL
   * that is judged, so a caller that must refuse it elsewhere does so before
   * the call.
   */
  agent?: boolean;
}

/** Options for `ConfigureBlock`. */
export interface ConfigureBlockOpts extends BlockWriteOpts {
  /** Replace the whole options object instead of merging. */
  replace?: boolean;
  /**
   * Patch the block's child metadata (`slot`, `colSpan`, …) as well. A key set
   * to `undefined` is removed. Rejected as `unsupported` on a top-level block,
   * which has no `.child()` call to carry it.
   */
  meta?: ConfigObject;
}

/** The pages the source of the project and of its local modules declares, as the files stand now. */
export const ListPages = InterfaceFunction<() => Promise<PageSummary[]>>();
/**
 * The categories the source of the project and of its local modules declares, and
 * the DMS's own that this source names, such as `settings` once a page is put in it.
 * One no file names yet, such as `pages` in an empty project, is absent, and
 * `CreatePage` answers `not_found` for it.
 */
export const ListCategories =
  InterfaceFunction<() => Promise<CategorySummary[]>>();
/**
 * The block types and data types the builder can write, answered as the catalog
 * itself, not an `OpResult`. The answer is cached until `RefreshSourceIndex` is
 * called without a `page`.
 */
export const GetCatalog = InterfaceFunction<() => Promise<BlockCatalog>>();

/**
 * The sources a developer declared beside their own routes, answered as the
 * list itself, not an `OpResult`. `response` keeps only the sources whose
 * `responseKind` equals it, which are those a given block can read.
 *
 * Separate from the catalog because they come and go with module loads, and a
 * caller asking for them wants what is registered now.
 */
export const ListDataSources =
  InterfaceFunction<(response?: string) => Promise<DataSourceDescriptor[]>>();
/** Reads the metadata, the block tree and the queries of a page from its file. */
export const GetPageStructure =
  InterfaceFunction<(ref: PageRef) => Promise<OpResult<PageStructure>>>();

/**
 * Drops the builder's index of the project's source and, without `scope.page`,
 * its block catalog (e.g. after a dms-assistant Code mode excursion). The call
 * reads nothing: the next read scans the whole project again.
 *
 * A read rescans by itself when a file it scanned before has changed or is gone.
 * It misses a new file that no scanned file imports yet, and a change to the
 * components the catalog describes.
 */
export const RefreshSourceIndex =
  InterfaceFunction<(scope?: RefreshScope) => Promise<void>>();

/**
 * Writes a page file and wires it into the nearest `index.ts` barrel. The page
 * uses `DefaultLayout({ fullWidth: true })`. A project with no barrel to wire is
 * `unsupported`. `filepath` is the absolute path of the file.
 */
export const CreatePage =
  InterfaceFunction<
    (
      input: CreatePageInput,
    ) => Promise<OpResult<{ ref: PageRef; filepath: string }>>
  >();
/**
 * Patch a page's metadata. The result carries the page's ref, which the patch
 * can change: a page's category decides its route, so moving it between
 * categories moves its URL — reported as a `route_changed` warning, since
 * nothing redirects the old one. It also carries the version of the page file
 * it wrote, which a draft held across the patch saves against.
 *
 * A key left out stays as it is, and one set to `undefined` or `null` is removed
 * from the page's options. A key sent with the value a read of the page answers,
 * such as `null` for an option the builder cannot read, is left as written.
 * Options that are not a plain object literal are `unsupported`.
 *
 * A new `category` also moves the file to where `CreatePage` would put it, when
 * that category has an `index.ts` beside it. An unknown category is `not_found`,
 * a category the project's source does not declare is `unsupported`, and one that
 * holds a page of the same name is `duplicate_name`.
 */
export const ConfigurePage =
  InterfaceFunction<
    (
      ref: PageRef,
      patch: Partial<EditablePageMeta>,
      opts?: MutationOpts,
    ) => Promise<OpResult<{ ref: PageRef; version: string }>>
  >();
/**
 * Removes a page's class with the constants, imports and generated model methods
 * only it used. The file is deleted once nothing but imports is left in it: a
 * page file written by hand can also declare a category that other pages import.
 */
export const DeletePage =
  InterfaceFunction<(ref: PageRef, opts?: MutationOpts) => Promise<OpResult>>();

/**
 * Writes a category to `<name>.category.ts` beside the module's `src/index.ts`,
 * which imports it. The ref is `<parent>.<name>`, such as `pages.reports`, and
 * the bare name for a section. A project with no `src/index.ts` is `unsupported`,
 * and so is a `parent` the source declares as no constant, such as a module's
 * root or its default category.
 */
export const CreateCategory =
  InterfaceFunction<
    (input: CreateCategoryInput) => Promise<OpResult<{ ref: CategoryRef }>>
  >();
/**
 * Patches a category's options; a key left out stays as it is. The ref answered
 * is a new one when the patch switches `section`.
 *
 * `unsupported` refuses a `parent` other than the current one, a category built
 * in the DMS or not declared in the project's source, and options that are not a
 * plain object literal.
 */
export const ConfigureCategory =
  InterfaceFunction<
    (
      ref: CategoryRef,
      patch: Partial<EditableCategoryMeta>,
    ) => Promise<OpResult<{ ref: CategoryRef }>>
  >();
/**
 * Removes a category's declaration, and its file once nothing but imports is
 * left in it. A category that still holds pages, its own or those of its
 * subcategories, or child categories is `referential_integrity`: `blockedBy`
 * lists their refs. A category built in the DMS or not declared in the project's
 * source is `unsupported`.
 */
export const DeleteCategory =
  InterfaceFunction<(ref: CategoryRef) => Promise<OpResult>>();

/**
 * Adds a block to a page and answers its path, such as `/revenue#grid/total`.
 *
 * Over a table mapped from a connection with `read` access, a `ResourceForm`
 * that creates or edits rows is `invalid_config`, and so is any other block
 * while the table still serves write routes.
 */
export const AddBlock =
  InterfaceFunction<
    (
      input: AddBlockInput,
      opts?: BlockWriteOpts,
    ) => Promise<OpResult<{ path: BlockPath }>>
  >();
/**
 * Merges `patch` into a block's options: a key left out stays as it is, and one
 * set to `undefined` is removed. Each key sent replaces the whole option, a
 * nested object included. The options keep their comments, except those on an
 * option or a list element that goes.
 *
 * A block whose options are not an object literal, that leads to no factory of
 * the catalog, or that names a constant declared in another file, is
 * `opaque_target`.
 *
 * `invalid_config` refuses to turn a `ResourceForm` over a table mapped from a
 * connection with `read` access into one that creates or edits rows.
 */
export const ConfigureBlock =
  InterfaceFunction<
    (
      path: BlockPath,
      patch: ConfigObject,
      opts?: ConfigureBlockOpts,
    ) => Promise<OpResult>
  >();
/**
 * Moves a nested block within its container or into another container of the
 * page. A top-level block is `unsupported`. An opaque container, the block's own
 * or the destination, is `opaque_target`. A destination that already has a child
 * with the block's name is `duplicate_name`.
 */
export const MoveBlock =
  InterfaceFunction<
    (path: BlockPath, dest: MoveDest, opts?: MutationOpts) => Promise<OpResult>
  >();
/**
 * Deletes a block with the blocks nested in it. An opaque block can be removed
 * too, unless its container is declared in another file: that is `opaque_target`.
 */
export const RemoveBlock =
  InterfaceFunction<
    (path: BlockPath, opts?: MutationOpts) => Promise<OpResult>
  >();

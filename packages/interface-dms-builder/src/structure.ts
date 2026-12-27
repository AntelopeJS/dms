import type { BlockPath, CategoryRef, PageRef } from "./addressing";
import type { QueryStructure } from "./queries";
import type { ResourceRef } from "./resources";
import type { ConfigObject } from "./values";

/**
 * A page's permission, mirroring the DMS `MenuOptions.permission`: a partial
 * permission spec — `id`, `title`, `icon`, `description`, `dependencies`,
 * `defaultGranted`. The DMS also accepts an `Action` there, which is a live
 * object rather than data and so has no encoding here; a page declaring one
 * reads its permission back as `undefined`.
 */
export type PagePermission = ConfigObject;

/**
 * A page's Direct / Pause valve over the realtime of its blocks, mirroring the
 * DMS `MenuOptions.live`: `maxRate`, `slowRateAfter`, `rememberKey`. Present,
 * even empty, the page is live, and its `LiveToggle` switches the valve;
 * absent, it refetches on every event.
 */
export type PageLive = ConfigObject;

/**
 * Page metadata the builder can read. An option written as a literal or a
 * constant is read; one the builder cannot read from the code is absent.
 */
export interface PageMeta {
  ref: PageRef;
  /** The first argument of the page's `PageController`. */
  id: string;
  /** The label the menu shows; the page id when the page declares none. */
  displayName: string;
  /** The icon the menu shows beside the page. */
  icon?: string;
  /** Empty when the builder cannot resolve the page's category. */
  category: CategoryRef;
  /**
   * Sorts the page among the others of its category, lowest first. A page
   * without one sorts as 0, and equal orders sort by display name.
   */
  order?: number;
  /** Shown in the page's header and on its card in a `NavCardGrid`. */
  description?: string;
  /** Whether the menu leaves the page out; its route still answers. */
  hidden?: boolean;
  /** Read from an object literal only; absent for an `Action` or a call. */
  permission?: PagePermission;
  /** Read from an object literal only. */
  live?: PageLive;
  /** The sidebar section the page shows under: its category, or that category's nearest ancestor that is one. */
  section?: CategoryRef;
  /**
   * Absolute path of the file that declares the page. Resolved by the builder's
   * source index, NOT the runtime registry.
   */
  filepath: string;
}

/**
 * The page metadata fields `ConfigurePage` may patch. In a patch, `null` or
 * `undefined` removes an option, and sending back the value read leaves the
 * source as it is written. `ref`, `id` and `filepath` follow from where the
 * page lives, so they cannot be patched.
 */
export interface EditablePageMeta {
  /** The label the menu shows. */
  displayName: string;
  /** The icon the menu shows beside the page. */
  icon?: string;
  /**
   * Another category moves the page and changes its `ref`, with a
   * `route_changed` warning. Refused for a category the project's source does
   * not declare.
   */
  category: CategoryRef;
  /**
   * Sorts the page among the others of its category, lowest first. A page
   * without one sorts as 0, and equal orders sort by display name.
   */
  order?: number;
  /** Shown in the page's header and on its card in a `NavCardGrid`. */
  description?: string;
  /** Whether the menu leaves the page out; its route still answers. */
  hidden?: boolean;
  /** An object, never a bare action id: the typecheck refuses a string. */
  permission?: PagePermission;
  /** `{}` makes the page live with none of the three options set. */
  live?: PageLive;
}

/**
 * A single block in a page's tree. A block the builder cannot fully understand
 * is a node too, with `editable: false`. `ConfigureBlock` on it, `AddBlock`
 * under it and `MoveBlock` onto it fail with `opaque_target` when its options
 * are not an object literal, when it leads to no factory of the catalog or when
 * it names a constant declared in another file. They work on a block that
 * spreads its options, names a constant of the same file or has other chained
 * calls, such as `.action()`, which they keep as written. A static member the
 * builder cannot follow to a block, such as `[shared][0]`, has no node, and a
 * draft leaves it in place.
 */
export interface BlockNode {
  path: BlockPath;
  /** Static key (top-level) or `.child()` id (nested). */
  name: string;
  /** Factory name; null if unresolved. */
  type: string | null;
  /** Whether understood options can be edited, independently of identity. */
  editable: boolean;
  /** Set when `editable === false`. */
  opaqueReason?: string;
  /** The region of its parent the block sits in, when it names one. */
  slot?: string;
  /**
   * The child metadata beyond `slot`, as declared in the third argument of
   * `.child()` — `{ colSpan: 2 }` on a grid child, for instance. Nested blocks
   * only; the catalog describes the accepted shape as `childMeta`. A draft
   * built from the tree must carry it, or the save drops it.
   */
  meta?: ConfigObject;
  /** The options the builder can read as data. Present only when editable. */
  config?: ConfigObject;
  /**
   * Top-level options written as code, with a reason for each lock. A save
   * keeps them unchanged.
   */
  lockedOptions?: Record<string, string>;
  /**
   * Controller-leading blocks (e.g. `TableView`): the resource ref of the leading
   * DataAPI class argument, when it resolves to a known generated resource.
   */
  controller?: ResourceRef;
  /** Containers only, in `.child()` order. */
  children?: BlockNode[];
}

/** A page's full structure. `version` is a content hash. */
export interface PageStructure {
  page: PageMeta;
  /** The top-level blocks, each holding its own children. */
  blocks: BlockNode[];
  /** The query routes declared on the page, found by shape. */
  queries: QueryStructure[];
  /**
   * A hash of the page file and of the constants it imports. Passed back as
   * `expectedVersion`, it makes a write fail with `stale` when one of them
   * changed in between.
   */
  version: string;
}

/** A lightweight page listing entry. */
export interface PageSummary {
  ref: PageRef;
  /** The first argument of the page's `PageController`. */
  id: string;
  /** The label the menu shows; the page id when the page declares none. */
  displayName: string;
  /** Empty when the builder cannot resolve the page's category. */
  category: CategoryRef;
  /** The page's `module` option, when it declares one. */
  moduleId?: string;
  /** Absolute path of the file that declares the page. */
  filepath: string;
  /** The icon the menu shows beside the page. */
  icon?: string;
  /**
   * Sorts the page among the others of its category, lowest first. A page
   * without one sorts as 0, and equal orders sort by display name.
   */
  order?: number;
  /** Whether the menu leaves the page out; its route still answers. */
  hidden?: boolean;
  /** The project module the page lives in, when it is not the project's own. */
  sourceModule?: string;
  /** As `PageMeta.section`. */
  section?: CategoryRef;
}

/** A lightweight category listing entry. */
export interface CategorySummary {
  ref: CategoryRef;
  /** The label the menu shows; the category id when it declares none. */
  displayName: string;
  /** Absent for a root. */
  parent?: CategoryRef;
  /** The icon the menu shows beside the category. */
  icon?: string;
  /** Its place among its siblings in the menu, lowest first. */
  order?: number;
  /**
   * `true` for a sidebar section: a header listing its pages and categories
   * under it, such as the built-in Pages. Absent for a category, an entry that
   * folds its pages away.
   */
  section?: true;
  /** `"footer"` for a section pinned in the sidebar footer, above Modules. Absent for the scrolling menu. */
  placement?: "footer";
}

/**
 * The category metadata fields `ConfigureCategory` may patch. In a patch,
 * `null` or `undefined` removes an option, and sending back the value read
 * leaves the source as it is written.
 */
export interface EditableCategoryMeta {
  /** The label the menu shows. */
  displayName: string;
  /**
   * The current parent only. A new one is refused with `unsupported`, because
   * every page under the category would change route at once.
   */
  parent?: CategoryRef;
  /** The icon the menu shows beside the category. */
  icon?: string;
  /** Its place among its siblings in the menu, lowest first. */
  order?: number;
  /**
   * `true` turns a category directly under Pages into a sidebar section, and
   * `false` a section made with `CreateCategory` back into a category under
   * Pages. Its routes stay; its ref changes, and the answer gives the new one.
   */
  section?: boolean;
  /**
   * `"footer"` pins a section in the sidebar footer, above Modules; `null`
   * clears it, back to the scrolling menu. Refused with `invalid_config` on
   * what is not a section once the patch is applied. Turning a section back
   * into a category drops it.
   */
  placement?: "footer" | null;
}

import type { User } from "../auth/db";
import type { MaybePromise } from "../types";

export type MenuItemType = "label" | "link";

/**
 * Semantic look of a menu entry. `accent` renders the entry in the theme's
 * primary color, for call-to-action entries such as "New project".
 */
export type MenuItemVariant = "default" | "accent";

/**
 * Semantic state dot rendered at the end of a menu entry. Maps to the theme's
 * semantic colors, so a consumer never ships raw classes.
 */
export type MenuItemStatus = "success" | "warning" | "error" | "neutral";

/** Query parameters appended to a menu entry's link. */
export type MenuItemQuery = Record<string, string>;

/** Values for the `:name` segments of the page slug a menu entry links to. */
export type MenuItemParams = Record<string, string>;

/**
 * A menu entry produced by a dynamic menu provider. It is not a page: it links
 * to an already registered page (`fullSlug`), optionally narrowed by `params`
 * and `query`, so one page can back any number of entries.
 */
export interface DynamicMenuItem {
  /**
   * Unique among siblings; appended to the parent's `fullId` with a dot.
   * Top-level entries use the provider category as their parent.
   * Duplicate sibling ids are skipped with a warning; the first admitted entry wins.
   * Dots separate the levels of a `fullId`, so an id may not contain one — an
   * entry that does is skipped with a warning.
   */
  id: string;
  displayName: string;
  /**
   * Full slug of the registered page the entry links to. The entry is listed
   * only when the caller can access that page, so an entry never offers a link
   * its target would refuse.
   */
  fullSlug: string;
  /**
   * Values for the `:name` segments of `fullSlug`, URL-encoded into the entry's
   * link. They must fill every segment and nothing else: an entry that leaves a
   * segment unfilled, or names a parameter the slug does not have, is skipped
   * with a warning.
   */
  params?: MenuItemParams;
  query?: MenuItemQuery;
  description?: string;
  icon?: string;
  order?: number;
  variant?: MenuItemVariant;
  /**
   * Status dot, trailing on leaves and on the leading icon for parents.
   * An entry with children and a status should declare an icon.
   */
  status?: MenuItemStatus;
  /** Short count or label rendered at the end of the entry (`3`, `new`). */
  badge?: string;
  /**
   * Permission required to see the entry, as a raw id — unlike `MenuOptions`,
   * which takes a whole permission or an `Action`. Unset means always visible.
   *
   * It is matched against the permission set the caller's browser actually
   * receives, the way the browser matches it — the wildcard or a literal grant,
   * never a `defaultGranted` fallback — so the sidebar never offers an entry
   * whose controls would be inert. While a tenant access gate denies the
   * tenant, that set only holds the surfaces flagged `bypassTenantAccessGate`,
   * so a recovery entry declares its permission under its target page, as in
   * `<recoveryPageFullId>.settle`.
   */
  permissionId?: string;
  /**
   * Nested menu entries, each admitted on its own target access and permission.
   * An unadmitted parent drops its subtree. Omitted and empty arrays mean a leaf.
   * The maximum depth is 3, counting provider entries as level 1.
   * Deeper entries are dropped with a warning.
   */
  children?: readonly DynamicMenuItem[];
}

/**
 * Resolves the dynamic entries of a category for one request. `permissions` is
 * the caller's effective permission set as the parent category sees it: empty
 * when a tenant access gate denies the tenant, unless the category is flagged
 * `bypassTenantAccessGate`, in which case the real permissions are kept.
 * `user` is undefined for an unauthenticated request.
 */
export type DynamicMenuResolver = (
  user: User | undefined,
  tenantId: string,
  permissions: Set<string>,
) => MaybePromise<DynamicMenuItem[]>;

export interface DynamicMenuProviderInfo {
  categoryFullId: string;
  resolver: DynamicMenuResolver;
}

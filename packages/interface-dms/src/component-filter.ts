import type { User } from "./auth/db";
import type { MaybePromise } from "./types";

/**
 * The request a page layout is being filtered for. Handed to every
 * component's filter along with the caller's permissions, so a component can
 * adapt what it serves to the tenant and the user asking.
 */
export interface ComponentFilterContext {
  tenantId: string;
  /** Undefined for an unauthenticated request. */
  user: User | undefined;
  /**
   * The query of the page URL the layout is served for (`?workspace=web` is
   * `{ workspace: "web" }`), one value per name. Set while a page layout is
   * served, and read by a header button's `availability`; undefined anywhere
   * else (a table view's data request, a row action). Caller-supplied: check
   * the values like any other input.
   */
  query?: Readonly<Record<string, string>>;
  /**
   * The route parameters of the page URL the layout is served for: on a page
   * registered at `/projects/project/:id`, `/projects/project/p1` is
   * `{ id: "p1" }`. Set alongside `query` while a page layout is served, so a
   * header button's `availability` can depend on the record the page shows.
   * Caller-supplied, like `query`.
   */
  params?: Readonly<Record<string, string>>;
  /**
   * The record the page shows, as the layout's `record` read it for this
   * request (`DefaultLayout({ record })`). Set while the layout of a page
   * declaring one is served; undefined when it found none, and anywhere else.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- The page's consumer-defined record schema remains open in the published filter context.
  record?: Readonly<Record<string, unknown>>;
}

/**
 * Adapts a component's serialized options to one request, after its
 * permission has been granted. `permissionId` is the id of the component's
 * position, its parents' ids included. The permission of one of its actions is
 * `<permissionId>.<action id>`.
 */
export type ComponentFilter<T> = (
  permissions: Set<string>,
  options: T,
  permissionId: string,
  context: ComponentFilterContext,
) => MaybePromise<T>;

import type { ControllerClass } from "@antelopejs/interface-api";
import {
  type Component,
  ComponentTarget,
  type ComponentTargetInput,
  getPermissionIdRef,
} from "../component";
import type { PageLayoutHandler } from "./types";
import {
  embeddedBlockPositions,
  pageLayoutHandlers,
  pageMetadataByFullId,
  permissionMap,
} from "./internal/registry";
import { metadataOwner } from "./internal/metadata-owner";
import { pickerSearchUrls as pickerSearchUrlsOf } from "./internal/picker-targets";

getPermissionIdRef.get = (component: Component) =>
  permissionMap.get(component) ?? embeddedBlockPositions.get(component);

/** Resolve every live page position of a reusable component. */
export function GetComponentPermissionIds(component: Component): string[] {
  return [...pageMetadataByFullId.values()].flatMap((page) =>
    page.ComponentPermissionIds(component),
  );
}

/**
 * The permission ids of the pages that mount one of `components`, and of the
 * pages whose components read their options from a picker route in
 * `pickerUrls`: who can open such a page is who may read the rows its picker
 * lists.
 *
 * @internal
 */
export function GetPagePermissionIdsReaching(
  components: Component[],
  pickerUrls: string[],
): string[] {
  const ids = new Set<string>();
  for (const page of pageMetadataByFullId.values()) {
    const { pagePermissionId, layoutRef } = metadataOwner(page);
    if (!pagePermissionId) continue;
    const mounts = components.some(
      (component) => page.ComponentPermissionIds(component).length > 0,
    );
    const pickerSearchUrls = layoutRef
      ? pickerSearchUrlsOf(layoutRef.components)
      : new Set<string>();
    if (mounts || pickerUrls.some((url) => pickerSearchUrls.has(url))) {
      ids.add(pagePermissionId);
    }
  }
  return [...ids];
}

/**
 * The handler that builds the layout of the page registered at `slug`.
 *
 * The handler leaves out the blocks and the buttons the caller has no
 * permission for, and does not check that the caller can open the page: on an
 * `authOnly`, `noComponentPermissions` or `publicAccess` page it answers every
 * block. A module that calls it checks the page's access first.
 *
 * @param slug The page's full slug, its `:name` segments as declared
 * @returns The handler, or undefined when no page registered that slug
 */
export function GetPageLayoutBySlug(
  slug: string,
): PageLayoutHandler | undefined {
  return pageLayoutHandlers.get(slug);
}

/**
 * Drop the layout handler a page registered.
 *
 * Called when the page unregisters: the handler is reachable by slug through
 * `/dms/pagelayout`, so leaving it behind keeps serving the layout of a page
 * that is already gone from the registry, the navigation tree and its own
 * route — an unloaded module's screens would still answer.
 *
 * @param slug Full slug the page registered under
 */
export function ClearPageLayoutBySlug(slug: string): void {
  pageLayoutHandlers.delete(slug);
}

/**
 * Ids of every registered page, sorted. The id of a page is what
 * `@RegisterPageExtension` takes, and also its permission id.
 */
export function GetRegisteredPageIds(): string[] {
  return [...pageMetadataByFullId.keys()].sort();
}

/**
 * Resolve the permission id of a page, component, or exact child position.
 * Undefined while the target is not registered. A component placed at several
 * positions answers the first one registered.
 */
export function GetPermissionId(
  target: ComponentTargetInput | ControllerClass,
): string | undefined {
  if (target instanceof ComponentTarget) {
    const rootPermissionId = permissionMap.get(target.root);
    if (!rootPermissionId) return undefined;
    return [rootPermissionId, ...target.path].join(".");
  }
  return permissionMap.get(target);
}

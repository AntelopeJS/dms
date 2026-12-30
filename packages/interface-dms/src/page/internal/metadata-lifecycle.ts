/** @internal */
export { installMetadataOwner } from "./metadata-owner";
export { setPageInfo } from "./metadata-info";
import { mergeMetadata, publish as publishMetadata } from "./metadata-publish";
import type { Component } from "../../component";
import type { PageMetadata } from "../metadata";
import type { PageInfo } from "../types";
import { assembleLayoutComponents } from "./extension-assembly";
import { prepareComponent, tableViewTitles } from "./metadata-components";
import { dropExtension } from "./metadata-extension-contributions";
import { metadataOwner } from "./metadata-owner";
import { warnIfPageLacksDescription } from "./page-description";
import { registerPagePermission } from "./metadata-registration";
import { pageMetadataByFullId } from "./registry";
import {
  resolveTableViewTitles,
  withTableViewTitles,
} from "./table-view-caption";

export { HasPermission } from "../../permissions";
export { ResolveComponentSlots } from "../../internal/component-slots";
export { AssertTenantAccess } from "../../tenant-access";
export { readPageRecord } from "./page-record";
export {
  pageExtensions,
  isPageExtensionRegistered,
  runAsPageExtensionOwner,
  syncTargetExtensions,
} from "./registry";
export { PageRegistration } from "./page-registration";
export { registerLayoutRoute } from "./metadata-layout";
export { isNativeUploadField } from "./metadata-uploads";
export {
  applyAuthDecorators,
  ownRouteProperties,
} from "./metadata-registration";
export { claimEmbeddedBlocks } from "./embedded-block-claims";
export { prepareUploadOptions } from "./metadata-upload-registration";
export {
  dropExtension,
  removeStaleExtensions,
  prepareExtensionEntries,
  prepareExtensionComponent,
  reportExtensionFailure,
} from "./metadata-extension-contributions";
export {
  registeredLayout,
  tenantGateRequired,
  prepareLayoutContext,
  filterPageHeader,
  filterPageComponents,
  layoutResponse,
} from "./metadata-layout-response";

/** @internal */
export function inherit(page: PageMetadata, parent: PageMetadata): void {
  page.pageInfo = mergeMetadata(parent.pageInfo, page.pageInfo);
  page.layout = mergeMetadata(parent.layout, page.layout);
  page.components = mergeMetadata(parent.components, page.components) ?? {};
}

/** @internal */
export function componentPermissionIds(
  page: PageMetadata,
  component: Component,
): string[] {
  return [...metadataOwner(page).componentMap.values()]
    .filter((node) => node.component === component && node.access === "own")
    .map((node) => node.permissionId);
}

/** @internal */
export function publish(page: PageMetadata, pageInfo: PageInfo): void {
  warnIfPageLacksDescription(pageInfo);
  publishMetadata(page, pageInfo);
}

/** @internal */
export function dispose(page: PageMetadata): void {
  const owner = metadataOwner(page);
  owner.detached = true;
  owner.releaseGate();
  for (const info of owner.extensionEntries.keys()) dropExtension(page, info);
  rebuildLayoutComponents(page);
  owner.ownComponents = {};
  owner.registration.dispose();
}

/** @internal */
export function permissionKeys(page: PageMetadata): string[] | undefined {
  const owner = metadataOwner(page);
  if (page.pageInfo?.publicAccess === true || owner.skipComponentPermissions)
    return;
  const keys = Object.keys(owner.layoutRef?.components ?? {});
  return keys.length === 0 ? undefined : keys;
}

/** @internal */
export function registerPermission(page: PageMetadata, info: PageInfo): string {
  const owner = metadataOwner(page);
  return registerPagePermission(
    info,
    () => owner.moduleScoped,
    (registered) => {
      owner.registeredPagePermission = registered;
    },
  );
}

/**
 * Prepare every component the page declares. The page's title is resolved for
 * its table views first, so the permission each component registers and the
 * serialization it serves carry the same text, and only for this page: the
 * components themselves are never written to.
 *
 * @internal
 */
export function prepareOwnComponents(
  page: PageMetadata,
): Array<ReturnType<typeof prepareComponent>> {
  const owner = metadataOwner(page);
  const titles = resolveTableViewTitles(
    page.components,
    (key) => owner.permissionId(key),
    page.pageInfo?.displayName,
  );
  tableViewTitles.set(page, titles);
  return Object.entries(page.components).map(([key, component]) => {
    const prepare = prepareComponent(page, component, key);
    return async () => {
      const prepared = await prepare();
      return {
        key: prepared.key,
        serialized: withTableViewTitles(
          prepared.serialized,
          owner.permissionId(key),
          titles,
        ),
      };
    };
  });
}

/**
 * A page's permission ids are derived from its `fullId`, so a metadata
 * instance that has already been replaced (dev hot reload re-registers the
 * page under a new class) shares them with the live one. Only the current
 * owner — or nobody, when the page is gone for good — may take them down.
 *
 * @internal
 */
export function ownsPagePermissions(page: PageMetadata): boolean {
  const owner = pageMetadataByFullId.get(page.pageInfo?.fullId ?? "");
  return owner === undefined || owner === page;
}

/** @internal */
export function rebuildLayoutComponents(page: PageMetadata): void {
  const owner = metadataOwner(page);
  if (!owner.layoutRef) return;
  owner.layoutRef.components = assembleLayoutComponents(
    owner.ownComponents,
    [...owner.extensionEntries.values()].flat(),
  );
}

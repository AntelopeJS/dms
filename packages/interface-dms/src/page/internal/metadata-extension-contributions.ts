import { Logging } from "@antelopejs/interface-core/logging";
import { PageDeclarationConflictError } from "../declaration-conflict";
import type { PageMetadata } from "../metadata";
import type { PageExtensionComponent, PageExtensionInfo } from "../types";
import type { PageExtensionEntry } from "./extension-assembly";
import { collectExtensionErrors } from "./extension-validation";
import { prepareComponent, unregisterComponent } from "./metadata-components";
import { metadataOwner } from "./metadata-owner";
import { runAsPageExtensionOwner } from "./registry";

/** @internal */
export function extensionComponentPath(
  component: PageExtensionComponent,
): string {
  const anchorPath = component.anchorPath ?? [];
  if (anchorPath.length <= 1) return component.key;
  return [...anchorPath.slice(0, -1), component.key].join(".");
}

/**
 * Who owns each component key of the page right now: the page itself for its
 * own fields, the extension that injected it otherwise. One namespace, because
 * a page's components share one permission subtree.
 */
function takenComponentKeys(page: PageMetadata): Map<string, string> {
  const owner = metadataOwner(page);
  const pageId = page.pageInfo?.fullId ?? "";
  const taken = new Map<string, string>(
    Object.keys(owner.ownComponents).map((key) => [key, pageId]),
  );
  for (const [info, entries] of owner.extensionEntries) {
    for (const entry of entries) taken.set(entry.key, info.extensionName);
  }
  return taken;
}

/** @internal */
export function dropExtension(
  page: PageMetadata,
  info: PageExtensionInfo,
): void {
  const owner = metadataOwner(page);
  for (const entry of owner.extensionEntries.get(info) ?? []) {
    unregisterComponent(page, extensionComponentPath(entry));
  }
  owner.extensionEntries.delete(info);
}

/**
 * Drops the extensions `infos` no longer holds. Each one frees its keys, so the
 * extensions refused before are forgotten and tried again.
 *
 * @internal
 */
export function removeStaleExtensions(
  page: PageMetadata,
  infos: PageExtensionInfo[],
): void {
  const owner = metadataOwner(page);
  const desired = new Set(infos);
  const stale = [...owner.extensionEntries.keys()].filter(
    (info) => !desired.has(info),
  );
  if (stale.length === 0) return;
  for (const info of stale) dropExtension(page, info);
  for (const [info, entries] of owner.extensionEntries) {
    if (entries.length === 0) owner.extensionEntries.delete(info);
  }
}

/** @internal */
export function prepareExtensionEntries(
  page: PageMetadata,
  info: PageExtensionInfo,
): PageExtensionEntry[] | undefined {
  const owner = metadataOwner(page);
  const errors = collectExtensionErrors(info, {
    own: owner.ownComponents,
    taken: takenComponentKeys(page),
  });
  const entries: PageExtensionEntry[] = [];
  owner.extensionEntries.set(info, entries);
  if (errors.length > 0) {
    for (const error of errors) Logging.Error(`[dms] ${error}`);
    return;
  }
  return entries;
}

/** @internal */
export function prepareExtensionComponent(
  page: PageMetadata,
  info: PageExtensionInfo,
  contribution: PageExtensionComponent,
) {
  const componentPath = extensionComponentPath(contribution);
  return runAsPageExtensionOwner(info, () =>
    prepareComponent(page, contribution.component, componentPath),
  );
}

/** @internal */
export function reportExtensionFailure(
  page: PageMetadata,
  entries: PageExtensionEntry[],
  info: PageExtensionInfo,
  contribution: PageExtensionComponent,
  cause: unknown,
): void {
  entries.pop();
  unregisterComponent(page, extensionComponentPath(contribution));
  if (cause instanceof PageDeclarationConflictError) throw cause;
  Logging.Error(
    `[dms] page extension "${info.extensionName}" could not register component "${contribution.key}" on page "${info.targetFullId}": ${String(cause)}`,
  );
}

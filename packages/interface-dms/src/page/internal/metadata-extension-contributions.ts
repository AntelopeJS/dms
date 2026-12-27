import { Logging } from "@antelopejs/interface-core/logging";
import { PageDeclarationConflictError } from "../declaration-conflict";
import type { PageMetadata } from "../metadata";
import type { PageExtensionComponent, PageExtensionInfo } from "../types";
import type { PageExtensionEntry } from "./extension-assembly";
import { collectExtensionErrors } from "./extension-validation";
import { metadataOwner } from "./metadata-owner";
import { runAsPageExtensionOwner } from "./registry";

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
  for (const info of stale) owner.drop(info);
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
    taken: owner.takenKeys(),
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
  const owner = metadataOwner(page);
  const componentPath = owner.path(contribution);
  return runAsPageExtensionOwner(info, () =>
    owner.prepareExtension(contribution, componentPath),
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
  const owner = metadataOwner(page);
  entries.pop();
  owner.unregisterExtension(contribution);
  if (cause instanceof PageDeclarationConflictError) throw cause;
  Logging.Error(
    `[dms] page extension "${info.extensionName}" could not register component "${contribution.key}" on page "${info.targetFullId}": ${String(cause)}`,
  );
}

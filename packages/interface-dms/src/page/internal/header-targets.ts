import type { Component } from "../../component";
import {
  type Permission,
  RegisterPermission,
  UnregisterPermission,
} from "../../permissions";
import type { PageMetadata } from "../metadata";
import { getDeclaredComponentChildren } from "./component-target";
import { declaredLayoutOptions } from "./layout-filter";
import { metadataOwner } from "./metadata-owner";
import { headerTargetPositions, permissionMap } from "./registry";

function claimBlock(
  block: Component,
  pagePermissionId: string,
  claimed: Component[],
): void {
  if (permissionMap.has(block) || headerTargetPositions.has(block)) return;
  headerTargetPositions.set(block, pagePermissionId);
  claimed.push(block);
  for (const child of getDeclaredComponentChildren(block)) {
    claimBlock(child.component, pagePermissionId, claimed);
  }
}

/**
 * Give the page's position to the blocks its header buttons open and the
 * blocks they nest, where `serveTargetBlock` serves them, unless a page
 * mounts them or another page's header opened them first. Their actions
 * resolve there, so a route guards itself with one (`editAction`), and the
 * roles editor lists each under the page. An action whose id a component of
 * the page holds is not registered over it.
 *
 * @internal
 */
export function claimHeaderTargets(page: PageMetadata): void {
  const owner = metadataOwner(page);
  const pagePermissionId = owner.pagePermissionId;
  const buttons = declaredLayoutOptions(page.layout)?.headerActions ?? [];
  const claimed: Component[] = [];
  for (const button of buttons) {
    if (button.opens) claimBlock(button.opens, pagePermissionId, claimed);
  }
  const actions = new Map<string, Permission>();
  for (const permission of claimed.flatMap((block) => owner.actions(block))) {
    if (!owner.componentMap.has(permission.id) && !actions.has(permission.id))
      actions.set(permission.id, permission);
  }
  const registers = owner.registersPermissions();
  if (registers) {
    for (const permission of actions.values())
      RegisterPermission(permission.id, permission);
  }
  owner.registration.track(() => {
    for (const block of claimed) headerTargetPositions.delete(block);
    if (!registers || !owner.ownsPermissions()) return;
    for (const id of actions.keys()) UnregisterPermission(id);
  });
}

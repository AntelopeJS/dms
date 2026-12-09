import { Logging } from "@antelopejs/interface-core/logging";
import type { Component } from "../../component";
import {
  type Permission,
  RegisterPermission,
  UnregisterPermission,
} from "../../permissions";
import type { ComponentNodeMap } from "../layout-filter";
import type { PageMetadata } from "../metadata";
import { getDeclaredComponentChildren } from "./component-target";
import { declaredLayoutOptions } from "./layout-filter";
import { metadataOwner } from "./metadata-owner";
import { headerTargetPositions, permissionMap } from "./registry";

/**
 * A block's action whose id is also a component of the page would take that
 * component's grant, so the block takes no position: its actions resolve to
 * none and refuse every route, as before the page claimed anything.
 */
function claimBlock(
  block: Component,
  pagePermissionId: string,
  positions: ComponentNodeMap,
  claimed: Component[],
): void {
  if (permissionMap.has(block) || headerTargetPositions.has(block)) return;
  const taken = Object.keys(block.actions).find((id) =>
    positions.has(`${pagePermissionId}.${id}`),
  );
  if (taken !== undefined) {
    Logging.Error(
      `[dms] "${pagePermissionId}.${taken}" is both a component of the page and an action of a block its header opens; the block and what it nests take no position, so their actions grant nothing. Rename one of them.`,
    );
    return;
  }
  headerTargetPositions.set(block, pagePermissionId);
  claimed.push(block);
  for (const child of getDeclaredComponentChildren(block)) {
    claimBlock(child.component, pagePermissionId, positions, claimed);
  }
}

/**
 * Two claimed blocks with an action of the same id share one grant, which
 * needs what each of them needs: a FullAgenda's `edit` nothing, a Matrix's
 * `edit` its `list`.
 */
function withDependenciesOf(
  permission: Permission,
  other: Permission,
): Permission {
  const dependencies = new Set([
    ...(permission.dependencies ?? []),
    ...(other.dependencies ?? []),
  ]);
  if (dependencies.size === 0) return permission;
  return { ...permission, dependencies: [...dependencies] };
}

/**
 * Give the page's position to the blocks its header buttons open or their
 * confirmations draw, and the blocks they nest, where `serveEmbeddedBlock`
 * serves them, unless a page mounts them or another page's header opened them
 * first. Their actions resolve there, so a route guards itself with one
 * (`editAction`), and the roles editor lists each under the page. The claim
 * lasts as long as this registration of the page: a page that mounts the
 * block later takes it over.
 *
 * @internal
 */
export function claimHeaderTargets(page: PageMetadata): void {
  const owner = metadataOwner(page);
  const claimed: Component[] = [];
  const registered: string[] = [];
  owner.registration.track(() => {
    for (const block of claimed) headerTargetPositions.delete(block);
    if (!owner.ownsPermissions()) return;
    for (const id of registered) UnregisterPermission(id);
  });
  const buttons = declaredLayoutOptions(page.layout)?.headerActions ?? [];
  for (const button of buttons) {
    for (const block of [button.opens, button.confirmBlock]) {
      if (block)
        claimBlock(block, owner.pagePermissionId, owner.componentMap, claimed);
    }
  }
  if (!owner.registersPermissions()) return;
  const actions = new Map<string, Permission>();
  for (const permission of claimed.flatMap((block) => owner.actions(block))) {
    const known = actions.get(permission.id);
    actions.set(
      permission.id,
      known ? withDependenciesOf(known, permission) : permission,
    );
  }
  for (const permission of actions.values()) {
    RegisterPermission(permission.id, permission);
    registered.push(permission.id);
  }
}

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
import { embeddedBlocksOf } from "./embedded-blocks";
import { declaredLayoutOptions } from "./layout-filter";
import { actionPermissions } from "./metadata-components";
import { metadataOwner } from "./metadata-owner";
import { embeddedBlockPositions, permissionMap } from "./registry";

/**
 * A block's action whose id is also a component of the page would take that
 * component's grant, so the block takes no position: its actions resolve to
 * none and refuse every route, as before the page claimed anything.
 */
function claimBlock(
  block: Component,
  position: string,
  positions: ComponentNodeMap,
  claimed: Component[],
): void {
  if (permissionMap.has(block) || embeddedBlockPositions.has(block)) return;
  const taken = Object.keys(block.actions).find((id) =>
    positions.has(`${position}.${id}`),
  );
  if (taken !== undefined) {
    Logging.Error(
      `[dms] "${position}.${taken}" is both a component of the page and an action of a block an action opens; the block and what it nests take no position, so their actions grant nothing. Rename one of them.`,
    );
    return;
  }
  embeddedBlockPositions.set(block, position);
  claimed.push(block);
  for (const child of getDeclaredComponentChildren(block)) {
    claimBlock(child.component, position, positions, claimed);
  }
  for (const embedded of embeddedBlocksOf(block)) {
    claimBlock(embedded, position, positions, claimed);
  }
}

/**
 * Two actions of the same id at one position share one grant, which needs
 * what each of them needs: a Calendar's `edit` nothing, a Matrix's `edit`
 * its `list`.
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
 * Give each block an action opens or a confirmation draws the position of
 * what embeds it, where `serveEmbeddedBlock` serves it: the page's for its
 * header buttons, a component's for its row actions, custom buttons, calendar
 * actions and the other blocks it declares (`declareEmbeddedBlocks`). The
 * blocks such a block nests or embeds take the same position. A block a page
 * mounts keeps its own, and a block two hosts open takes the first's. Their
 * actions resolve there, so a route guards itself with one (`editAction`),
 * and the roles editor lists each under that position. An action whose id
 * the host's own action also takes shares its grant, which keeps the host's
 * title. The claim lasts as long as this registration of the page: a page
 * that mounts the block later takes it over.
 *
 * @internal
 */
export function claimEmbeddedBlocks(page: PageMetadata): void {
  const owner = metadataOwner(page);
  const claimed: Component[] = [];
  const registered: string[] = [];
  owner.registration.track(() => {
    for (const block of claimed) embeddedBlockPositions.delete(block);
    if (!owner.ownsPermissions()) return;
    for (const id of registered) UnregisterPermission(id);
  });
  const claim = (block: Component | undefined, position: string) => {
    if (block) claimBlock(block, position, owner.componentMap, claimed);
  };
  const buttons = declaredLayoutOptions(page.layout)?.headerActions ?? [];
  for (const button of buttons) {
    claim(button.opens, owner.pagePermissionId);
    claim(button.confirmBlock, owner.pagePermissionId);
  }
  const hosts = [...owner.componentMap.values()].filter(
    (node) => node.access === "own",
  );
  for (const node of hosts) {
    for (const block of embeddedBlocksOf(node.component)) {
      claim(block, node.permissionId);
    }
  }
  if (!owner.registersPermissions()) return;
  const hostActions = new Map(
    hosts
      .flatMap((node) => actionPermissions(node.component, page.pageInfo))
      .map((permission) => [permission.id, permission]),
  );
  const actions = new Map<string, Permission>();
  for (const permission of claimed.flatMap((block) =>
    actionPermissions(block, page.pageInfo),
  )) {
    const known = actions.get(permission.id) ?? hostActions.get(permission.id);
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

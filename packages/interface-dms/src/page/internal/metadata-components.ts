import { Logging } from "@antelopejs/interface-core/logging";
import {
  GetModuleContext,
  RunWithModuleContext,
} from "@antelopejs/interface-core/modules";
import type { Component, ComponentInfoSerialized } from "../../component";
import {
  type Permission,
  RegisterPermission,
  UnregisterPermission,
} from "../../permissions";
import { internal as uploadInternal } from "../../uploads";
import type { ComponentTreeNode } from "../component-tree";
import { PageDeclarationConflictError } from "../declaration-conflict";
import type { PageMetadata } from "../metadata";
import { collectComponentTree } from "./component-tree";
import { getDeclaredComponentChildren } from "./component-target";
import { opensToMembers } from "./member-access";
import { metadataOwner } from "./metadata-owner";
import { permissionMap } from "./registry";
import {
  NO_TABLE_VIEW_TITLES,
  type TableViewTitles,
  titledName,
} from "./table-view-caption";

/**
 * What each page's current registration gives its table views as a title.
 *
 * @internal
 */
export const tableViewTitles = new WeakMap<PageMetadata, TableViewTitles>();

/** @internal */
export function actionPermissions(
  component: Component,
  pageInfo: PageMetadata["pageInfo"],
): Permission[] {
  const grantsMembers = opensToMembers(pageInfo?.memberAccess);
  return Object.values(component.actions)
    .map((action) => action.toPermission())
    .filter((permission): permission is Permission => !!permission)
    .map((permission) =>
      grantsMembers ? { ...permission, defaultGranted: true } : permission,
    );
}

/**
 * Run a component's `onCreated` hook once per registration regardless of how
 * many positions the same instance occupies, so side effects (form sub-pages,
 * realtime topics) register once.
 *
 * A nested component's hook is isolated like an extension's so a failing child
 * does not abort the page, while a root component's failure aborts
 * registration.
 *
 * @internal
 */
export function notifyPageCreated(
  page: PageMetadata,
  node: ComponentTreeNode,
): void {
  if (!node.component.onPageCreated) return;
  const notified = metadataOwner(page).notifiedComponents;
  if (notified.has(node.component)) return;
  notified.add(node.component);
  if (node.depth === 0) {
    node.component.onPageCreated(page);
    return;
  }
  try {
    node.component.onPageCreated(page);
  } catch (error) {
    if (error instanceof PageDeclarationConflictError) throw error;
    Logging.Error(
      `[dms] component "${node.permissionId}" failed its onCreated hook on page "${page.pageInfo?.fullId}": ${String(error)}`,
    );
  }
}

const warnedSharedSlots = new Set<string>();

/**
 * Warns, once per block and slot, about children declared in the same slot: a
 * component draws one child per slot, the last one.
 */
function warnIfChildrenShareSlot(
  { component, permissionId }: ComponentTreeNode,
  pageId: string | undefined,
): void {
  const slots = new Map<string, string[]>();
  for (const { id, slot } of getDeclaredComponentChildren(component)) {
    if (slot) slots.set(slot, [...(slots.get(slot) ?? []), id]);
  }
  for (const [slot, ids] of slots) {
    const key = `${permissionId} ${slot}`;
    if (ids.length < 2 || warnedSharedSlots.has(key)) continue;
    warnedSharedSlots.add(key);
    Logging.Warn(
      `[DMS] Page "${pageId}": the children ${ids.map((id) => `"${id}"`).join(", ")} of block "${permissionId}" share its slot "${slot}", so only "${ids.at(-1)}" shows. Keep one child per slot; a stack can hold several.`,
    );
  }
}

interface HeldPosition {
  node: ComponentTreeNode;
  registerActions: () => void;
}

/**
 * Every position a component holds on a live page, the oldest first. A
 * component resolves to one of them, in `permissionMap`, and takes the next one
 * when that page goes.
 */
const heldPositions = new Map<Component, HeldPosition[]>();

function holdPosition(
  node: ComponentTreeNode,
  registerActions: () => void,
): void {
  const { component, permissionId } = node;
  const context = GetModuleContext();
  const held = heldPositions.get(component) ?? [];
  held.push({
    node,
    registerActions: () =>
      context
        ? RunWithModuleContext(context, registerActions)
        : registerActions(),
  });
  heldPositions.set(component, held);
  if (!permissionMap.has(component)) permissionMap.set(component, permissionId);
}

/**
 * Moves the component to a position it still holds, and registers its actions
 * there for the module of that page: they follow the component, so the page
 * leaving took them with it.
 */
function leavePosition(leaving: ComponentTreeNode): void {
  const { component, permissionId } = leaving;
  const left = (heldPositions.get(component) ?? []).filter(
    ({ node }) => node !== leaving,
  );
  if (left.length > 0) heldPositions.set(component, left);
  else heldPositions.delete(component);
  if (permissionMap.get(component) === permissionId) {
    const next =
      left.find(({ node }) => node.permissionId === permissionId) ?? left[0];
    if (next) permissionMap.set(component, next.node.permissionId);
    else permissionMap.delete(component);
  }
  for (const { registerActions } of left) registerActions();
}

/** @internal */
export function registerComponentNode(
  page: PageMetadata,
  node: ComponentTreeNode,
): void {
  const owner = metadataOwner(page);
  const { component, permissionId } = node;
  owner.componentMap.set(permissionId, node);
  if (node.access === "withheld") return;
  warnIfChildrenShareSlot(node, page.pageInfo?.fullId);
  const registerActions = () => {
    if (!owner.registersPermissions()) return;
    for (const actionPermission of actionPermissions(component, page.pageInfo))
      RegisterPermission(actionPermission.id, actionPermission);
  };
  holdPosition(node, registerActions);
  if (owner.registersPermissions()) {
    RegisterPermission(permissionId, {
      id: permissionId,
      title: titledName(
        tableViewTitles.get(page) ?? NO_TABLE_VIEW_TITLES,
        permissionId,
        component,
      ),
      icon: component.metadata.icon,
      description: component.metadata.description,
      defaultGranted: opensToMembers(page.pageInfo?.memberAccess),
    });
  }
  notifyPageCreated(page, node);
  registerActions();
}

/** @internal */
export function unregisterComponentNode(
  page: PageMetadata,
  node: ComponentTreeNode,
): void {
  if (node.access === "withheld") return;
  const owner = metadataOwner(page);
  if (owner.registersPermissions()) {
    for (const actionPermission of actionPermissions(
      node.component,
      page.pageInfo,
    ))
      UnregisterPermission(actionPermission.id);
    UnregisterPermission(node.permissionId);
  }
  leavePosition(node);
}

/** @internal */
export function unregisterComponent(
  page: PageMetadata,
  componentKey: string,
): void {
  const owner = metadataOwner(page);
  const nodes = owner.componentTrees.get(componentKey);
  if (!nodes) return;
  owner.componentTrees.delete(componentKey);
  for (const node of nodes) {
    for (const field of owner.nativeUploadFields.get(node.permissionId) ?? [])
      uploadInternal.RegisterNativeUploadField.unregister(field);
    owner.nativeUploadFields.delete(node.permissionId);
    owner.componentMap.delete(node.permissionId);
    owner.notifiedComponents.delete(node.component);
  }
  if (!owner.ownsPermissions()) {
    for (const node of nodes) {
      if (node.access === "own") leavePosition(node);
    }
    return;
  }
  for (const node of nodes) unregisterComponentNode(page, node);
}

/**
 * Claim a component's permissions synchronously, and hand back the
 * serialization to await later: `RegisterPermission` reads the responsible
 * module off the call stack, which is gone after an `await`, leaving the core
 * with no module to sweep permissions from.
 *
 * A component's children are prepared with it under the permission id of each
 * position, so per-request filtering runs their `onFilter`.
 *
 * @internal
 */
export function prepareComponent(
  page: PageMetadata,
  component: Component,
  componentKey: string,
): () => Promise<{ key: string; serialized: ComponentInfoSerialized }> {
  const owner = metadataOwner(page);
  const nodes = collectComponentTree(
    component,
    owner.permissionId(componentKey),
  );
  owner.componentTrees.set(componentKey, nodes);
  owner.registration.track(() => unregisterComponent(page, componentKey));
  for (const node of nodes) registerComponentNode(page, node);
  return async () => {
    const serialized = await component.serialize();
    if (owner.detached || owner.componentTrees.get(componentKey) !== nodes)
      return { key: componentKey, serialized };
    await owner.bind(serialized, componentKey);
    return { key: componentKey, serialized };
  };
}

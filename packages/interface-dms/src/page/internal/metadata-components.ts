import { Logging } from "@antelopejs/interface-core/logging";
import {
  GetModuleContext,
  RunWithModuleContext,
} from "@antelopejs/interface-core/modules";
import type { Component, ComponentInfoSerialized } from "../../component";
import type { NativeUploadFieldRegistration } from "../../internal/uploads";
import {
  type Permission,
  RegisterPermission,
  UnregisterPermission,
} from "../../permissions";
import { internal as uploadInternal } from "../../uploads";
import type { ComponentTreeNode } from "../component-tree";
import { PageDeclarationConflictError } from "../declaration-conflict";
import type { ComponentNodeMap } from "../layout-filter";
import type { PageMetadata } from "../metadata";
import { collectComponentTree } from "./component-tree";
import { getDeclaredComponentChildren } from "./component-target";
import { opensToMembers } from "./member-access";
import type { PageRegistration } from "./page-registration";
import { permissionMap } from "./registry";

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

/** @internal */
export function notifyPageCreated(
  page: PageMetadata,
  node: ComponentTreeNode,
  notified: () => Set<Component>,
): void {
  if (!node.component.onPageCreated) return;
  if (notified().has(node.component)) return;
  notified().add(node.component);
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

interface ComponentRegistrationContext {
  componentMap(): ComponentNodeMap;
  pageInfo(): PageMetadata["pageInfo"];
  registersComponentPermissions(): boolean;
  actionPermissions(component: Component): Permission[];
  notify(node: ComponentTreeNode): void;
  title(node: ComponentTreeNode): string;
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
  node: ComponentTreeNode,
  context: ComponentRegistrationContext,
): void {
  const { component, permissionId } = node;
  context.componentMap().set(permissionId, node);
  if (node.access === "withheld") return;
  warnIfChildrenShareSlot(node, context.pageInfo()?.fullId);
  const registerActions = () => {
    if (!context.registersComponentPermissions()) return;
    for (const actionPermission of context.actionPermissions(component))
      RegisterPermission(actionPermission.id, actionPermission);
  };
  holdPosition(node, registerActions);
  if (context.registersComponentPermissions()) {
    RegisterPermission(permissionId, {
      id: permissionId,
      title: context.title(node),
      icon: component.metadata.icon,
      description: component.metadata.description,
      defaultGranted: opensToMembers(context.pageInfo()?.memberAccess),
    });
  }
  context.notify(node);
  registerActions();
}

/** @internal */
export function unregisterComponentNode(
  node: ComponentTreeNode,
  registers: () => boolean,
  actions: (node: ComponentTreeNode) => Permission[],
): void {
  if (node.access === "withheld") return;
  if (registers()) {
    for (const actionPermission of actions(node))
      UnregisterPermission(actionPermission.id);
    UnregisterPermission(node.permissionId);
  }
  leavePosition(node);
}

interface ComponentRemovalContext {
  trees(): Map<string, ComponentTreeNode[]>;
  uploads(): Map<string, NativeUploadFieldRegistration[]>;
  nodes(): ComponentNodeMap;
  notified(): Set<Component>;
  ownsPermissions(): boolean;
  unregister(node: ComponentTreeNode): void;
}

/** @internal */
export function unregisterComponent(
  componentKey: string,
  context: ComponentRemovalContext,
): void {
  const nodes = context.trees().get(componentKey);
  if (!nodes) return;
  context.trees().delete(componentKey);
  for (const node of nodes) {
    for (const field of context.uploads().get(node.permissionId) ?? [])
      uploadInternal.RegisterNativeUploadField.unregister(field);
    context.uploads().delete(node.permissionId);
    context.nodes().delete(node.permissionId);
    context.notified().delete(node.component);
  }
  if (!context.ownsPermissions()) {
    for (const node of nodes) {
      if (node.access === "own") leavePosition(node);
    }
    return;
  }
  for (const node of nodes) context.unregister(node);
}

interface ComponentPreparationContext {
  permissionId(key: string): string;
  trees(): Map<string, ComponentTreeNode[]>;
  registration(): PageRegistration;
  unregister(component: Component, key: string): void;
  register(node: ComponentTreeNode): void;
  detached(): boolean;
  bind(serialized: ComponentInfoSerialized, key: string): Promise<void>;
}

/** @internal */
export function prepareComponent(
  component: Component,
  componentKey: string,
  context: ComponentPreparationContext,
): () => Promise<{ key: string; serialized: ComponentInfoSerialized }> {
  const nodes = collectComponentTree(
    component,
    context.permissionId(componentKey),
  );
  context.trees().set(componentKey, nodes);
  context
    .registration()
    .track(() => context.unregister(component, componentKey));
  for (const node of nodes) context.register(node);
  return async () => {
    const serialized = await component.serialize();
    if (context.detached() || context.trees().get(componentKey) !== nodes)
      return { key: componentKey, serialized };
    await context.bind(serialized, componentKey);
    return { key: componentKey, serialized };
  };
}

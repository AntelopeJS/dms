import {
  type Component,
  type ComponentFilterContext,
  type ComponentInfoSerialized,
  getPermissionIdRef,
} from "../../component";
import type { ActionTargetSerialized } from "../../component-options/action-target";
import { getDeclaredComponentChildren } from "./component-target";

async function serveBlock(
  block: Component,
  served: ComponentInfoSerialized,
  hostPermissionId: string,
  permissions: Set<string>,
  context: ComponentFilterContext,
): Promise<ComponentInfoSerialized> {
  const permissionId = getPermissionIdRef.get(block) ?? hostPermissionId;
  const result = { ...served };
  if (served.children) {
    const declared = getDeclaredComponentChildren(block);
    result.children = await Promise.all(
      served.children.map(async (child) => {
        const source = declared.find((entry) => entry.id === child.id);
        if (!source) return child;
        return {
          ...child,
          component: await serveBlock(
            source.component,
            child.component,
            permissionId,
            permissions,
            context,
          ),
        };
      }),
    );
  }
  const filter = block.onFilterCallback;
  if (filter && served.options) {
    result.options = await filter(
      permissions,
      served.options,
      permissionId,
      context,
    );
  }
  return result;
}

/**
 * `target` as one request is served it. The block its drawer, modal or side
 * panel opens (`block`, as declared) runs its filters with the caller's
 * permissions, and so does each block it nests, as a block of the page's tree
 * does. A block in a target has no position of its own unless a page also
 * mounts it, so it is filtered at that position, else at `hostPermissionId`,
 * the position of what opens it: the page of a header button, the block of a
 * row action or toolbar button. A button's `permission` names an action of
 * the same position.
 *
 * @internal
 */
export async function serveTargetBlock(
  block: Component | undefined,
  target: ActionTargetSerialized,
  permissions: Set<string>,
  hostPermissionId: string,
  context: ComponentFilterContext,
): Promise<ActionTargetSerialized> {
  if (!block || !("component" in target)) return target;
  return {
    ...target,
    component: await serveBlock(
      block,
      target.component,
      hostPermissionId,
      permissions,
      context,
    ),
  };
}

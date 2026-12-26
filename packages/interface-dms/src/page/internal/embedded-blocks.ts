import {
  type Component,
  type ComponentFilterContext,
  type ComponentInfoSerialized,
  getPermissionIdRef,
} from "../../component";
import type { ActionTargetSerialized } from "../../component-options/action-target";
import type { ActionConfirmSerialized } from "../../component-options/confirm-dialog";
import { isConfirmFrom } from "../../component-options/internal/confirm-dialog";
import { getDeclaredComponentChildren } from "./component-target";
import { withPermittedWatches } from "./watch-filter";

const embeddedBlocks = new WeakMap<Component, readonly Component[]>();

/**
 * Declare the blocks `host`'s options embed, which it serves at its position
 * (`serveEmbeddedBlock`): a page gives them that position and registers their
 * actions there (`claimEmbeddedBlocks`).
 *
 * @internal
 */
export function declareEmbeddedBlocks(
  host: Component,
  blocks: readonly (Component | undefined)[],
): void {
  embeddedBlocks.set(
    host,
    blocks.filter((block) => block !== undefined),
  );
}

/**
 * The blocks `host`'s options embed, as it declared them.
 *
 * @internal
 */
export function embeddedBlocksOf(host: Component): readonly Component[] {
  return embeddedBlocks.get(host) ?? [];
}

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
 * `host` as one request is served it. A host embeds a block in its options
 * (`component`, which `block` declares): a drawer, modal or side panel
 * target, a confirmation, a table's card, display, expandable row or empty
 * state. That block runs its filters with the caller's permissions, and so
 * does each block it nests, as a block of the page's tree does, and loses the
 * watches whose `requirePermission` the caller lacks. It is
 * filtered at the position it holds: the one a page that mounts it gives, or
 * else that of the first host to open it (`claimEmbeddedBlocks`). Without one
 * it is filtered at `hostPermissionId`, the position of what embeds it: the
 * page of a header button, the block of a row action, a toolbar button or a
 * card. A button's `permission` names an action of the same position.
 *
 * @internal
 */
export async function serveEmbeddedBlock<
  Host extends { component?: ComponentInfoSerialized },
>(
  block: Component | undefined,
  host: Host,
  permissions: Set<string>,
  hostPermissionId: string,
  context: ComponentFilterContext,
): Promise<Host> {
  if (!block || !host.component) return host;
  const component = await serveBlock(
    block,
    host.component,
    hostPermissionId,
    permissions,
    context,
  );
  return {
    ...host,
    component: await withPermittedWatches(component, permissions),
  };
}

/**
 * `target` as one request is served it: the block its drawer, modal or side
 * panel opens (`block`, as declared) is served as `serveEmbeddedBlock` says.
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
  if (!("component" in target)) return target;
  return serveEmbeddedBlock(
    block,
    target,
    permissions,
    hostPermissionId,
    context,
  );
}

/**
 * `confirm` as one request is served it: the block its dialog draws
 * (`block`, as declared) is served as `serveEmbeddedBlock` says.
 *
 * @internal
 */
export async function serveConfirmBlock(
  block: Component | undefined,
  confirm: ActionConfirmSerialized,
  permissions: Set<string>,
  hostPermissionId: string,
  context: ComponentFilterContext,
): Promise<ActionConfirmSerialized> {
  if (isConfirmFrom(confirm)) return confirm;
  return serveEmbeddedBlock(
    block,
    confirm,
    permissions,
    hostPermissionId,
    context,
  );
}

import type {
  Permission,
  PermissionTree,
} from "@antelopejs/interface-dms/permissions";
import type { RoleEditorPermissionNode } from "./role-editor";

const UNTITLED_PERMISSION_LABEL = "Unknown Permission";

const NO_IDS: ReadonlySet<string> = new Set();

/** The menu's permissions a mapping tells apart (see `mapPermissionTree`). */
interface MenuPermissionIds {
  categoryIds: ReadonlySet<string>;
  entryIds: ReadonlySet<string>;
}

/**
 * Map the registered permission tree to the nodes a permission editor renders.
 *
 * The tree is keyed by id segment, so a registered `media.upload` hangs under a
 * `media` node that carries no permission when `media` itself is not
 * registered. Such a node is not rendered, but its descendants are lifted to
 * its level instead of being dropped with it. A `defaultGranted` node hides
 * what hangs off it: under a public page, its component permissions nobody
 * needs to grant. A menu entry filed under it is another matter: when
 * `entryIds` names it, it is lifted to the node's level like the children of
 * an unregistered node — the settings root is held by every member, the
 * workspace pages under it still need a role.
 *
 * `categoryIds` names the permissions of the registered categories. A category
 * with permissions below it, every one of them hidden that way, is a heading
 * over nothing a role could be given — the built-in Pages root holding only
 * the public sign-in pages, in a project that files its own pages under a root
 * of its own — so it is left out, as the sidebar leaves out an empty heading.
 * A category with nothing registered below it stays: a dynamic menu provider
 * may fill it, and its permission is what guards those entries.
 */
export function mapPermissionTree(
  permissionTree: Record<string, PermissionTree>,
  categoryIds: ReadonlySet<string> = NO_IDS,
  entryIds: ReadonlySet<string> = NO_IDS,
): RoleEditorPermissionNode[] {
  const menu: MenuPermissionIds = { categoryIds, entryIds };
  return mapBranch(permissionTree, menu);
}

function createEditorNode(
  permission: Permission,
  children: RoleEditorPermissionNode[] | undefined,
): RoleEditorPermissionNode {
  return {
    id: permission.id,
    label: permissionLabel(permission),
    icon: permission.icon,
    description: permission.description,
    dependencies: permission.dependencies,
    children,
  };
}

function mapBranch(
  branch: Record<string, PermissionTree>,
  menu: MenuPermissionIds,
): RoleEditorPermissionNode[] {
  return Object.values(branch).flatMap((node) =>
    mapPermissionTreeNode(node, menu),
  );
}

function mapPermissionTreeNode(
  node: PermissionTree,
  menu: MenuPermissionIds,
): RoleEditorPermissionNode[] {
  if (!node.data) {
    return mapBranch(node.children, menu);
  }
  if (node.data.defaultGranted) {
    return liftFiledEntries(node.children, menu);
  }

  const children = mapBranch(node.children, menu);
  if (children.length > 0) return [createEditorNode(node.data, children)];
  if (isHeadingOverNothing(node.data.id, node, menu.categoryIds)) return [];
  return [createEditorNode(node.data, undefined)];
}

function liftFiledEntries(
  branch: Record<string, PermissionTree>,
  menu: MenuPermissionIds,
): RoleEditorPermissionNode[] {
  return Object.values(branch).flatMap((node) => {
    if (!node.data) return liftFiledEntries(node.children, menu);
    if (!menu.entryIds.has(node.data.id)) return [];
    return mapPermissionTreeNode(node, menu);
  });
}

function isHeadingOverNothing(
  id: string,
  node: PermissionTree,
  categoryIds: ReadonlySet<string>,
): boolean {
  return categoryIds.has(id) && Object.keys(node.children).length > 0;
}

/** Label of a permission, for one registered without a title. */
function permissionLabel(permission: Permission): string {
  return permission.title ?? UNTITLED_PERMISSION_LABEL;
}

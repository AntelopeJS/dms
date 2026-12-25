import type { Action } from "@antelopejs/interface-dms/component";
import type { InviteRoleOptions } from "./member-role-options";
import type { RoleEditorPermissionNode } from "./role-editor";

/**
 * What granting an action or a page really allows, when that is more than its
 * label says: managing members or invitations lets the holder make anyone an owner,
 * and managing roles lets the holder change what other members may do. The
 * roles editor warns about it instead of the server refusing it.
 */
interface PermissionWarning {
  holder: PermissionHolder;
  /** i18n key of the warning. */
  warning: string;
}

/** An action, or the id of a page's own permission. */
type PermissionHolder = Pick<Action, "permissionId">;

const permissionWarnings: PermissionWarning[] = [];

/**
 * Declare the warning the roles editor shows on `holder`, and on every role
 * whose permissions include it. Declared next to the action or page itself.
 */
export function declarePermissionWarning(
  holder: PermissionHolder,
  warning: string,
): void {
  permissionWarnings.push({ holder, warning });
}

/**
 * The declared warnings by permission id. Resolved on each call: an action's
 * id is known once its page has registered.
 */
export function resolvePermissionWarnings(): Map<string, string> {
  return new Map(
    permissionWarnings.flatMap(({ holder, warning }): [string, string][] => {
      const id = holder.permissionId;
      return id ? [[id, warning]] : [];
    }),
  );
}

/**
 * The role options with the warnings of what each role grants, for the role
 * pickers to repeat when such a role is picked.
 */
export function applyRoleWarnings(
  options: InviteRoleOptions,
  warnings: ReadonlyMap<string, string>,
): InviteRoleOptions {
  return {
    ...options,
    roles: options.roles.map((role) => {
      const roleWarnings = [
        ...new Set(role.permissionIds.flatMap((id) => warnings.get(id) ?? [])),
      ];
      return roleWarnings.length > 0
        ? { ...role, warnings: roleWarnings }
        : role;
    }),
  };
}

/** The editor tree with the warning declared on each node, every level down. */
export function applyPermissionWarnings(
  nodes: RoleEditorPermissionNode[],
  warnings: ReadonlyMap<string, string>,
): RoleEditorPermissionNode[] {
  return nodes.map((node) => {
    const withWarning: RoleEditorPermissionNode = {
      ...node,
      children:
        node.children && applyPermissionWarnings(node.children, warnings),
    };
    const warning = warnings.get(node.id);
    if (warning) withWarning.warning = warning;
    return withWarning;
  });
}

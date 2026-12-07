import type { ComponentBuilder } from "../../../component";
import type { ActionTarget } from "../../types/action-target";
import {
  type DeclaredAction,
  stampDeclaredActions,
} from "../../../internal/route-stamps";
import type { TableViewOptionsSerialized } from "../options";
import { isPermissionGated } from "../../../internal/permission-gate";
import type { PermissionGate } from "../../../permission-gate";

/** What a custom row action and a custom button share: a gate and a target. */
interface GatedDeclaration extends PermissionGate {
  id?: string;
  label: string;
  target: ActionTarget;
}

const DEFAULT_CALL_METHOD = "POST";

function callOf(target: ActionTarget): DeclaredAction["call"] {
  switch (target.type) {
    case "api":
    case "exportJob":
      return { url: target.url, method: target.method ?? DEFAULT_CALL_METHOD };
    case "download":
      return { url: target.url, method: "GET" };
    default:
      return undefined;
  }
}

function declared(
  kind: DeclaredAction["kind"],
  declaration: GatedDeclaration,
): DeclaredAction[] {
  const call = callOf(declaration.target);
  if (!call || !isPermissionGated(declaration)) return [];
  return [
    {
      kind,
      name: declaration.id ?? declaration.label,
      gate: {
        permission: declaration.permission,
        permissionId: declaration.permissionId,
      },
      call,
    },
  ];
}

/**
 * The gated custom row actions and custom buttons of a table view whose
 * target calls a route, as declared: the options the browser receives lose
 * their gate, which the DMS doctor compares with the guards of the route.
 *
 * @internal
 */
export function declaredActionsOf(
  rowActions: readonly GatedDeclaration[] | undefined,
  buttons: readonly GatedDeclaration[] | undefined,
): DeclaredAction[] {
  return [
    ...(rowActions ?? []).flatMap((action) => declared("row-action", action)),
    ...(buttons ?? []).flatMap((button) => declared("button", button)),
  ];
}

/**
 * Declares the custom buttons of a table view on its builder, so a quick action
 * can press them under their gate, and stamps its gated custom actions for the
 * DMS doctor.
 *
 * @internal
 */
export function declareCustomActions(
  builder: ComponentBuilder<TableViewOptionsSerialized>,
  declarations: {
    rowActions: readonly GatedDeclaration[] | undefined;
    buttons: readonly (GatedDeclaration & { id?: string })[] | undefined;
  },
): void {
  for (const { id, permission, permissionId } of declarations.buttons ?? []) {
    if (id) builder.button(id, { permission, permissionId });
  }
  stampDeclaredActions(
    builder,
    declaredActionsOf(declarations.rowActions, declarations.buttons),
  );
}

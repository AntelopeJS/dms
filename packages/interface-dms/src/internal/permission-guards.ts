import type { ControllerClass } from "@antelopejs/interface-api";
import type { Action, ComponentTargetInput } from "../component";
import { OwnedRegistry } from "../utils/internal/owned-registry";

/**
 * An applied `AuthUserWithPermission`: where it sits, as `Class` or
 * `Class.member`, and the target whose permission it requires. The target is
 * `undefined` when an import cycle had not defined it yet at decoration.
 *
 * @internal
 */
export interface PermissionGuard {
  site: string;
  target: ComponentTargetInput | ControllerClass | Action | undefined;
}

/**
 * The `AuthUserWithPermission` guards the loaded modules applied, which the
 * runtime checks before it starts.
 *
 * @internal
 */
export const permissionGuards = new OwnedRegistry<PermissionGuard>();

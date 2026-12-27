import { type ControllerClass, HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type ComponentTargetInput,
  type Action,
  IsAction,
} from "@antelopejs/interface-dms/component";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import type { TenantGuardOptions } from "@antelopejs/interface-dms/guards";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import {
  type PermissionGuard,
  permissionGuards,
} from "@antelopejs/interface-dms/internal/permission-guards";
import { GetPermissionId } from "@antelopejs/interface-dms/page";
import { HasPermission } from "@antelopejs/interface-dms/permissions";
import { AssertTenantAccess } from "@antelopejs/interface-dms/tenant-access";
import { isClass } from "@antelopejs/interface-dms/utils/internal/type-check";
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import { internal as authInternal } from "../dms-auth";

const HTTP_FORBIDDEN_STATUS = 403;
const NOT_A_MEMBER_MESSAGE = "error.not_a_member";

function forbiddenMissingPermission(permissionId: string): HTTPResult {
  return new HTTPResult(HTTP_FORBIDDEN_STATUS, {
    message: "$dms.refusals.permissions.missing_permission",
    params: { permissionId },
  });
}

/** The permission `target` requires, or `undefined` when it resolves to none. */
function permissionIdOf(target: PermissionGuard["target"]): string | undefined {
  if (target === undefined) return undefined;
  return IsAction(target) ? target.permissionId : GetPermissionId(target);
}

/**
 * Whether `target` resolves before any module starts: `undefined`, which an
 * import cycle leaves, or a page class, which `@RegisterPage` maps as it
 * decorates. A component or an action can resolve later, once a page
 * extension grafts it onto a page that registered.
 */
function resolvesBeforeStart(target: PermissionGuard["target"]): boolean {
  return target === undefined || isClass(target);
}

/**
 * Refuses to start while an `AuthUserWithPermission` on a page class, or on a
 * target an import cycle left undefined, resolves to no permission, which
 * would refuse every request.
 *
 * @throws Naming each such guard, as `Class.member`
 */
export function assertPermissionGuardsResolve(): void {
  const sites = new Set(
    permissionGuards
      .values()
      .filter(
        ({ target }) => resolvesBeforeStart(target) && !permissionIdOf(target),
      )
      .map(({ site }) => site),
  );
  if (sites.size === 0) return;
  throw new Error(
    `[DMS] AuthUserWithPermission on ${[...sites].join(", ")} resolves to no permission and would refuse every request. Give it a page registered with @RegisterPage, a component of one or one of its actions; an import cycle can leave the target undefined when the decorator runs.`,
  );
}

export namespace internal {
  export const AuthUserWithPermissionValidator = async (
    target: ComponentTargetInput | ControllerClass | Action,
    data: TenantTokenInput,
    options?: TenantGuardOptions,
  ) => {
    const user = await authInternal.AuthUserValidator(data);
    if (!user) {
      return false;
    }

    if (data.tenantId && !options?.bypassTenantAccessGate) {
      await AssertTenantAccess(user._id, data.tenantId);
    }

    const permissionId = permissionIdOf(target);
    if (!permissionId) {
      throw new HTTPResult(
        HTTP_FORBIDDEN_STATUS,
        "$dms.refusals.permissions.guard_resolves_to_no_permission",
      );
    }

    const { tenantId } = data;
    if (!tenantId) {
      throw forbiddenMissingPermission(permissionId);
    }
    const permissions = await loadMemberPermissions(user, tenantId, {
      memberModel: GetModel(TenantMemberModel, tenantId),
      roleModel: GetModel(RoleModel, tenantId),
    });
    if (!permissions) {
      throw new HTTPResult(HTTP_FORBIDDEN_STATUS, NOT_A_MEMBER_MESSAGE);
    }
    if (await HasPermission(permissions, permissionId)) {
      return user;
    }

    throw forbiddenMissingPermission(permissionId);
  };
}

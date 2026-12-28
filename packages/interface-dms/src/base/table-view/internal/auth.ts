import { HTTPResult, type RequestContext } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  type DataControllerCallback,
  type DataControllerCallbackWithOptions,
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { RoleModel, TenantMemberModel } from "../../../db";
import { loadMemberPermissions } from "../../../internal/member-permissions";
import { GrantsEveryPermission, HasAnyPermission } from "../../../permissions";
import { getRequestTenantId } from "../../../request-tenant";
import { AssertTenantAccess } from "../../../tenant-access";
import { AuthUser } from "../../../auth";
import { unauthorized } from "../../../auth/internal/request-authenticators";
import type { User } from "../../../auth/db";
import { isControllerClass } from "../../../utils/internal/controller-class";
import { ownEntry } from "../../../internal/own-entry";
import type { GetGuardArgs } from "../../types/guards";
import { getTableViewMetaFor } from "./meta";
import { GetPagePermissionIdsReaching } from "../../../page/registry";
import { selectUrl } from "../../data-types/internal/relation-endpoints";

/**
 * The read actions of a table view, named once so the route that checks one,
 * the builder that declares it and the gate-bypass list below can never drift
 * apart — a rename that reached only two of the three would quietly take the
 * recovery surface down.
 *
 * @internal
 */
export const VIEW_ACTION = "view";
/** @internal */
export const LIST_ACTION = "list";
/** @internal */
export const SELECT_ACTION = "select";
/** @internal */
export const VIEW_ARCHIVED_ACTION = "viewArchived";

/**
 * The actions a `bypassTenantAccessGate` table view may still serve while a
 * gate denies the tenant: reading its rows, and nothing else.
 *
 * `export` is deliberately out — it queues a job and delivers a file, which is
 * a side effect on a tenant the product has been shut off for, not a read of
 * the recovery surface.
 *
 * @internal Read by the tests that check this list against the actions a
 * real table view declares.
 */
export const GATE_BYPASSABLE_ACTIONS = [
  VIEW_ACTION,
  LIST_ACTION,
  SELECT_ACTION,
];

const HTTP_FORBIDDEN = 403;
const NOT_A_MEMBER = "error.not_a_member";

const authorizedRequestUsers = new WeakMap<object, User>();
const authorizedPermissions = new WeakMap<object, Set<string>>();

/**
 * The user a table-view write route authorized for the request `ctx`
 * serves, once {@link withActionCheck} let it through.
 *
 * @internal
 */
export function getAuthorizedRequestUser(
  ctx: RequestContext,
): User | undefined {
  return authorizedRequestUsers.get(ctx.rawRequest);
}

/** @internal */
export function requireAuthorizedRequestUser(ctx: RequestContext): User {
  const user = getAuthorizedRequestUser(ctx);
  if (!user) throw unauthorized();
  return user;
}

/**
 * Refuses an archived row to a caller {@link withParamsActionCheck} let
 * through without the `viewArchived` permission, as the list route does.
 *
 * @internal
 */
export async function assertArchivedReadable(
  controller: DataControllerInstance,
  ctx: RequestContext,
  row: GetGuardArgs["current"],
): Promise<void> {
  const meta = getTableViewMetaFor(controller);
  const { archiveField } = meta;
  const permissionIds = meta.actionPermissionIds(VIEW_ARCHIVED_ACTION);
  if (!archiveField || permissionIds.length === 0) return;
  const { fields } = GetDataControllerMeta(controller);
  const column = ownEntry(fields, archiveField)?.dbName || archiveField;
  if (ownEntry(row, column) !== true) return;
  const held = authorizedPermissions.get(ctx.rawRequest) ?? new Set<string>();
  if (await HasAnyPermission(held, permissionIds)) return;
  throw new HTTPResult(
    HTTP_FORBIDDEN,
    "$dms.refusals.archive.cannot_view_archived",
  );
}

const missingPermissionRefusal = (permissionIds: string[]) =>
  new HTTPResult(
    HTTP_FORBIDDEN,
    permissionIds.length === 1
      ? {
          message: "$dms.refusals.permissions.missing_permission",
          params: { permissionId: permissionIds[0] },
        }
      : {
          message: "$dms.refusals.permissions.missing_any_permission",
          params: { permissionIds: permissionIds.join(", ") },
        },
  );

function isGateBypassableAction(
  actionId: string,
  permissionIds: string[],
): boolean {
  return permissionIds.length > 0 && GATE_BYPASSABLE_ACTIONS.includes(actionId);
}

/**
 * The caller's effective permission set, once the tenant access gate admits
 * them, they are a member of the tenant or a platform owner, and they hold a
 * permission `actionId` carries on a mounted table view.
 * An action no mounted table view declares is served to a holder of `*`
 * alone. Throws a 403 otherwise.
 *
 * @internal
 */
export async function authorizeAction(
  thisObj: DataControllerInstance,
  actionId: string,
  user: User,
  tenantId: string,
): Promise<Set<string>> {
  const meta = getTableViewMetaFor(thisObj);
  const permissionIds = meta.actionPermissionIds(actionId);
  if (
    !meta.bypassTenantAccessGate ||
    !isGateBypassableAction(actionId, permissionIds)
  ) {
    if (meta.bypassTenantAccessGate) {
      Logging.Trace(
        `[DMS] Action "${actionId}" of a bypassTenantAccessGate table view is not a permission-carrying read: the tenant access gate applies to it.`,
      );
    }
    await AssertTenantAccess(user._id, tenantId);
  }
  const permissions = await loadMemberPermissions(user, tenantId, {
    memberModel: GetModel(TenantMemberModel, tenantId),
    roleModel: GetModel(RoleModel, tenantId),
  });
  if (!permissions) throw new HTTPResult(HTTP_FORBIDDEN, NOT_A_MEMBER);
  if (permissionIds.length === 0) {
    if (!GrantsEveryPermission(permissions)) {
      throw new HTTPResult(HTTP_FORBIDDEN, {
        message: "$dms.refusals.permissions.action_declares_no_permission",
        params: { actionId },
      });
    }
    return permissions;
  }
  const required =
    actionId === SELECT_ACTION
      ? selectRequirements(thisObj, meta)
      : permissionIds;
  if (!(await HasAnyPermission(permissions, required))) {
    throw missingPermissionRefusal(required);
  }
  return permissions;
}

/**
 * What lets a caller read the select route: the `select` action is granted to
 * every member, so it is no gate. The caller instead holds the `list` of the
 * table view, the page that mounts it, or a page whose form or field picks
 * from it.
 */
function selectRequirements(
  thisObj: DataControllerInstance,
  meta: ReturnType<typeof getTableViewMetaFor>,
): string[] {
  const controller = thisObj.constructor;
  const pageIds = GetPagePermissionIdsReaching(
    meta.componentBuilders,
    isControllerClass(controller) ? [selectUrl(controller)] : [],
  );
  return [...new Set([...meta.actionPermissionIds(LIST_ACTION), ...pageIds])];
}

/**
 * `baseRoute` behind the permission check of `actionId`: the route takes the
 * user after the arguments of `baseRoute`, and runs `baseRoute` only once the
 * user holds the permission.
 *
 * @internal
 */
export function withActionCheck<O, R, P, B>(
  actionId: string,
  baseRoute: DataControllerCallback<O, R, [RequestContext, P, B]>,
): DataControllerCallback<O, R, [RequestContext, P, B, User]> {
  return {
    method: baseRoute.method,
    args: [...baseRoute.args, AuthUser()],
    func: async function (
      this: DataControllerInstance,
      ctx: RequestContext,
      params: P,
      body: B,
      user: User,
    ) {
      await authorizeAction(this, actionId, user, getRequestTenantId(ctx));
      authorizedRequestUsers.set(ctx.rawRequest, user);
      return baseRoute.func.call(this, ctx, params, body);
    },
  };
}

/**
 * {@link withActionCheck} for a route taking only the request context and its
 * parameters, such as `get`.
 *
 * @internal
 */
export function withParamsActionCheck<O, R, P>(
  actionId: string,
  baseRoute: DataControllerCallback<O, R, [RequestContext, P]>,
): DataControllerCallback<O, R, [RequestContext, P, User]> {
  return {
    method: baseRoute.method,
    args: [...baseRoute.args, AuthUser()],
    func: async function (
      this: DataControllerInstance,
      ctx: RequestContext,
      params: P,
      user: User,
    ) {
      authorizedPermissions.set(
        ctx.rawRequest,
        await authorizeAction(this, actionId, user, getRequestTenantId(ctx)),
      );
      return baseRoute.func.call(this, ctx, params);
    },
  };
}

/** @internal */
export function withActionCheckOptions<O, R, P, B>(
  actionId: string,
  baseRoute: DataControllerCallbackWithOptions<O, R, [RequestContext, P, B]>,
): DataControllerCallbackWithOptions<O, R, [RequestContext, P, B, User]> {
  return {
    endpoint: baseRoute.endpoint,
    options: baseRoute.options,
    callback: withActionCheck(actionId, baseRoute.callback),
  };
}

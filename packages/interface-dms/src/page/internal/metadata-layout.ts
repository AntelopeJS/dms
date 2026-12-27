import {
  type ControllerClass,
  ControllerMeta,
  RegisterRoute,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { IfAuthUser } from "../../auth";
import type { User } from "../../auth/db";
import type { ComponentInfoSerialized } from "../../component";
import { RoleModel, TenantMemberModel } from "../../db";
import { TenantScopedModel } from "../../tenant-scoped-model";
import type {
  PageInfo,
  PageLayout,
  PageLayoutHandler,
  PageLayoutRequest,
} from "../types";
import {
  type PageRegistration,
  type RouteCallbackContext,
} from "./page-registration";
import { pageLayoutHandlers } from "./registry";
import { withLayoutRequest } from "./layout-request";
import { RequestTenantIdProperty } from "./metadata-helpers";

/** @internal */
export function hiddenComponentsFlag(
  declared: Record<string, ComponentInfoSerialized>,
  served: Record<string, ComponentInfoSerialized>,
): Pick<PageLayout, "allComponentsHidden"> {
  const hidesAll =
    Object.keys(declared).length > 0 && Object.keys(served).length === 0;
  return hidesAll ? { allComponentsHidden: true } : {};
}

/** Who asks for a layout, read as `/dms/pagelayout` reads them. */
class LayoutCaller {
  @IfAuthUser() declare user: User | undefined;
  @TenantScopedModel(TenantMemberModel) declare memberModel: TenantMemberModel;
  @TenantScopedModel(RoleModel) declare roleModel: RoleModel;
  @RequestTenantIdProperty() declare tenantId: string;
}

/**
 * The caller, as parameters of the layout route of a page that opens without
 * its permission: `applyAuthDecorators` gives its class no workspace. As
 * properties, every route the page class declares would read them too.
 */
function callerParameters({ publicAccess, authOnly }: PageInfo) {
  if (publicAccess !== true && authOnly !== true) return [];
  const { user, memberModel, roleModel, tenantId } = GetMetadata(
    LayoutCaller,
    ControllerMeta,
  ).computed_props;
  return [user, memberModel, roleModel, tenantId];
}

/** @internal */
export function registerLayoutRoute(
  target: () => ControllerClass,
  pageInfo: PageInfo,
  registration: () => PageRegistration,
  resolvePageLayout: (request: PageLayoutRequest) => Promise<PageLayout>,
  resolveGatedPageLayout: (
    request: PageLayoutRequest,
    options?: { enforceTenantAccessGate?: boolean },
  ) => Promise<PageLayout>,
): void {
  const apimeta = GetMetadata(target(), ControllerMeta);
  const handler: PageLayoutHandler = (request) =>
    resolveGatedPageLayout(request, { enforceTenantAccessGate: true });
  pageLayoutHandlers.set(pageInfo.fullSlug, handler);
  const routeId = RegisterRoute({
    location: pageInfo.layoutUrl,
    callback: async function (
      this: RouteCallbackContext,
      user: User | undefined = this.user,
      memberModel: TenantMemberModel = this.memberModel,
      roleModel: RoleModel = this.roleModel,
      tenantId: string = this.tenantId,
    ) {
      return withLayoutRequest(this.layoutRequest, () =>
        resolvePageLayout({
          user,
          memberModel,
          roleModel,
          tenantId,
          query: this.pageQuery,
          params: this.pageParams,
        }),
      );
    },
    method: "GET",
    mode: "handler",
    parameters: callerParameters(pageInfo),
    properties: apimeta.computed_props,
    controller: target(),
  });
  registration().track(() => {
    if (pageLayoutHandlers.get(pageInfo.fullSlug) === handler) {
      pageLayoutHandlers.delete(pageInfo.fullSlug);
    }
    UnregisterRoute(routeId);
  });
}

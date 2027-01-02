import { registerDMSController } from "./page/controller";

registerDMSController();

export { AddFrontendModule, GetFrontendModules } from "../../store/frontend";
export { isPlatformPage, userCanAccessPage } from "../../utils";
export {
  internal,
  reportMissingCategories,
  cancelMissingCategoryCheck,
  GetMenuOrder,
  GetCategoryPermissionIds,
  GetMenuEntryPermissionIds,
  GetPageComponentPermissionIds,
} from "./page/registry";
export {
  NotifyMenuChanged,
  notifyMenuAccessChanged,
  cancelPendingMenuNotifications,
  lastMenuPublishAt,
} from "./page/notifications";
export {
  pageParamsOf,
  buildPagePayload,
  buildHomepageStandIn,
  buildSiteLayoutPayload,
} from "./page/payloads";
export { resolvePreviewPermissions } from "./page/preview-models";
export { resolvePermissionPreviewAccess } from "./page/preview-menu";
export {
  filterPermissionsForBypassedSurfaces,
  resolveUserPermissions,
  isPlatformOwner,
  assertPermission,
  assertPlatformOwner,
  holdsPermission,
} from "./page/access";
export type { PermissionHolder } from "./page/access";
export type {
  SiteLayoutPayload,
  PageResponsePayload,
  PermissionPreviewPage,
  PermissionPreviewGrants,
  PreviewPageLossCheck,
} from "./page/types";

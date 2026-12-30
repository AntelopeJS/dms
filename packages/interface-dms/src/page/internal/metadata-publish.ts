import { Context } from "@antelopejs/interface-api";
import { UnregisterPermission } from "../../permissions";
import { internal, isOwnerOnly } from "../categories";
import type { PageMetadata } from "../metadata";
import type { PageInfo } from "../types";
import {
  RequestQueryProperty,
  RequestRouteParametersProperty,
} from "./metadata-helpers";
import { metadataOwner } from "./metadata-owner";
import { pageController } from "./page-controller";
import { pageIdentity, pageMetadataByFullId, permissionMap } from "./registry";
import { prototypeOf } from "../../utils/internal/decorated-class";

/**
 * Claim everything the page owns that does not depend on its components: the
 * registry entry, the navigation entry, the page permission and the layout
 * route.
 *
 * Published before the first await of `Register()`, so a module torn down
 * during registration finds the page in `pageMetadataByFullId` and clears it
 * rather than leaving an in-flight registration to write metadata for a page
 * that no longer serves.
 *
 * @internal
 */
export function publish(page: PageMetadata, pageInfo: PageInfo): void {
  const owner = metadataOwner(page);
  const controller = pageController(page.target);
  const previous = pageMetadataByFullId.get(pageInfo.fullId);
  pageMetadataByFullId.set(pageInfo.fullId, page);
  owner.registration.track(() => {
    if (pageMetadataByFullId.get(pageInfo.fullId) === page)
      pageMetadataByFullId.delete(pageInfo.fullId);
  });
  if (previous && previous !== page) previous.Dispose();
  pageIdentity.stamp(pageInfo);
  internal.RegisterPage.register(pageInfo);
  owner.registration.track(() => internal.RegisterPage.unregister(pageInfo));
  owner.moduleScoped = isOwnerOnly(pageInfo);
  owner.skipComponentPermissions =
    pageInfo.noComponentPermissions === true || pageInfo.authOnly === true;
  owner.pagePermissionId = owner.registerPermission(pageInfo);
  permissionMap.set(controller, owner.pagePermissionId);
  owner.registration.track(() => {
    permissionMap.delete(controller);
    if (!owner.ownsPermissions()) return;
    if (owner.registeredPagePermission && owner.pagePermissionId) {
      UnregisterPermission(owner.pagePermissionId);
      owner.registeredPagePermission = false;
    }
  });
  owner.ownProperties();
  owner.auth(pageInfo);
  RequestQueryProperty()(prototypeOf(controller), "pageQuery");
  RequestRouteParametersProperty()(prototypeOf(controller), "pageParams");
  Context()(prototypeOf(controller), "layoutRequest");
  owner.route(pageInfo);
}

/** @internal */
export function mergeMetadata<T extends object>(
  src?: T,
  dst?: T,
): T | undefined {
  return src ? { ...dst, ...src } : dst;
}

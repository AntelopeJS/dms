import type { ComponentFilterContext } from "../../component";
import { loadMemberPermissions } from "../../internal/member-permissions";
import { gateAllowsSurface } from "../../internal/tenant-access";
import { filterComponents } from "../layout-filter";
import type { PageMetadata } from "../metadata";
import type { PageLayout, PageLayoutRequest } from "../types";
import {
  filterLayoutHeaderActions,
  withComponentHeaderButtons,
} from "./layout-filter";
import { hiddenComponentsFlag } from "./metadata-layout";
import { metadataOwner } from "./metadata-owner";
import type { readPageRecord } from "./page-record";
import { withTableViewPlacements } from "./table-view-ids";

/** @internal */
export function registeredLayout(page: PageMetadata): PageLayout {
  const layout = metadataOwner(page).layoutRef;
  if (!layout) throw new Error("PageMetadata not properly initialized");
  return layout;
}

/** @internal */
export function tenantGateRequired(
  page: PageMetadata,
  enforce: boolean,
  user: PageLayoutRequest["user"],
): user is NonNullable<PageLayoutRequest["user"]> {
  return !!(
    enforce &&
    user &&
    page.pageInfo &&
    !gateAllowsSurface(page.pageInfo, true)
  );
}

/** @internal */
export function prepareLayoutContext(request: PageLayoutRequest) {
  const { user, tenantId, query, params, resolverContext } = request;
  const loadPermissions = async (): Promise<Set<string>> => {
    if (!user) return new Set<string>();
    const permissions = await loadMemberPermissions(
      user,
      tenantId,
      request,
      resolverContext,
    );
    return permissions ?? new Set<string>();
  };
  const context: ComponentFilterContext = { tenantId, user, query, params };
  return { context, loadPermissions };
}

/** @internal */
export function filterPageHeader(
  page: PageMetadata,
  layout: PageLayout,
  load: Parameters<typeof filterLayoutHeaderActions>[1],
  context: ComponentFilterContext,
  read: Awaited<ReturnType<typeof readPageRecord>>,
) {
  return filterLayoutHeaderActions(
    layout.layout,
    load,
    context,
    metadataOwner(page).pagePermissionId,
    read?.status,
  );
}

/** @internal */
export function filterPageComponents(
  page: PageMetadata,
  components: PageLayout["components"],
  permissions: Set<string>,
  context: ComponentFilterContext,
) {
  const owner = metadataOwner(page);
  return filterComponents(
    components,
    owner.pagePermissionId,
    permissions,
    owner.componentMap,
    context,
  );
}

/** @internal */
export function layoutResponse(
  layout: PageLayout,
  header: Parameters<typeof withComponentHeaderButtons>[0],
  served: PageLayout["components"],
  declared?: PageLayout["components"],
): PageLayout {
  const response: PageLayout = {
    ...layout,
    layout: withComponentHeaderButtons(header, served),
    components: withTableViewPlacements(served, declared ?? served),
  };
  if (declared) Object.assign(response, hiddenComponentsFlag(declared, served));
  return response;
}

import type { RequestContext } from "@antelopejs/interface-api";
import { ownValue, pagesBySlug } from "../../../utils";
import {
  MODULE_URL_PREFIX,
  GetPageLayoutBySlug,
  type PageInfo,
  type PageLayout,
  type PageLayoutHandler,
  type PageLayoutRequest,
} from "@antelopejs/interface-dms/page";
import { gateAllowsSurface } from "@antelopejs/interface-dms/internal/tenant-access";
import { AssertTenantAccess } from "@antelopejs/interface-dms/tenant-access";
import { assert } from "@antelopejs/interface-api-util";
import { withCategoryRefs, treeWithCategoryRefs } from "../menu-categories";
import {
  type LayoutBannerSerialized,
  resolveLayoutBanners,
} from "../layout-banners";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { LayoutBannerContext } from "@antelopejs/interface-dms/layout-banners";
import { TenantMemberModel, RoleModel } from "@antelopejs/interface-dms/db";
import type { ResolvedNavBadges } from "@antelopejs/interface-dms/page/internal/nav-badges";
import { withLayoutRequest } from "@antelopejs/interface-dms/page/internal/layout-request";
import { resolveMenuNavBadges } from "../nav-badges";
import { getQuickActionsForUser } from "../quick-actions";
import { moduleRegistry, categoriesByFullId, navigationTree } from "./state";
import {
  resolveModuleLandingSlug,
  buildModuleAccessMap,
} from "./module-catalog";
import type {
  SharedPagePayloadArguments,
  PagePayload,
  PageResponsePayloadArguments,
  PageResponsePayload,
  HomepageStandIn,
  NavigationEntry,
  RequestAccessContext,
  AccessFlag,
  SiteLayoutWithAccess,
  SiteLayoutPayload,
} from "./types";
import {
  buildAccessContext,
  computeEntryAccess,
  redactPresentation,
} from "./access";
import { resolveDynamicChildren, addAccessToTree } from "./dynamic-menu";
import { resolveQuickActionTarget } from "./quick-action-access";
import { publicSiteLayoutOnly } from "./public-layout";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { getConfig, homepageOf } from "../../../config";

export const PAGE_LAYOUT_SLUG_PARAMETER = "slug";

export const PAGE_REQUEST_PARAMETERS = ["path", "shared"];

/**
 * The query of the page URL a page request carries next to its own
 * parameters (`/dms/pagelayout`'s `slug`, `/dms/page`'s `path` and `shared`):
 * everything else, one value per name.
 */
export function pageQueryOf(
  requestContext: Pick<RequestContext, "url">,
  ownParameters: string[] = [PAGE_LAYOUT_SLUG_PARAMETER],
): Record<string, string> {
  const query = Object.fromEntries(requestContext.url.searchParams);
  for (const name of ownParameters) delete query[name];
  return query;
}

export function matchesPagePattern(pattern: string, path: string): boolean {
  const patternSegments = pattern.split("/").filter(Boolean);
  const pathSegments = path.split("/").filter(Boolean);
  return (
    patternSegments.length === pathSegments.length &&
    patternSegments.every(
      (segment, index) =>
        segment.startsWith(":") || segment === pathSegments[index],
    )
  );
}

/** A path segment as its value reads, or as written when an escape in it is malformed. */
function decodedSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * The route parameters `path` gives the page registered at `pattern`
 * (`/projects/project/p%201` is `{ id: "p 1" }` for `/projects/project/:id`),
 * decoded as the page's own layout route reads them, empty when it does not
 * match.
 */
export function pageParamsOf(
  pattern: string,
  path: string,
): Record<string, string> {
  if (!matchesPagePattern(pattern, path)) return {};
  const pathSegments = path.split("/").filter(Boolean);
  return Object.fromEntries(
    pattern
      .split("/")
      .filter(Boolean)
      .flatMap((segment, index) =>
        segment.startsWith(":")
          ? [[segment.slice(1), decodedSegment(pathSegments[index] ?? "")]]
          : [],
      ),
  );
}

export function resolveRegisteredPageSlug(path: string): string | undefined {
  if (ownValue(pagesBySlug, path)) return path;
  return Object.keys(pagesBySlug).find(
    (pattern) => pattern.includes(":") && matchesPagePattern(pattern, path),
  );
}

/**
 * The landing page a module's own address (`/modules/<id>`) stands for. The
 * address has no page of its own: answering its request with the landing page
 * lets the page render run the module routing middleware, which redirects the
 * visit there -- a server render with a redirect -- instead of failing it with
 * a 404 before the middleware runs.
 */
export function resolveModuleAddressSlug(path: string): string | undefined {
  const prefix = `${MODULE_URL_PREFIX}/`;
  if (!path.startsWith(prefix)) return undefined;
  const info = ownValue(moduleRegistry, path.slice(prefix.length));
  if (!info) return undefined;
  const landingSlug = resolveModuleLandingSlug(info);
  return landingSlug === path ? undefined : landingSlug;
}

/** A page as its layout is served: its registration, and the handler that builds the layout. */
export interface ServedLayoutPage {
  info: PageInfo;
  handler: PageLayoutHandler;
}

/**
 * The page registered at `slug`.
 *
 * @throws HTTPResult(404) when no module registers one there
 */
export function findLayoutPage(slug: string): ServedLayoutPage {
  const info = ownValue(pagesBySlug, slug);
  const handler = GetPageLayoutBySlug(slug);
  assert(info && handler, 404, "error.page_not_found");
  return { info, handler };
}

/** The layout of a page that shows nothing: the default frame, with no header button and no block. */
function emptyPageLayout(): PageLayout {
  return { layout: DefaultLayout(), components: {} };
}

/**
 * The layout of `page` for the caller of `request`. A caller who cannot open
 * the page gets an empty layout, and nothing of the page runs for them: not
 * its `record` loader, not a filter or a slot of its blocks.
 *
 * @throws HTTPResult(403) with the code of the tenant access gate that refuses
 * the page
 */
export async function servePageLayout(
  { info, handler }: ServedLayoutPage,
  request: PageLayoutRequest,
  context: RequestAccessContext,
  requestContext: RequestContext | undefined,
): Promise<PageLayout> {
  const { user, tenantId } = request;
  if (user && !gateAllowsSurface(info, context.gateDenied)) {
    await AssertTenantAccess(user._id, tenantId);
  }
  if (!(await computeEntryAccess(info, context))) return emptyPageLayout();
  const serve = () => handler(request);
  return requestContext ? withLayoutRequest(requestContext, serve) : serve();
}

function normalizePageSlug(slug: string): string {
  return `/${slug.replace(/^\/+|(?<!\/)\/+$/g, "")}`;
}

/**
 * What the homepage address answers when no page is served there: no route,
 * and an empty page in the default dashboard layout. The dashboard then answers
 * from the site layout, with the first page the person can open or a screen
 * saying why there is none, instead of a 404 whose way home leads back to it.
 * `undefined` at any other address, and at a homepage a page serves.
 */
export async function buildHomepageStandIn(
  ...arguments_: PageResponsePayloadArguments
): Promise<HomepageStandIn | undefined> {
  const [
    slug,
    user,
    memberModel,
    roleModel,
    tenantId,
    includeShared,
    requestContext,
  ] = arguments_;
  const normalizedSlug = normalizePageSlug(slug);
  if (
    normalizedSlug !== normalizePageSlug(homepageOf(getConfig())) ||
    resolveServedPageSlug(normalizedSlug)
  ) {
    return undefined;
  }
  const context = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  const layout = emptyPageLayout();
  const navBadges = await resolvePageNavBadges(user, context, requestContext);
  if (!includeShared) return { layout, navBadges };
  const shared = await buildSiteLayoutFor(user, tenantId, context);
  return { layout, navBadges, shared };
}

export function resolveServedPageSlug(path: string): string | undefined {
  return resolveRegisteredPageSlug(path) ?? resolveModuleAddressSlug(path);
}

export function buildPagePayload(
  ...arguments_: SharedPagePayloadArguments
): Promise<PagePayload>;

export function buildPagePayload(
  ...arguments_: PageResponsePayloadArguments
): Promise<PageResponsePayload>;

export async function buildPagePayload(
  ...arguments_: SharedPagePayloadArguments | PageResponsePayloadArguments
): Promise<PageResponsePayload> {
  const [
    slug,
    user,
    memberModel,
    roleModel,
    tenantId,
    includeShared = true,
    requestContext,
  ] = arguments_;
  const normalizedSlug = normalizePageSlug(slug);
  const page = findLayoutPage(
    resolveServedPageSlug(normalizedSlug) ?? normalizedSlug,
  );
  const { fullSlug } = page.info;
  const context = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  const request: PageLayoutRequest = {
    user,
    memberModel,
    roleModel,
    tenantId,
    query:
      requestContext && pageQueryOf(requestContext, PAGE_REQUEST_PARAMETERS),
    params: pageParamsOf(fullSlug, normalizedSlug),
  };
  const [layout, navBadges] = await Promise.all([
    servePageLayout(page, request, context, requestContext),
    resolvePageNavBadges(user, context, requestContext),
  ]);
  const routes = withCategoryRefs(
    await annotateRegistryAccess({ [fullSlug]: page.info }, context),
  );
  if (!includeShared) return { route: routes[fullSlug], layout, navBadges };
  const shared = await buildSiteLayoutFor(user, tenantId, context);
  return { route: routes[fullSlug], shared, layout, navBadges };
}

export async function annotateRegistryAccess<T extends NavigationEntry>(
  registry: Record<string, T>,
  context: RequestAccessContext,
): Promise<Record<string, T & AccessFlag>> {
  const annotated: Record<string, T & AccessFlag> = {};
  for (const [slug, info] of Object.entries(registry)) {
    const hasAccess = await computeEntryAccess(info, context);
    annotated[slug] = hasAccess
      ? { ...info, hasAccess }
      : { ...redactPresentation(info), hasAccess };
  }
  return annotated;
}

export async function annotateSiteLayoutAccess(
  context: RequestAccessContext,
  banners: Promise<LayoutBannerSerialized[]>,
): Promise<SiteLayoutWithAccess> {
  return {
    pages: withCategoryRefs(await annotateRegistryAccess(pagesBySlug, context)),
    categories: withCategoryRefs(
      await annotateRegistryAccess(categoriesByFullId, context),
    ),
    banners: await banners,
  };
}

export function buildLayoutBannerContext(
  user: User | undefined,
  tenantId: string,
  context: RequestAccessContext,
): LayoutBannerContext {
  return {
    user,
    tenantId,
    permissions: new Set(context.ungated.permissions),
    isOwner: context.ungated.isOwner,
    isTenantAccessDenied: context.gateDenied,
  };
}

/**
 * The site layout of a caller: the menu, with each entry's access, the quick
 * actions and the modules. A browser keeps it for minutes (an Inertia once
 * prop), so it holds nothing that moves between visits: the counted
 * navigation badges travel with each page instead (`navBadges`).
 */
export async function buildSiteLayoutPayload(
  user: User | undefined,
  memberModel: TenantMemberModel,
  roleModel: RoleModel,
  tenantId: string,
): Promise<SiteLayoutPayload> {
  const accessContext = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  return buildSiteLayoutFor(user, tenantId, accessContext);
}

/**
 * The counted navigation badges of the pages `user` can open, by page full
 * id; none for a page that declares a static `badge`, which the menu keeps.
 */
export async function resolvePageNavBadges(
  user: User | undefined,
  context: RequestAccessContext,
  requestContext: RequestContext | undefined,
): Promise<ResolvedNavBadges> {
  if (!user || !requestContext) return {};
  const entries = await Promise.all(
    Object.values(pagesBySlug)
      .filter((page) => page.badge === undefined)
      .map(async (page) => ({
        fullId: page.fullId,
        hasAccess: await computeEntryAccess(page, context),
      })),
  );
  return resolveMenuNavBadges(requestContext, user, entries);
}

/**
 * {@link resolvePageNavBadges} for a caller: what a page visit carries next
 * to its layout.
 */
export async function buildNavBadges(
  user: User | undefined,
  memberModel: TenantMemberModel,
  roleModel: RoleModel,
  tenantId: string,
  requestContext: RequestContext | undefined,
): Promise<ResolvedNavBadges> {
  const context = await buildAccessContext(
    user,
    memberModel,
    roleModel,
    tenantId,
  );
  return resolvePageNavBadges(user, context, requestContext);
}

export async function buildSiteLayoutFor(
  user: User | undefined,
  tenantId: string,
  accessContext: RequestAccessContext,
): Promise<SiteLayoutPayload> {
  const banners = resolveLayoutBanners(
    buildLayoutBannerContext(user, tenantId, accessContext),
  );
  const dynamicChildren = await resolveDynamicChildren(
    user,
    tenantId,
    accessContext,
  );

  const layout: SiteLayoutPayload = {
    siteLayout: await annotateSiteLayoutAccess(accessContext, banners),
    siteLayoutTree: treeWithCategoryRefs(
      await addAccessToTree(
        navigationTree,
        accessContext,
        true,
        dynamicChildren,
      ),
    ),
    quickActions: await getQuickActionsForUser((target) =>
      resolveQuickActionTarget(target, accessContext),
    ),
    modules: await buildModuleAccessMap(accessContext),
    isOwner: accessContext.gated.isOwner,
  };
  return user ? layout : publicSiteLayoutOnly(layout);
}

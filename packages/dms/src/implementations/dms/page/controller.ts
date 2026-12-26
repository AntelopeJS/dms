import {
  Controller,
  Parameter,
  Get,
  Context,
  type QueryValue,
  type RequestContext,
  Post,
  JSONBody,
} from "@antelopejs/interface-api";
import {
  BOOTSTRAP_HEADER,
  type FrontendManifest,
  type ManifestModuleEntry,
  buildFrontendManifest,
  assertFrontendReadyAllowed,
  parseFrontendReady,
  recordFrontendReady,
} from "../../../store/frontend";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { withSharedMember } from "@antelopejs/interface-dms/db/internal/shared-member";
import { IfAuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { assert } from "@antelopejs/interface-api-util";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import type {
  ModuleCatalogContext,
  PageLayout,
} from "@antelopejs/interface-dms/page";
import { withSharedAccessChecks } from "../request-access";
import { assertPageSessionAccepted } from "../stale-session";
import { queryText } from "../../../utils";
import { resolveUserPermissions, buildAccessContext } from "./access";
import type {
  SiteLayoutPayload,
  ModuleCatalogEntry,
  PageResponsePayload,
  PageResponsePayloadArguments,
  HomepageStandIn,
} from "./types";
import {
  buildSiteLayoutPayload,
  PAGE_LAYOUT_SLUG_PARAMETER,
  pageQueryOf,
  buildPagePayload,
  buildHomepageStandIn,
  findLayoutPage,
  servePageLayout,
} from "./payloads";
import { HTTP_FORBIDDEN, ERROR_UNAUTHORIZED, moduleRegistry } from "./state";
import {
  runModuleStatusHook,
  runModuleReadoutHook,
  presentModuleInfo,
  computeModuleAccess,
  resolveModuleLandingSlug,
} from "./module-catalog";

export const OMIT_SHARED_PAGE_QUERY_VALUE = "false";

export class DMSController extends Controller("/dms") {
  @Parameter(BOOTSTRAP_HEADER, "header")
  declare bootstrapHeader: string | undefined;

  @Parameter("path", "query")
  declare pagePath: QueryValue;

  @Parameter("shared", "query")
  declare sharedPage: QueryValue;

  @Parameter("authorization", "header")
  declare authorization: string | undefined;

  @Get("/frontend")
  async frontend(
    @Context() requestContext: RequestContext,
    @Parameter("clientUrl", "query") clientUrl: QueryValue,
    @Parameter("renderer", "query") renderer: QueryValue,
    @Parameter("rendererVersion", "query") rendererVersion: QueryValue,
  ): Promise<FrontendManifest<ManifestModuleEntry>> {
    return buildFrontendManifest(
      requestContext,
      queryText(clientUrl),
      queryText(renderer),
      queryText(rendererVersion),
      this.bootstrapHeader,
    );
  }

  @Post("/frontend/ready")
  frontendReady(@JSONBody() body: JsonValue | undefined): void {
    assertFrontendReadyAllowed(this.bootstrapHeader);
    const { modules, version } = parseFrontendReady(body);
    recordFrontendReady(modules, version);
  }

  @Get("/permissions")
  async userPermissions(
    @Context() requestContext: RequestContext,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @IfAuthUser() user: User | undefined,
  ): Promise<string[]> {
    return resolveUserPermissions(
      user,
      memberModel,
      roleModel,
      getRequestTenantId(requestContext),
    );
  }

  @Get("/sitelayout")
  async siteLayout(
    @Context() requestContext: RequestContext,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @IfAuthUser() user: User | undefined,
  ): Promise<SiteLayoutPayload> {
    return buildSiteLayoutPayload(
      user,
      memberModel,
      roleModel,
      getRequestTenantId(requestContext),
    );
  }

  @Get("/modules-listing")
  async modulesListing(
    @Context() requestContext: RequestContext,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @IfAuthUser() user: User | undefined,
  ): Promise<ModuleCatalogEntry[]> {
    const tenantId = getRequestTenantId(requestContext);
    const accessContext = await buildAccessContext(
      user,
      memberModel,
      roleModel,
      tenantId,
    );
    assert(accessContext.gated.isOwner, HTTP_FORBIDDEN, ERROR_UNAUTHORIZED);

    const catalogContext: ModuleCatalogContext = { user, tenantId };
    return Promise.all(
      Object.values(moduleRegistry).map(async (info) => {
        const [status, readout] = await Promise.all([
          runModuleStatusHook(info, catalogContext),
          runModuleReadoutHook(info, catalogContext),
        ]);
        return {
          ...presentModuleInfo(info),

          hasAccess: await computeModuleAccess(info.id, accessContext),
          landingSlug: resolveModuleLandingSlug(info),
          status,
          readout,
        };
      }),
    );
  }

  @Get("/pagelayout")
  async pageLayout(
    @Context() requestContext: RequestContext,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @IfAuthUser() user: User | undefined,
    @Parameter(PAGE_LAYOUT_SLUG_PARAMETER, "query") slugParameter: QueryValue,
  ): Promise<PageLayout> {
    const slug = queryText(slugParameter);
    assert(slug, 400, "error.slug_required");

    const page = findLayoutPage(slug.startsWith("/") ? slug : `/${slug}`);
    const tenantId = getRequestTenantId(requestContext);
    const query = pageQueryOf(requestContext);
    const serve = async () =>
      servePageLayout(
        page,
        { user, memberModel, roleModel, tenantId, query },
        await buildAccessContext(user, memberModel, roleModel, tenantId),
        requestContext,
      );
    return withSharedMember({ userId: user?._id, tenantId }, () =>
      withSharedAccessChecks(serve),
    );
  }

  @Get("/page")
  async page(
    @Context() requestContext: RequestContext,
    @TenantScopedModel(RoleModel) roleModel: RoleModel,
    @TenantScopedModel(TenantMemberModel) memberModel: TenantMemberModel,
    @IfAuthUser() user: User | undefined,
  ): Promise<PageResponsePayload | HomepageStandIn> {
    const pagePath = queryText(this.pagePath);
    assert(pagePath, 400, "error.path_required");
    const tenantId = getRequestTenantId(requestContext);
    const request = [
      pagePath,
      user,
      memberModel,
      roleModel,
      tenantId,
      this.sharedPage !== OMIT_SHARED_PAGE_QUERY_VALUE,
      requestContext,
    ] satisfies PageResponsePayloadArguments;
    const serve = async () => {
      const standIn = await buildHomepageStandIn(...request);
      if (standIn) return standIn;
      const payload = await buildPagePayload(...request);
      await assertPageSessionAccepted(payload, !!user, this.authorization);
      return payload;
    };
    return withSharedMember({ userId: user?._id, tenantId }, () =>
      withSharedAccessChecks(serve),
    );
  }
}

import {
  Context,
  Controller,
  Get,
  JSONBody,
  Parameter,
  Post,
  type QueryValue,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { IfAuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import { isPlatformOwner } from "../implementations/dms/page";
import {
  buildStoreInstallations,
  buildStoreListing,
  startStoreOperation,
} from "../store";
import type {
  StoreInstallations,
  StoreListing,
  StoreOperationKind,
} from "../store";
import { queryText } from "../utils";
import {
  storeInstallSchema,
  storeOperationSchema,
  validateFields,
} from "../validation";

const HTTP_FORBIDDEN = 403;
const ERROR_UNAUTHORIZED = "error.unauthorized";
const INSTALLATION_VIEW = "installation";

type StoreOperationBody = ReturnType<typeof storeOperationSchema.parse>;

/**
 * The module store, platform owners only: the listing, whose `installation`
 * view gives each module's state alone and never waits for npm, and one route
 * per operation. An operation answers once accepted, with the listing showing
 * it running; the page follows it by reading the listing again.
 */
export class ModuleStoreController extends Controller("/dms/store") {
  @Context()
  declare requestContext: RequestContext;

  @TenantScopedModel(RoleModel)
  declare roleModel: RoleModel;

  @TenantScopedModel(TenantMemberModel)
  declare memberModel: TenantMemberModel;

  @IfAuthUser()
  declare user: User | undefined;

  private async assertOwner(): Promise<void> {
    const isOwner = await isPlatformOwner(
      this.user,
      this.memberModel,
      this.roleModel,
      getRequestTenantId(this.requestContext),
    );
    assert(isOwner, HTTP_FORBIDDEN, ERROR_UNAUTHORIZED);
  }

  private async run(
    kind: StoreOperationKind,
    { id }: StoreOperationBody,
  ): Promise<StoreListing> {
    await startStoreOperation(kind, id);
    return buildStoreListing();
  }

  @Get("/listing")
  async listing(
    @Parameter("view", "query") view: QueryValue,
  ): Promise<StoreListing | StoreInstallations> {
    await this.assertOwner();
    return queryText(view) === INSTALLATION_VIEW
      ? buildStoreInstallations()
      : buildStoreListing();
  }

  @Post("/install")
  async install(@JSONBody() body: unknown): Promise<StoreListing> {
    await this.assertOwner();
    const { id, dependencies } = validateFields(body, storeInstallSchema);
    await startStoreOperation("install", id, { dependencies });
    return buildStoreListing();
  }

  @Post("/update")
  async update(@JSONBody() body: unknown): Promise<StoreListing> {
    await this.assertOwner();
    return this.run("update", validateFields(body, storeOperationSchema));
  }

  @Post("/enable")
  async enable(@JSONBody() body: unknown): Promise<StoreListing> {
    await this.assertOwner();
    return this.run("enable", validateFields(body, storeOperationSchema));
  }

  @Post("/disable")
  async disable(@JSONBody() body: unknown): Promise<StoreListing> {
    await this.assertOwner();
    return this.run("disable", validateFields(body, storeOperationSchema));
  }

  @Post("/uninstall")
  async uninstall(@JSONBody() body: unknown): Promise<StoreListing> {
    await this.assertOwner();
    return this.run("uninstall", validateFields(body, storeOperationSchema));
  }

  @Post("/apply")
  async apply(@JSONBody() body: unknown): Promise<StoreListing> {
    await this.assertOwner();
    return this.run("apply", validateFields(body, storeOperationSchema));
  }
}

import { Controller, Get } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { Model, toPlainData } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { getConfig } from "../config";
import { SystemStateModel } from "../db";

/**
 * Public controller for system state
 * This endpoint is accessible without authentication so the frontend can know
 * whether onboarding has already been completed.
 */
export class PublicSystemStateController extends Controller(
  "/api/system-state",
) {
  @Model(SystemStateModel)
  declare model: SystemStateModel;

  @Get("/")
  async getSystemState() {
    const state = await this.model.getConfig();
    assert(state, 428, "$dms.refusals.system.state_not_found");

    const meta = getConfig().meta;
    return {
      ...toPlainData(state),
      meta: {
        title: state.platform_name || meta?.title || "",
        description: meta?.description || "",
      },
    };
  }

  /**
   * Whether the `default` tenant's first provisioning is done, whichever
   * replica runs it and whichever database holds its row. The e2e kit waits
   * for it before it hands a backend to a test.
   */
  @Get("/default-tenant")
  async getDefaultTenant(@Model(TenantModel) tenants: TenantModel) {
    const tenant = await tenants.get(DEFAULT_TENANT_ID);
    return {
      provisioned: tenant !== undefined && tenant.provisioningPending !== true,
    };
  }
}
